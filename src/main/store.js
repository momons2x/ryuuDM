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
const { SCHEMA_VERSIONS, loadMigratedJson } = require("./data-migrations");
const { writeJsonFile } = require("./data-files");
const {
  defaultFallbackSources,
  normalizeFallbackSources,
} = require("./sources/registry");

function defaultSettings(downloadsDir) {
  return {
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
    fallbackSources: defaultFallbackSources(),
    ...preferenceDefaults(),
  };
}

class Store {
  constructor(userDataDir, downloadsDir) {
    this.dir = userDataDir;
    this.settingsPath = path.join(userDataDir, "settings.json");
    this.jobsPath = path.join(userDataDir, "jobs.json");
    this.defaults = defaultSettings(downloadsDir);

    const loaded = loadMigratedJson({
      filePath: this.settingsPath,
      currentVersion: SCHEMA_VERSIONS.settings,
      validate: (raw) => Boolean(raw) && typeof raw === "object" && !Array.isArray(raw),
      getVersion: (raw) => Number(raw.schemaVersion) || 0,
      migrate: (raw) => ({
        ...raw,
        schemaVersion: SCHEMA_VERSIONS.settings,
        fallbackSources:
          raw.fallbackSources === undefined ? defaultFallbackSources() : raw.fallbackSources,
      }),
    });
    this.settings = loaded.ok ? { ...this.defaults, ...loaded.data } : this.defaults;
    this.normalizeSettings();
    if (loaded.ok && (loaded.migrated || loaded.recovered)) {
      writeJsonFile(this.settingsPath, this.settings);
    }

    this._jobsTimer = null;
    this._pendingJobs = null;
  }

  normalizeSettings() {
    this.settings.schemaVersion = SCHEMA_VERSIONS.settings;
    this.settings.network = normalizeNetwork(this.settings.network);
    this.settings.downloadConcurrency = normalizeConcurrency(this.settings.downloadConcurrency);
    this.settings.autoExtract = normalizeAutoExtract(this.settings.autoExtract);
    this.settings.keepArchives = normalizeKeepArchives(this.settings.keepArchives);
    this.settings.autoCheckUpdates = normalizeAutoCheckUpdates(this.settings.autoCheckUpdates);
    this.settings.favorites = normalizeFavorites(this.settings.favorites);
    this.settings.filterPresets = normalizeFilterPresets(this.settings.filterPresets);
    this.settings.fallbackSources = normalizeFallbackSources(this.settings.fallbackSources);
  }

  getSettings() {
    return this.settings;
  }

  updateSettings(patch) {
    this.settings = { ...this.settings, ...patch };
    this.normalizeSettings();
    writeJsonFile(this.settingsPath, this.settings);
    return this.settings;
  }

  loadJobs() {
    const loaded = loadMigratedJson({
      filePath: this.jobsPath,
      currentVersion: SCHEMA_VERSIONS.jobs,
      validate: (raw) =>
        Array.isArray(raw) ||
        (Boolean(raw) && typeof raw === "object" && Array.isArray(raw.jobs)),
      getVersion: (raw) => (Array.isArray(raw) ? 0 : Number(raw.schemaVersion) || 0),
      migrate: (raw) => ({
        schemaVersion: SCHEMA_VERSIONS.jobs,
        jobs: Array.isArray(raw) ? raw : raw.jobs || [],
      }),
    });
    if (!loaded.ok) return [];
    if (Array.isArray(loaded.data)) return loaded.data;
    return Array.isArray(loaded.data.jobs) ? loaded.data.jobs : [];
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
    writeJsonFile(this.jobsPath, {
      schemaVersion: SCHEMA_VERSIONS.jobs,
      jobs: jobs.map(this.toStoredJob),
    });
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
      sourceId: job.sourceId || null,
      sourceLabel: job.sourceLabel || null,
      sourceUrl: job.sourceUrl || null,
      preferredSourceId: job.preferredSourceId || null,
      preferredSourceUrl: job.preferredSourceUrl || null,
      preferredSourceTitle: job.preferredSourceTitle || null,
      archivePassword: typeof job.archivePassword === "string" ? job.archivePassword : null,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    };
  }
}

module.exports = { Store, defaultSettings };
