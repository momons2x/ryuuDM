const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  shell,
  nativeTheme,
  session,
  Notification,
  clipboard,
} = require("electron");
const path = require("node:path");
const fs = require("node:fs");

const { autoUpdater } = require("electron-updater");
const { Store } = require("./store");
const { Downloader, isSupportedLink } = require("./downloader");
const { browse, homeSections, searchTags } = require("./discover");
const { getGameDetails, getGameSource } = require("./ryuugames");
const { Library } = require("./library");
const {
  isKnownSourcePageUrl,
  normalizeFallbackSources,
} = require("./sources/registry");
const {
  normalizePreferredSource,
  resolveSourceOption,
  searchSourceOptions,
} = require("./source-finder");
const { linkKey, isRyuugamesPage } = require("./links");
const { runSavedUpdateCheck, failedTargetKeys } = require("./saved-updates");
const { UpdateService, detectUpdateMode } = require("./updater");
const {
  resetFavoriteCompletion,
  applyFavoriteBaseline,
} = require("./source-updates");
const { httpGetText, isChallengePage, setCurlNetwork } = require("./curl");
const {
  normalizeNetwork,
  validateNetwork,
  chromiumProxyRules,
  redactProxy,
} = require("./network/config");
const { startBypassProxy, stopBypassProxy } = require("./network/bypass-proxy");
const {
  normalizeConcurrency,
  normalizeAutoExtract,
  normalizeKeepArchives,
  normalizeAutoCheckUpdates,
  normalizeFavorites,
  normalizeFilterPresets,
} = require("./preferences");
const log = require("./log");

const APP_ID = "com.momons2x.ryuudm";
const LIGHT_BACKGROUND = "#ffffff";
const DARK_BACKGROUND = "#14101b";

let mainWindow = null;
let store = null;
let downloader = null;
let libraryStore = null;
let updateService = null;
let updateCheckTimer = null;
let updateIntervalTimer = null;
let savedCheckState = { running: false, total: 0, checked: 0, changed: 0, failed: 0 };
const UPDATE_CHECK_DELAY = 8000;
const UPDATE_CHECK_INTERVAL = 6 * 60 * 60 * 1000;
let activeBypass = null;
let activeNetwork = { mode: "builtin-bypass", proxyUrl: "", proxyDownloads: false };
let networkApplyQueue = Promise.resolve();
const previousJobStatuses = new Map();

function activeJobState(job) {
  return ["downloading", "resolving", "verifying", "extracting"].includes(job && job.status);
}

function updateTaskbarProgress(jobs) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const active = jobs.filter(activeJobState);
  if (!active.length) {
    mainWindow.setProgressBar(-1);
    return;
  }
  let sum = 0;
  let known = 0;
  for (const job of active) {
    if (job.status === "extracting") {
      if (Number.isFinite(job.extractProgress)) {
        sum += Math.min(1, Math.max(0, job.extractProgress / 100));
        known += 1;
      }
    } else if (job.status === "downloading" && Number.isFinite(job.total) && job.total > 0) {
      sum += Math.min(1, Math.max(0, (Number(job.progress) || 0) / 100));
      known += 1;
    }
  }
  if (known > 0) {
    mainWindow.setProgressBar(sum / active.length, { mode: "normal" });
  } else {
    mainWindow.setProgressBar(0, { mode: "indeterminate" });
  }
}

function notifyCompletedJobs(jobs) {
  const canNotify = Notification.isSupported();
  const windowVisible =
    mainWindow &&
    !mainWindow.isDestroyed() &&
    mainWindow.isFocused() &&
    !mainWindow.isMinimized();
  let shown = 0;

  for (const job of jobs) {
    const previous = previousJobStatuses.get(job.id);
    const justFinished = job.status === "completed" && previous && previous !== "completed";
    if (justFinished && canNotify && !windowVisible && shown < 3) {
      const title = job.extractWarning
        ? "Download finished, extraction failed"
        : "Download complete";
      const name = job.title || job.filename || "Game";
      const body = job.extractWarning
        ? name + " was saved, but the archive could not be extracted."
        : name + " is ready.";
      const notification = new Notification({ title, body });
      notification.on("click", () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      });
      notification.show();
      shown += 1;
    }
    previousJobStatuses.set(job.id, job.status);
  }

  const present = new Set(jobs.map((job) => job.id));
  for (const id of previousJobStatuses.keys()) {
    if (!present.has(id)) previousJobStatuses.delete(id);
  }
}

