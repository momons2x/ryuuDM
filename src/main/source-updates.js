const UPDATE_REASONS = new Set(["post", "modified", "size", "title"]);

function cleanText(value, limit) {
  return String(value == null ? "" : value)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function normalizeLatestSource(value) {
  const source = value && typeof value === "object" ? value : {};
  const postId = Number(source.postId);
  return {
    postId: Number.isInteger(postId) && postId > 0 ? postId : 0,
    title: cleanText(source.title, 300),
    modifiedAt: cleanText(source.modifiedAt, 80),
    size: cleanText(source.size, 60),
  };
}

function baselineFromLibraryEntry(entry) {
  return {
    postId: Number(entry && entry.sourcePostId) || 0,
    modifiedAt: cleanText(entry && entry.sourceModifiedAt, 80),
    size: cleanText(entry && entry.sourceSize, 60),
    title: cleanText(entry && entry.sourceTitle, 300),
  };
}

function baselineFromFavorite(favorite) {
  return {
    postId: Number(favorite && favorite.postId) || 0,
    modifiedAt: cleanText(favorite && favorite.sourceModifiedAt, 80),
    size: cleanText(favorite && favorite.sourceSize, 60),
    title: cleanText(favorite && favorite.sourceTitle, 300),
  };
}

function parseSourceTimestamp(value) {
  const text = String(value || "").trim();
  const match = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::\d{2})?)?/.exec(text);
  if (!match) return null;
  const ms = Date.parse(text);
  return {
    date: match[1],
    hasTime: Boolean(match[2]),
    ms: Number.isFinite(ms) ? ms : null,
  };
}

function isSourceTimestampNewer(latest, baseline) {
  const next = parseSourceTimestamp(latest);
  const previous = parseSourceTimestamp(baseline);
  if (!next || !previous) return false;
  if (next.date !== previous.date) return next.date > previous.date;
  if (next.hasTime && previous.hasTime && next.ms !== null && previous.ms !== null) {
    return next.ms > previous.ms;
  }
  return false;
}

function normalizeComparableText(value) {
  return String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function normalizeComparableSize(value) {
  return normalizeComparableText(value).replace(/\s+/g, "");
}

function hasSourceBaseline(baseline) {
  return Boolean(baseline && (baseline.modifiedAt || baseline.size || baseline.title));
}

function evaluateSourceChange(rawBaseline, rawLatest) {
  const baseline = {
    postId: Number(rawBaseline && rawBaseline.postId) || 0,
    modifiedAt: cleanText(rawBaseline && rawBaseline.modifiedAt, 80),
    size: cleanText(rawBaseline && rawBaseline.size, 60),
    title: cleanText(rawBaseline && rawBaseline.title, 300),
  };
  const latest = normalizeLatestSource(rawLatest);

  if (!hasSourceBaseline(baseline)) {
    return { updateAvailable: false, reason: "", hadBaseline: false };
  }

  let reason = "";
  if (baseline.postId > 0 && latest.postId > 0 && baseline.postId !== latest.postId) {
    reason = "post";
  } else if (isSourceTimestampNewer(latest.modifiedAt, baseline.modifiedAt)) {
    reason = "modified";
  } else if (
    baseline.size &&
    latest.size &&
    normalizeComparableSize(baseline.size) !== normalizeComparableSize(latest.size)
  ) {
    reason = "size";
  } else if (
    baseline.title &&
    latest.title &&
    normalizeComparableText(baseline.title) !== normalizeComparableText(latest.title)
  ) {
    reason = "title";
  }

  return { updateAvailable: Boolean(reason), reason, hadBaseline: true };
}

function applyFavoriteCheckResult(favorite, rawLatest, now = Date.now()) {
  const latest = normalizeLatestSource(rawLatest);
  const outcome = evaluateSourceChange(baselineFromFavorite(favorite), latest);

  if (outcome.updateAvailable) {
    return {
      ...favorite,
      lastCheckedAt: now,
      lastCheckError: "",
      updateAvailable: true,
      updateReason: UPDATE_REASONS.has(outcome.reason) ? outcome.reason : "",
      latestModifiedAt: latest.modifiedAt,
      latestSize: latest.size,
    };
  }

  return {
    ...favorite,
    postId: latest.postId > 0 ? latest.postId : favorite.postId,
    sourceModifiedAt: latest.modifiedAt || favorite.sourceModifiedAt || "",
    sourceSize: latest.size || favorite.sourceSize || "",
    sourceTitle: latest.title || favorite.sourceTitle || favorite.title || "",
    lastCheckedAt: now,
    lastCheckError: "",
    updateAvailable: false,
    updateReason: "",
    latestModifiedAt: "",
    latestSize: "",
  };
}

function applyFavoriteCheckError(favorite, message, now = Date.now()) {
  return {
    ...favorite,
    lastCheckedAt: now,
    lastCheckError: cleanText(message, 500) || "Source check failed.",
  };
}

function resetFavoriteCompletion(favorite) {
  return {
    ...favorite,
    lastCheckedAt: 0,
    lastCheckError: "",
    updateAvailable: false,
    updateReason: "",
    latestModifiedAt: "",
    latestSize: "",
    sourceModifiedAt: "",
    sourceSize: "",
    sourceTitle: "",
  };
}

function applyFavoriteBaseline(favorite, rawMeta) {
  if (favorite.updateAvailable || Number(favorite.lastCheckedAt) > 0) return favorite;
  const meta = normalizeLatestSource(rawMeta);
  if (!meta.postId && !meta.modifiedAt && !meta.size && !meta.title) return favorite;
  return {
    ...favorite,
    postId: meta.postId > 0 ? meta.postId : favorite.postId,
    sourceModifiedAt: meta.modifiedAt,
    sourceSize: meta.size,
    sourceTitle: meta.title || favorite.sourceTitle || favorite.title || "",
  };
}

module.exports = {
  UPDATE_REASONS,
  cleanText,
  normalizeLatestSource,
  baselineFromLibraryEntry,
  baselineFromFavorite,
  parseSourceTimestamp,
  isSourceTimestampNewer,
  hasSourceBaseline,
  evaluateSourceChange,
  applyFavoriteCheckResult,
  applyFavoriteCheckError,
  resetFavoriteCompletion,
  applyFavoriteBaseline,
};
