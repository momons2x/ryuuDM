const RELEASES_URL = "https://github.com/momons2x/ryuuDM/releases/latest";
const RELEASE_FEED_URL = RELEASES_URL + "/download/latest.yml";

function detectUpdateMode({ isPackaged, env } = {}) {
  if (!isPackaged) return "dev";
  const source = env || {};
  if (source.PORTABLE_EXECUTABLE_FILE || source.PORTABLE_EXECUTABLE_DIR) {
    return "portable";
  }
  return "installed";
}

function parseVersion(value) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(
    String(value || "").trim()
  );
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] || "",
  };
}

function comparePrerelease(left, right) {
  if (!left && !right) return 0;
  if (!left) return 1;
  if (!right) return -1;
  const a = left.split(".");
  const b = right.split(".");
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    if (a[index] === undefined) return -1;
    if (b[index] === undefined) return 1;
    const aNumber = /^\d+$/.test(a[index]);
    const bNumber = /^\d+$/.test(b[index]);
    if (aNumber && bNumber) {
      const diff = Number(a[index]) - Number(b[index]);
      if (diff !== 0) return diff < 0 ? -1 : 1;
      continue;
    }
    if (aNumber !== bNumber) return aNumber ? -1 : 1;
    if (a[index] !== b[index]) return a[index] < b[index] ? -1 : 1;
  }
  return 0;
}

function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);
  if (!a || !b) return null;
  for (const key of ["major", "minor", "patch"]) {
    if (a[key] !== b[key]) return a[key] < b[key] ? -1 : 1;
  }
  return comparePrerelease(a.prerelease, b.prerelease);
}

function isPrereleaseVersion(value) {
  const parsed = parseVersion(value);
  return Boolean(parsed && parsed.prerelease);
}

function isNewerVersion(candidate, current) {
  if (isPrereleaseVersion(candidate)) return false;
  const comparison = compareVersions(candidate, current);
  return comparison !== null && comparison > 0;
}

function parseLatestYmlVersion(text) {
  const match = /^version:\s*['"]?([^\s'"]+)['"]?\s*$/m.exec(String(text || ""));
  return match ? match[1] : "";
}

