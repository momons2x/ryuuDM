const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { Library } = require("../src/main/library");
const { linkKey } = require("../src/main/links");
const { normalizeFavorite, normalizeFavorites } = require("../src/main/preferences");
const {
  evaluateSourceChange,
  applyFavoriteCheckResult,
  applyFavoriteCheckError,
  isSourceTimestampNewer,
} = require("../src/main/source-updates");
const {
  runSavedUpdateCheck,
  collectTargets,
  failedTargetKeys,
  cleanCheckError,
} = require("../src/main/saved-updates");

assert.equal(isSourceTimestampNewer("2026-02-01T00:00:00", "2026-02-01"), false);
assert.equal(isSourceTimestampNewer("2026-02-01T00:00:00", "2026-02-01T00:00:00"), false);
assert.equal(isSourceTimestampNewer("2026-02-01T08:00:00", "2026-02-01T07:00:00"), true);
assert.equal(isSourceTimestampNewer("2026-02-01T07:00:00", "2026-02-01T08:00:00"), false);
assert.equal(isSourceTimestampNewer("2025-12-31T23:00:00", "2026-01-01T00:00:00"), false);
assert.equal(
  cleanCheckError(
    new Error(
      "curl: (35) schannel: next InitializeSecurityContext failed: SEC_E_CERT_EXPIRED (0x80090328) - The received certificate has expired."
    )
  ),
  "The source certificate has expired."
);
assert.equal(
  cleanCheckError(new Error("curl: (28) Operation timed out")),
  "The source could not be reached."
);
assert.equal(cleanCheckError(new Error("HTTP 503 from upstream")), "HTTP 503 from upstream");
assert.equal(isSourceTimestampNewer("", "2026-01-01"), false);

assert.deepEqual(
  evaluateSourceChange(
    { postId: 0, modifiedAt: "", size: "", title: "" },
    { postId: 1, modifiedAt: "2026-01-01T00:00:00", size: "1 GB", title: "Game" }
  ),
  { updateAvailable: false, reason: "", hadBaseline: false }
);
assert.equal(
  evaluateSourceChange(
    { postId: 10, modifiedAt: "2026-01-01T00:00:00", size: "1 GB", title: "Game" },
    { postId: 11, modifiedAt: "2026-01-01T00:00:00", size: "1 GB", title: "Game" }
  ).reason,
  "post"
);
assert.equal(
  evaluateSourceChange(
    { postId: 10, modifiedAt: "2026-01-01T00:00:00", size: "1 GB", title: "Game" },
    { postId: 10, modifiedAt: "2026-01-02T00:00:00", size: "1 GB", title: "Game" }
  ).reason,
  "modified"
);
assert.equal(
  evaluateSourceChange(
    { postId: 10, modifiedAt: "2026-01-01T00:00:00", size: "1 GB", title: "Game" },
    { postId: 10, modifiedAt: "2026-01-01T00:00:00", size: "2 GB", title: "Game" }
  ).reason,
  "size"
);
assert.equal(
  evaluateSourceChange(
    { postId: 10, modifiedAt: "2026-01-01T00:00:00", size: "1 GB", title: "Game" },
    { postId: 10, modifiedAt: "2026-01-01T00:00:00", size: "1 GB", title: "Game Plus" }
  ).reason,
  "title"
);
assert.equal(
  evaluateSourceChange(
    { postId: 10, modifiedAt: "2026-01-01T00:00:00", size: "1 GB", title: "Game" },
    { postId: 10, modifiedAt: "2025-12-31T00:00:00", size: "1 GB", title: "Game" }
  ).updateAvailable,
  false
);

const freshFavorite = normalizeFavorite(
  { url: "https://www.ryuugames.com/fresh/", postId: 3, title: "Fresh", addedAt: 1 },
  1
);
const firstChecked = applyFavoriteCheckResult(
  freshFavorite,
  { postId: 3, title: "Fresh", modifiedAt: "2026-03-01T00:00:00", size: "400 MB" },
  500
);
assert.equal(firstChecked.updateAvailable, false, "first check only establishes a baseline");
assert.equal(firstChecked.sourceModifiedAt, "2026-03-01T00:00:00");
assert.equal(firstChecked.sourceSize, "400 MB");
assert.equal(firstChecked.lastCheckedAt, 500);

