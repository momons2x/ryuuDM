const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");
const https = require("node:https");
const { EventEmitter } = require("node:events");
const { File, API } = require("megajs");

const { resolveGame } = require("./ryuugames");
const { resolveHost, hostLabel, isSupportedHost } = require("./hosts");
const { createEngine } = require("./sources/engine");
const {
  PRIMARY_SOURCE,
  enabledSourceIds,
  isValidSourceId,
  sourceArchivePassword,
  sourceMeta,
} = require("./sources/registry");
const {
  cancelKimochiVerification,
  openKimochiVerification,
} = require("./verify-window");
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

const FAILURE_STAGES = new Set(["page", "resolve", "verify", "download"]);
const MAX_JOB_FAILURES = 20;
const TRANSIENT_ATTEMPTS = 3;
const TRANSIENT_DELAY_MS = 500;
const DISK_SPACE_MARGIN = 64 * 1024 * 1024;
const TRANSIENT_HTTP_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);
const TRANSIENT_ERROR_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "EPIPE",
  "ECONNABORTED",
  "UND_ERR_SOCKET",
  "UND_ERR_CONNECT_TIMEOUT",
  "ERR_STREAM_PREMATURE_CLOSE",
]);
const VERIFY_STOP_CODES = new Set([
  "VERIFY_CANCELLED",
  "VERIFY_BUSY",
  "VERIFY_UNAVAILABLE",
  "VERIFY_INVALID_URL",
]);

function cleanFailureHost(value) {
  return String(value || "").replace(/^www\./i, "").toLowerCase().trim().slice(0, 120);
}

function cleanMetaText(value, limit = 80) {
  return String(value == null ? "" : value).replace(/\s+/g, " ").trim().slice(0, limit);
}

function isTransientError(error) {
  if (!error) return false;
  if (error.code && VERIFY_STOP_CODES.has(error.code)) return false;
  if (error.code && TRANSIENT_ERROR_CODES.has(String(error.code))) return true;
  const message = String(error.message || error);
  if (/paused|cancel|abort/i.test(message)) return false;
  const match = message.match(/\bHTTP\s+(\d{3})\b/i);
  if (match && TRANSIENT_HTTP_STATUSES.has(Number(match[1]))) return true;
  return /socket hang up|ECONNRESET|ETIMEDOUT|EAI_AGAIN/i.test(message);
}

function titleFromInput(input) {
  try {
    const parts = new URL(String(input || "")).pathname.split("/").filter(Boolean);
    const slug = decodeURIComponent(parts[parts.length - 1] || "");
    return slug.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  } catch {
    return "";
  }
}

function hasEnoughDiskSpace(freeBytes, requiredBytes) {
  if (!Number.isFinite(freeBytes) || freeBytes < 0) return true;
  const required = Number.isFinite(requiredBytes) && requiredBytes > 0 ? requiredBytes : 0;
  return freeBytes >= required + DISK_SPACE_MARGIN;
}

async function readFreeDiskBytes(dir) {
  if (typeof fsp.statfs !== "function") return null;
  try {
    const stats = await fsp.statfs(dir);
    const free = Number(stats.bavail) * Number(stats.bsize);
    return Number.isFinite(free) ? free : null;
  } catch {
    return null;
  }
}

async function removeFileQuietly(filePath) {
  if (!filePath) return;
  try {
    await fsp.unlink(filePath);
  } catch {}
}

