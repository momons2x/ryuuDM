const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");
const https = require("node:https");
const { EventEmitter } = require("node:events");
const { File, API } = require("megajs");

const { resolveGame } = require("./ryuugames");
const { resolveHost, hostLabel } = require("./hosts");
const { USER_AGENT } = require("./curl");
const { getProxyAgents } = require("./network/proxy-agent");
const { createProxyFetch } = require("./network/proxy-fetch");
const { extractArchive, isArchivePath } = require("./extract");
const { normalizeConcurrency } = require("./preferences");
const { hostFromUrl, linkKey, isRyuugamesPage } = require("./links");
const log = require("./log");

const DIRECT_HOSTS = [
  "mediafire.com",
  "pixeldrain.com",
  "buzzheavier.com",
  "vikingfile.com",
  "vik1ngf1le.online",
  "datanodes.to",
  "cloud.ryuugames.com",
];

const IMPORT_HOSTS = ["mega.nz", ...DIRECT_HOSTS];

function bareHost(value) {
  return String(value || "").replace(/^www\./i, "").toLowerCase();
}

function isDirectHost(host) {
  const name = bareHost(host);
  return IMPORT_HOSTS.some((entry) => name === entry || name.endsWith("." + entry));
}

function isDirectLink(input) {
  try {
    const parsed = new URL(String(input || "").trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    return isDirectHost(parsed.hostname);
  } catch {
    return false;
  }
}

function isSupportedLink(input) {
  try {
    const parsed = new URL(String(input || "").trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return isRyuugamesPage(parsed.href) || isDirectHost(host);
  } catch {
    return false;
  }
}

const FAILURE_STAGES = new Set(["page", "resolve", "download"]);
const MAX_JOB_FAILURES = 20;

function cleanFailureHost(value) {
  return String(value || "").replace(/^www\./i, "").toLowerCase().trim().slice(0, 120);
}

function failureMessage(value, fallback = "Download failed") {
  let text = String(value == null ? "" : value.message || value)
    .replace(/\s+/g, " ")
    .trim();
  text = text.replace(/https?:\/\/[^\s"'<>]+/gi, (match) => {
    try {
      const parsed = new URL(match);
      return parsed.origin + parsed.pathname;
    } catch {
      return "[link]";
    }
  });
  text = text.replace(
    /([?&](?:token|sig|signature|key|expires|auth|download|hash)=)[^&\s]+/gi,
    "$1[redacted]"
  );
  text = text.slice(0, 300).trim();
  return text || fallback;
}

function normalizeFailureEntry(entry) {
  if (!entry || typeof entry !== "object") return null;
  const host = cleanFailureHost(entry.host);
  const stage = FAILURE_STAGES.has(entry.stage) ? entry.stage : "resolve";
  const label =
    String(entry.label == null ? "" : entry.label).replace(/\s+/g, " ").trim().slice(0, 80) ||
    (host ? hostLabel(host) || host : "Source");
  const message = failureMessage(entry.message);
  const atDate = entry.at ? new Date(entry.at) : new Date();
  const at = Number.isFinite(atDate.getTime()) ? atDate.toISOString() : new Date().toISOString();
  return { host, label, stage, message, at };
}

function normalizeJobFailures(list) {
  if (!Array.isArray(list)) return [];
  const result = [];
  for (const entry of list) {
    const failure = normalizeFailureEntry(entry);
    if (!failure) continue;
    result.push(failure);
  }
  return result.slice(-MAX_JOB_FAILURES);
}

function recordFailure(job, failure) {
  const entry = normalizeFailureEntry(failure);
  if (!entry) return [];
  const current = Array.isArray(job.failures) ? job.failures : [];
  const next = current.filter(
    (item) =>
      !(
        item.host === entry.host &&
        item.stage === entry.stage &&
        item.label === entry.label
      )
  );
  next.push(entry);
  job.failures = next.slice(-MAX_JOB_FAILURES);
  return job.failures;
}

function clearHostFailures(job, host) {
  const cleaned = cleanFailureHost(host);
  if (!cleaned || !Array.isArray(job.failures)) return;
  job.failures = job.failures.filter((item) => item.host !== cleaned);
}

function sanitizeName(name) {
  return (
    name
      .replace(/[\\/:*?"<>|]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 160) || "download"
  );
}

function uniquePath(dir, base) {
  const ext = path.extname(base);
  const stem = ext ? base.slice(0, -ext.length) : base;
  let candidate = path.join(dir, base);
  let index = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, stem + " (" + index + ")" + ext);
    index += 1;
  }
  return candidate;
}

function uniqueDir(dir, base) {
  let candidate = path.join(dir, base);
  let index = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, base + " (" + index + ")");
    index += 1;
  }
  return candidate;
}

function nameFromContentDisposition(header) {
  if (!header) return null;
  const star = header.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ""));
    } catch {
      return null;
    }
  }
  const plain = header.match(/filename\s*=\s*"?([^";]+)"?/i);
  return plain ? plain[1].trim() : null;
}

