const { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme } = require("electron");
const path = require("node:path");

const { Store } = require("./store");
const { Downloader, isSupportedLink } = require("./downloader");
const { browse, homeSections, searchTags } = require("./discover");
const { getGameDetails } = require("./ryuugames");
const log = require("./log");

const APP_ID = "com.momons2x.ryuudm";
const LIGHT_BACKGROUND = "#ffffff";
const DARK_BACKGROUND = "#14101b";

let mainWindow = null;
let store = null;
let downloader = null;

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

function registerIpc() {
  ipcMain.handle("app:version", () => app.getVersion());

  ipcMain.handle("settings:get", () => store.getSettings());

  ipcMain.handle("settings:update", (_event, patch) => {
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

    const settings = store.updateSettings(allowed);
    if (allowed.theme) {
      nativeTheme.themeSource = allowed.theme;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setBackgroundColor(themeBackground(allowed.theme));
      }
    }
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
    if (job.filePath && require("node:fs").existsSync(job.filePath)) {
      shell.showItemInFolder(job.filePath);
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

function start() {
  log.init(app.getPath("userData"));
  log.info("RyuuDM " + app.getVersion() + " starting on " + process.platform);

  store = new Store(app.getPath("userData"), app.getPath("downloads"));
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

  app.whenReady().then(start);
}

app.on("before-quit", () => {
  if (store) store.flushJobs();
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