function freshCompletedJobs(jobs) {
  return jobs.filter((job) => {
    const previous = previousJobStatuses.get(job.id);
    return job.status === "completed" && previous && previous !== "completed";
  });
}

function broadcastLibraryUpdate() {
  if (!mainWindow || mainWindow.isDestroyed() || !store) return;
  mainWindow.webContents.send("library:update", {
    check: {
      ...savedCheckState,
      failedTargets:
        libraryStore && store ? failedTargetKeys(libraryStore, store).size : 0,
    },
    favorites: store.getSettings().favorites,
  });
}

function updateFavoriteByKey(key, updater) {
  const current = store.getSettings().favorites;
  if (!Array.isArray(current) || !current.length) return false;
  let changed = false;
  const next = current.map((favorite) => {
    if (linkKey(favorite.url) !== key) return favorite;
    const updated = updater(favorite);
    if (updated && updated !== favorite) {
      changed = true;
      return updated;
    }
    return favorite;
  });
  if (!changed) return false;
  store.updateSettings({ favorites: normalizeFavorites(next) });
  return true;
}

async function syncCompletionSource(input, key, downloadedAt) {
  try {
    const meta = await getGameSource({ url: input });
    if (!libraryStore) return;
    libraryStore.setSourceMeta(key, meta, { expectedDownloadedAt: downloadedAt });
    updateFavoriteByKey(key, (favorite) => applyFavoriteBaseline(favorite, meta));
    broadcastLibraryUpdate();
  } catch (error) {
    log.warn(
      "Could not save source details for " +
        key +
        ": " +
        ((error && error.message) || "Source request failed")
    );
  }
}

function recordFreshCompletions(freshJobs) {
  if (!libraryStore || !freshJobs.length) return;
  const now = Date.now();
  let changed = false;
  for (const job of freshJobs) {
    const key = linkKey(job.input);
    if (!key) continue;
    const entry = libraryStore.upsertCompletion(job, now);
    if (!entry) continue;
    changed = true;
    if (job.extractionOnly === true) continue;

    updateFavoriteByKey(key, (favorite) => resetFavoriteCompletion(favorite));
    if (isRyuugamesPage(job.input)) {
      syncCompletionSource(job.input, key, entry.downloadedAt);
    }
  }
  if (changed) broadcastLibraryUpdate();
}

async function checkSavedUpdates(retryFailed) {
  if (savedCheckState.running) throw new Error("An update check is already running.");
  if (!libraryStore) throw new Error("Library is not ready.");

  savedCheckState = { running: true, total: 0, checked: 0, changed: 0, failed: 0 };
  broadcastLibraryUpdate();
  try {
    const result = await runSavedUpdateCheck({
      library: libraryStore,
      store,
      fetchSource: (target) => getGameSource(target),
      retryFailed,
      onProgress: (progress) => {
        savedCheckState = { ...savedCheckState, ...progress };
        broadcastLibraryUpdate();
      },
    });
    savedCheckState = {
      running: false,
      total: result.total,
      checked: result.checked,
      changed: result.changed,
      failed: result.failed,
    };
    return { ...savedCheckState };
  } catch (error) {
    savedCheckState = { ...savedCheckState, running: false };
    throw error;
  } finally {
    broadcastLibraryUpdate();
  }
}

function openLibraryEntryFolder(entry) {
  const candidates = [entry.extractDir, entry.filePath, entry.archivePath].filter(Boolean);
  for (const candidate of candidates) {
    try {
      const stat = fs.statSync(candidate);
      if (stat.isDirectory()) shell.openPath(candidate);
      else shell.showItemInFolder(candidate);
      return true;
    } catch {}
  }
  if (candidates[0]) {
    const parent = path.dirname(candidates[0]);
    if (fs.existsSync(parent)) {
      shell.openPath(parent);
      return true;
    }
  }
  return false;
}

function normalizedTheme(value) {
  return value === "dark" ? "dark" : "light";
}

function themeBackground(value) {
  return normalizedTheme(value) === "dark" ? DARK_BACKGROUND : LIGHT_BACKGROUND;
}

function persist(jobs) {
  store.saveJobs(jobs);
}

function excludeTagIds() {
  const list = store.getSettings().blacklistedTags;
  if (!Array.isArray(list)) return [];
  return list.map((tag) => Number(tag && tag.id)).filter((id) => Number.isInteger(id) && id > 0);
}

