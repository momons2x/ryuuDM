const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  shell,
  nativeTheme,
  session,
} = require("electron");
const path = require("node:path");
const fs = require("node:fs");

const { Store } = require("./store");
const { Downloader, isSupportedLink } = require("./downloader");
const { browse, homeSections, searchTags } = require("./discover");
const { getGameDetails } = require("./ryuugames");
const { httpGetText, isChallengePage, setCurlNetwork } = require("./curl");
const {
  normalizeNetwork,
  validateNetwork,
  chromiumProxyRules,
  redactProxy,
} = require("./network/config");
const { startBypassProxy, stopBypassProxy } = require("./network/bypass-proxy");
const log = require("./log");

const APP_ID = "com.momons2x.ryuudm";
const LIGHT_BACKGROUND = "#ffffff";
const DARK_BACKGROUND = "#14101b";

let mainWindow = null;
let store = null;
let downloader = null;
let activeBypass = null;
let activeNetwork = { mode: "builtin-bypass", proxyUrl: "", proxyDownloads: false };
let networkApplyQueue = Promise.resolve();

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
    if (patch && typeof patch.hasSeenWelcome === "boolean") {
      allowed.hasSeenWelcome = patch.hasSeenWelcome;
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

  ipcMain.handle("job:add", (_event, input) => {
    const value = String(input || "").trim();
    if (!value) throw new Error("Paste a link first");
    if (!isSupportedLink(value)) {
      throw new Error("Only Ryuugames pages and supported mirror links work here");
    }
    const job = downloader.createJob(value);
    return { id: job.id };
  });

  ipcMain.handle("job:pause", (_event, id) => downloader.pause(id));
  ipcMain.handle("job:resume", (_event, id) => downloader.resume(id));
  ipcMain.handle("job:retry", (_event, id) => downloader.retry(id));
  ipcMain.handle("job:remove", (_event, id) => downloader.remove(id));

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
  downloader = new Downloader({ getSettings: () => store.getSettings() });
  downloader.restore(store.loadJobs());
  downloader.on("update", (jobs) => {
    persist(jobs);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("jobs:update", jobs);
    }
  });

  registerIpc();
  await applyNetworkSettings();
  createWindow();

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