function nameFromUrl(url) {
  try {
    const base = decodeURIComponent(new URL(url).pathname.split("/").pop() || "");
    return base || null;
  } catch {
    return null;
  }
}

const CONTENT_TYPES = {
  "application/rar": ".rar",
  "application/vnd.rar": ".rar",
  "application/zip": ".zip",
  "application/x-7z-compressed": ".7z",
  "application/x-zip-compressed": ".zip",
};

class Downloader extends EventEmitter {
  constructor({
    getSettings,
    resolveGame: resolveGameForDownload = resolveGame,
    resolveHost: resolveHostForDownload = resolveHost,
  }) {
    super();
    this.getSettings = getSettings;
    this.resolveGame = resolveGameForDownload;
    this.resolveHost = resolveHostForDownload;
    this.jobs = new Map();
    this.queue = [];
    this.active = new Set();
    this.lastEmit = 0;
    this.network = { mode: "builtin-bypass", proxyUrl: "", proxyDownloads: false };
  }

  setNetwork(network) {
    const value = network && typeof network === "object" ? network : {};
    this.network = {
      mode: value.mode === "builtin-bypass" || value.mode === "custom-proxy"
        ? value.mode
        : "builtin-bypass",
      proxyUrl: typeof value.proxyUrl === "string" ? value.proxyUrl : "",
      proxyDownloads: Boolean(value.proxyDownloads),
    };
  }

  downloadProxyUrl() {
    if (!this.network.proxyDownloads) return "";
    return this.network.proxyUrl || "";
  }

  findDuplicate(input) {
    const key = linkKey(input);
    for (const job of this.jobs.values()) {
      if (!job || job._removed) continue;
      if (linkKey(job.input) === key) return job;
    }
    return null;
  }

  add(input) {
    const existing = this.findDuplicate(input);
    if (existing) return { job: existing, duplicate: true };
    return { job: this.createJob(input), duplicate: false };
  }

