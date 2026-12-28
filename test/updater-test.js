const assert = require("node:assert");
const { EventEmitter } = require("node:events");

const {
  RELEASES_URL,
  RELEASE_FEED_URL,
  UpdateService,
  compareVersions,
  detectUpdateMode,
  isNewerVersion,
  isPrereleaseVersion,
  parseLatestYmlVersion,
} = require("../src/main/updater");

class FakeUpdater extends EventEmitter {
  constructor() {
    super();
    this.autoDownload = true;
    this.autoInstallOnAppQuit = true;
    this.allowPrerelease = true;
    this.checkCalls = 0;
    this.downloadCalls = 0;
    this.installs = [];
  }

  checkForUpdates() {
    this.checkCalls += 1;
    return Promise.resolve(null);
  }

  downloadUpdate() {
    this.downloadCalls += 1;
    return Promise.resolve([]);
  }

  quitAndInstall(...args) {
    this.installs.push(args);
  }
}

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

(async function main() {
  assert.equal(compareVersions("0.6.0", "0.5.1"), 1);
  assert.equal(compareVersions("0.5.1", "0.5.1"), 0);
  assert.equal(compareVersions("0.5.1", "0.6.0"), -1);
  assert.equal(compareVersions("1.0.0", "0.9.9"), 1);
  assert.equal(compareVersions("0.6.0", "0.6.0-beta.1"), 1);
  assert.equal(compareVersions("0.6.0-beta.2", "0.6.0-beta.1"), 1);
  assert.equal(compareVersions("not-a-version", "0.5.1"), null);
  assert.equal(isNewerVersion("0.6.0", "0.5.1"), true);
  assert.equal(isNewerVersion("0.5.1", "0.5.1"), false);
  assert.equal(isNewerVersion("0.6.0-beta.1", "0.5.1"), false);
  assert.equal(isPrereleaseVersion("0.6.0-beta.1"), true);
  assert.equal(isPrereleaseVersion("0.6.0"), false);
  assert.equal(parseLatestYmlVersion("version: 0.6.0\r\npath: Setup.exe"), "0.6.0");
  assert.equal(parseLatestYmlVersion("version: '0.6.1'"), "0.6.1");
  assert.equal(parseLatestYmlVersion("path: Setup.exe"), "");

  assert.equal(detectUpdateMode({ isPackaged: false, env: {} }), "dev");
  assert.equal(
    detectUpdateMode({
      isPackaged: true,
      env: { PORTABLE_EXECUTABLE_FILE: "C:\\RyuuDM-portable.exe" },
    }),
    "portable"
  );
  assert.equal(
    detectUpdateMode({
      isPackaged: true,
      env: { PORTABLE_EXECUTABLE_DIR: "C:\\Downloads" },
    }),
    "portable"
  );
  assert.equal(detectUpdateMode({ isPackaged: true, env: {} }), "installed");

  const dev = new UpdateService({
    mode: "dev",
    currentVersion: "0.5.1",
    fetchReleaseText: async () => "version: 9.9.9",
  });
  assert.equal(dev.getState().status, "unsupported");
  assert.equal(dev.getState().mode, "dev");
  await dev.checkForUpdates();
  assert.equal(dev.getState().status, "unsupported");
  assert.equal(dev.installUpdate(), false);
  dev.dispose();

  const installed = new UpdateService({
    mode: "installed",
    currentVersion: "0.5.1",
    updater: new FakeUpdater(),
    log: { info() {}, warn() {}, error() {} },
  });
  const updater = installed.updater;
  assert.equal(updater.autoDownload, false, "updates wait for user confirmation");
  assert.equal(updater.autoInstallOnAppQuit, false);
  assert.equal(updater.allowPrerelease, false);
  assert.equal(installed.getState().status, "idle");
  assert.equal(installed.installUpdate(), false);

  await installed.checkForUpdates();
  assert.equal(updater.checkCalls, 1);
  assert.equal(installed.getState().status, "checking");
  await installed.checkForUpdates();
  assert.equal(updater.checkCalls, 1, "overlapping checks are ignored");

  updater.emit("update-available", {
    version: "0.6.0",
    releaseName: "RyuuDM 0.6.0",
    releaseNotes: "<p>Queue fixes &amp; faster retries</p>",
  });
  assert.equal(installed.getState().status, "available");
  assert.equal(installed.getState().availableVersion, "0.6.0");
  assert.equal(installed.getState().releaseName, "RyuuDM 0.6.0");
  assert.equal(installed.getState().releaseNotes, "Queue fixes & faster retries");
  assert.equal(updater.downloadCalls, 0, "no download starts without confirmation");
  await installed.checkForUpdates();
  assert.equal(updater.checkCalls, 2, "an explicit check can run again");
  assert.equal(updater.downloadCalls, 0, "checking again still does not download");
  updater.emit("update-available", { version: "0.6.0" });
  assert.equal(installed.getState().status, "available");

  installed.downloadUpdate();
  assert.equal(updater.downloadCalls, 1);
  assert.equal(installed.getState().status, "downloading");
  updater.emit("download-progress", {
    percent: 42.6,
    transferred: 426,
    total: 1000,
  });
  assert.equal(installed.getState().percent, 43);
  assert.equal(installed.getState().transferred, 426);
  assert.equal(installed.getState().total, 1000);
  assert.equal(installed.installUpdate(), false, "cannot install before download finishes");
  updater.emit("update-downloaded", { version: "0.6.0" });
  assert.equal(installed.getState().status, "ready");
  assert.equal(installed.getState().percent, 100);
  assert.equal(installed.installUpdate(), true);
  assert.deepEqual(updater.installs, [[false, true]]);
  installed.dispose();

  const current = new UpdateService({
    mode: "installed",
    currentVersion: "0.5.1",
    updater: new FakeUpdater(),
    log: { info() {}, warn() {}, error() {} },
  });
  await current.checkForUpdates();
  current.updater.emit("update-not-available", { version: "0.5.1" });
  assert.equal(current.getState().status, "up-to-date");
  current.dispose();

  const checkError = new UpdateService({
    mode: "installed",
    currentVersion: "0.5.1",
    updater: new FakeUpdater(),
    log: { info() {}, warn() {}, error() {} },
  });
  await checkError.checkForUpdates();
  checkError.updater.emit("error", new Error("offline"));
  assert.equal(checkError.getState().status, "error");
  assert.equal(checkError.getState().errorStage, "check");
  assert.match(checkError.getState().message, /Could not check/);
  await checkError.checkForUpdates();
  assert.equal(checkError.getState().status, "checking");
  checkError.dispose();

  const downloadError = new UpdateService({
    mode: "installed",
    currentVersion: "0.5.1",
    updater: new FakeUpdater(),
    log: { info() {}, warn() {}, error() {} },
  });
  await downloadError.checkForUpdates();
  downloadError.updater.emit("update-available", { version: "0.6.0" });
  downloadError.downloadUpdate();
  downloadError.updater.emit("error", new Error("connection reset"));
  assert.equal(downloadError.getState().status, "error");
  assert.equal(downloadError.getState().errorStage, "download");
  assert.equal(downloadError.getState().availableVersion, "0.6.0");
  assert.match(downloadError.getState().message, /could not be downloaded/);
  downloadError.downloadUpdate();
  assert.equal(downloadError.getState().status, "downloading");
  assert.equal(downloadError.updater.downloadCalls, 2, "download can be retried");
  downloadError.dispose();

  const feed = { text: "version: 0.6.0\npath: RyuuDM-Setup-0.6.0.exe" };
  const opened = [];
  const portable = new UpdateService({
    mode: "portable",
    currentVersion: "0.5.1",
    fetchReleaseText: async (url) => {
      assert.equal(url, RELEASE_FEED_URL);
      return feed.text;
    },
    openReleasePage: (url) => opened.push(url),
    log: { info() {}, warn() {}, error() {} },
  });
  const portableState = await portable.checkForUpdates();
  assert.equal(portableState.status, "available");
  assert.equal(portableState.availableVersion, "0.6.0");
  assert.equal(portable.getState().mode, "portable");
  assert.equal(portable.openUpdateRelease(), true);
  assert.deepEqual(opened, [RELEASES_URL]);
  portable.downloadUpdate();
  assert.equal(portable.getState().status, "available", "portable builds do not download in app");

  feed.text = "version: 0.5.1\npath: RyuuDM-Setup-0.5.1.exe";
  assert.equal((await portable.checkForUpdates()).status, "up-to-date");
  feed.text = "version: 0.7.0-beta.1\npath: RyuuDM-Setup-0.7.0-beta.1.exe";
  assert.equal((await portable.checkForUpdates()).status, "up-to-date");
  feed.text = "path: missing-version";
  assert.equal((await portable.checkForUpdates()).status, "error");
  feed.text = "version: 0.6.0\npath: Setup.exe";
  assert.equal((await portable.checkForUpdates()).status, "available");
  portable.dispose();

  const brokenPortable = new UpdateService({
    mode: "portable",
    currentVersion: "0.5.1",
    fetchReleaseText: async () => {
      throw new Error("offline");
    },
    log: { info() {}, warn() {}, error() {} },
  });
  assert.equal((await brokenPortable.checkForUpdates()).status, "error");
  assert.equal(brokenPortable.getState().errorStage, "check");
  brokenPortable.dispose();

  const rejects = new UpdateService({
    mode: "installed",
    currentVersion: "0.5.1",
    updater: new FakeUpdater(),
    log: { info() {}, warn() {}, error() {} },
  });
  rejects.updater.checkForUpdates = () => Promise.reject(new Error("network down"));
  await rejects.checkForUpdates();
  await flush();
  assert.equal(rejects.getState().status, "error");
  rejects.dispose();

  console.log("updater tests passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
