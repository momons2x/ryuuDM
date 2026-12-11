const fs = require("node:fs");
const path = require("node:path");

class Store {
  constructor(userDataDir, downloadsDir) {
    this.dir = userDataDir;
    this.settingsPath = path.join(userDataDir, "settings.json");
    this.jobsPath = path.join(userDataDir, "jobs.json");
    this.settings = this.read(this.settingsPath, {
      downloadDir: path.join(downloadsDir, "RyuuDM"),
      blacklistedTags: [],
      hostPriority: [
        "PixelDrain",
        "Mediafire",
        "Buzzheavier",
        "VikingFile",
        "RyuuCloud",
        "Mega",
        "Datanodes",
      ],
    });
    this._jobsTimer = null;
  }

  read(file, fallback) {
    try {
      const raw = fs.readFileSync(file, "utf8");
      const parsed = JSON.parse(raw);
      return { ...fallback, ...parsed };
    } catch {
      return fallback;
    }
  }

  write(file, data) {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf8");
    } catch (error) {
      console.error("Could not write " + file, error);
    }
  }

  getSettings() {
    return this.settings;
  }

  updateSettings(patch) {
    this.settings = { ...this.settings, ...patch };
    this.write(this.settingsPath, this.settings);
    return this.settings;
  }

  loadJobs() {
    try {
      const raw = fs.readFileSync(this.jobsPath, "utf8");
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  saveJobs(jobs) {
    if (this._jobsTimer) clearTimeout(this._jobsTimer);
    this._jobsTimer = setTimeout(() => {
      this.write(this.jobsPath, jobs.map(this.toStoredJob));
    }, 250);
  }

  toStoredJob(job) {
    return {
      id: job.id,
      input: job.input,
      title: job.title,
      host: job.host,
      status: job.status === "downloading" ? "paused" : job.status,
      progress: job.progress,
      received: job.received,
      total: job.total,
      filename: job.filename,
      filePath: job.filePath,
      error: job.error,
      sizeText: job.sizeText,
      mirrors: job.mirrors,
      tried: job.tried,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    };
  }
}

module.exports = { Store };