  createJob(input) {
    const id = "job_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
    const job = {
      id,
      input,
      title: null,
      host: null,
      status: "pending",
      progress: 0,
      received: 0,
      total: null,
      speed: 0,
      filename: null,
      filePath: null,
      archivePath: null,
      error: null,
      extractDir: null,
      extractProgress: null,
      extractWarning: null,
      pendingExtraction: false,
      extractionOnly: false,
      mirrors: [],
      tried: [],
      failures: [],
      targetHost: null,
      descriptor: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    this.jobs.set(id, job);
    this.queue.push(id);
    this.emitUpdate(true);
    this.pump();
    return job;
  }

  queueExtraction(entry) {
    const archivePath =
      entry && typeof entry.archivePath === "string" ? entry.archivePath.trim() : "";
    if (!archivePath || !isArchivePath(archivePath)) {
      throw new Error("This game has no archive file to extract");
    }
    if (!fs.existsSync(archivePath)) {
      throw new Error("The archive file is no longer available");
    }
    const input = String((entry && entry.input) || "").trim();
    if (!isSupportedLink(input)) {
      throw new Error("This game has no saved source link");
    }

    const id = "job_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
    const now = Date.now();
    const host = hostLabel(hostFromUrl(input));
    const job = {
      id,
      input,
      title: String((entry && entry.title) || "").trim().slice(0, 300) || "Game",
      host: String((entry && entry.host) || "").trim().slice(0, 80) || host || null,
      status: "pending",
      progress: 0,
      received: 0,
      total: null,
      speed: 0,
      filename: path.basename(archivePath),
      filePath: archivePath,
      archivePath,
      error: null,
      extractDir: null,
      extractProgress: null,
      extractWarning: null,
      pendingExtraction: true,
      extractionOnly: true,
      mirrors: [],
      tried: [],
      failures: [],
      targetHost: null,
      descriptor: null,
      createdAt: now,
      updatedAt: now,
    };
    this.jobs.set(id, job);
    this.queue.push(id);
    this.emitUpdate(true);
    this.pump();
    return job;
  }

  restore(jobs) {
    const pending = [];
    for (const saved of jobs || []) {
      if (!saved || !saved.id) continue;
      const interrupted = ["downloading", "resolving", "extracting", "ready"].includes(saved.status);
      if (saved.pendingExtraction && saved.extractDir) {
        try {
          fs.rmSync(saved.extractDir, { recursive: true, force: true });
        } catch {}
      }
      const job = {
        ...saved,
        status: interrupted ? "paused" : saved.status,
        speed: 0,
        archivePath:
          saved.archivePath ||
          (saved.filePath && isArchivePath(saved.filePath) && !saved.extractDir
            ? saved.filePath
            : null),
        extractDir: saved.pendingExtraction ? null : saved.extractDir || null,
        extractProgress: null,
        failures: normalizeJobFailures(saved.failures),
        targetHost: cleanFailureHost(saved.targetHost) || null,
        extractionOnly: Boolean(saved.extractionOnly),
        _runToken: 0,
      };
      this.jobs.set(job.id, job);
      if (job.status === "pending") pending.push(job);
    }
    pending.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    for (const job of pending) {
      if (!this.queue.includes(job.id)) this.queue.push(job.id);
    }
    this.emitUpdate(true);
  }

  snapshot() {
    return [...this.jobs.values()]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((job) => ({
        id: job.id,
        input: job.input,
        title: job.title,
        host: job.host,
        status: job.status,
        progress: job.progress,
        received: job.received,
        total: job.total,
        speed: job.speed,
        filename: job.filename,
        filePath: job.filePath,
        archivePath: job.archivePath || null,
        error: job.error,
        extractDir: job.extractDir || null,
        extractProgress: Number.isFinite(job.extractProgress) ? job.extractProgress : null,
        extractWarning: job.extractWarning || null,
        pendingExtraction: Boolean(job.pendingExtraction),
        extractionOnly: Boolean(job.extractionOnly),
        sizeText: job.sizeText,
        mirrors: job.mirrors,
        tried: job.tried,
        failures: normalizeJobFailures(job.failures),
        targetHost: job.targetHost || null,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
      }));
  }

  emitUpdate(force) {
    const now = Date.now();
    if (!force && now - this.lastEmit < 350) return;
    this.lastEmit = now;
    this.emit("update", this.snapshot());
  }

  update(job, patch) {
    if (!job || job._removed || !this.jobs.has(job.id)) return;
    Object.assign(job, patch, { updatedAt: Date.now() });
    this.emitUpdate(Boolean(patch.status));
  }

  isRunCurrent(job, token) {
    return (
      Boolean(job) &&
      !job._removed &&
      this.jobs.get(job.id) === job &&
      job._runToken === token
    );
  }

  updateRun(job, token, patch) {
    if (!this.isRunCurrent(job, token)) return false;
    this.update(job, patch);
    return true;
  }

  pauseJob(job) {
    if (!job || job._removed) return false;
    if (job.status === "pending") {
      this.queue = this.queue.filter((id) => id !== job.id);
      this.update(job, { status: "paused", speed: 0 });
      return true;
    }
    if (!["downloading", "resolving", "extracting"].includes(job.status)) return false;
    job._pauseRequested = true;
    job._runToken = (job._runToken || 0) + 1;
    if (job._extractChild) {
      try {
        job._extractChild.kill();
      } catch {}
    }
    if (job._abort) {
      try {
        job._abort();
      } catch {}
    }
    this.update(job, { status: "paused", speed: 0 });
    return true;
  }

  pause(id) {
    const job = this.jobs.get(id);
    if (!job) return;
    this.pauseJob(job);
  }

  pauseAll() {
    for (const job of this.jobs.values()) this.pauseJob(job);
    this.emitUpdate(true);
  }

  resumeJob(job) {
    if (!job || job._removed) return false;
    if (!["paused", "failed", "unsupported"].includes(job.status)) return false;
    job._runToken = (job._runToken || 0) + 1;
    job._pauseRequested = false;
    const patch = { status: "pending", speed: 0, error: null };
    if (job.status === "failed" || job.status === "unsupported") {
      job.failures = [];
      job.targetHost = null;
      patch.failures = [];
      patch.targetHost = null;
    }
    if (job.pendingExtraction) {
      patch.extractDir = null;
      patch.extractProgress = null;
      patch.extractWarning = null;
      job.extractDir = null;
      job.extractProgress = null;
      job.extractWarning = null;
    }
    this.update(job, patch);
    if (!this.queue.includes(job.id)) this.queue.push(job.id);
    return true;
  }

  resume(id) {
    const job = this.jobs.get(id);
    if (!job) return;
    if (this.resumeJob(job)) this.pump();
  }

  resumeAll() {
    const paused = [...this.jobs.values()]
      .filter((job) => job.status === "paused")
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    let resumed = 0;
    for (const job of paused) {
      if (this.resumeJob(job)) resumed += 1;
    }
    if (resumed) {
      this.emitUpdate(true);
      this.pump();
    }
    return resumed;
  }

  clearFinished() {
    let removed = 0;
    for (const [id, job] of [...this.jobs]) {
      if (!["completed", "failed", "unsupported"].includes(job.status)) continue;
      job._removed = true;
      job._runToken = (job._runToken || 0) + 1;
      this.queue = this.queue.filter((queued) => queued !== id);
      this.jobs.delete(id);
      removed += 1;
    }
    if (removed) this.emitUpdate(true);
    return removed;
  }

  retry(id, options) {
    const job = this.jobs.get(id);
    if (!job) return;
    const requestedHost = cleanFailureHost(options && options.host);
    const archivePath = job.archivePath || job.filePath;
    let archiveReady = false;
    if (
      (job.extractWarning || job.pendingExtraction) &&
      archivePath &&
      isArchivePath(archivePath)
    ) {
      try {
        archiveReady = fs.statSync(archivePath).isFile();
      } catch {
        archiveReady = false;
      }
    }

    job._runToken = (job._runToken || 0) + 1;
    job._pauseRequested = false;
    job.error = null;

    if (archiveReady) {
      job.descriptor = null;
      job.extractDir = null;
      job.extractProgress = null;
      job.pendingExtraction = true;
      job.archivePath = archivePath;
      job.filePath = archivePath;
      job.targetHost = null;
      job.extractionOnly = true;
      job.failures = [];
      this.update(job, {
        status: "pending",
        speed: 0,
        error: null,
        filePath: archivePath,
        archivePath,
        extractDir: null,
        extractProgress: null,
        extractWarning: null,
        pendingExtraction: true,
        extractionOnly: true,
        targetHost: null,
        failures: [],
      });
      if (!this.queue.includes(id)) this.queue.push(id);
      this.pump();
      return;
    }

    if (job.filePath && fs.existsSync(job.filePath + ".part")) {
      try {
        fs.unlinkSync(job.filePath + ".part");
      } catch {}
    }
    job.tried = requestedHost ? job.tried : [];
    job.descriptor = null;
    job.received = 0;
    job.progress = 0;
    job.extractDir = null;
    job.extractProgress = null;
    job.extractWarning = null;
    job.pendingExtraction = false;
    job.archivePath = null;
    job.filePath = null;
    job.targetHost = requestedHost || null;
    job.extractionOnly = false;
    if (!requestedHost) job.failures = [];
    this.update(job, {
      status: "pending",
      speed: 0,
      total: null,
      progress: 0,
      error: null,
      filePath: null,
      archivePath: null,
      extractDir: null,
      extractProgress: null,
      extractWarning: null,
      pendingExtraction: false,
      extractionOnly: false,
      targetHost: requestedHost || null,
      failures: requestedHost ? job.failures || [] : [],
    });
    if (!this.queue.includes(id)) this.queue.push(id);
    this.pump();
  }

  remove(id) {
    const job = this.jobs.get(id);
    if (!job) return;
    job._removed = true;
    job._pauseRequested = true;
    job._runToken = (job._runToken || 0) + 1;
    if (job._extractChild) {
      try {
        job._extractChild.kill();
      } catch {}
    }
    if (job._abort) {
      try {
        job._abort();
      } catch {}
    }
    if (job.extractDir && (job.status === "extracting" || job.pendingExtraction)) {
      fsp.rm(job.extractDir, { recursive: true, force: true }).catch(() => {});
    }
    this.queue = this.queue.filter((queued) => queued !== id);
    this.jobs.delete(id);
    this.emitUpdate(true);
    this.pump();
  }

  orderMirrors(mirrors) {
    const settings = this.getSettings() || {};
    const priority = Array.isArray(settings.hostPriority)
      ? settings.hostPriority
      : DIRECT_HOSTS;
    const score = (mirror) => {
      const label = hostLabel(mirror.host).toLowerCase();
      const byLabel = priority.findIndex((entry) => entry.toLowerCase() === label);
      if (byLabel !== -1) return byLabel;
      const byHost = priority.findIndex((entry) =>
        entry.toLowerCase().includes(mirror.host.split(".")[0])
      );
      return byHost === -1 ? priority.length + 1 : byHost;
    };
    return [...mirrors].sort((a, b) => score(a) - score(b));
  }

  pump() {
    const settings = this.getSettings() || {};
    const limit = normalizeConcurrency(settings.downloadConcurrency);
    while (this.active.size < limit && this.queue.length) {
      const id = this.queue.shift();
      const job = this.jobs.get(id);
      if (!job || job.status !== "pending" || this.active.has(id)) continue;
      this.active.add(id);
      const token = (job._runToken || 0) + 1;
      job._runToken = token;
      job._pauseRequested = false;
      this.process(job, token)
        .catch((error) => {
          if (!this.isRunCurrent(job, token)) return;
          log.error("Job " + job.id + " failed", error);
          this.update(job, {
            status: "failed",
            speed: 0,
            error: error.message || "Download failed",
          });
        })
        .finally(() => {
          this.active.delete(id);
          this.emitUpdate(true);
          this.pump();
        });
    }
  }

  async process(job, token) {
    job._pauseRequested = false;
    if (!this.isRunCurrent(job, token)) return;
    const update = (patch) => this.updateRun(job, token, patch);
    const stale = () => !this.isRunCurrent(job, token);
    const stopPaused = () => {
      if (this.isRunCurrent(job, token)) update({ status: "paused", speed: 0 });
    };

    const pendingArchive = job.archivePath || job.filePath;
    if (
      job.pendingExtraction &&
      !job.descriptor &&
      pendingArchive &&
      isArchivePath(pendingArchive) &&
      fs.existsSync(pendingArchive)
    ) {
      job.filePath = pendingArchive;
      const dir = await this.ensureDir();
      if (stale()) return;
      if (job._pauseRequested) {
        stopPaused();
        return;
      }
      await this.extractIfArchive(job, dir, token);
      if (stale()) return;
      if (job._pauseRequested || job.status === "paused") {
        stopPaused();
        return;
      }
      update({ status: "completed", progress: 100, speed: 0, error: null });
      return;
    }

    if (job.extractionOnly && job.pendingExtraction) {
      update({
        status: "failed",
        speed: 0,
        error: "The archive file is no longer available for extraction.",
      });
      return;
    }

    if (job.descriptor) {
      update({ status: "downloading", error: null, speed: 0 });
      try {
        await this.download(job, job.descriptor, token);
        if (stale()) return;
        if (job._pauseRequested) {
          stopPaused();
          return;
        }
        job.descriptor = null;
        update({ status: "completed", progress: 100, speed: 0, error: null });
        return;
      } catch (error) {
        if (stale()) return;
        if (job._pauseRequested) {
          stopPaused();
          return;
        }
        job.descriptor = null;
        update({ error: error.message });
      }
    }

    update({ status: "resolving", error: null, speed: 0 });

    if (isDirectLink(job.input)) {
      await this.processDirect(job, token);
      return;
    }

    let game;
    try {
      game = await this.resolveGame(job.input);
    } catch (error) {
      if (stale()) return;
      if (job._pauseRequested) {
        stopPaused();
        return;
      }
      if (Array.isArray(error.failures)) {
        for (const failure of error.failures) {
          recordFailure(job, {
            host: failure.host || "",
            label: failure.label,
            stage: "page",
            message: failure.message || error.message,
          });
        }
      }
      recordFailure(job, {
        host: "",
        label: "Ryuugames",
        stage: "page",
        message: error.message || "Could not read the game page",
      });
      throw error;
    }
    if (stale()) return;
    if (job._pauseRequested) {
      stopPaused();
      return;
    }

    if (Array.isArray(game.failures)) {
      for (const failure of game.failures) {
        recordFailure(job, {
          host: failure.host || "",
          label: failure.label,
          stage: "page",
          message: failure.message || "Could not resolve this mirror link",
        });
      }
    }

    const ordered = this.orderMirrors(game.mirrors);
    const requestedHost = cleanFailureHost(job.targetHost);
    const eligible = requestedHost
      ? ordered.filter(
          (mirror) => cleanFailureHost(hostFromUrl(mirror.url) || mirror.host) === requestedHost
        )
      : ordered;

    update({
      title: game.title,
      sizeText: game.size,
      mirrors: eligible.map((mirror) => ({
        label: mirror.label,
        host: mirror.host,
        url: mirror.url,
      })),
    });

    if (!eligible.length) {
      const label = hostLabel(requestedHost) || requestedHost;
      recordFailure(job, {
        host: requestedHost,
        label,
        stage: "resolve",
        message: "This mirror is no longer listed on the game page",
      });
      job.descriptor = null;
      update({
        status: "failed",
        host: null,
        speed: 0,
        error: "The selected mirror is no longer available on the game page.",
      });
      return;
    }

    const errors = [];
    for (const mirror of eligible) {
      if (stale()) return;
      if (job._pauseRequested) {
        stopPaused();
        return;
      }
      const label = hostLabel(mirror.host);
      const mirrorHost = cleanFailureHost(hostFromUrl(mirror.url) || mirror.host);
      let stage = "resolve";
      update({ host: label, status: "resolving", error: null });
      job.tried.push(label);
      try {
        const descriptor = await this.resolveHost(mirror.url);
        if (stale()) return;
        if (job._pauseRequested) {
          stopPaused();
          return;
        }
        stage = "download";
        job.descriptor = descriptor;
        update({ status: "downloading", host: label });
        await this.download(job, descriptor, token);
        if (stale()) return;
        if (job._pauseRequested) {
          stopPaused();
          return;
        }
        job.descriptor = null;
        clearHostFailures(job, mirrorHost);
        update({
          status: "completed",
          progress: 100,
          speed: 0,
          error: null,
          failures: job.failures || [],
        });
        return;
      } catch (error) {
        if (stale()) return;
        if (job._pauseRequested) {
          stopPaused();
          return;
        }
        const message = failureMessage(error.message, "Mirror failed");
        recordFailure(job, {
          host: mirrorHost,
          label,
          stage,
          message,
        });
        errors.push(label + ": " + message);
        update({ error: message, failures: job.failures || [] });
      }
    }

    job.descriptor = null;
    update({
      status: "failed",
      host: null,
      speed: 0,
      error:
        errors.length > 0
          ? "Every mirror failed. " + errors.join(" | ")
          : "No usable mirrors were found.",
    });
  }

  async processDirect(job, token) {
    const update = (patch) => this.updateRun(job, token, patch);
    const stale = () => !this.isRunCurrent(job, token);
    const stopPaused = () => {
      if (this.isRunCurrent(job, token)) update({ status: "paused", speed: 0 });
    };

    update({ status: "resolving", error: null, speed: 0 });
    const directHost = cleanFailureHost(hostFromUrl(job.input));
    const host = hostLabel(directHost) || "Direct link";

    let descriptor;
    try {
      descriptor = await this.resolveHost(job.input);
    } catch (error) {
      if (stale()) return;
      if (job._pauseRequested) {
        stopPaused();
        return;
      }
      const message = failureMessage(error.message, "Could not resolve the link");
      recordFailure(job, {
        host: directHost,
        label: host,
        stage: "resolve",
        message,
      });
      log.warn("Direct link failed: " + job.id, error);
      update({
        status: "failed",
        host,
        speed: 0,
        error: message,
        failures: job.failures || [],
      });
      return;
    }

    if (stale()) return;
    if (job._pauseRequested) {
      stopPaused();
      return;
    }

    const title = descriptor.filename || nameFromUrl(job.input) || host;
    job.descriptor = descriptor;
    update({ title, host, status: "downloading", error: null, speed: 0 });

    try {
      await this.download(job, descriptor, token);
      if (stale()) return;
      if (job._pauseRequested) {
        stopPaused();
        return;
      }
      job.descriptor = null;
      clearHostFailures(job, directHost);
      update({
        status: "completed",
        progress: 100,
        speed: 0,
        error: null,
        failures: job.failures || [],
      });
    } catch (error) {
      if (stale()) return;
      if (job._pauseRequested) {
        stopPaused();
        return;
      }
      const message = failureMessage(error.message, "Download failed");
      recordFailure(job, {
        host: directHost,
        label: host,
        stage: "download",
        message,
      });
      job.descriptor = null;
      log.warn("Direct download failed: " + job.id, error);
      update({
        status: "failed",
        host,
        speed: 0,
        error: message,
        failures: job.failures || [],
      });
    }
  }

  async ensureDir() {
    const settings = this.getSettings() || {};
    const dir = settings.downloadDir;
    if (!dir) throw new Error("No download folder is set");
    await fsp.mkdir(dir, { recursive: true });
    return dir;
  }

  async download(job, descriptor, token) {
    if (!this.isRunCurrent(job, token)) return;
    const dir = await this.ensureDir();
    if (!this.isRunCurrent(job, token) || job._pauseRequested) return;
    const baseName = sanitizeName(descriptor.filename || job.title || "download");
    const partPath = path.join(dir, baseName + ".part");
    job.filePath = path.join(dir, baseName);

    if (descriptor.type === "mega") {
      await this.downloadMega(job, descriptor, dir, partPath, token);
    } else {
      await this.downloadHttp(job, descriptor, dir, partPath, token);
    }

    if (!this.isRunCurrent(job, token) || job._pauseRequested) return;
    const settings = this.getSettings() || {};
    if (settings.autoExtract !== false) {
      await this.extractIfArchive(job, dir, token);
    }
  }

  async extractIfArchive(job, dir, token) {
    const archivePath = job.archivePath || job.filePath;
    if (!archivePath || !isArchivePath(archivePath)) return;

    try {
      const stat = await fsp.stat(archivePath);
      if (!stat.isFile()) return;
    } catch {
      return;
    }
    if (!this.isRunCurrent(job, token) || job._pauseRequested) return;
    job.archivePath = archivePath;

    const baseName =
      sanitizeName(
        job.title || path.basename(archivePath, path.extname(archivePath))
      ) || "game";
    const targetDir = uniqueDir(dir, baseName);

    job.pendingExtraction = true;
    job.extractDir = targetDir;
    job.extractProgress = 0;
    job.extractWarning = null;
    this.updateRun(job, token, {
      status: "extracting",
      speed: 0,
      error: null,
      archivePath,
      extractDir: targetDir,
      extractProgress: 0,
      extractWarning: null,
      pendingExtraction: true,
    });

    try {
      await extractArchive({
        archivePath,
        targetDir,
        onProgress: (percent) => {
          if (!this.isRunCurrent(job, token) || job._pauseRequested) return;
          const value = Math.min(100, Math.max(0, Number(percent) || 0));
          job.extractProgress = value;
          this.updateRun(job, token, { extractProgress: value });
        },
        onChild: (child) => {
          job._extractChild = child;
          if (job._removed || job._pauseRequested || !this.isRunCurrent(job, token)) {
            try {
              child.kill();
            } catch {}
          }
        },
      });
      job._extractChild = null;

      if (
        job._removed ||
        job._pauseRequested ||
        job.status === "paused" ||
        !this.isRunCurrent(job, token)
      ) {
        await fsp.rm(targetDir, { recursive: true, force: true }).catch(() => {});
        if (job._removed) return;
        job.pendingExtraction = true;
        job.extractDir = null;
        job.extractProgress = null;
        job.extractWarning = null;
        if (job.status === "paused" && this.jobs.get(job.id) === job) {
          this.update(job, {
            status: "paused",
            speed: 0,
            error: null,
            extractDir: null,
            extractProgress: null,
            extractWarning: null,
            pendingExtraction: true,
          });
        }
        return;
      }

      const settings = this.getSettings() || {};
      if (settings.keepArchives !== true) {
        try {
          await fsp.unlink(archivePath);
        } catch (error) {
          log.warn("Could not remove archive after extraction for " + job.id, error);
        }
      }
      job.pendingExtraction = false;
      job.extractWarning = null;
      job.extractProgress = null;
      job.filePath = targetDir;
      job.filename = path.basename(targetDir);
      this.updateRun(job, token, {
        filePath: targetDir,
        filename: job.filename,
        extractDir: targetDir,
        extractProgress: null,
        extractWarning: null,
        pendingExtraction: false,
      });
    } catch (error) {
      job._extractChild = null;
      await fsp.rm(targetDir, { recursive: true, force: true }).catch(() => {});
      if (job._removed) return;
      if (
        job._pauseRequested ||
        job.status === "paused" ||
        !this.isRunCurrent(job, token)
      ) {
        job.pendingExtraction = true;
        job.extractDir = null;
        job.extractProgress = null;
        job.extractWarning = null;
        if (job.status === "paused" && this.jobs.get(job.id) === job) {
          this.update(job, {
            status: "paused",
            speed: 0,
            error: null,
            extractDir: null,
            extractProgress: null,
            extractWarning: null,
            pendingExtraction: true,
          });
        }
        return;
      }
      job.pendingExtraction = false;
      job.extractDir = null;
      job.extractProgress = null;
      const message = "Could not extract the archive: " + error.message;
      job.extractWarning = message;
      log.warn("Extraction failed for " + job.id + ": " + error.message);
      this.updateRun(job, token, {
        extractDir: null,
        extractProgress: null,
        extractWarning: message,
        pendingExtraction: false,
      });
    }
  }

  async downloadHttp(job, descriptor, dir, partPath, token) {
    const update = (patch) => this.updateRun(job, token, patch);
    const stale = () => !this.isRunCurrent(job, token);
    let startOffset = 0;
    try {
      const stat = await fsp.stat(partPath);
      startOffset = stat.size;
    } catch {
      startOffset = 0;
    }

    const controller = new AbortController();
    job._abort = () => controller.abort();

    let redirects = 0;
    const follow = (target) =>
      new Promise((resolve, reject) => {
        const lib = target.startsWith("https:") ? https : http;
        const headers = {
          "User-Agent": USER_AGENT,
          Accept: "*/*",
          "Accept-Language": "en-US,en;q=0.9",
        };
        if (descriptor.referer) headers.Referer = descriptor.referer;
        if (startOffset > 0) headers.Range = "bytes=" + startOffset + "-";

        const proxyUrl = this.downloadProxyUrl();
        const agents = proxyUrl ? getProxyAgents(proxyUrl) : null;
        const agent = agents
          ? target.startsWith("https:")
            ? agents.https
            : agents.http
          : undefined;

        const request = lib.get(target, { headers, agent }, (response) => {
          const status = response.statusCode || 0;
          if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
            response.resume();
            if (redirects >= 8) {
              reject(new Error("Too many redirects"));
              return;
            }
            redirects += 1;
            const next = new URL(response.headers.location, target).toString();
            resolve(follow(next));
            return;
          }
          resolve({ response, request });
        });
        request.on("error", reject);
        controller.signal.addEventListener("abort", () => {
          request.destroy(new Error("Paused"));
        });
      });

    const { response } = await follow(descriptor.url);
    if (stale() || job._pauseRequested) {
      response.resume();
      throw new Error("Paused");
    }
    const status = response.statusCode || 0;

    if (status === 416) {
      response.resume();
      await this.finishJob(job, descriptor, dir, partPath, null, token);
      return;
    }
    if (status >= 400) {
      response.resume();
      throw new Error("Server returned HTTP " + status);
    }

    const contentType = String(response.headers["content-type"] || "");
    if (contentType.startsWith("text/html")) {
      response.resume();
      throw new Error("Host returned a web page instead of a file");
    }

    const isPartial = status === 206;
    if (startOffset > 0 && !isPartial) startOffset = 0;

    const lengthHeader = Number(response.headers["content-length"] || 0);
    const total = lengthHeader > 0 ? lengthHeader + startOffset : null;
    const dispositionName = nameFromContentDisposition(response.headers["content-disposition"]);
    const urlName = nameFromUrl(descriptor.url);
    let finalName = dispositionName || descriptor.filename || urlName;
    if (!finalName) {
      const type = String(response.headers["content-type"] || "").split(";")[0].trim();
      finalName = sanitizeName(job.title || "download") + (CONTENT_TYPES[type] || "");
    }
    finalName = sanitizeName(finalName);
    job.filename = finalName;

    update({ total, received: startOffset, progress: total ? Math.floor((startOffset / total) * 100) : 0 });

    const writer = fs.createWriteStream(partPath, {
      flags: startOffset > 0 ? "a" : "w",
    });

    let received = startOffset;
    let lastTick = Date.now();
    let lastBytes = received;

    await new Promise((resolve, reject) => {
      const tick = () => {
        const now = Date.now();
        if (now - lastTick >= 400) {
          job.speed = Math.round(((received - lastBytes) * 1000) / (now - lastTick));
          lastBytes = received;
          lastTick = now;
          update({
            received,
            total,
            progress: total ? Math.min(99, Math.floor((received / total) * 100)) : 0,
          });
        }
      };

      response.on("data", (chunk) => {
        received += chunk.length;
        tick();
      });
      response.on("end", () => {
        writer.end(() => resolve());
      });
      response.on("aborted", () => {
        writer.destroy();
        reject(new Error("Download aborted"));
      });
      response.on("error", (error) => {
        writer.destroy();
        reject(error);
      });
      writer.on("error", reject);
      response.pipe(writer);
    });

    if (stale()) throw new Error("Paused");
    job.received = received;
    if (controller.signal.aborted || job._pauseRequested) {
      update({ received, progress: total ? Math.floor((received / total) * 100) : 0 });
      throw new Error("Paused");
    }

    await this.finishJob(job, descriptor, dir, partPath, finalName, token);
  }