function plainText(value, limit) {
  let source = value;
  if (Array.isArray(source)) {
    source = source
      .map((entry) => {
        if (!entry || typeof entry !== "object") return "";
        return entry.note || entry.text || "";
      })
      .filter(Boolean)
      .join(" ");
  }
  const text = String(source || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
  return text.slice(0, limit);
}

function clampPercent(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.min(100, Math.max(0, Math.round(number)));
}

class UpdateService {
  constructor({
    mode = "dev",
    currentVersion = "0.0.0",
    updater = null,
    fetchReleaseText = null,
    openReleasePage = null,
    onState = null,
    log = null,
  } = {}) {
    this.mode = ["installed", "portable", "dev"].includes(mode) ? mode : "dev";
    this.currentVersion = String(currentVersion || "0.0.0");
    this.updater = updater;
    this.fetchReleaseText = fetchReleaseText;
    this.openReleasePage = openReleasePage;
    this.onState = typeof onState === "function" ? onState : null;
    this.log = log;
    this._pending = "";
    this._listeners = [];
    this.state = {
      status: this.mode === "dev" ? "unsupported" : "idle",
      mode: this.mode,
      currentVersion: this.currentVersion,
      availableVersion: "",
      releaseName: "",
      releaseNotes: "",
      percent: 0,
      transferred: 0,
      total: 0,
      message: "",
      errorStage: "",
      releasesUrl: RELEASES_URL,
    };

    if (this.mode === "installed" && this.updater) {
      this.updater.autoDownload = false;
      this.updater.autoInstallOnAppQuit = false;
      this.updater.allowPrerelease = false;
      this._bindUpdater();
    }
  }

  _bindUpdater() {
    const on = (event, handler) => {
      const listener = (...args) => handler(...args);
      this.updater.on(event, listener);
      this._listeners.push([event, listener]);
    };

    on("checking-for-update", () => {
      if (this._pending === "check") {
        this._update({ status: "checking", message: "" });
      }
    });

    on("update-available", (info) => {
      const version = String((info && info.version) || "").trim();
      if (!version || !isNewerVersion(version, this.currentVersion)) {
        if (this._pending === "check") {
          this._pending = "";
          this._update({
            status: "up-to-date",
            availableVersion: "",
            releaseName: "",
            releaseNotes: "",
            percent: 0,
            transferred: 0,
            total: 0,
            message: "",
            errorStage: "",
          });
        }
        return;
      }
      this._pending = "";
      this._update({
        status: "available",
        availableVersion: version,
        releaseName: plainText(info && info.releaseName, 120),
        releaseNotes: plainText(info && info.releaseNotes, 1200),
        percent: 0,
        transferred: 0,
        total: 0,
        message: "",
        errorStage: "",
      });
    });

    on("update-not-available", () => {
      if (this._pending !== "check") return;
      this._pending = "";
      this._update({
        status: "up-to-date",
        availableVersion: "",
        releaseName: "",
        releaseNotes: "",
        percent: 0,
        transferred: 0,
        total: 0,
        message: "",
        errorStage: "",
      });
    });

    on("download-progress", (progress) => {
      if (this.state.status !== "downloading") return;
      const percent = clampPercent(progress && progress.percent);
      this._update({
        percent,
        transferred: Math.max(0, Number(progress && progress.transferred) || 0),
        total: Math.max(0, Number(progress && progress.total) || 0),
      });
    });

    on("update-downloaded", (info) => {
      if (this.state.mode !== "installed") return;
      this._pending = "";
      const version = String((info && info.version) || this.state.availableVersion || "").trim();
      this._update({
        status: "ready",
        availableVersion: version,
        percent: 100,
        message: "",
        errorStage: "",
      });
    });

    on("error", (error) => {
      this._handleError(error);
    });
  }

  _update(patch) {
    this.state = { ...this.state, ...patch };
    if (this.onState) this.onState(this.getState());
  }

  _handleError(error) {
    const stage =
      this._pending ||
      (this.state.status === "checking"
        ? "check"
        : this.state.status === "downloading"
          ? "download"
          : "");
    if (!stage) {
      if (this.state.status === "error") return;
      if (this.log) this.log.warn("Unexpected update error", error);
      return;
    }
    this._pending = "";
    if (this.log) this.log.error("Update " + stage + " failed", error);
    if (stage === "download") {
      this._update({
        status: "error",
        errorStage: "download",
        percent: 0,
        transferred: 0,
        total: 0,
        message: "The update could not be downloaded. Check your connection and try again.",
      });
      return;
    }
    this._update({
      status: "error",
      errorStage: "check",
      availableVersion: "",
      releaseName: "",
      releaseNotes: "",
      percent: 0,
      transferred: 0,
      total: 0,
      message: "Could not check for updates. Check your connection and try again.",
    });
  }

  _checkPortable() {
    if (typeof this.fetchReleaseText !== "function") {
      this._update({
        status: "error",
        errorStage: "check",
        message: "Could not check for updates. Try again later.",
      });
      return Promise.resolve(this.getState());
    }
    this._update({
      status: "checking",
      availableVersion: "",
      releaseName: "",
      releaseNotes: "",
      percent: 0,
      transferred: 0,
      total: 0,
      message: "",
      errorStage: "",
    });
    return Promise.resolve()
      .then(() => this.fetchReleaseText(RELEASE_FEED_URL))
      .then((text) => {
        const version = parseLatestYmlVersion(text);
        if (!version) throw new Error("Release feed did not include a version.");
        if (isNewerVersion(version, this.currentVersion)) {
          this._update({
            status: "available",
            availableVersion: version,
            message: "",
            errorStage: "",
          });
        } else {
          this._update({ status: "up-to-date", message: "", errorStage: "" });
        }
        return this.getState();
      })
      .catch((error) => {
        if (this.log) this.log.error("Update check failed", error);
        this._update({
          status: "error",
          errorStage: "check",
          message: "Could not check for updates. Check your connection and try again.",
        });
        return this.getState();
      });
  }

  getState() {
    return { ...this.state };
  }

  checkForUpdates() {
    if (this.mode === "dev") return Promise.resolve(this.getState());
    const busy =
      this.state.status === "checking" ||
      this.state.status === "downloading" ||
      this.state.status === "ready";
    if (busy) return Promise.resolve(this.getState());
    if (this.mode === "portable") return this._checkPortable();
    if (!this.updater) {
      this._update({
        status: "error",
        errorStage: "check",
        message: "Could not check for updates. Try again later.",
      });
      return Promise.resolve(this.getState());
    }

    this._pending = "check";
    this._update({
      status: "checking",
      availableVersion: "",
      releaseName: "",
      releaseNotes: "",
      percent: 0,
      transferred: 0,
      total: 0,
      message: "",
      errorStage: "",
    });
    if (this.log) this.log.info("Checking for updates");
    try {
      const result = this.updater.checkForUpdates();
      if (result && typeof result.catch === "function") {
        result.catch((error) => this._handleError(error));
      }
    } catch (error) {
      this._handleError(error);
    }
    return Promise.resolve(this.getState());
  }

  downloadUpdate() {
    if (this.mode !== "installed" || !this.updater) return this.getState();
    const retrying =
      this.state.status === "error" &&
      this.state.errorStage === "download" &&
      Boolean(this.state.availableVersion);
    if (this.state.status !== "available" && !retrying) return this.getState();

    this._pending = "download";
    this._update({
      status: "downloading",
      percent: 0,
      transferred: 0,
      total: 0,
      message: "",
      errorStage: "",
    });
    if (this.log) {
      this.log.info("Downloading update " + this.state.availableVersion);
    }
    try {
      const result = this.updater.downloadUpdate();
      if (result && typeof result.catch === "function") {
        result.catch((error) => this._handleError(error));
      }
    } catch (error) {
      this._handleError(error);
    }
    return this.getState();
  }

  installUpdate() {
    if (this.mode !== "installed" || !this.updater) return false;
    if (this.state.status !== "ready") return false;
    try {
      this.updater.quitAndInstall(false, true);
      return true;
    } catch (error) {
      if (this.log) this.log.error("Could not start update install", error);
      return false;
    }
  }

  openUpdateRelease() {
    if (typeof this.openReleasePage === "function") {
      this.openReleasePage(RELEASES_URL);
      return true;
    }
    return false;
  }

  dispose() {
    if (this.updater) {
      for (const [event, listener] of this._listeners) {
        if (typeof this.updater.removeListener === "function") {
          this.updater.removeListener(event, listener);
        }
      }
    }
    this._listeners = [];
    this._pending = "";
  }
}

module.exports = {
  RELEASES_URL,
  RELEASE_FEED_URL,
  UpdateService,
  detectUpdateMode,
  compareVersions,
  isNewerVersion,
  isPrereleaseVersion,
  parseLatestYmlVersion,
  plainText,
};