function cleanBlacklistedTags(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const result = [];
  for (const entry of value) {
    const id = Number(entry && entry.id);
    const name = String((entry && entry.name) || "").trim().slice(0, 120);
    if (!Number.isInteger(id) || id <= 0 || !name || seen.has(id)) continue;
    seen.add(id);
    result.push({ id, name });
    if (result.length >= 100) break;
  }
  return result;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1080,
    height: 760,
    minWidth: 320,
    minHeight: 500,
    backgroundColor: themeBackground(store.getSettings().theme),
    title: "RyuuDM",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "..", "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.loadFile(path.join(__dirname, "..", "renderer", "index.html"));

  mainWindow.webContents.on("did-fail-load", (_event, code, description, url) => {
    log.error("Renderer failed to load: " + code + " " + description + " " + url);
  });

  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    log.error("Renderer process gone: " + details.reason);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file:")) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

async function fetchReleaseFeed(url) {
  const response = await httpGetText(url, { timeout: 15000 });
  if (!response || response.status < 200 || response.status >= 300) {
    throw new Error(
      "Release feed returned HTTP " + (response && response.status ? response.status : "error")
    );
  }
  return response.text;
}

function createUpdateService() {
  const mode = detectUpdateMode({ isPackaged: app.isPackaged, env: process.env });
  return new UpdateService({
    mode,
    currentVersion: app.getVersion(),
    updater: mode === "installed" ? autoUpdater : null,
    fetchReleaseText: fetchReleaseFeed,
    openReleasePage: (url) => shell.openExternal(url),
    onState: (state) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("update:state", state);
      }
    },
    log,
  });
}

function clearUpdateCheckTimers() {
  if (updateCheckTimer) {
    clearTimeout(updateCheckTimer);
    updateCheckTimer = null;
  }
  if (updateIntervalTimer) {
    clearInterval(updateIntervalTimer);
    updateIntervalTimer = null;
  }
}

function syncUpdateCheckSchedule() {
  clearUpdateCheckTimers();
  if (!updateService || !store || !store.getSettings().autoCheckUpdates) return;
  if (updateService.mode === "dev") return;
  updateCheckTimer = setTimeout(() => {
    updateCheckTimer = null;
    if (updateService) {
      updateService.checkForUpdates().catch((error) => {
        log.error("Update check failed", error);
      });
    }
  }, UPDATE_CHECK_DELAY);
  updateIntervalTimer = setInterval(() => {
    if (updateService) {
      updateService.checkForUpdates().catch((error) => {
        log.error("Update check failed", error);
      });
    }
  }, UPDATE_CHECK_INTERVAL);
}

async function applyNetworkNow() {
  const requested = normalizeNetwork(store.getSettings().network);
  let proxyUrl = "";
  let failure = "";

  if (requested.mode === "builtin-bypass") {
    if (activeBypass && activeBypass.dohProvider !== requested.dohProvider) {
      await stopBypassProxy();
      activeBypass = null;
    }
    if (!activeBypass) {
      try {
        activeBypass = await startBypassProxy({ dohProvider: requested.dohProvider });
      } catch (error) {
        failure = error.message || "Built-in proxy could not start.";
        log.error("Built-in bypass proxy could not start", error);
      }
    }
    if (activeBypass) proxyUrl = activeBypass.url;
  }

  if (requested.mode === "custom-proxy") {
    const error = validateNetwork(requested);
    if (error) {
      failure = error;
      log.warn("Custom proxy is not configured: " + error);
    } else {
      proxyUrl = requested.customProxyUrl;
    }
  }

  const effective = proxyUrl ? requested.mode : "direct";
  try {
    if (!session.defaultSession) throw new Error("Session is not ready");
    if (effective === "direct") {
      await session.defaultSession.setProxy({ mode: "direct" });
    } else {
      await session.defaultSession.setProxy({
        mode: "fixed_servers",
        proxyRules:
          effective === "custom-proxy" ? chromiumProxyRules(proxyUrl) : proxyUrl,
      });
    }
    if (typeof session.defaultSession.closeAllConnections === "function") {
      await session.defaultSession.closeAllConnections();
    }
  } catch (error) {
    failure = failure || error.message || "Could not apply the proxy.";
    log.error("Could not apply session proxy", error);
  }

  if (effective !== "builtin-bypass" && activeBypass) {
    await stopBypassProxy();
    activeBypass = null;
  }

  setCurlNetwork({ proxyUrl: effective === "direct" ? "" : proxyUrl });
  if (downloader) {
    downloader.setNetwork({
      mode: effective,
      proxyUrl,
      proxyDownloads: requested.proxyDownloads,
    });
  }
  activeNetwork = {
    mode: effective,
    proxyUrl,
    proxyDownloads: requested.proxyDownloads,
  };

  if (effective === "direct") {
    log.info("Network mode: direct");
  } else if (effective === "builtin-bypass") {
    log.info("Network mode: builtin-bypass on 127.0.0.1:" + activeBypass.port);
  } else {
    log.info("Network mode: custom-proxy via " + redactProxy(proxyUrl));
  }

  return { ...activeNetwork, error: failure };
}

