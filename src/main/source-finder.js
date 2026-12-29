const {
  PRIMARY_SOURCE,
  SOURCE_IDS,
  isAllowedPageUrl,
  normalizeFallbackSources,
  sourceMeta,
} = require("./sources/registry");
const { isRyuugamesPage } = require("./links");

const MAX_QUERY_LENGTH = 120;
const MAX_TITLE_LENGTH = 300;
const SEARCH_LIMIT = 8;

function cleanText(value, limit) {
  return String(value == null ? "" : value)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function sourceSearchOrder(settings) {
  const raw = settings && settings.fallbackSources;
  if (!Array.isArray(raw)) return [...SOURCE_IDS];
  return normalizeFallbackSources(raw).map((entry) => entry.id);
}

function publicCandidate(sourceId, sourceLabel, candidate) {
  if (!candidate || typeof candidate !== "object") return null;
  const pageUrl =
    typeof candidate.pageUrl === "string" && isAllowedPageUrl(sourceId, candidate.pageUrl)
      ? candidate.pageUrl.trim()
      : "";
  if (!pageUrl) return null;
  const title = cleanText(candidate.title, MAX_TITLE_LENGTH);
  if (!title) return null;
  return {
    sourceId,
    sourceLabel,
    title,
    pageUrl,
    exact: Boolean(candidate.exact),
    strong: Boolean(candidate.strong),
  };
}

async function searchSourceOptions(engine, settings, value) {
  const query = cleanText(value, MAX_QUERY_LENGTH);
  if (query.length < 2) {
    return { query, results: [], candidates: [], errors: [] };
  }
  const sourceIds = sourceSearchOrder(settings);
  const found = await engine.searchSources(query, {
    sourceIds,
    limit: SEARCH_LIMIT,
  });
  const rawResults = Array.isArray(found && found.results) ? found.results : [];
  const bySource = new Map();
  for (const result of rawResults) {
    if (!result || !SOURCE_IDS.includes(result.sourceId)) continue;
    const meta = sourceMeta(result.sourceId);
    bySource.set(result.sourceId, {
      sourceId: meta.id,
      sourceLabel: meta.label,
      error: cleanText(result.error, 300),
      candidates: (Array.isArray(result.candidates) ? result.candidates : [])
        .map((candidate) => publicCandidate(meta.id, meta.label, candidate))
        .filter(Boolean),
    });
  }
  const results = sourceIds
    .map((sourceId) => bySource.get(sourceId))
    .filter(Boolean);
  return {
    query,
    results,
    candidates: results.flatMap((result) => result.candidates),
    errors: results
      .filter((result) => result.error)
      .map((result) => ({
        sourceId: result.sourceId,
        sourceLabel: result.sourceLabel,
        message: result.error,
      })),
  };
}

async function resolveSourceOption(engine, sourceIdValue, candidate) {
  const sourceId = cleanText(sourceIdValue, 40);
  const meta = sourceMeta(sourceId);
  if (!meta || meta.id === PRIMARY_SOURCE.id) {
    throw new Error("Pick a source page from the search results.");
  }
  const input = candidate && typeof candidate === "object" ? candidate : {};
  const pageUrl = cleanText(input.pageUrl, 2000);
  if (!isAllowedPageUrl(sourceId, pageUrl)) {
    throw new Error("That is not a valid " + meta.label + " page.");
  }
  const resolved = await engine.resolveCandidate(sourceId, {
    sourceId,
    pageUrl,
    title: cleanText(input.title, MAX_TITLE_LENGTH),
  });
  const mirrors = Array.isArray(resolved && resolved.mirrors) ? resolved.mirrors : [];
  const hosts = [];
  for (const mirror of mirrors) {
    const label = cleanText(mirror && (mirror.label || mirror.host), 60);
    if (label && !hosts.includes(label)) hosts.push(label);
  }
  return {
    sourceId,
    sourceLabel: meta.label,
    pageUrl:
      resolved && typeof resolved.pageUrl === "string" && isAllowedPageUrl(sourceId, resolved.pageUrl)
        ? resolved.pageUrl
        : pageUrl,
    title: cleanText(resolved && resolved.title, MAX_TITLE_LENGTH) ||
      cleanText(input.title, MAX_TITLE_LENGTH),
    mirrorCount: mirrors.length,
    hosts: hosts.slice(0, 6),
  };
}

function normalizePreferredSource(input, options) {
  if (!options || typeof options !== "object") return null;
  const sourceId = cleanText(options.preferredSourceId, 40);
  if (!sourceId) return null;
  const meta = sourceMeta(sourceId);
  if (!meta || meta.id === PRIMARY_SOURCE.id) {
    throw new Error("Choose a source from the search results.");
  }
  if (!isRyuugamesPage(input)) {
    throw new Error("Another source can only be chosen for a Ryuugames game page.");
  }
  const pageUrl = cleanText(options.preferredSourceUrl, 2000);
  if (!isAllowedPageUrl(sourceId, pageUrl)) {
    throw new Error("That is not a valid " + meta.label + " page.");
  }
  return {
    preferredSourceId: sourceId,
    preferredSourceUrl: pageUrl,
    preferredSourceTitle: cleanText(options.preferredSourceTitle, MAX_TITLE_LENGTH),
  };
}

module.exports = {
  MAX_QUERY_LENGTH,
  normalizePreferredSource,
  resolveSourceOption,
  searchSourceOptions,
  sourceSearchOrder,
};
