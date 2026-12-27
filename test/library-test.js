const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { Library, LIBRARY_VERSION } = require("../src/main/library");
const { linkKey, isRyuugamesPage, hostFromUrl } = require("../src/main/links");

assert.equal(
  linkKey("https://www.ryuugames.com/Game-One/#screens"),
  linkKey("http://ryuugames.com/game-one")
);
assert.notEqual(
  linkKey("https://mega.nz/file/abc"),
  linkKey("https://mega.nz/file/xyz")
);
assert.notEqual(
  linkKey("https://www.ryuugames.com/game-one/"),
  linkKey("https://mega.nz/file/abc")
);
assert.equal(isRyuugamesPage("https://www.ryuugames.com/game-one/"), true);
assert.equal(isRyuugamesPage("https://mega.nz/file/abc"), false);
assert.equal(isRyuugamesPage("javascript:alert(1)"), false);
assert.equal(hostFromUrl("https://www.ryuugames.com/game/"), "ryuugames.com");

const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-library-"));
const cleanup = () => fs.rmSync(directory, { recursive: true, force: true });

async function main() {
try {
  const first = new Library(directory);
  first.load();
  assert.equal(first.existed, false);
  assert.deepEqual(first.list(), []);

  const seeded = first.seedFromJobs(
    [
      {
        status: "completed",
        input: "https://www.ryuugames.com/Game-One/",
        title: "Game One",
        host: "MEGA",
        sizeText: "1 GB",
        archivePath: "C:\\dl\\one.zip",
        filePath: "C:\\dl\\one",
        extractDir: "C:\\dl\\one",
        extractWarning: "",
        updatedAt: 1000,
      },
      {
        status: "completed",
        input: "https://mega.nz/file/abc",
        title: "Direct A",
        host: "MEGA",
        filePath: "C:\\dl\\a.zip",
        extractWarning: "Archive extraction failed: bad password",
        updatedAt: 1100,
      },
      {
        status: "failed",
        input: "https://www.ryuugames.com/failed/",
        title: "Failed",
        updatedAt: 1200,
      },
      {
        status: "completed",
        input: "https://www.ryuugames.com/game-one",
        title: "Game One newer",
        host: "MEGA",
        filePath: "C:\\dl\\one-v2",
        updatedAt: 2000,
      },
    ],
    5000
  );

  assert.equal(seeded.length, 2);
  assert.equal(first.existed, true);
  const pageKey = linkKey("https://www.ryuugames.com/game-one/");
  const page = seeded.find((entry) => entry.key === pageKey);
  const directKey = linkKey("https://mega.nz/file/abc");
  const direct = seeded.find((entry) => entry.key === directKey);
  assert.ok(page, "page game seeded");
  assert.ok(direct, "direct link seeded separately");
  assert.equal(page.key, pageKey);
  assert.equal(page.title, "Game One newer");
  assert.equal(page.downloadedAt, 2000, "latest completion wins for duplicate links");
  assert.equal(page.sourcePostId, 0);
  assert.equal(direct.extractWarning, "Archive extraction failed: bad password");
  assert.equal(direct.archivePath, "C:\\dl\\a.zip");
  assert.equal(first.get("missing"), null);

  const raw = JSON.parse(fs.readFileSync(path.join(directory, "library.json"), "utf8"));
  assert.equal(raw.version, LIBRARY_VERSION);
  assert.equal(raw.entries.length, 2);

  const second = new Library(directory);
  second.load();
  assert.equal(second.existed, true);
  assert.equal(second.list().length, 2);
  const afterNoSeed = second.seedFromJobs(
    [
      {
        status: "completed",
        input: "https://www.ryuugames.com/removed/",
        title: "Should not appear",
        updatedAt: 3000,
      },
    ],
    6000
  );
  assert.equal(afterNoSeed.length, 2, "existing library is never reseeded");

  assert.equal(second.remove(pageKey), true);
  assert.equal(second.remove(pageKey), false);
  assert.equal(second.list().length, 1);

  const third = new Library(directory);
  third.load();
  assert.deepEqual(
    third.list().map((entry) => entry.key),
    [directKey],
    "removal persists and is not resurrected"
  );

  const badDir = path.join(directory, "bad");
  fs.mkdirSync(badDir);
  fs.writeFileSync(path.join(badDir, "library.json"), "{not-json", "utf8");
  const corrupt = new Library(badDir);
  corrupt.load();
  assert.equal(corrupt.existed, true);
  assert.deepEqual(corrupt.list(), []);
  assert.deepEqual(corrupt.seedFromJobs([], 7000), [], "corrupt library is not reseeded");

  const filesDir = path.join(directory, "files");
  fs.mkdirSync(filesDir);
  const zipPath = path.join(filesDir, "game.zip");
  fs.writeFileSync(zipPath, "zip");
  const extractedDir = path.join(filesDir, "game");
  fs.mkdirSync(extractedDir);
  const looseFile = path.join(filesDir, "game.bin");
  fs.writeFileSync(looseFile, "data");

  const availabilityLib = new Library(path.join(directory, "availability"));
  availabilityLib.load();
  const pageUrl = (name) => "https://www.ryuugames.com/" + name + "/";
  availabilityLib.upsertCompletion(
    {
      status: "completed",
      input: pageUrl("needs-extract"),
      title: "Needs Extract",
      filePath: zipPath,
      archivePath: zipPath,
      extractWarning: "Archive extraction failed: password protected",
    },
    10
  );
  availabilityLib.upsertCompletion(
    {
      status: "completed",
      input: pageUrl("ready-dir"),
      title: "Ready Dir",
      filePath: extractedDir,
      archivePath: zipPath,
      extractDir: extractedDir,
    },
    20
  );
  availabilityLib.upsertCompletion(
    {
      status: "completed",
      input: pageUrl("ready-file"),
      title: "Ready File",
      filePath: looseFile,
    },
    30
  );
  availabilityLib.upsertCompletion(
    {
      status: "completed",
      input: pageUrl("missing"),
      title: "Missing",
      filePath: path.join(filesDir, "gone"),
    },
    40
  );

  const withAvailability = await availabilityLib.listWithAvailability();
  const byTitle = Object.fromEntries(withAvailability.map((entry) => [entry.title, entry]));
  assert.equal(byTitle["Needs Extract"].availability.state, "needs-extraction");
  assert.equal(byTitle["Needs Extract"].availability.archiveExists, true);
  assert.equal(byTitle["Ready Dir"].availability.state, "ready");
  assert.equal(byTitle["Ready File"].availability.state, "ready");
  assert.equal(byTitle["Missing"].availability.state, "missing");
  assert.equal(byTitle["Ready Dir"].sourcePage, true);
  assert.equal(byTitle["Ready Dir"].sourceHost, "ryuugames.com");

  const sourceLib = new Library(path.join(directory, "source"));
  sourceLib.load();
  const sourceUrl = "https://www.ryuugames.com/source-game/";
  const sourceKey = linkKey(sourceUrl);
  sourceLib.upsertCompletion(
    {
      status: "completed",
      input: sourceUrl,
      title: "Source Game",
      filePath: looseFile,
      archivePath: zipPath,
    },
    100
  );

  const mismatched = sourceLib.setSourceMeta(
    sourceKey,
    { postId: 42, title: "Other", modifiedAt: "2026-01-01T00:00:00", size: "100 MB" },
    { expectedDownloadedAt: 999, now: 200 }
  );
  assert.equal(mismatched.sourcePostId, 0, "stale metadata does not overwrite newer completion");
  assert.equal(mismatched.sourceModifiedAt, "");

  const enriched = sourceLib.setSourceMeta(
    sourceKey,
    {
      postId: 42,
      title: "Source Game",
      modifiedAt: "2026-01-01T00:00:00",
      size: "100 MB",
      cover: "https://www.ryuugames.com/cover.jpg",
    },
    { expectedDownloadedAt: 100, now: 300 }
  );
  assert.equal(enriched.sourcePostId, 42);
  assert.equal(enriched.sourceModifiedAt, "2026-01-01T00:00:00");
  assert.equal(enriched.sourceSize, "100 MB");
  assert.equal(enriched.cover, "https://www.ryuugames.com/cover.jpg");

  const same = sourceLib.recordCheck(
    sourceKey,
    {
      latest: {
        postId: 42,
        title: "Source Game",
        modifiedAt: "2026-01-01T00:00:00",
        size: "100 MB",
      },
      updateAvailable: false,
      reason: "",
      checkedAt: 400,
    },
    400
  );
  assert.equal(same.updateAvailable, false);
  assert.equal(same.lastCheckedAt, 400);

  const changed = sourceLib.recordCheck(
    sourceKey,
    {
      latest: {
        postId: 42,
        title: "Source Game",
        modifiedAt: "2026-02-01T10:30:00",
        size: "1.2 GB",
      },
      updateAvailable: true,
      reason: "modified",
      checkedAt: 500,
    },
    500
  );
  assert.equal(changed.updateAvailable, true);
  assert.equal(changed.updateReason, "modified");
  assert.equal(changed.sourceModifiedAt, "2026-01-01T00:00:00", "baseline stays until re-download");
  assert.equal(changed.latestModifiedAt, "2026-02-01T10:30:00");
  assert.equal(changed.latestSize, "1.2 GB");

  const failed = sourceLib.recordCheck(sourceKey, { error: "Network down", checkedAt: 600 }, 600);
  assert.equal(failed.lastCheckError, "Network down");
  assert.equal(failed.updateAvailable, true, "an existing update flag survives a failed later check");
  assert.equal(failed.lastCheckedAt, 600);

  sourceLib.upsertCompletion(
    {
      status: "completed",
      input: sourceUrl,
      title: "Source Game",
      filePath: extractedDir,
      archivePath: zipPath,
      extractDir: extractedDir,
    },
    700
  );
  const redownloaded = sourceLib.get(sourceKey);
  assert.equal(redownloaded.updateAvailable, false);
  assert.equal(redownloaded.sourceModifiedAt, "");
  assert.equal(redownloaded.lastCheckedAt, 0);
  assert.equal(redownloaded.lastCheckError, "");
  assert.equal(redownloaded.downloadedAt, 700);

  const extractUrl = "https://www.ryuugames.com/extract-watch/";
  const extractKey = linkKey(extractUrl);
  sourceLib.upsertCompletion(
    {
      status: "completed",
      input: extractUrl,
      title: "Extract Watch",
      filePath: zipPath,
      archivePath: zipPath,
      extractWarning: "Could not extract the archive: file is busy",
    },
    800
  );
  sourceLib.setSourceMeta(
    extractKey,
    {
      postId: 91,
      title: "Extract Watch",
      modifiedAt: "2026-03-01T00:00:00",
      size: "2 GB",
    },
    { expectedDownloadedAt: 800, now: 810 }
  );
  sourceLib.recordCheck(
    extractKey,
    {
      latest: {
        postId: 91,
        title: "Extract Watch",
        modifiedAt: "2026-04-01T12:00:00",
        size: "2 GB",
      },
      updateAvailable: true,
      reason: "modified",
      checkedAt: 820,
    },
    820
  );
  sourceLib.upsertCompletion(
    {
      status: "completed",
      input: extractUrl,
      title: "Extract Watch",
      filePath: extractedDir,
      archivePath: zipPath,
      extractDir: extractedDir,
      extractionOnly: true,
    },
    900
  );
  const preserved = sourceLib.get(extractKey);
  assert.equal(preserved.downloadedAt, 800, "extraction-only completion keeps the download date");
  assert.equal(preserved.sourcePostId, 91);
  assert.equal(preserved.sourceModifiedAt, "2026-03-01T00:00:00");
  assert.equal(preserved.lastCheckedAt, 820);
  assert.equal(preserved.updateAvailable, true);
  assert.equal(preserved.updateReason, "modified");
  assert.equal(preserved.latestModifiedAt, "2026-04-01T12:00:00");
  assert.equal(preserved.extractDir, extractedDir);
  assert.equal(preserved.archivePath, zipPath);
  assert.equal(preserved.extractWarning, "");

  const reloaded = new Library(path.join(directory, "source"));
  reloaded.load();
  assert.equal(reloaded.get(sourceKey).updateAvailable, false);
  assert.equal(reloaded.get(sourceKey).downloadedAt, 700);
  assert.equal(reloaded.get(sourceKey).cover, "https://www.ryuugames.com/cover.jpg");
} finally {
  cleanup();
}

console.log("library tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
