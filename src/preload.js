const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("ryuudm", {
  getVersion: () => ipcRenderer.invoke("app:version"),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  updateSettings: (patch) => ipcRenderer.invoke("settings:update", patch),
  chooseDir: () => ipcRenderer.invoke("dialog:choose-dir"),

  getJobs: () => ipcRenderer.invoke("jobs:get"),
  addJob: (input) => ipcRenderer.invoke("job:add", input),
  pauseJob: (id) => ipcRenderer.invoke("job:pause", id),
  resumeJob: (id) => ipcRenderer.invoke("job:resume", id),
  retryJob: (id) => ipcRenderer.invoke("job:retry", id),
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

  onJobs: (callback) => {
    const listener = (_event, jobs) => callback(jobs);
    ipcRenderer.on("jobs:update", listener);
    return () => ipcRenderer.removeListener("jobs:update", listener);
  },
});