function applyNetworkSettings() {
  const run = networkApplyQueue.then(applyNetworkNow);
  networkApplyQueue = run.catch(() => {});
  return run;
}

function safeNetworkError(message) {
  let text = String(message || "Connection failed");
  if (activeNetwork.proxyUrl) {
    text = text.split(activeNetwork.proxyUrl).join(redactProxy(activeNetwork.proxyUrl));
  }
  return text.replace(/\/\/[^:@/\s]+:[^@/\s]+@/g, "//redacted@");
}

function registerIpc() {
  ipcMain.handle("app:version", () => app.getVersion());

  ipcMain.handle("update:state", () => (updateService ? updateService.getState() : null));
  ipcMain.handle("update:check", () =>
    updateService ? updateService.checkForUpdates() : null
  );
  ipcMain.handle("update:download", () =>
    updateService ? updateService.downloadUpdate() : null
  );
  ipcMain.handle("update:install", () =>
    updateService ? updateService.installUpdate() : false
  );
  ipcMain.handle("update:open-release", () =>
    updateService ? updateService.openUpdateRelease() : false
  );

  ipcMain.handle("settings:get", () => store.getSettings());

  ipcMain.handle("settings:update", async (_event, patch) => {
    const allowed = {};
    if (patch && typeof patch.downloadDir === "string") allowed.downloadDir = patch.downloadDir;
    if (patch && Array.isArray(patch.hostPriority)) {
      allowed.hostPriority = patch.hostPriority.filter((entry) => typeof entry === "string");
    }
    if (patch && Array.isArray(patch.blacklistedTags)) {
      allowed.blacklistedTags = cleanBlacklistedTags(patch.blacklistedTags);
    }
    if (patch && Array.isArray(patch.fallbackSources)) {
      allowed.fallbackSources = normalizeFallbackSources(patch.fallbackSources);
    }
    if (patch && typeof patch.hasSeenWelcome === "boolean") {
      allowed.hasSeenWelcome = patch.hasSeenWelcome;
    }
    if (patch && patch.downloadConcurrency !== undefined) {
      allowed.downloadConcurrency = normalizeConcurrency(patch.downloadConcurrency);
    }
    if (patch && typeof patch.autoExtract === "boolean") {
      allowed.autoExtract = normalizeAutoExtract(patch.autoExtract);
    }
    if (patch && typeof patch.keepArchives === "boolean") {
      allowed.keepArchives = normalizeKeepArchives(patch.keepArchives);
    }
    if (patch && typeof patch.autoCheckUpdates === "boolean") {
      allowed.autoCheckUpdates = normalizeAutoCheckUpdates(patch.autoCheckUpdates);
    }
    if (patch && Array.isArray(patch.favorites)) {
      allowed.favorites = normalizeFavorites(patch.favorites);
    }
    if (patch && Array.isArray(patch.filterPresets)) {
      allowed.filterPresets = normalizeFilterPresets(patch.filterPresets);
    }
    if (patch && (patch.theme === "light" || patch.theme === "dark")) {
      allowed.theme = patch.theme;
    }
    if (patch && patch.network && typeof patch.network === "object") {
      const network = normalizeNetwork(patch.network);
      const error = validateNetwork(network);
      if (error) throw new Error(error);
      allowed.network = network;
    }

    const settings = store.updateSettings(allowed);
    if (allowed.theme) {
      nativeTheme.themeSource = allowed.theme;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setBackgroundColor(themeBackground(allowed.theme));
      }
    }
    if (allowed.network) await applyNetworkSettings();
    if ("autoCheckUpdates" in allowed) syncUpdateCheckSchedule();
    if ("downloadConcurrency" in allowed && downloader) downloader.pump();
    return settings;
  });

  ipcMain.handle("dialog:choose-dir", async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "Choose download folder",
      defaultPath: store.getSettings().downloadDir,
      properties: ["openDirectory", "createDirectory"],
    });
    if (result.canceled || !result.filePaths.length) return null;
    return store.updateSettings({ downloadDir: result.filePaths[0] }).downloadDir;
  });

  ipcMain.handle("jobs:get", () => downloader.snapshot());

  ipcMain.handle("library:list", async () =>
    libraryStore ? libraryStore.listWithAvailability() : []
  );

  ipcMain.handle("library:remove", (_event, key) => {
    if (!libraryStore) return false;
    const removed = libraryStore.remove(String(key || ""));
    if (removed) broadcastLibraryUpdate();
    return removed;
  });

  ipcMain.handle("library:open-folder", (_event, key) => {
    if (!libraryStore) return false;
    const entry = libraryStore.get(String(key || ""));
    return entry ? openLibraryEntryFolder(entry) : false;
  });

  ipcMain.handle("library:open-source", (_event, key) => {
    if (!libraryStore) return false;
    const entry = libraryStore.get(String(key || ""));
    if (!entry) return false;
    try {
      const url = new URL(entry.sourceUrl || entry.input);
      if (url.protocol !== "http:" && url.protocol !== "https:") return false;
      shell.openExternal(url.href);
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle("library:extract", (_event, key) => {
    if (!libraryStore) throw new Error("Library is not ready.");
    const entry = libraryStore.get(String(key || ""));
    if (!entry) throw new Error("This game is no longer in your library.");
    const job = downloader.queueExtraction(entry);
    return { id: job.id };
  });

  ipcMain.handle("library:check-updates", (_event, options) =>
    checkSavedUpdates(Boolean(options === true || (options && options.retryFailed)))
  );

  ipcMain.handle("discover:home", () => homeSections(excludeTagIds()));

  ipcMain.handle("game:details", (_event, input) => getGameDetails(input));

  ipcMain.handle("network:test", async () => {
    await networkApplyQueue;
    const started = Date.now();

    try {
      const response = await httpGetText("https://www.ryuugames.com/", {
        timeout: 15000,
      });
      const latency = Date.now() - started;
      if (isChallengePage(response.status, response.text)) {
        throw new Error("Ryuugames returned a challenge page.");
      }
      if (response.status < 200 || response.status >= 400) {
        throw new Error("Ryuugames returned HTTP " + response.status);
      }

      log.info(
        "Network test passed in " + latency + " ms (" + activeNetwork.mode + ")"
      );
      return {
        ok: true,
        latency,
        status: response.status,
        mode: activeNetwork.mode,
      };
    } catch (error) {
      const latency = Date.now() - started;
      const message = safeNetworkError(
        error && error.message ? error.message : "Connection failed"
      );
      log.warn(
        "Network test failed after " +
          latency +
          " ms (" +
          activeNetwork.mode +
          "): " +
          message
      );
      return {
        ok: false,
        latency,
        error: message,
        mode: activeNetwork.mode,
      };
    }
  });

  ipcMain.handle("discover:tags", (_event, query) =>
    searchTags(typeof query === "string" ? query : "")
  );

  ipcMain.handle("discover:browse", (_event, options) => {
    const safe = options && typeof options === "object" ? options : {};
    return browse({
      query: typeof safe.query === "string" ? safe.query : "",
      sort: typeof safe.sort === "string" ? safe.sort : "updated",
      page: Number(safe.page) || 1,
      categories: Array.isArray(safe.categories) ? safe.categories : [],
      tags: Array.isArray(safe.tags) ? safe.tags : [],
      tagMatch: typeof safe.tagMatch === "string" ? safe.tagMatch : "all",
      minViews: Number(safe.minViews) || 0,
      excludeTags: excludeTagIds(),
    });
  });

  ipcMain.handle("sources:search", (_event, query) =>
    searchSourceOptions(downloader.engine, store.getSettings(), query)
  );

  ipcMain.handle("sources:resolve", (_event, sourceId, candidate) =>
    resolveSourceOption(downloader.engine, sourceId, candidate)
  );

  ipcMain.handle("job:add", (_event, input, options) => {
    const value = String(input || "").trim();
    if (!value) throw new Error("Paste a link first");
    if (!isSupportedLink(value)) {
      throw new Error("Only Ryuugames pages and supported mirror links work here");
    }
    const preferred = normalizePreferredSource(value, options);
    const result = preferred
      ? downloader.addFromSource(value, preferred)
      : downloader.add(value);
    return {
      id: result.job.id,
      duplicate: result.duplicate,
      applied: Boolean(result.applied),
    };
  });

  ipcMain.handle("job:pause", (_event, id) => downloader.pause(id));
  ipcMain.handle("job:resume", (_event, id) => downloader.resume(id));
  ipcMain.handle("job:retry", (_event, id, options) =>
    downloader.retry(id, {
      host: options && typeof options.host === "string" ? options.host : "",
    })
  );
  ipcMain.handle("job:remove", (_event, id) => downloader.remove(id));
  ipcMain.handle("queue:pause-all", () => downloader.pauseAll());
  ipcMain.handle("queue:resume-all", () => downloader.resumeAll());
  ipcMain.handle("queue:clear-finished", () => downloader.clearFinished());

  ipcMain.handle("shell:open-external", (_event, value) => {
    try {
      const url = new URL(String(value || "").trim());
      if (url.protocol !== "http:" && url.protocol !== "https:") return false;
      if (!isKnownSourcePageUrl(url.href)) return false;
      shell.openExternal(url.href);
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle("clipboard:write", (_event, value) => {
    clipboard.writeText(String(value == null ? "" : value).slice(0, 1000));
    return true;
  });

  ipcMain.handle("job:open-folder", (_event, id) => {
    const job = downloader.jobs.get(id);
    if (!job) return false;
    if (job.extractDir && fs.existsSync(job.extractDir)) {
      shell.openPath(job.extractDir);
    } else if (job.filePath && fs.existsSync(job.filePath)) {
      if (fs.statSync(job.filePath).isDirectory()) shell.openPath(job.filePath);
      else shell.showItemInFolder(job.filePath);
    } else {
      shell.openPath(store.getSettings().downloadDir);
    }
    return true;
  });

  ipcMain.handle("job:open-url", (_event, id) => {
    const job = downloader.jobs.get(id);
    if (job && job.input) shell.openExternal(job.input);
  });

  ipcMain.handle("shell:open-downloads", () => {
    shell.openPath(store.getSettings().downloadDir);
  });

  ipcMain.handle("shell:open-logs", () => {
    const dir = log.getLogDir();
    if (!dir) return false;
    shell.openPath(dir);
    return true;
  });
}

async function start() {
  log.init(app.getPath("userData"));
  log.info("RyuuDM " + app.getVersion() + " starting on " + process.platform);

  store = new Store(app.getPath("userData"), app.getPath("downloads"));
  const startingNetwork = normalizeNetwork(store.getSettings().network);
  if (
    startingNetwork.mode === "builtin-bypass" &&
    typeof app.configureHostResolver === "function"
  ) {
    try {
      app.configureHostResolver({
        enableBuiltInResolver: true,
        secureDnsMode: "secure",
        secureDnsServers: [startingNetwork.dohProvider],
      });
      log.info("Secure DNS configured with " + startingNetwork.dohProvider);
    } catch (error) {
      log.warn("Could not configure secure DNS", error);
    }
  }

  nativeTheme.themeSource = normalizedTheme(store.getSettings().theme);
  downloader = new Downloader({
    getSettings: () => store.getSettings(),
    getParentWindow: () => mainWindow,
  });
  downloader.restore(store.loadJobs());
  libraryStore = new Library(app.getPath("userData"));
  libraryStore.load();
  libraryStore.seedFromJobs(downloader.snapshot());
  downloader.on("update", (jobs) => {
    persist(jobs);
    updateTaskbarProgress(jobs);
    const fresh = freshCompletedJobs(jobs);
    if (fresh.length) recordFreshCompletions(fresh);
    notifyCompletedJobs(jobs);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("jobs:update", jobs);
    }
  });

  registerIpc();
  updateService = createUpdateService();
  await applyNetworkSettings();
  createWindow();
  syncUpdateCheckSchedule();
  downloader.pump();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}

if (process.platform === "win32") {
  app.setAppUserModelId(APP_ID);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(start).catch((error) => {
    log.error("Startup failed", error);
  });
}

app.on("before-quit", () => {
  if (store) store.flushJobs();
});

app.on("will-quit", () => {
  clearUpdateCheckTimers();
  if (updateService) {
    updateService.dispose();
    updateService = null;
  }
  stopBypassProxy();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

process.on("uncaughtExceptionMonitor", (error) => {
  log.error("Uncaught exception", error);
});

process.on("unhandledRejection", (reason) => {
  log.error(
    "Unhandled rejection",
    reason instanceof Error ? reason : new Error(String(reason))
  );
});
