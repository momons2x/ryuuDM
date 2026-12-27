const { linkKey, isRyuugamesPage } = require("./links");
const {
  normalizeLatestSource,
  baselineFromLibraryEntry,
  baselineFromFavorite,
  evaluateSourceChange,
  applyFavoriteCheckResult,
  applyFavoriteCheckError,
} = require("./source-updates");

function cleanCheckError(error) {
  const message = String((error && error.message) || error || "Source check failed.")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
  if (!message) return "Source check failed.";
  if (/SEC_E_CERT_EXPIRED|certificate has expired|CERT_HAS_EXPIRED/i.test(message)) {
    return "The source certificate has expired.";
  }
  if (/schannel|SSL certificate problem|self-signed certificate|issuer certificate/i.test(message)) {
    return "The source connection could not be verified.";
  }
  if (/^curl: \(\d+\)|Failed to connect|Could not resolve host|Operation timed out/i.test(message)) {
    return "The source could not be reached.";
  }
  return message;
}

function currentFavorites(store) {
  const settings = store.getSettings() || {};
  return Array.isArray(settings.favorites) ? settings.favorites : [];
}

function collectTargets(library, store) {
  const targets = new Map();
  const entries = library.list();

  for (const entry of entries) {
    if (!isRyuugamesPage(entry.input)) continue;
    const key = entry.key || linkKey(entry.input);
    if (!key) continue;
    targets.set(key, {
      key,
      url: entry.input,
      postId: Number(entry.sourcePostId) || 0,
    });
  }

  for (const favorite of currentFavorites(store)) {
    if (!isRyuugamesPage(favorite.url)) continue;
    const key = linkKey(favorite.url);
    if (!key) continue;
    const existing = targets.get(key);
    if (existing) {
      if (!existing.postId && Number(favorite.postId) > 0) {
        existing.postId = Number(favorite.postId);
      }
    } else {
      targets.set(key, {
        key,
        url: favorite.url,
        postId: Number(favorite.postId) || 0,
      });
    }
  }

  return [...targets.values()];
}

function failedTargetKeys(library, store) {
  const keys = new Set();
  for (const entry of library.list()) {
    if (entry.lastCheckError) keys.add(entry.key || linkKey(entry.input));
  }
  for (const favorite of currentFavorites(store)) {
    if (favorite.lastCheckError) keys.add(linkKey(favorite.url));
  }
  return keys;
}

async function runSavedUpdateCheck({
  library,
  store,
  fetchSource,
  retryFailed = false,
  delay = 350,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = () => Date.now(),
  onProgress,
}) {
  let targets = collectTargets(library, store);
  if (retryFailed) {
    const failed = failedTargetKeys(library, store);
    targets = targets.filter((target) => failed.has(target.key));
  }

  if (onProgress) {
    onProgress({ total: targets.length, checked: 0, changed: 0, failed: 0 });
  }

  let checked = 0;
  let changed = 0;
  let failed = 0;

  for (let index = 0; index < targets.length; index += 1) {
    const target = targets[index];
    let latest = null;
    let error = "";

    try {
      latest = normalizeLatestSource(
        await fetchSource({
          url: target.url,
          postId: target.postId || 0,
          key: target.key,
        })
      );
      if (!latest.postId && !latest.modifiedAt && !latest.title) {
        throw new Error("The source page returned no usable details.");
      }
    } catch (caught) {
      error = cleanCheckError(caught);
    }

    const checkedAt = now();
    let targetChanged = false;

    const entry = library.get(target.key);
    if (entry) {
      if (error) {
        library.recordCheck(
          target.key,
          { error, checkedAt },
          checkedAt
        );
      } else {
        const outcome = evaluateSourceChange(
          baselineFromLibraryEntry(entry),
          latest
        );
        library.recordCheck(
          target.key,
          {
            latest,
            updateAvailable: outcome.updateAvailable,
            reason: outcome.reason,
            checkedAt,
          },
          checkedAt
        );
        if (outcome.updateAvailable) targetChanged = true;
      }
    }

    const favorites = currentFavorites(store);
    const favoriteIndex = favorites.findIndex(
      (favorite) => linkKey(favorite.url) === target.key
    );
    if (favoriteIndex !== -1) {
      const favorite = favorites[favoriteIndex];
      let updated;
      if (error) {
        updated = applyFavoriteCheckError(favorite, error, checkedAt);
      } else {
        const outcome = evaluateSourceChange(
          baselineFromFavorite(favorite),
          latest
        );
        updated = applyFavoriteCheckResult(favorite, latest, checkedAt);
        if (outcome.updateAvailable) targetChanged = true;
      }
      const next = favorites.slice();
      next[favoriteIndex] = updated;
      store.updateSettings({ favorites: next });
    }

    checked += 1;
    if (error) failed += 1;
    if (targetChanged) changed += 1;

    if (onProgress) {
      onProgress({
        total: targets.length,
        checked,
        changed,
        failed,
      });
    }

    if (delay > 0 && index < targets.length - 1) await sleep(delay);
  }

  return { total: targets.length, checked, changed, failed };
}

module.exports = {
  collectTargets,
  failedTargetKeys,
  cleanCheckError,
  runSavedUpdateCheck,
};