function verificationErrorFrom(error, fallback = "Mirror verification failed") {
  const message = (error && error.message) || fallback;
  return message;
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
  const sourceId = cleanMetaText(entry.sourceId, 40);
  const meta = sourceMeta(sourceId);
  const sourceLabel = cleanMetaText(entry.sourceLabel, 80) || (meta ? meta.label : "");
  const group = cleanMetaText(entry.group, 120);
  const section = cleanMetaText(entry.section, 120);
  return { host, label, stage, message, sourceId, sourceLabel, group, section, at };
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
        item.label === entry.label &&
        (item.sourceId || "") === (entry.sourceId || "") &&
        (item.group || "") === (entry.group || "") &&
        (item.section || "") === (entry.section || "")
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

function preferredSourceFields(options) {
  const safe = options && typeof options === "object" ? options : {};
  const preferredSourceId =
    isValidSourceId(safe.preferredSourceId) && safe.preferredSourceId !== PRIMARY_SOURCE.id
      ? safe.preferredSourceId
      : null;
  const preferredSourceUrl =
    preferredSourceId && typeof safe.preferredSourceUrl === "string"
      ? safe.preferredSourceUrl.trim() || null
      : preferredSourceId && typeof safe.sourceUrl === "string"
        ? safe.sourceUrl.trim() || null
        : null;
  const preferredSourceTitle =
    preferredSourceId && typeof safe.preferredSourceTitle === "string"
      ? safe.preferredSourceTitle.trim().slice(0, 300) || null
      : preferredSourceId && typeof safe.title === "string"
        ? safe.title.trim().slice(0, 300) || null
        : null;
  return { preferredSourceId, preferredSourceUrl, preferredSourceTitle };
}

class Downloader extends EventEmitter {
  constructor({
    getSettings,
    resolveGame: resolveGameForDownload = resolveGame,
    resolveHost: resolveHostForDownload = resolveHost,
    engine = null,
    verifyKimochi = openKimochiVerification,
    extractArchive: extractArchiveForJob = extractArchive,
    getParentWindow = null,
    retryDelay = null,
  }) {
    super();
    this.getSettings = getSettings;
    this.resolveGame = resolveGameForDownload;
    this.resolveHost = resolveHostForDownload;
    this.engine = engine || createEngine();
    this.verifyKimochi = verifyKimochi;
    this.extractArchive = extractArchiveForJob;
    this.getParentWindow = typeof getParentWindow === "function" ? getParentWindow : null;
    this.retryDelay =
      typeof retryDelay === "function"
        ? retryDelay
        : (ms) => new Promise((resolve) => setTimeout(resolve, ms));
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

  add(input, options = {}) {
    const existing = this.findDuplicate(input);
    if (existing) return { job: existing, duplicate: true };
    return { job: this.createJob(input, options), duplicate: false };
  }

  addFromSource(input, options = {}) {
    const existing = this.findDuplicate(input);
    if (!existing) return this.add(input, options);
    const { preferredSourceId } = preferredSourceFields(options);
    const canReuse =
      preferredSourceId &&
      ["failed", "unsupported", "paused"].includes(existing.status) &&
      !existing.pendingExtraction &&
      !existing.extractWarning;
    if (!canReuse) return { job: existing, duplicate: true, applied: false };
    Object.assign(existing, preferredSourceFields(options), {
      sourceId: null,
      sourceLabel: null,
      sourceUrl: null,
      archivePassword: null,
      descriptor: null,
      targetHost: null,
      tried: [],
    });
    this.retry(existing.id);
    return { job: existing, duplicate: true, applied: true };
  }

  createJob(input, options = {}) {
    const id = "job_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
    const { preferredSourceId, preferredSourceUrl, preferredSourceTitle } =
      preferredSourceFields(options);
    const job = {
      id,
      input,
      title: preferredSourceTitle,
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
      sourceId: null,
      sourceLabel: null,
      sourceUrl: null,
      preferredSourceId,
      preferredSourceUrl,
      preferredSourceTitle,
      archivePassword: null,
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
    const sourceId = isValidSourceId(entry && entry.sourceId) ? entry.sourceId : PRIMARY_SOURCE.id;
    const source = sourceMeta(sourceId) || PRIMARY_SOURCE;
    const sourceUrl =
      entry && typeof entry.sourceUrl === "string" && entry.sourceUrl.trim()
        ? entry.sourceUrl.trim()
        : input;
    const archivePassword =
      entry && typeof entry.archivePassword === "string"
        ? entry.archivePassword
        : sourceArchivePassword(sourceId);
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
      sourceId,
      sourceLabel: String((entry && entry.sourceLabel) || "").trim().slice(0, 80) || source.label,
      sourceUrl,
      preferredSourceId: null,
      preferredSourceUrl: null,
      preferredSourceTitle: null,
      archivePassword,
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
      const interrupted = [
        "downloading",
        "resolving",
        "verifying",
        "extracting",
        "ready",
      ].includes(saved.status);
      if (saved.pendingExtraction && saved.extractDir) {
        try {
          fs.rmSync(saved.extractDir, { recursive: true, force: true });
        } catch {}
      }
      const sourceId = isValidSourceId(saved.sourceId) ? saved.sourceId : null;
      const preferredSourceId =
        isValidSourceId(saved.preferredSourceId) &&
        saved.preferredSourceId !== PRIMARY_SOURCE.id
          ? saved.preferredSourceId
          : null;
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
        sourceId,
        sourceLabel: sourceId
          ? cleanMetaText(saved.sourceLabel, 80) || sourceMeta(sourceId).label
          : cleanMetaText(saved.sourceLabel, 80) || null,
        sourceUrl:
          typeof saved.sourceUrl === "string" && saved.sourceUrl.trim()
            ? saved.sourceUrl.trim()
            : null,
        preferredSourceId,
        preferredSourceUrl:
          preferredSourceId &&
          typeof saved.preferredSourceUrl === "string" &&
          saved.preferredSourceUrl.trim()
            ? saved.preferredSourceUrl.trim()
            : null,
        preferredSourceTitle:
          preferredSourceId &&
          typeof saved.preferredSourceTitle === "string" &&
          saved.preferredSourceTitle.trim()
            ? saved.preferredSourceTitle.trim().slice(0, 300)
            : null,
        archivePassword:
          typeof saved.archivePassword === "string" ? saved.archivePassword : null,
        _partPath: null,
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
        sourceId: job.sourceId || null,
        sourceLabel: job.sourceLabel || null,
        sourceUrl: job.sourceUrl || null,
        preferredSourceId: job.preferredSourceId || null,
        preferredSourceUrl: job.preferredSourceUrl || null,
        preferredSourceTitle: job.preferredSourceTitle || null,
        archivePassword:
          typeof job.archivePassword === "string" ? job.archivePassword : null,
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
    if (!["downloading", "resolving", "verifying", "extracting"].includes(job.status)) return false;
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
    if (job.status === "verifying") cancelKimochiVerification();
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

    const retryParts = new Set([
      job._partPath,
      job.filePath ? job.filePath + ".part" : null,
    ]);
    for (const part of retryParts) {
      if (!part || !fs.existsSync(part)) continue;
      try {
        fs.unlinkSync(part);
      } catch {}
    }
    job._partPath = null;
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
    if (job.status === "verifying") cancelKimochiVerification();
    if (job.extractDir && (job.status === "extracting" || job.pendingExtraction)) {
      fsp.rm(job.extractDir, { recursive: true, force: true }).catch(() => {});
    }
    if (job._partPath && job.status !== "completed") {
      removeFileQuietly(job._partPath).catch(() => {});
    }
    this.queue = this.queue.filter((queued) => queued !== id);
    this.jobs.delete(id);
    this.emitUpdate(true);
    this.pump();
  }

  sortMirrorsByPriority(mirrors) {
    const settings = this.getSettings() || {};
    const priority = Array.isArray(settings.hostPriority)
      ? settings.hostPriority
      : DIRECT_HOSTS;
    const score = (mirror) => {
      const host = cleanFailureHost(hostFromUrl(mirror.url) || mirror.host);
      const label = (hostLabel(host) || mirror.label || "").toLowerCase();
      const byLabel = priority.findIndex((entry) => entry.toLowerCase() === label);
      if (byLabel !== -1) return byLabel;
      const byHost = priority.findIndex((entry) =>
        entry.toLowerCase().includes(host.split(".")[0])
      );
      return byHost === -1 ? priority.length + 1 : byHost;
    };
    return [...(Array.isArray(mirrors) ? mirrors : [])]
      .filter(Boolean)
      .sort((a, b) => score(a) - score(b));
  }

  orderMirrors(mirrors) {
    return this.sortMirrorsByPriority(mirrors);
  }

  orderMirrorGroups(candidate) {
    const sourceId = candidate.sourceId || "";
    const sourceLabel = candidate.sourceLabel || "";
    const mirrors = (Array.isArray(candidate.mirrors) ? candidate.mirrors : []).filter(
      (mirror) => mirror && mirror.url
    );
    const decorate = (mirror, group) => ({
      ...mirror,
      group: mirror.group || group.name || "",
      section: mirror.section || group.section || "",
      sourceId,
      sourceLabel,
      requiresVerification: Boolean(mirror.requiresVerification),
    });
    const rawGroups = [];
    const seenUrls = new Set();

    if (Array.isArray(candidate.groups) && candidate.groups.length) {
      for (const group of candidate.groups) {
        if (!group || typeof group !== "object") continue;
        const items = (Array.isArray(group.mirrors) ? group.mirrors : []).filter(
          (mirror) => {
            if (!mirror || !mirror.url || seenUrls.has(mirror.url)) return false;
            seenUrls.add(mirror.url);
            return true;
          }
        );
        if (items.length) {
          rawGroups.push({
            name: cleanMetaText(group.name, 120) || "Mirrors",
            section: cleanMetaText(group.section, 120),
            mirrors: items,
          });
        }
      }
      const leftovers = mirrors.filter((mirror) => !seenUrls.has(mirror.url));
      if (leftovers.length) {
        rawGroups.push({ name: "Mirrors", section: "", mirrors: leftovers });
      }
    } else if (mirrors.some((mirror) => mirror.group || mirror.section)) {
      const byKey = new Map();
      for (const mirror of mirrors) {
        const name = cleanMetaText(mirror.group, 120) || "Mirrors";
        const section = cleanMetaText(mirror.section, 120);
        const key = section + "|" + name;
        if (!byKey.has(key)) {
          byKey.set(key, { name, section, mirrors: [] });
          rawGroups.push(byKey.get(key));
        }
        byKey.get(key).mirrors.push(mirror);
      }
    } else if (mirrors.length) {
      rawGroups.push({ name: sourceLabel || "Mirrors", section: "", mirrors });
    }

    return rawGroups.map((group) => ({
      name: group.name,
      section: group.section,
      mirrors: this.sortMirrorsByPriority(
        group.mirrors.map((mirror) => decorate(mirror, group))
      ),
    }));
  }

  buildSourceChain(job) {
    if (cleanFailureHost(job.targetHost)) {
      return [{ sourceId: PRIMARY_SOURCE.id, mode: "ryuugames" }];
    }
    const settings = this.getSettings() || {};
    const enabled = enabledSourceIds(settings);
    const preferred =
      isValidSourceId(job.preferredSourceId) &&
      job.preferredSourceId !== PRIMARY_SOURCE.id
        ? job.preferredSourceId
        : null;
    const chain = [];
    if (preferred) {
      chain.push({
        sourceId: preferred,
        mode: "manual",
        pageUrl: job.preferredSourceUrl || null,
        title: job.preferredSourceTitle || null,
      });
    }
    chain.push({ sourceId: PRIMARY_SOURCE.id, mode: "ryuugames" });
    for (const id of enabled) {
      if (id === preferred) continue;
      chain.push({ sourceId: id, mode: "auto" });
    }
    return chain;
  }

  async withTransientRetry(task, job, token) {
    let attempt = 1;
    while (true) {
      try {
        return await task();
      } catch (error) {
        if (
          !this.isRunCurrent(job, token) ||
          job._pauseRequested ||
          !isTransientError(error) ||
          attempt >= TRANSIENT_ATTEMPTS
        ) {
          throw error;
        }
        await this.retryDelay(TRANSIENT_DELAY_MS * attempt);
        if (!this.isRunCurrent(job, token) || job._pauseRequested) throw error;
        attempt += 1;
      }
    }
  }

  async freeDiskBytes(dir) {
    return readFreeDiskBytes(dir);
  }

  async ensureDiskSpace(dir, requiredBytes) {
    const free = await this.freeDiskBytes(dir);
    if (!hasEnoughDiskSpace(free, requiredBytes)) {
      throw new Error("Not enough free disk space to finish this download");
    }
  }

  async resolveFallbackSource(job, step, queryTitle) {
    const meta = sourceMeta(step.sourceId);
    if (!meta || meta.id === PRIMARY_SOURCE.id) {
      throw new Error("Unknown download source");
    }
    if (step.mode === "manual" && step.pageUrl) {
      const resolved = await this.engine.resolveCandidate(step.sourceId, {
        sourceId: step.sourceId,
        pageUrl: step.pageUrl,
        title: step.title || "",
      });
      if (!resolved || !Array.isArray(resolved.mirrors) || !resolved.mirrors.length) {
        throw new Error(meta.label + " has no downloadable mirrors for this game");
      }
      return resolved;
    }
    const query = String(
      queryTitle || job.title || step.title || titleFromInput(job.input) || ""
    ).trim();
    if (query.length < 2) {
      throw new Error("No game title is available to search " + meta.label);
    }
    const found = await this.engine.findAutomatic(query, {
      sourceIds: [step.sourceId],
      limit: 10,
    });
    if (found && found.match) return found.match;
    const attempts = Array.isArray(found && found.attempts) ? found.attempts : [];
    const attempt = attempts.length ? attempts[attempts.length - 1] : null;
    if (attempt && attempt.status === "error") {
      throw new Error(attempt.message || meta.label + " search failed");
    }
    if (attempt && attempt.status === "ambiguous") {
      throw new Error(meta.label + " has more than one close title match");
    }
    if (attempt && attempt.status === "title-mismatch") {
      throw new Error(meta.label + " matched a page with a different title");
    }
    if (attempt && attempt.status === "no-links") {
      throw new Error(meta.label + " page has no downloadable mirrors");
    }
    throw new Error(meta.label + " did not find a matching game");
  }

  async tryMirrors(job, candidate, token, update, stale, stopPaused) {
    const sourceId = candidate.sourceId || "";
    const sourceLabel = candidate.sourceLabel || "";
    const sourceUrl = candidate.sourceUrl || null;
    const archivePassword =
      typeof candidate.archivePassword === "string"
        ? candidate.archivePassword
        : sourceArchivePassword(sourceId);
    const groups = this.orderMirrorGroups(candidate);
    const requestedHost = cleanFailureHost(job.targetHost);
    const entries = [];
    for (const group of groups) {
      for (const mirror of group.mirrors) {
        entries.push({ mirror, group });
      }
    }
    const eligible = requestedHost
      ? entries.filter(
          ({ mirror }) =>
            cleanFailureHost(hostFromUrl(mirror.url) || mirror.host) === requestedHost
        )
      : entries;

    update({
      title: candidate.title || job.title || null,
      sizeText: candidate.sizeText !== undefined ? candidate.sizeText : job.sizeText,
      sourceId: sourceId || job.sourceId || null,
      sourceLabel: sourceLabel || job.sourceLabel || null,
      sourceUrl: sourceUrl || job.sourceUrl || null,
      archivePassword,
      mirrors: eligible.map(({ mirror, group }) => ({
        label: mirror.label || hostLabel(mirror.host) || "Download",
        host: cleanFailureHost(mirror.host || hostFromUrl(mirror.url)),
        url: mirror.url,
        group: group.name,
        section: group.section,
        sourceId,
        sourceLabel,
        requiresVerification: Boolean(mirror.requiresVerification),
      })),
    });

    if (!eligible.length) {
      const label = hostLabel(requestedHost) || requestedHost;
      recordFailure(job, {
        host: requestedHost,
        label,
        stage: "resolve",
        message: "This mirror is no longer listed on the game page",
        sourceId,
        sourceLabel,
      });
      job.descriptor = null;
      update({
        status: "failed",
        host: null,
        speed: 0,
        error: "The selected mirror is no longer available on the game page.",
      });
      return { status: "terminal", errors: [] };
    }

    const errors = [];
    for (const { mirror, group } of eligible) {
      if (stale()) return { status: "stale", errors };
      if (job._pauseRequested) {
        stopPaused();
        return { status: "stopped", errors };
      }
      const label = hostLabel(mirror.host) || mirror.label || "Mirror";
      let targetUrl = mirror.url;
      let targetHost = cleanFailureHost(hostFromUrl(mirror.url) || mirror.host);
      let stage = mirror.requiresVerification ? "verify" : "resolve";
      update({ host: label, status: "resolving", error: null });
      job.tried.push(label);
      try {
        if (mirror.requiresVerification) {
          update({ host: label, status: "verifying", error: null });
          let verified;
          try {
            verified = await this.verifyKimochi({
              url: targetUrl,
              parentWindow: this.getParentWindow ? this.getParentWindow() : null,
            });
          } catch (error) {
            stage = "verify";
            throw error;
          }
          if (stale()) return { status: "stale", errors };
          if (job._pauseRequested) {
            stopPaused();
            return { status: "stopped", errors };
          }
          if (!verified || typeof verified.url !== "string" || !verified.url) {
            const error = new Error(
              "Kimochi verification did not return a supported download link"
            );
            error.code = "VERIFY_UNSUPPORTED";
            stage = "verify";
            throw error;
          }
          targetUrl = verified.url;
          targetHost = cleanFailureHost(verified.host || hostFromUrl(verified.url));
          stage = "resolve";
        }

        const descriptor = await this.withTransientRetry(
          () => this.resolveHost(targetUrl),
          job,
          token
        );
        if (stale()) return { status: "stale", errors };
        if (job._pauseRequested) {
          stopPaused();
          return { status: "stopped", errors };
        }
        stage = "download";
        job.descriptor = descriptor;
        update({
          status: "downloading",
          host: hostLabel(targetHost) || label,
          error: null,
        });
        await this.download(job, descriptor, token);
        if (stale()) return { status: "stale", errors };
        if (job._pauseRequested) {
          stopPaused();
          return { status: "stopped", errors };
        }
        job.descriptor = null;
        clearHostFailures(job, targetHost);
        const mirrorHost = cleanFailureHost(mirror.host || hostFromUrl(mirror.url));
        if (mirrorHost && mirrorHost !== targetHost) clearHostFailures(job, mirrorHost);
        update({
          status: "completed",
          progress: 100,
          speed: 0,
          error: null,
          failures: job.failures || [],
        });
        return { status: "done", errors };
      } catch (error) {
        if (stale()) return { status: "stale", errors };
        if (job._pauseRequested) {
          stopPaused();
          return { status: "stopped", errors };
        }
        if (stage === "verify") {
          const failureHost =
            cleanFailureHost(hostFromUrl(mirror.url)) || "kimochi.info";
          const failureLabel = hostLabel(mirror.host) || mirror.label || label;
          const message = failureMessage(
            verificationErrorFrom(error, "Kimochi verification failed"),
            "Kimochi verification failed"
          );
          recordFailure(job, {
            host: failureHost,
            label: failureLabel,
            stage: "verify",
            message,
            sourceId,
            sourceLabel,
            group: group.name,
            section: group.section,
          });
          errors.push(failureLabel + ": " + message);
          update({ error: message, failures: job.failures || [] });
          if (error && VERIFY_STOP_CODES.has(error.code)) {
            job.descriptor = null;
            return { status: "source-stopped", errors };
          }
          continue;
        }
        const message = failureMessage(error.message, "Mirror failed");
        recordFailure(job, {
          host: targetHost,
          label,
          stage,
          message,
          sourceId,
          sourceLabel,
          group: group.name,
          section: group.section,
        });
        errors.push(label + ": " + message);
        job.descriptor = null;
        update({ error: message, failures: job.failures || [] });
      }
    }
    return { status: "exhausted", errors };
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

    const chain = this.buildSourceChain(job);
    const allErrors = [];
    let queryTitle =
      job.title || job.preferredSourceTitle || titleFromInput(job.input) || "";
    const finalizeFailure = () => {
      job.descriptor = null;
      update({
        status: "failed",
        host: null,
        speed: 0,
        error:
          allErrors.length > 0
            ? "Every mirror failed. " + allErrors.join(" | ")
            : "No usable mirrors were found.",
      });
    };

    for (let index = 0; index < chain.length; index += 1) {
      if (stale()) return;
      if (job._pauseRequested) {
        stopPaused();
        return;
      }
      const step = chain[index];

      if (step.sourceId === PRIMARY_SOURCE.id) {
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
                sourceId: PRIMARY_SOURCE.id,
                sourceLabel: PRIMARY_SOURCE.label,
                group: failure.group || "",
                section: failure.section || "",
              });
            }
          }
          recordFailure(job, {
            host: "",
            label: PRIMARY_SOURCE.label,
            stage: "page",
            message: error.message || "Could not read the game page",
            sourceId: PRIMARY_SOURCE.id,
            sourceLabel: PRIMARY_SOURCE.label,
          });
          if (index === chain.length - 1 && allErrors.length === 0) throw error;
          const message = failureMessage(error.message, "Could not read the game page");
          allErrors.push(PRIMARY_SOURCE.label + ": " + message);
          if (error.title) queryTitle = error.title;
          continue;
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
              sourceId: PRIMARY_SOURCE.id,
              sourceLabel: PRIMARY_SOURCE.label,
              group: failure.group || "",
              section: failure.section || "",
            });
          }
        }
        if (game.title) queryTitle = game.title;

        const result = await this.tryMirrors(
          job,
          {
            sourceId: PRIMARY_SOURCE.id,
            sourceLabel: PRIMARY_SOURCE.label,
            sourceUrl: game.pageUrl || job.input,
            archivePassword: PRIMARY_SOURCE.archivePassword,
            title: game.title,
            sizeText: game.size,
            groups: game.groups,
            mirrors: game.mirrors,
          },
          token,
          update,
          stale,
          stopPaused
        );
        if (["done", "terminal", "stale", "stopped"].includes(result.status)) return;
        if (result.errors && result.errors.length) allErrors.push(...result.errors);
        if (index === chain.length - 1) {
          finalizeFailure();
          return;
        }
        continue;
      }

      const meta = sourceMeta(step.sourceId) || {
        id: step.sourceId,
        label: step.sourceId,
      };
      update({ status: "resolving", error: null, speed: 0 });
      let resolved;
      try {
        resolved = await this.resolveFallbackSource(job, step, queryTitle);
      } catch (error) {
        if (stale()) return;
        if (job._pauseRequested) {
          stopPaused();
          return;
        }
        const message = failureMessage(
          error.message,
          meta.label + " fallback failed"
        );
        recordFailure(job, {
          host: "",
          label: meta.label,
          stage: "page",
          message,
          sourceId: meta.id,
          sourceLabel: meta.label,
        });
        allErrors.push(meta.label + ": " + message);
        if (index === chain.length - 1) {
          finalizeFailure();
          return;
        }
        continue;
      }
      if (stale()) return;
      if (job._pauseRequested) {
        stopPaused();
        return;
      }
      if (resolved.title) queryTitle = resolved.title;

      const result = await this.tryMirrors(
        job,
        {
          sourceId: meta.id,
          sourceLabel: meta.label,
          sourceUrl: resolved.pageUrl || resolved.sourceUrl || null,
          archivePassword:
            typeof resolved.archivePassword === "string"
              ? resolved.archivePassword
              : sourceArchivePassword(meta.id),
          title: resolved.title,
          sizeText: resolved.size,
          groups: resolved.groups,
          mirrors: resolved.mirrors,
        },
        token,
        update,
        stale,
        stopPaused
      );
      if (["done", "terminal", "stale", "stopped"].includes(result.status)) return;
      if (result.errors && result.errors.length) allErrors.push(...result.errors);
      if (index === chain.length - 1) {
        finalizeFailure();
        return;
      }
    }

    finalizeFailure();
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
    const knownSize = Number(descriptor.size);
    await this.ensureDiskSpace(dir, Number.isFinite(knownSize) && knownSize > 0 ? knownSize : 0);
    if (!this.isRunCurrent(job, token) || job._pauseRequested) return;
    const baseName = sanitizeName(descriptor.filename || job.title || "download");
    const partPath = path.join(dir, baseName + ".part");
    job.filePath = path.join(dir, baseName);
    job._partPath = partPath;

    try {
      if (descriptor.type === "mega") {
        await this.downloadMega(job, descriptor, dir, partPath, token);
      } else {
        await this.downloadHttp(job, descriptor, dir, partPath, token);
      }
    } catch (error) {
      if (this.isRunCurrent(job, token) && !job._pauseRequested && !job._removed) {
        await removeFileQuietly(partPath);
        job._partPath = null;
      }
      throw error;
    }

    if (!this.isRunCurrent(job, token) || job._pauseRequested) return;
    job._partPath = null;
    const settings = this.getSettings() || {};
    if (settings.autoExtract !== false) {
      await this.extractIfArchive(job, dir, token);
    }
  }

  async extractIfArchive(job, dir, token) {
    const archivePath = job.archivePath || job.filePath;
    if (!archivePath || !isArchivePath(archivePath)) return;

    let archiveStat = null;
    try {
      archiveStat = await fsp.stat(archivePath);
      if (!archiveStat.isFile()) return;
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
      const free = await this.freeDiskBytes(dir);
      if (!hasEnoughDiskSpace(free, Math.round((archiveStat ? archiveStat.size : 0) * 2))) {
        throw new Error("Not enough free disk space to extract this archive");
      }
      const password =
        typeof job.archivePassword === "string" ? job.archivePassword : undefined;
      await this.extractArchive({
        archivePath,
        targetDir,
        password,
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
    await this.withTransientRetry(
      () => this.downloadHttpOnce(job, descriptor, dir, partPath, token),
      job,
      token
    );
  }

  async downloadHttpOnce(job, descriptor, dir, partPath, token) {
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
    await this.ensureDiskSpace(dir, total ? Math.max(0, total - startOffset) : 0);
    if (stale() || job._pauseRequested) {
      response.resume();
      throw new Error("Paused");
    }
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
        const error = new Error("Download aborted");
        error.code = "ECONNRESET";
        reject(error);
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
    await this.withTransientRetry(
      () => this.downloadMegaOnce(job, descriptor, dir, partPath, token),
      job,
      token
    );
  }

  async downloadMegaOnce(job, descriptor, dir, partPath, token) {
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
    await this.ensureDiskSpace(dir, total ? Math.max(0, total - startOffset) : 0);
    if (stale() || job._pauseRequested) throw new Error("Paused");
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
    job._partPath = null;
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
