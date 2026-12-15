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
const log = require("./log");

const GAME_HOST = /(^|\.)ryuugames\.com$/i;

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
    return GAME_HOST.test(host) || isDirectHost(host);
  } catch {
    return false;
  }
}

function hostFromUrl(url) {
  try {
    return bareHost(new URL(url).hostname);
  } catch {
    return "";
  }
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
  constructor({ getSettings }) {
    super();
    this.getSettings = getSettings;
    this.jobs = new Map();
    this.queue = [];
    this.activeId = null;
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
      error: null,
      extractDir: null,
      extractWarning: null,
      pendingExtraction: false,
      mirrors: [],
      tried: [],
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

  restore(jobs) {
    for (const saved of jobs || []) {
      if (!saved || !saved.id) continue;
      const job = {
        ...saved,
        status: ["downloading", "resolving", "extracting", "ready"].includes(saved.status)
          ? "paused"
          : saved.status,
        speed: 0,
      };
      this.jobs.set(job.id, job);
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
        error: job.error,
        extractDir: job.extractDir || null,
        extractWarning: job.extractWarning || null,
        pendingExtraction: Boolean(job.pendingExtraction),
        sizeText: job.sizeText,
        mirrors: job.mirrors,
        tried: job.tried,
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
    Object.assign(job, patch, { updatedAt: Date.now() });
    this.emitUpdate(Boolean(patch.status));
  }

  pause(id) {
    const job = this.jobs.get(id);
    if (!job) return;
    if (job.status === "downloading" || job.status === "resolving") {
      job._pauseRequested = true;
      if (job._abort) job._abort();
      this.update(job, { status: "paused", speed: 0 });
    }
  }

  resume(id) {
    const job = this.jobs.get(id);
    if (!job) return;
    if (["paused", "failed", "unsupported"].includes(job.status)) {
      job.error = null;
      job._pauseRequested = false;
      this.update(job, { status: "pending", speed: 0 });
      if (!this.queue.includes(id)) this.queue.push(id);
      this.pump();
    }
  }

  retry(id) {
    const job = this.jobs.get(id);
    if (!job) return;
    job.error = null;
    job.tried = [];
    job.descriptor = null;
    job._pauseRequested = false;
    job.received = 0;
    job.progress = 0;
    if (job.filePath && fs.existsSync(job.filePath + ".part")) {
      try {
        fs.unlinkSync(job.filePath + ".part");
      } catch {}
    }
    this.update(job, { status: "pending", speed: 0, total: null, progress: 0 });
    if (!this.queue.includes(id)) this.queue.push(id);
    this.pump();
  }

  remove(id) {
    const job = this.jobs.get(id);
    if (!job) return;
    job._removed = true;
    if (job._abort) job._abort();
    this.queue = this.queue.filter((queued) => queued !== id);
    this.jobs.delete(id);
    this.emitUpdate(true);
    if (this.activeId !== id) this.pump();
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
    if (this.activeId) return;
    while (this.queue.length) {
      const id = this.queue.shift();
      const job = this.jobs.get(id);
      if (!job || job.status !== "pending") continue;
      this.activeId = id;
      this.process(job)
        .catch((error) => {
          if (job._removed) return;
          log.error("Job " + job.id + " failed", error);
          this.update(job, {
            status: "failed",
            speed: 0,
            error: error.message || "Download failed",
          });
        })
        .finally(() => {
          if (this.activeId === id) this.activeId = null;
          this.emitUpdate(true);
          this.pump();
        });
      return;
    }
  }

  async process(job) {
    job._pauseRequested = false;
    if (job._removed) return;

    if (
      job.pendingExtraction &&
      !job.descriptor &&
      job.filePath &&
      isArchivePath(job.filePath) &&
      fs.existsSync(job.filePath)
    ) {
      const dir = await this.ensureDir();
      await this.extractIfArchive(job, dir);
      if (job._removed) return;
      this.update(job, { status: "completed", progress: 100, speed: 0, error: null });
      return;
    }

    if (job.descriptor) {
      this.update(job, { status: "downloading", error: null, speed: 0 });
      try {
        await this.download(job, job.descriptor);
        if (job._removed) return;
        if (job._pauseRequested) {
          this.update(job, { status: "paused" });
          return;
        }
        job.descriptor = null;
        this.update(job, { status: "completed", progress: 100, speed: 0, error: null });
        return;
      } catch (error) {
        if (job._removed) return;
        if (job._pauseRequested) {
          this.update(job, { status: "paused" });
          return;
        }
        job.descriptor = null;
        this.update(job, { error: error.message });
      }
    }

    this.update(job, { status: "resolving", error: null, speed: 0 });

    if (isDirectLink(job.input)) {
      await this.processDirect(job);
      return;
    }

    const game = await resolveGame(job.input);
    if (job._removed) return;
    if (job._pauseRequested) {
      this.update(job, { status: "paused" });
      return;
    }

    const ordered = this.orderMirrors(game.mirrors);
    this.update(job, {
      title: game.title,
      sizeText: game.size,
      mirrors: ordered.map((mirror) => ({
        label: mirror.label,
        host: mirror.host,
        url: mirror.url,
      })),
    });

    const errors = [];
    for (const mirror of ordered) {
      if (job._removed) return;
      if (job._pauseRequested) {
        this.update(job, { status: "paused" });
        return;
      }
      const label = hostLabel(mirror.host);
      this.update(job, { host: label, status: "resolving", error: null });
      job.tried.push(label);
      try {
        const descriptor = await resolveHost(mirror.url);
        if (job._removed) return;
        if (job._pauseRequested) {
          this.update(job, { status: "paused" });
          return;
        }
        job.descriptor = descriptor;
        this.update(job, { status: "downloading", host: label });
        await this.download(job, descriptor);
        if (job._removed) return;
        if (job._pauseRequested) {
          this.update(job, { status: "paused" });
          return;
        }
        job.descriptor = null;
        this.update(job, {
          status: "completed",
          progress: 100,
          speed: 0,
          error: null,
        });
        return;
      } catch (error) {
        if (job._removed) return;
        errors.push(label + ": " + error.message);
        this.update(job, { error: error.message });
        if (job._pauseRequested) {
          this.update(job, { status: "paused" });
          return;
        }
      }
    }

    job.descriptor = null;
    this.update(job, {
      status: "failed",
      host: null,
      speed: 0,
      error:
        errors.length > 0
          ? "Every mirror failed. " + errors.join(" | ")
          : "No usable mirrors were found.",
    });
  }

  async processDirect(job) {
    this.update(job, { status: "resolving", error: null, speed: 0 });

    let descriptor;
    try {
      descriptor = await resolveHost(job.input);
    } catch (error) {
      if (job._removed) return;
      if (job._pauseRequested) {
        this.update(job, { status: "paused" });
        return;
      }
      log.warn("Direct link failed: " + job.id, error);
      this.update(job, {
        status: "failed",
        speed: 0,
        error: error.message || "Could not resolve the link",
      });
      return;
    }

    if (job._removed) return;
    if (job._pauseRequested) {
      this.update(job, { status: "paused" });
      return;
    }

    const host = hostLabel(hostFromUrl(job.input));
    const title = descriptor.filename || nameFromUrl(job.input) || host;
    job.descriptor = descriptor;
    this.update(job, { title, host, status: "downloading", error: null, speed: 0 });

    try {
      await this.download(job, descriptor);
      if (job._removed) return;
      if (job._pauseRequested) {
        this.update(job, { status: "paused" });
        return;
      }
      job.descriptor = null;
      this.update(job, { status: "completed", progress: 100, speed: 0, error: null });
    } catch (error) {
      if (job._removed) return;
      if (job._pauseRequested) {
        this.update(job, { status: "paused" });
        return;
      }
      job.descriptor = null;
      log.warn("Direct download failed: " + job.id, error);
      this.update(job, {
        status: "failed",
        speed: 0,
        error: error.message || "Download failed",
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

  async download(job, descriptor) {
    const dir = await this.ensureDir();
    const baseName = sanitizeName(descriptor.filename || job.title || "download");
    const partPath = path.join(dir, baseName + ".part");
    job.filePath = path.join(dir, baseName);

    if (descriptor.type === "mega") {
      await this.downloadMega(job, descriptor, dir, partPath);
    } else {
      await this.downloadHttp(job, descriptor, dir, partPath);
    }

    await this.extractIfArchive(job, dir);
  }

  async extractIfArchive(job, dir) {
    const archivePath = job.filePath;
    if (!archivePath || !isArchivePath(archivePath)) return;

    try {
      const stat = await fsp.stat(archivePath);
      if (!stat.isFile()) return;
    } catch {
      return;
    }

    const baseName =
      sanitizeName(
        job.title || path.basename(archivePath, path.extname(archivePath))
      ) || "game";
    const targetDir =
      job.extractDir && fs.existsSync(job.extractDir)
        ? job.extractDir
        : uniqueDir(dir, baseName);

    job.pendingExtraction = true;
    job.extractDir = targetDir;
    this.update(job, {
      status: "extracting",
      speed: 0,
      error: null,
      extractDir: targetDir,
      pendingExtraction: true,
    });

    try {
      await extractArchive({ archivePath, targetDir });
      try {
        await fsp.unlink(archivePath);
      } catch (error) {
        log.warn("Could not remove archive after extraction for " + job.id, error);
      }
      job.pendingExtraction = false;
      job.extractWarning = null;
      job.filePath = targetDir;
      job.filename = path.basename(targetDir);
      this.update(job, {
        filePath: targetDir,
        filename: job.filename,
        extractDir: targetDir,
        extractWarning: null,
        pendingExtraction: false,
      });
    } catch (error) {
      job.pendingExtraction = false;
      const message = "Could not extract the archive: " + error.message;
      log.warn("Extraction failed for " + job.id + ": " + error.message);
      try {
        await fsp.rm(targetDir, { recursive: true, force: true });
      } catch {}
      job.extractDir = null;
      job.extractWarning = message;
      this.update(job, {
        extractDir: null,
        extractWarning: message,
        pendingExtraction: false,
      });
    }
  }

  async downloadHttp(job, descriptor, dir, partPath) {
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
    const status = response.statusCode || 0;

    if (status === 416) {
      response.resume();
      await this.finishJob(job, descriptor, dir, partPath);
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

    this.update(job, { total, received: startOffset, progress: total ? Math.floor((startOffset / total) * 100) : 0 });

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
          this.update(job, {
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

    job.received = received;
    if (controller.signal.aborted) {
      this.update(job, { received, progress: total ? Math.floor((received / total) * 100) : 0 });
      throw new Error("Paused");
    }

    await this.finishJob(job, descriptor, dir, partPath, finalName);
  }

  async downloadMega(job, descriptor, dir, partPath) {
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
      await this.finishJob(job, descriptor, dir, partPath, finalName);
      return;
    }

    this.update(job, {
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
          this.update(job, {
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

    job.received = received;
    if (aborted) {
      this.update(job, { received, progress: total ? Math.floor((received / total) * 100) : 0 });
      throw new Error("Paused");
    }

    await this.finishJob(job, descriptor, dir, partPath, finalName);
  }

  async finishJob(job, descriptor, dir, partPath, finalName) {
    const target = uniquePath(dir, finalName || path.basename(partPath).replace(/\.part$/, ""));
    try {
      await fsp.rename(partPath, target);
    } catch (error) {
      throw new Error("Could not finalize the file: " + error.message);
    }
    job.filePath = target;
    job.filename = path.basename(target);
    this.update(job, { filePath: job.filePath, filename: job.filename, progress: 100, speed: 0 });
  }
}

module.exports = { Downloader, DIRECT_HOSTS, isSupportedLink, isDirectLink };