  async downloadMega(job, descriptor, dir, partPath, token) {
    const update = (patch) => this.updateRun(job, token, patch);
    const stale = () => !this.isRunCurrent(job, token);
    const proxyUrl = this.downloadProxyUrl();
    let file;
    if (proxyUrl) {
      const agents = getProxyAgents(proxyUrl);
      const api = new API(false, {
        httpAgent: agents.http,
        httpsAgent: agents.https,
        fetch: createProxyFetch(proxyUrl),
      });
      file = File.fromURL(descriptor.url, { api });
    } else {
      file = File.fromURL(descriptor.url);
    }
    await file.loadAttributes();
    if (stale() || job._pauseRequested) throw new Error("Paused");

    let startOffset = 0;
    try {
      const stat = await fsp.stat(partPath);
      startOffset = stat.size;
    } catch {
      startOffset = 0;
    }

    const total = typeof file.size === "number" ? file.size : null;
    const finalName = sanitizeName(file.name || job.title || "download.rar");
    job.filename = finalName;
    job.filePath = path.join(dir, finalName);

    if (total && startOffset >= total) {
      await this.finishJob(job, descriptor, dir, partPath, finalName, token);
      return;
    }

    update({
      total,
      received: startOffset,
      progress: total ? Math.floor((startOffset / total) * 100) : 0,
    });

    const stream = file.download({ start: startOffset });
    let received = startOffset;
    let lastTick = Date.now();
    let lastBytes = received;
    let aborted = false;

    job._abort = () => {
      aborted = true;
      stream.destroy(new Error("Paused"));
    };

    const writer = fs.createWriteStream(partPath, {
      flags: startOffset > 0 ? "a" : "w",
    });

    await new Promise((resolve, reject) => {
      stream.on("data", (chunk) => {
        received += chunk.length;
        const now = Date.now();
        if (now - lastTick >= 400) {
          job.speed = Math.round(((received - lastBytes) * 1000) / (now - lastTick));
          lastBytes = received;
          lastTick = now;
          update({
            received,
            total,
            progress: total ? Math.min(99, Math.floor((received / total) * 100)) : 0,
          });
        }
      });
      stream.on("end", () => writer.end(() => resolve()));
      stream.on("error", (error) => {
        writer.destroy();
        reject(error);
      });
      writer.on("error", reject);
      stream.pipe(writer);
    });

    if (stale()) throw new Error("Paused");
    job.received = received;
    if (aborted || job._pauseRequested) {
      update({ received, progress: total ? Math.floor((received / total) * 100) : 0 });
      throw new Error("Paused");
    }

    await this.finishJob(job, descriptor, dir, partPath, finalName, token);
  }

  async finishJob(job, descriptor, dir, partPath, finalName, token) {
    if (!this.isRunCurrent(job, token) || job._pauseRequested) {
      throw new Error("Paused");
    }
    const target = uniquePath(dir, finalName || path.basename(partPath).replace(/\.part$/, ""));
    try {
      await fsp.rename(partPath, target);
    } catch (error) {
      throw new Error("Could not finalize the file: " + error.message);
    }
    if (!this.isRunCurrent(job, token) || job._pauseRequested) {
      throw new Error("Paused");
    }
    job.filePath = target;
    job.archivePath = target;
    job.filename = path.basename(target);
    this.updateRun(job, token, {
      filePath: job.filePath,
      archivePath: target,
      filename: job.filename,
      progress: 100,
      speed: 0,
    });
  }
}

module.exports = { Downloader, DIRECT_HOSTS, isSupportedLink, isDirectLink, linkKey };
