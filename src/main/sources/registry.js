const SOURCE_IDS = ["wwx", "otomi", "kimochi"];

const PRIMARY_SOURCE = Object.freeze({
  id: "ryuugames",
  label: "Ryuugames",
  domain: "ryuugames.com",
  archivePassword: "ryuugames.com",
});

const SOURCE_LIST = Object.freeze([
  Object.freeze({
    id: "wwx",
    label: "WWX Games",
    domain: "wwxgames.com",
    archivePassword: "",
  }),
  Object.freeze({
    id: "otomi",
    label: "Otomi Games",
    domain: "otomi-games.com",
    archivePassword: "otomi-games.com",
  }),
  Object.freeze({
    id: "kimochi",
    label: "Kimochi",
    domain: "kimochi.info",
    archivePassword: "kimochi.info",
  }),
]);

const SOURCE_MAP = new Map(SOURCE_LIST.map((source) => [source.id, source]));

function sourceMeta(sourceId) {
  if (sourceId === PRIMARY_SOURCE.id) return PRIMARY_SOURCE;
  return SOURCE_MAP.get(String(sourceId || "")) || null;
}

function isValidSourceId(sourceId) {
  return Boolean(sourceMeta(sourceId));
}

function defaultFallbackSources() {
  return SOURCE_IDS.map((id) => ({ id, enabled: true }));
}

function normalizeFallbackSources(value) {
  if (!Array.isArray(value)) return [];
  const order = [];
  const enabled = new Map();
  for (const entry of value) {
    const id = typeof entry === "string" ? entry : entry && entry.id;
    if (!SOURCE_MAP.has(id) || enabled.has(id)) continue;
    order.push(id);
    enabled.set(id, typeof entry === "string" ? true : entry.enabled !== false);
  }
  for (const id of SOURCE_IDS) {
    if (enabled.has(id)) continue;
    order.push(id);
    enabled.set(id, false);
  }
  return order.map((id) => ({ id, enabled: Boolean(enabled.get(id)) }));
}

function enabledSourceIds(settings) {
  if (!settings || !Array.isArray(settings.fallbackSources)) return [];
  const seen = new Set();
  const result = [];
  for (const entry of normalizeFallbackSources(settings.fallbackSources)) {
    if (!entry.enabled || seen.has(entry.id)) continue;
    seen.add(entry.id);
    result.push(entry.id);
  }
  return result;
}

function sourceArchivePassword(sourceId) {
  const meta = sourceMeta(sourceId);
  return meta ? meta.archivePassword : "";
}

function hostMatchesDomain(hostname, domain) {
  const host = String(hostname || "").toLowerCase();
  const base = String(domain || "").toLowerCase();
  return host === base || host.endsWith("." + base);
}

function isAllowedPageUrl(sourceId, value) {
  const meta = sourceMeta(sourceId);
  if (!meta) return false;
  try {
    const url = new URL(String(value || "").trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    return hostMatchesDomain(url.hostname, meta.domain);
  } catch {
    return false;
  }
}

function isKnownSourcePageUrl(value) {
  if (isAllowedPageUrl(PRIMARY_SOURCE.id, value)) return true;
  return SOURCE_LIST.some((source) => isAllowedPageUrl(source.id, value));
}

function sourceList() {
  return SOURCE_LIST.map((source) => ({ ...source }));
}

module.exports = {
  PRIMARY_SOURCE,
  SOURCE_IDS,
  SOURCE_LIST,
  defaultFallbackSources,
  enabledSourceIds,
  hostMatchesDomain,
  isAllowedPageUrl,
  isKnownSourcePageUrl,
  isValidSourceId,
  normalizeFallbackSources,
  sourceArchivePassword,
  sourceList,
  sourceMeta,
};
