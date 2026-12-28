const fs = require("node:fs");
const path = require("node:path");

const { DEFAULT_NETWORK, normalizeNetwork } = require("./network/config");
const {
  preferenceDefaults,
  normalizeConcurrency,
  normalizeAutoExtract,
  normalizeKeepArchives,
  normalizeAutoCheckUpdates,
  normalizeFavorites,
  normalizeFilterPresets,
} = require("./preferences");
const log = require("./log");

class Store {
  constructor(userDataDir, downloadsDir) {
    this.dir = userDataDir;
    this.settingsPath = path.join(userDataDir, "settings.json");
    this.jobsPath = path.join(userDataDir, "jobs.json");
    this.settings = this.read(this.settingsPath, {
      downloadDir: path.join(downloadsDir, "RyuuDM"),
      blacklistedTags: [],
      hasSeenWelcome: false,
      theme: "light",
      network: { ...DEFAULT_NETWORK },
      hostPriority: [
        "PixelDrain",
        "Mediafire",
        "Buzzheavier",
        "VikingFile",
        "RyuuCloud",
        "Mega",
        "Datanodes",
      ],
      ...preferenceDefaults(),
    });
    this.normalizeSettings();
    this._jobsTimer = null;
    this._pendingJobs = null;
  }

  normalizeSettings() {
    this.settings.network = normalizeNetwork(this.settings.network);
    this.settings.downloadConcurrency = normalizeConcurrency(this.settings.downloadConcurrency);
    this.settings.autoExtract = normalizeAutoExtract(this.settings.autoExtract);
    this.settings.keepArchives = normalizeKeepArchives(this.settings.keepArchives);
    this.settings.autoCheckUpdates = normalizeAutoCheckUpdates(this.settings.autoCheckUpdates);
    this.settings.favorites = normalizeFavorites(this.settings.favorites);
    this.settings.filterPresets = normalizeFilterPresets(this.settings.filterPresets);
  }

  read(file, fallback) {
    try {
      const raw = fs.readFileSync(file, "utf8");
      const parsed = JSON.parse(raw);
      return { ...fallback, ...parsed };
    } catch (error) {
      if (error.code !== "ENOENT") log.error("Could not read " + file, error);
      return fallback;
    }
  }

  write(file, data) {
    const tmp = file + ".tmp";
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const payload = JSON.stringify(data, null, 2);
      fs.writeFileSync(tmp, payload, "utf8");
      try {
        fs.renameSync(tmp, file);
      } catch {
        fs.writeFileSync(file, payload, "utf8");
        fs.rmSync(tmp, { force: true });
      }
    } catch (error) {
      log.error("Could not write " + file, error);
    }
  }

  getSettings() {
    return this.settings;
  }

  updateSettings(patch) {
    this.settings = { ...this.settings, ...patch };
    this.normalizeSettings();
    this.write(this.settingsPath, this.settings);
    return this.settings;
  }

  loadJobs() {
    try {
      const raw = fs.readFileSync(this.jobsPath, "utf8");
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      if (error.code !== "ENOENT") log.error("Could not read " + this.jobsPath, error);
      return [];
    }
  }

  saveJobs(jobs) {
    this._pendingJobs = jobs;
    if (this._jobsTimer) clearTimeout(this._jobsTimer);
    this._jobsTimer = setTimeout(() => this.flushJobs(), 250);
  }

  flushJobs() {
    if (this._jobsTimer) {
      clearTimeout(this._jobsTimer);
      this._jobsTimer = null;
    }
    if (!this._pendingJobs) return;
    const jobs = this._pendingJobs;
    this._pendingJobs = null;
    this.write(this.jobsPath, jobs.map(this.toStoredJob));
  }

  toStoredJob(job) {
    return {
      id: job.id,
      input: job.input,
      title: job.title,
      host: job.host,
      status:
        job.status === "downloading" || job.status === "extracting"
          ? "paused"
          : job.status,
      progress: job.progress,
      received: job.received,
      total: job.total,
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
      failures: Array.isArray(job.failures) ? job.failures.slice(-20) : [],
      targetHost: job.targetHost || null,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    };
  }
}

module.exports = { Store };
