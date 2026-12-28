const CONCURRENCY_MIN = 1;
const CONCURRENCY_MAX = 5;
const DEFAULT_CONCURRENCY = 2;
const MAX_FAVORITES = 500;
const MAX_PRESETS = 50;
const MAX_PRESET_TAGS = 20;
const MAX_PRESET_CATEGORIES = 10;
const PRESET_SORTS = new Set(["updated", "newest", "views", "popular7"]);
const RYUUGAMES_HOST = /(^|\.)ryuugames\.com$/i;

function preferenceDefaults() {
  return {
    downloadConcurrency: DEFAULT_CONCURRENCY,
    autoExtract: true,
    keepArchives: false,
    autoCheckUpdates: true,
    favorites: [],
    filterPresets: [],
  };
}

function cleanText(value, limit) {
  return String(value == null ? "" : value)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function normalizeConcurrency(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return DEFAULT_CONCURRENCY;
  return Math.min(CONCURRENCY_MAX, Math.max(CONCURRENCY_MIN, Math.round(number)));
}

function normalizeAutoExtract(value) {
  return value !== false;
}

function normalizeKeepArchives(value) {
  return value === true;
}

function normalizeAutoCheckUpdates(value) {
  return value !== false;
}

function normalizeGameUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    if (!RYUUGAMES_HOST.test(url.hostname)) return "";
    url.hash = "";
    return url.href;
  } catch {
    return "";
  }
}

function gameKey(value) {
  try {
    const url = new URL(String(value || "").trim());
    const host = url.hostname.replace(/^www\./i, "").toLowerCase();
    if (!RYUUGAMES_HOST.test(host)) return "";
    return (host + url.pathname.replace(/\/+$/, "")).toLowerCase();
  } catch {
    return "";
  }
}

function normalizeFavorite(entry, now = Date.now()) {
  if (!entry || typeof entry !== "object") return null;
  const url = normalizeGameUrl(entry.url);
  if (!url) return null;

  const postId = Number(entry.postId);
  const views = Number(entry.views);
  const addedAt = Number(entry.addedAt);
  const lastCheckedAt = Number(entry.lastCheckedAt);
  const updateReason = ["post", "modified", "size", "title"].includes(entry.updateReason)
    ? entry.updateReason
    : "";
  const updateAvailable = Boolean(entry.updateAvailable && updateReason);
  const languages = Array.isArray(entry.languages)
    ? [...new Set(entry.languages.map((item) => cleanText(item, 40)).filter(Boolean))].slice(0, 8)
    : [];

  return {
    url,
    postId: Number.isInteger(postId) && postId > 0 ? postId : 0,
    title: cleanText(entry.title, 300) || "Game",
    image: String(entry.image || "").trim().slice(0, 1000),
    languages,
    updatedAt: String(entry.updatedAt || "").trim().slice(0, 40),
    updatedLabel: cleanText(entry.updatedLabel, 80),
    views: Number.isFinite(views) && views > 0 ? Math.round(views) : 0,
    addedAt: Number.isFinite(addedAt) && addedAt > 0 ? addedAt : now,
    sourceModifiedAt: cleanText(entry.sourceModifiedAt, 80),
    sourceSize: cleanText(entry.sourceSize, 60),
    sourceTitle: cleanText(entry.sourceTitle, 300),
    lastCheckedAt:
      Number.isFinite(lastCheckedAt) && lastCheckedAt > 0 ? Math.round(lastCheckedAt) : 0,
    lastCheckError: cleanText(entry.lastCheckError, 500),
    updateAvailable,
    updateReason: updateAvailable ? updateReason : "",
    latestModifiedAt: updateAvailable ? cleanText(entry.latestModifiedAt, 80) : "",
    latestSize: updateAvailable ? cleanText(entry.latestSize, 60) : "",
  };
}

function normalizeFavorites(value, now = Date.now()) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const result = [];
  for (const entry of value) {
    const favorite = normalizeFavorite(entry, now);
    if (!favorite) continue;
    const key = gameKey(favorite.url);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(favorite);
    if (result.length >= MAX_FAVORITES) break;
  }
  return result;
}

function normalizePresetTags(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const tags = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const id = Number(entry.id);
    const name = cleanText(entry.name, 120);
    if (!Number.isInteger(id) || id <= 0 || !name || seen.has(id)) continue;
    seen.add(id);
    tags.push({ id, name });
    if (tags.length >= MAX_PRESET_TAGS) break;
  }
  return tags;
}

function normalizePresetCategories(value) {
  if (!Array.isArray(value)) return [];
  const categories = [];
  for (const entry of value) {
    const id = Number(entry);
    if (!Number.isInteger(id) || id <= 0 || categories.includes(id)) continue;
    categories.push(id);
    if (categories.length >= MAX_PRESET_CATEGORIES) break;
  }
  return categories;
}

function normalizeFilterPreset(entry, now = Date.now()) {
  if (!entry || typeof entry !== "object") return null;
  const name = cleanText(entry.name, 60);
  if (!name) return null;

  const createdAt = Number(entry.createdAt);
  const minViews = Number(entry.minViews);
  const id = cleanText(entry.id, 64) || "preset_" + now.toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  const sort = PRESET_SORTS.has(entry.sort) ? entry.sort : "updated";

  return {
    id,
    name,
    query: String(entry.query == null ? "" : entry.query).trim().slice(0, 120),
    sort,
    categories: normalizePresetCategories(entry.categories),
    tags: normalizePresetTags(entry.tags),
    tagMatch: entry.tagMatch === "any" ? "any" : "all",
    minViews: Number.isFinite(minViews) && minViews > 0 ? Math.min(1000000000, Math.round(minViews)) : 0,
    createdAt: Number.isFinite(createdAt) && createdAt > 0 ? createdAt : now,
  };
}

function normalizeFilterPresets(value, now = Date.now()) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const result = [];
  for (const entry of value) {
    const preset = normalizeFilterPreset(entry, now);
    if (!preset || seen.has(preset.id)) continue;
    seen.add(preset.id);
    result.push(preset);
    if (result.length >= MAX_PRESETS) break;
  }
  return result;
}

module.exports = {
  CONCURRENCY_MIN,
  CONCURRENCY_MAX,
  DEFAULT_CONCURRENCY,
  MAX_FAVORITES,
  MAX_PRESETS,
  preferenceDefaults,
  normalizeConcurrency,
  normalizeAutoExtract,
  normalizeKeepArchives,
  normalizeAutoCheckUpdates,
  normalizeGameUrl,
  gameKey,
  normalizeFavorite,
  normalizeFavorites,
  normalizeFilterPreset,
  normalizeFilterPresets,
};
