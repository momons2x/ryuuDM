const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { Store } = require("../src/main/store");
const { Library, LIBRARY_VERSION } = require("../src/main/library");
const { SCHEMA_VERSIONS } = require("../src/main/data-migrations");
const { backupFile, listBackupFiles } = require("../src/main/data-files");
const {
  SOURCE_IDS,
  defaultFallbackSources,
  enabledSourceIds,
  normalizeFallbackSources,
} = require("../src/main/sources/registry");

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-migration-"));
const downloads = path.join(temp, "Downloads");

const legacySettings = {
  downloadDir: path.join(temp, "old-downloads"),
  hostPriority: ["Mediafire", "PixelDrain"],
  theme: "dark",
  hasSeenWelcome: true,
};
fs.writeFileSync(path.join(temp, "settings.json"), JSON.stringify(legacySettings), "utf8");

const legacyJob = {
  id: "job_old",
  input: "https://www.ryuugames.com/some-game/",
  title: "Some Game",
  status: "completed",
  createdAt: 1,
  updatedAt: 2,
};
fs.writeFileSync(path.join(temp, "jobs.json"), JSON.stringify([legacyJob]), "utf8");

const legacyLibrary = {
  version: 1,
  entries: [
    {
      key: "ryuugames.com/some-game",
      input: "https://www.ryuugames.com/some-game/",
      title: "Some Game",
      host: "Mediafire",
      downloadedAt: 2,
      updatedAt: 2,
    },
  ],
};
fs.writeFileSync(path.join(temp, "library.json"), JSON.stringify(legacyLibrary), "utf8");

const store = new Store(temp, downloads);
const settings = store.getSettings();
assert.equal(settings.schemaVersion, SCHEMA_VERSIONS.settings);
assert.equal(settings.theme, "dark");
assert.equal(settings.hasSeenWelcome, true);
assert.deepEqual(settings.fallbackSources, defaultFallbackSources());
assert.equal(
  enabledSourceIds(settings).join(","),
  SOURCE_IDS.join(",")
);

const storedSettings = JSON.parse(fs.readFileSync(path.join(temp, "settings.json"), "utf8"));
assert.equal(storedSettings.schemaVersion, 1);
assert.deepEqual(storedSettings.fallbackSources, defaultFallbackSources());
assert.ok(listBackupFiles(path.join(temp, "settings.json")).length >= 1);

const jobs = store.loadJobs();
assert.equal(jobs.length, 1);
assert.equal(jobs[0].id, "job_old");
const storedJobs = JSON.parse(fs.readFileSync(path.join(temp, "jobs.json"), "utf8"));
assert.equal(storedJobs.schemaVersion, SCHEMA_VERSIONS.jobs);
assert.equal(storedJobs.jobs.length, 1);
assert.ok(listBackupFiles(path.join(temp, "jobs.json")).length >= 1);

const library = new Library(temp);
const entries = library.load();
assert.equal(entries.length, 1);
assert.equal(entries[0].sourceId, "ryuugames");
assert.equal(entries[0].sourceLabel, "Ryuugames");
assert.equal(entries[0].sourceUrl, "https://www.ryuugames.com/some-game/");
assert.equal(entries[0].archivePassword, "ryuugames.com");
const storedLibrary = JSON.parse(fs.readFileSync(path.join(temp, "library.json"), "utf8"));
assert.equal(storedLibrary.version, LIBRARY_VERSION);
assert.ok(listBackupFiles(path.join(temp, "library.json")).length >= 1);

const corruptDir = path.join(temp, "corrupt");
fs.mkdirSync(corruptDir, { recursive: true });
const corruptPath = path.join(corruptDir, "settings.json");
fs.writeFileSync(corruptPath, JSON.stringify({ schemaVersion: 1, theme: "dark" }), "utf8");
backupFile(corruptPath, 1000);
fs.writeFileSync(corruptPath, "{broken", "utf8");
const recoveredStore = new Store(corruptDir, downloads);
assert.equal(recoveredStore.getSettings().theme, "dark");
assert.equal(recoveredStore.getSettings().schemaVersion, 1);

const normalized = normalizeFallbackSources([
  { id: "kimochi", enabled: false },
  { id: "unknown", enabled: true },
  { id: "wwx", enabled: true },
  { id: "wwx", enabled: false },
]);
assert.deepEqual(normalized, [
  { id: "kimochi", enabled: false },
  { id: "wwx", enabled: true },
  { id: "otomi", enabled: false },
]);
assert.deepEqual(normalizeFallbackSources(["otomi"]), [
  { id: "otomi", enabled: true },
  { id: "wwx", enabled: false },
  { id: "kimochi", enabled: false },
]);
assert.deepEqual(normalizeFallbackSources(null), []);

const savedJobs = [];
store.saveJobs(savedJobs);
store.flushJobs();
const emptyJobsFile = JSON.parse(fs.readFileSync(path.join(temp, "jobs.json"), "utf8"));
assert.equal(emptyJobsFile.schemaVersion, 1);
assert.ok(Array.isArray(emptyJobsFile.jobs));

fs.rmSync(temp, { recursive: true, force: true });
console.log("PASS data migration");