const failedFavorite = applyFavoriteCheckError(firstChecked, "Network down", 600);
assert.equal(failedFavorite.lastCheckError, "Network down");
assert.equal(failedFavorite.sourceModifiedAt, "2026-03-01T00:00:00");
assert.equal(failedFavorite.updateAvailable, false);

async function main() {
const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-updates-"));
try {
  const lib = new Library(directory);
  lib.load();
  const alphaUrl = "https://www.ryuugames.com/alpha/";
  const betaUrl = "https://www.ryuugames.com/beta/";
  const gammaUrl = "https://www.ryuugames.com/gamma/";
  const directUrl = "https://mega.nz/file/not-a-page";
  const alphaKey = linkKey(alphaUrl);
  const betaKey = linkKey(betaUrl);
  const gammaKey = linkKey(gammaUrl);

  lib.seedFromJobs(
    [
      {
        status: "completed",
        input: alphaUrl,
        title: "Alpha",
        filePath: path.join(directory, "alpha"),
        updatedAt: 1000,
      },
      {
        status: "completed",
        input: betaUrl,
        title: "Beta",
        filePath: path.join(directory, "beta"),
        updatedAt: 2000,
      },
      {
        status: "completed",
        input: directUrl,
        title: "Direct",
        filePath: path.join(directory, "direct.bin"),
        updatedAt: 3000,
      },
    ],
    4000
  );

  lib.setSourceMeta(
    alphaKey,
    { postId: 50, title: "Alpha", modifiedAt: "2026-01-01T00:00:00", size: "100 MB" },
    { expectedDownloadedAt: 1000, now: 4100 }
  );
  lib.setSourceMeta(
    betaKey,
    { postId: 60, title: "Beta", modifiedAt: "2026-01-01T00:00:00", size: "500 MB" },
    { expectedDownloadedAt: 2000, now: 4100 }
  );
  assert.equal(lib.get(alphaKey).sourceModifiedAt, "2026-01-01T00:00:00");
  assert.equal(lib.get(betaKey).sourceSize, "500 MB");

  let favorites = normalizeFavorites(
    [
      {
        url: alphaUrl,
        postId: 50,
        title: "Alpha",
        addedAt: 1,
        sourceModifiedAt: "2026-01-01T00:00:00",
        sourceSize: "100 MB",
        sourceTitle: "Alpha",
      },
      {
        url: betaUrl,
        postId: 60,
        title: "Beta",
        addedAt: 1,
        sourceModifiedAt: "2026-01-01",
        sourceSize: "500 MB",
        sourceTitle: "Beta",
      },
      {
        url: gammaUrl,
        postId: 70,
        title: "Gamma",
        addedAt: 1,
        sourceModifiedAt: "2026-01-01T00:00:00",
        sourceSize: "300 MB",
        sourceTitle: "Gamma",
      },
    ],
    1
  );
  const store = {
    getSettings() {
      return { favorites: favorites.map((favorite) => ({ ...favorite })) };
    },
    updateSettings(patch) {
      if (Array.isArray(patch.favorites)) {
        favorites = normalizeFavorites(patch.favorites, 9000);
      }
    },
  };

  assert.equal(collectTargets(lib, store).length, 3, "direct downloads are not check targets");
  assert.deepEqual(
    collectTargets(lib, store)
      .map((target) => target.key)
      .sort(),
    [alphaKey, betaKey, gammaKey].sort(),
    "one target per normalized URL even when both saved and favorited"
  );
  assert.equal(failedTargetKeys(lib, store).size, 0);

  const calls = [];
  const errors = [];
  const progress = [];
  const beforeFavorites = favorites.map((favorite) => ({ ...favorite }));
  let gammaFails = true;

  const fetchSource = async (target) => {
    calls.push(target.key);
    if (target.key === alphaKey) {
      return {
        postId: 50,
        title: "Alpha",
        modifiedAt: "2026-02-01T00:00:00",
        size: "1 GB",
      };
    }
    if (target.key === betaKey) {
      return {
        postId: 60,
        title: "Beta",
        modifiedAt: "2026-01-01T00:00:00",
        size: "700 MB",
      };
    }
    if (target.key === gammaKey) {
      if (gammaFails) {
        errors.push("gamma failed");
        throw new Error("HTTP 503 from upstream");
      }
      return {
        postId: 70,
        title: "Gamma",
        modifiedAt: "2026-01-01T00:00:00",
        size: "300 MB",
      };
    }
    throw new Error("direct hosts must not be checked: " + target.url);
  };

  const firstRun = await runSavedUpdateCheck({
    library: lib,
    store,
    fetchSource,
    delay: 0,
    now: () => 5000,
    onProgress: (value) => progress.push(value),
  });

  assert.deepEqual(firstRun, { total: 3, checked: 3, changed: 2, failed: 1 });
  assert.deepEqual(errors, ["gamma failed"]);
  assert.equal(calls.length, 3, "shared URL is fetched once");
  assert.equal(calls.filter((key) => key === alphaKey).length, 1);
  assert.equal(calls.includes(linkKey(directUrl)), false, "direct downloads are skipped");
  assert.deepEqual(progress[0], { total: 3, checked: 0, changed: 0, failed: 0 });
  assert.deepEqual(progress[progress.length - 1], {
    total: 3,
    checked: 3,
    changed: 2,
    failed: 1,
  });

  const alphaEntry = lib.get(alphaKey);
  assert.equal(alphaEntry.updateAvailable, true);
  assert.equal(alphaEntry.updateReason, "modified");
  assert.equal(alphaEntry.latestModifiedAt, "2026-02-01T00:00:00");
  assert.equal(alphaEntry.latestSize, "1 GB");
  assert.equal(alphaEntry.lastCheckedAt, 5000);
  assert.equal(alphaEntry.lastCheckError, "");
  assert.equal(alphaEntry.sourceModifiedAt, "2026-01-01T00:00:00");

  const betaEntry = lib.get(betaKey);
  assert.equal(betaEntry.updateAvailable, true);
  assert.equal(betaEntry.updateReason, "size");
  assert.equal(betaEntry.latestSize, "700 MB");
  assert.equal(betaEntry.sourceSize, "500 MB");

  const directEntry = lib.get(linkKey(directUrl));
  assert.equal(directEntry.lastCheckedAt, 0, "direct entry untouched");

  const byKey = Object.fromEntries(favorites.map((favorite) => [linkKey(favorite.url), favorite]));
  assert.equal(byKey[alphaKey].updateAvailable, true);
  assert.equal(byKey[alphaKey].updateReason, "modified");
  assert.equal(byKey[alphaKey].lastCheckedAt, 5000);
  assert.equal(byKey[alphaKey].lastCheckError, "");
  assert.equal(byKey[betaKey].updateAvailable, true);
  assert.equal(byKey[betaKey].updateReason, "size");
  assert.equal(byKey[gammaKey].lastCheckError, "HTTP 503 from upstream");
  assert.equal(byKey[gammaKey].updateAvailable, false);
  assert.equal(byKey[gammaKey].lastCheckedAt, 5000);
  assert.equal(byKey[gammaKey].sourceSize, "300 MB", "failed check keeps baseline");
  assert.equal(beforeFavorites[0].updateAvailable, false, "stored favorites are not mutated in place");
  assert.equal(beforeFavorites[0].lastCheckedAt, 0);

  assert.deepEqual([...failedTargetKeys(lib, store)], [gammaKey]);

  const retryCalls = [];
  gammaFails = false;
  const secondRun = await runSavedUpdateCheck({
    library: lib,
    store,
    retryFailed: true,
    delay: 0,
    now: () => 6000,
    fetchSource: async (target) => {
      retryCalls.push(target.key);
      return fetchSource(target);
    },
  });

  assert.deepEqual(secondRun, { total: 1, checked: 1, changed: 0, failed: 0 });
  assert.deepEqual(retryCalls, [gammaKey], "failed-only retry checks just the failed target");
  assert.equal(lib.get(alphaKey).lastCheckedAt, 5000, "successful library entry is not rechecked");
  assert.equal(lib.get(betaKey).lastCheckedAt, 5000);
  assert.equal(failedTargetKeys(lib, store).size, 0);

  const gammaFavorite = favorites.find((favorite) => linkKey(favorite.url) === gammaKey);
  assert.equal(gammaFavorite.lastCheckError, "");
  assert.equal(gammaFavorite.lastCheckedAt, 6000);
  assert.equal(gammaFavorite.sourceSize, "300 MB");
  assert.equal(gammaFavorite.updateAvailable, false);

  const reloaded = new Library(directory);
  reloaded.load();
  assert.equal(reloaded.get(alphaKey).updateAvailable, true);
  assert.equal(reloaded.get(alphaKey).latestSize, "1 GB");
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
}

console.log("update-check tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
