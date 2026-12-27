const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");

const { isRyuugamesPage, hostFromUrl, linkKey } = require("./links");
const { UPDATE_REASONS, normalizeLatestSource } = require("./source-updates");
const log = require("./log");

const LIBRARY_VERSION = 1;
const MAX_PATH_LENGTH = 4096;

function cleanText(value, limit) {
  return String(value == null ? "" : value)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function cleanPath(value) {
  const text = String(value == null ? "" : value).trim();
  return text ? text.slice(0, MAX_PATH_LENGTH) : null;
}

function positiveNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function looksLikeArchive(value) {
  return /\.(?:zip|rar|7z)$/i.test(String(value || "").trim());
}

function cleanCover(value) {
  try {
    const parsed = new URL(String(value || "").trim());
    if (parsed.protocol !== "https:") return "";
    if (!isRyuugamesPage(parsed.href)) return "";
    return parsed.href.slice(0, 1000);
  } catch {
    return "";
  }
}

function isHttpUrl(value) {
  try {
    const parsed = new URL(String(value || "").trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizeEntry(raw, now = Date.now()) {
  if (!raw || typeof raw !== "object") return null;
  const input = String(raw.input || "").trim().slice(0, 2000);
  if (!isHttpUrl(input)) return null;
  const key = linkKey(input);
  if (!key) return null;

  const downloadedAt = positiveNumber(raw.downloadedAt, positiveNumber(raw.updatedAt, now));
  const createdAt = positiveNumber(raw.createdAt, downloadedAt);
  const updateReason = UPDATE_REASONS.has(raw.updateReason) ? raw.updateReason : "";

  return {
    key,
    input,
    title: cleanText(raw.title, 300) || "Game",
    cover: cleanCover(raw.cover),
    host: cleanText(raw.host, 80),
    sizeText: cleanText(raw.sizeText, 60),
    downloadedAt,
    archivePath: cleanPath(raw.archivePath),
    filePath: cleanPath(raw.filePath),
    extractDir: cleanPath(raw.extractDir),
    extractWarning: cleanText(raw.extractWarning, 500),
    sourcePostId:
      Number.isInteger(Number(raw.sourcePostId)) && Number(raw.sourcePostId) > 0
        ? Number(raw.sourcePostId)
        : 0,
    sourceModifiedAt: cleanText(raw.sourceModifiedAt, 80),
    sourceSize: cleanText(raw.sourceSize, 60),
    sourceTitle: cleanText(raw.sourceTitle, 300),
    lastCheckedAt: positiveNumber(raw.lastCheckedAt),
    lastCheckError: cleanText(raw.lastCheckError, 500),
    updateAvailable: Boolean(raw.updateAvailable && updateReason),
    updateReason: raw.updateAvailable ? updateReason : "",
    latestModifiedAt: raw.updateAvailable ? cleanText(raw.latestModifiedAt, 80) : "",
    latestSize: raw.updateAvailable ? cleanText(raw.latestSize, 60) : "",
    createdAt,
    updatedAt: positiveNumber(raw.updatedAt, downloadedAt),
  };
}

function normalizeEntries(entries, now = Date.now()) {
  if (!Array.isArray(entries)) return [];
  const byKey = new Map();
  for (const raw of entries) {
    const entry = normalizeEntry(raw, now);
    if (!entry) continue;
    const existing = byKey.get(entry.key);
    if (!existing || entry.updatedAt >= existing.updatedAt) byKey.set(entry.key, entry);
  }
  return [...byKey.values()].sort((a, b) => b.downloadedAt - a.downloadedAt);
}

function completionEntry(job, existing, now = Date.now()) {
  if (!job || job.status !== "completed") return null;
  const input = String(job.input || "").trim().slice(0, 2000);
  if (!isHttpUrl(input)) return null;
  const key = linkKey(input);
  if (!key) return null;

  const filePath = cleanPath(job.filePath || job.extractDir);
  const extractDir = cleanPath(job.extractDir);
  let archivePath = cleanPath(job.archivePath);
  if (!archivePath && !extractDir && looksLikeArchive(filePath)) {
    archivePath = filePath;
  }

  return {
    key,
    input,
    title: cleanText(job.title || job.filename, 300) || "Game",
    cover: existing ? cleanCover(existing.cover) : "",
    host: cleanText(job.host, 80),
    sizeText: cleanText(job.sizeText, 60),
    downloadedAt: now,
    archivePath,
    filePath: filePath || archivePath,
    extractDir,
    extractWarning: cleanText(job.extractWarning, 500),
    sourcePostId: 0,
    sourceModifiedAt: "",
    sourceSize: "",
    sourceTitle: "",
    lastCheckedAt: 0,
    lastCheckError: "",
    updateAvailable: false,
    updateReason: "",
    latestModifiedAt: "",
    latestSize: "",
    createdAt: existing ? positiveNumber(existing.createdAt, now) : now,
    updatedAt: now,
  };
}

async function pathKind(target) {
  if (!target) return "";
  try {
    const stat = await fsp.stat(target);
    return stat.isDirectory() ? "dir" : "file";
  } catch {
    return "";
  }
}

async function availabilityFor(entry) {
  const archiveCandidate =
    entry.archivePath || (looksLikeArchive(entry.filePath) ? entry.filePath : null);
  const [fileKind, extractKind, archiveKind] = await Promise.all([
    pathKind(entry.filePath),
    pathKind(entry.extractDir),
    pathKind(archiveCandidate),
  ]);
  const archiveExists = Boolean(archiveKind);
  const extractedExists = extractKind === "dir";

  let state = "missing";
  if (extractedExists) state = "ready";
  else if (archiveExists && entry.extractWarning) state = "needs-extraction";
  else if (fileKind && !entry.extractWarning) state = "ready";

  return { state, archiveExists };
}

class Library {
  constructor(userDataDir) {
    this.filePath = path.join(userDataDir, "library.json");
    this.entries = [];
    this.existed = false;
  }

  load() {
    try {
      const raw = fs.readFileSync(this.filePath, "utf8");
      this.existed = true;
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && Array.isArray(parsed.entries)
          ? parsed.entries
          : [];
      this.entries = normalizeEntries(list);
    } catch (error) {
      if (error && error.code === "ENOENT") {
        this.existed = false;
        this.entries = [];
      } else {
        this.existed = true;
        this.entries = [];
        log.error("Could not read library", error);
      }
    }
    return this.list();
  }

  write() {
    const tmp = this.filePath + ".tmp";
    const payload = JSON.stringify({ version: LIBRARY_VERSION, entries: this.entries }, null, 2);
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(tmp, payload, "utf8");
      try {
        fs.renameSync(tmp, this.filePath);
      } catch {
        fs.writeFileSync(this.filePath, payload, "utf8");
        fs.rmSync(tmp, { force: true });
      }
      this.existed = true;
    } catch (error) {
      log.error("Could not write library", error);
    }
  }

  list() {
    return this.entries.map((entry) => ({ ...entry }));
  }

  get(key) {
    const entry = this.entries.find((candidate) => candidate.key === key);
    return entry ? { ...entry } : null;
  }

  seedFromJobs(jobs, now = Date.now()) {
    if (this.existed) return this.list();
    const entries = [];
    const completed = (Array.isArray(jobs) ? jobs : [])
      .filter((job) => job && job.status === "completed")
      .sort(
        (a, b) =>
          (Number(a.updatedAt) || Number(a.createdAt) || 0) -
          (Number(b.updatedAt) || Number(b.createdAt) || 0)
      );

    for (const job of completed) {
      const downloadedAt = positiveNumber(job.updatedAt, positiveNumber(job.createdAt, now));
      const entry = completionEntry({ ...job, status: "completed" }, null, downloadedAt);
      if (entry) entries.push(entry);
    }

    this.entries = normalizeEntries(entries, now);
    this.write();
    this.existed = true;
    return this.list();
  }

  upsertCompletion(job, now = Date.now()) {
    if (!job || job.status !== "completed") return null;
    const input = String(job.input || "").trim();
    if (!isHttpUrl(input)) return null;
    const key = linkKey(input);
    const index = this.entries.findIndex((entry) => entry.key === key);
    const existing = index === -1 ? null : this.entries[index];
    const entry = completionEntry(job, existing, now);
    if (entry && existing && job.extractionOnly === true) {
      Object.assign(entry, {
        downloadedAt: existing.downloadedAt,
        createdAt: existing.createdAt,
        sourcePostId: existing.sourcePostId,
        sourceModifiedAt: existing.sourceModifiedAt,
        sourceSize: existing.sourceSize,
        sourceTitle: existing.sourceTitle,
        lastCheckedAt: existing.lastCheckedAt,
        lastCheckError: existing.lastCheckError,
        updateAvailable: existing.updateAvailable,
        updateReason: existing.updateReason,
        latestModifiedAt: existing.latestModifiedAt,
        latestSize: existing.latestSize,
      });
    }
    if (entry) {
      if (index === -1) this.entries.unshift(entry);
      else this.entries[index] = entry;
      this.write();
    }
    return entry ? { ...entry } : null;
  }

  setSourceMeta(key, meta, { expectedDownloadedAt = null, now = Date.now() } = {}) {
    const entry = this.entries.find((candidate) => candidate.key === key);
    if (!entry) return null;
    if (
      expectedDownloadedAt !== null &&
      Number(expectedDownloadedAt) !== Number(entry.downloadedAt)
    ) {
      return { ...entry };
    }

    const latest = normalizeLatestSource(meta);
    const cover = cleanCover(meta && meta.cover);
    if (latest.title) entry.title = latest.title;
    if (cover) entry.cover = cover;

    if (!entry.lastCheckedAt) {
      if (latest.postId > 0) entry.sourcePostId = latest.postId;
      entry.sourceModifiedAt = latest.modifiedAt;
      entry.sourceSize = latest.size;
      entry.sourceTitle = latest.title;
    }

    entry.updatedAt = now;
    this.write();
    return { ...entry };
  }

  recordCheck(key, result, now = Date.now()) {
    const entry = this.entries.find((candidate) => candidate.key === key);
    if (!entry) return null;
    const checkedAt = positiveNumber(result && result.checkedAt, now);
    entry.lastCheckedAt = checkedAt;

    if (result && result.error) {
      entry.lastCheckError = cleanText(result.error, 500) || "Source check failed.";
    } else {
      entry.lastCheckError = "";
      const latest = normalizeLatestSource(result && result.latest);
      if (result && result.updateAvailable && UPDATE_REASONS.has(result.reason)) {
        entry.updateAvailable = true;
        entry.updateReason = result.reason;
        entry.latestModifiedAt = latest.modifiedAt;
        entry.latestSize = latest.size;
      } else {
        entry.updateAvailable = false;
        entry.updateReason = "";
        entry.latestModifiedAt = "";
        entry.latestSize = "";
        if (latest.postId > 0) entry.sourcePostId = latest.postId;
        if (latest.modifiedAt) entry.sourceModifiedAt = latest.modifiedAt;
        if (latest.size) entry.sourceSize = latest.size;
        if (latest.title) entry.sourceTitle = latest.title;
      }
    }

    entry.updatedAt = now;
    this.write();
    return { ...entry };
  }

  remove(key) {
    const index = this.entries.findIndex((entry) => entry.key === key);
    if (index === -1) return false;
    this.entries.splice(index, 1);
    this.write();
    return true;
  }

  async listWithAvailability() {
    const entries = this.list();
    const result = new Array(entries.length);
    let nextIndex = 0;
    const workers = Array.from(
      { length: Math.min(8, entries.length) },
      async () => {
        while (true) {
          const index = nextIndex;
          nextIndex += 1;
          if (index >= entries.length) return;
          const entry = entries[index];
          const availability = await availabilityFor(entry);
          result[index] = {
            ...entry,
            sourcePage: isRyuugamesPage(entry.input),
            sourceHost: hostFromUrl(entry.input),
            availability,
          };
        }
      }
    );
    await Promise.all(workers);
    return result;
  }
}

module.exports = {
  Library,
  LIBRARY_VERSION,
  availabilityFor,
  completionEntry,
  normalizeEntry,
};
