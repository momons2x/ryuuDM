const { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme } = require("electron");
const path = require("node:path");

const { Store } = require("./store");
const { Downloader } = require("./downloader");
const { browse, homeSections, searchTags } = require("./discover");

let mainWindow = null;
let store = null;
let downloader = null;

function persist(jobs) {
  store.saveJobs(jobs);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1080,
    height: 760,
    minWidth: 320,
    minHeight: 500,
    backgroundColor: "#ffffff",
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

  mainWindow.webContents.on("did-fail-load", (_event, code, description) => {
    console.error("[renderer] failed to load: " + code + " " + description);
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
    return store.updateSettings(allowed);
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

  ipcMain.handle("discover:home", () => homeSections());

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
    });
  });

  ipcMain.handle("job:add", (_event, input) => {
    const value = String(input || "").trim();
    if (!value) throw new Error("Paste a link first");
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
}

app.whenReady().then(() => {
  nativeTheme.themeSource = "light";
  store = new Store(app.getPath("userData"), app.getPath("downloads"));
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
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
