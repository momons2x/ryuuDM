const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("ryuudm", {
  getVersion: () => ipcRenderer.invoke("app:version"),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  updateSettings: (patch) => ipcRenderer.invoke("settings:update", patch),
  chooseDir: () => ipcRenderer.invoke("dialog:choose-dir"),

  getUpdateState: () => ipcRenderer.invoke("update:state"),
  checkForUpdates: () => ipcRenderer.invoke("update:check"),
  downloadUpdate: () => ipcRenderer.invoke("update:download"),
  installUpdate: () => ipcRenderer.invoke("update:install"),
  openUpdateRelease: () => ipcRenderer.invoke("update:open-release"),

  getJobs: () => ipcRenderer.invoke("jobs:get"),
  searchSources: (query) => ipcRenderer.invoke("sources:search", query),
  resolveSource: (sourceId, candidate) =>
    ipcRenderer.invoke("sources:resolve", sourceId, candidate || {}),
  addJob: (input, options) => ipcRenderer.invoke("job:add", input, options || {}),
  pauseJob: (id) => ipcRenderer.invoke("job:pause", id),
  resumeJob: (id) => ipcRenderer.invoke("job:resume", id),
  retryJob: (id, options) => ipcRenderer.invoke("job:retry", id, options || {}),
  removeJob: (id) => ipcRenderer.invoke("job:remove", id),
  pauseAllJobs: () => ipcRenderer.invoke("queue:pause-all"),
  resumeAllJobs: () => ipcRenderer.invoke("queue:resume-all"),
  clearFinishedJobs: () => ipcRenderer.invoke("queue:clear-finished"),
  openFolder: (id) => ipcRenderer.invoke("job:open-folder", id),
  openUrl: (id) => ipcRenderer.invoke("job:open-url", id),
  openExternal: (url) => ipcRenderer.invoke("shell:open-external", url),
  copyText: (text) => ipcRenderer.invoke("clipboard:write", text),
  openDownloads: () => ipcRenderer.invoke("shell:open-downloads"),
  openLogs: () => ipcRenderer.invoke("shell:open-logs"),
  browseLibrary: (options) => ipcRenderer.invoke("discover:browse", options),
  homeSections: () => ipcRenderer.invoke("discover:home"),
  searchTags: (query) => ipcRenderer.invoke("discover:tags", query),
  getGameDetails: (input) => ipcRenderer.invoke("game:details", input),
  testNetwork: () => ipcRenderer.invoke("network:test"),

  getLibrary: () => ipcRenderer.invoke("library:list"),
  removeLibraryEntry: (key) => ipcRenderer.invoke("library:remove", key),
  openLibraryFolder: (key) => ipcRenderer.invoke("library:open-folder", key),
  openLibrarySource: (key) => ipcRenderer.invoke("library:open-source", key),
  extractLibraryEntry: (key) => ipcRenderer.invoke("library:extract", key),
  checkLibraryUpdates: (options) =>
    ipcRenderer.invoke("library:check-updates", options || {}),

  onJobs: (callback) => {
    const listener = (_event, jobs) => callback(jobs);
    ipcRenderer.on("jobs:update", listener);
    return () => ipcRenderer.removeListener("jobs:update", listener);
  },
  onLibraryUpdate: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("library:update", listener);
    return () => ipcRenderer.removeListener("library:update", listener);
  },
  onUpdateState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on("update:state", listener);
    return () => ipcRenderer.removeListener("update:state", listener);
  },
});
