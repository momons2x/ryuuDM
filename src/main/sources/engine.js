const { isSupportedHost } = require("../hosts");
const {
  SOURCE_IDS,
  isAllowedPageUrl,
  sourceMeta,
} = require("./registry");
const { createWwxProvider } = require("./wwx");
const { createOtomiProvider } = require("./otomi");
const { createKimochiProvider } = require("./kimochi");
const { chooseAutomaticMatch, scoreTitle } = require("./title-match");
const { isKimochiDownloadPage } = require("../verify-window");

const PROVIDER_FACTORIES = {
  wwx: createWwxProvider,
  otomi: createOtomiProvider,
  kimochi: createKimochiProvider,
};

function normalizeSourceIds(value) {
  const input = value === undefined ? SOURCE_IDS : value;
  if (!Array.isArray(input)) return [];
  const seen = new Set();
  const ids = [];
  for (const id of input) {
    if (!PROVIDER_FACTORIES[id] || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

function cleanSourceError(error) {
  if (!error) return "Search failed";
  const message = typeof error === "string" ? error : error.message;
  return String(message || "Search failed").trim() || "Search failed";
}

function dedupeMirrors(mirrors, sourceId) {
  const result = [];
  const seen = new Set();
  for (const raw of Array.isArray(mirrors) ? mirrors : []) {
    if (!raw || typeof raw !== "object") continue;
    const url = typeof raw.url === "string" ? raw.url.trim() : "";
    if (!url || seen.has(url)) continue;
    const needsVerify = Boolean(raw.requiresVerification);
    const valid = needsVerify
      ? sourceId === "kimochi" && isKimochiDownloadPage(url)
      : isSupportedHost(url);
    if (!valid) continue;
    seen.add(url);
    result.push({
      label: String(raw.label || raw.hostLabel || "Download").trim() || "Download",
      host: String(raw.host || "").trim(),
      url,
      hostLabel: String(raw.hostLabel || "").trim(),
      requiresVerification: needsVerify,
    });
  }
  return result;
}

function createEngine({ providers } = {}) {
  const customProviders = new Map();
  if (providers instanceof Map) {
    for (const [id, provider] of providers) customProviders.set(id, provider);
  } else if (providers && typeof providers === "object") {
    for (const [id, provider] of Object.entries(providers)) customProviders.set(id, provider);
  }

  function getProvider(sourceId) {
    if (customProviders.has(sourceId)) return customProviders.get(sourceId);
    if (!PROVIDER_FACTORIES[sourceId]) {
      throw new Error("Unknown download source: " + sourceId);
    }
    const provider = PROVIDER_FACTORIES[sourceId]();
    customProviders.set(sourceId, provider);
    return provider;
  }

  function validateCandidate(sourceId, candidate) {
    if (!candidate || typeof candidate !== "object") return null;
    const meta = sourceMeta(sourceId);
    if (!meta) return null;
    const pageUrl =
      typeof candidate.pageUrl === "string" && isAllowedPageUrl(sourceId, candidate.pageUrl)
        ? candidate.pageUrl
        : "";
    if (!pageUrl) return null;
    return {
      ...candidate,
      sourceId,
      sourceLabel: meta.label,
      title: String(candidate.title || "").trim(),
      pageUrl,
    };
  }

  async function searchSource(sourceId, query, options = {}) {
    const meta = sourceMeta(sourceId);
    if (!meta || meta.id === "ryuugames") {
      throw new Error("Unknown download source: " + sourceId);
    }
    const provider = getProvider(sourceId);
    const results = await provider.search(String(query || "").trim(), options);
    return (Array.isArray(results) ? results : [])
      .map((candidate) => validateCandidate(sourceId, candidate))
      .filter(Boolean);
  }

  async function searchSources(query, { sourceIds, limit = 10 } = {}) {
    const text = String(query || "").trim();
    const ids = normalizeSourceIds(sourceIds);
    if (text.length < 2 || !ids.length) {
      return { results: [], candidates: [], errors: [] };
    }
    const settled = await Promise.all(
      ids.map(async (sourceId) => {
        const meta = sourceMeta(sourceId);
        try {
          const candidates = await searchSource(sourceId, text, { limit });
          return {
            sourceId,
            sourceLabel: meta.label,
            candidates,
            error: null,
          };
        } catch (error) {
          return {
            sourceId,
            sourceLabel: meta.label,
            candidates: [],
            error: cleanSourceError(error),
          };
        }
      })
    );
    const order = new Map(ids.map((id, index) => [id, index]));
    const candidates = settled
      .flatMap((result) => result.candidates)
      .sort(
        (a, b) =>
          (order.get(a.sourceId) - order.get(b.sourceId)) ||
          (Number(b.score) || 0) - (Number(a.score) || 0)
      );
    return {
      results: settled,
      candidates,
      errors: settled
        .filter((result) => result.error)
        .map(({ sourceId, sourceLabel, error }) => ({ sourceId, sourceLabel, message: error })),
    };
  }

  async function resolveCandidate(sourceIdOrCandidate, maybeCandidate) {
    const candidate =
      sourceIdOrCandidate && typeof sourceIdOrCandidate === "object"
        ? sourceIdOrCandidate
        : maybeCandidate || {};
    const sourceId =
      (sourceIdOrCandidate && typeof sourceIdOrCandidate === "object"
        ? sourceIdOrCandidate.sourceId
        : sourceIdOrCandidate) || candidate.sourceId;
    const meta = sourceMeta(sourceId);
    if (!meta || meta.id === "ryuugames") {
      throw new Error("Unknown download source: " + sourceId);
    }
    const checked = validateCandidate(sourceId, candidate);
    if (!checked) throw new Error("That is not a valid " + meta.label + " page");
    const provider = getProvider(sourceId);
    const game = await provider.getGame(checked);
    const mirrors = dedupeMirrors(game && game.mirrors, sourceId);
    const pageUrl =
      game && typeof game.pageUrl === "string" && isAllowedPageUrl(sourceId, game.pageUrl)
        ? game.pageUrl
        : checked.pageUrl;
    return {
      sourceId,
      sourceLabel: meta.label,
      pageUrl,
      title: String((game && game.title) || checked.title || "").trim(),
      mirrors,
      archivePassword: meta.archivePassword,
    };
  }

  async function findAutomatic(query, { sourceIds, limit = 10 } = {}) {
    const text = String(query || "").trim();
    const ids = normalizeSourceIds(sourceIds);
    const attempts = [];
    if (text.length < 2 || !ids.length) return { match: null, attempts };

    for (const sourceId of ids) {
      const meta = sourceMeta(sourceId);
      let candidates;
      try {
        candidates = await searchSource(sourceId, text, { limit });
      } catch (error) {
        attempts.push({
          sourceId,
          sourceLabel: meta.label,
          status: "error",
          message: cleanSourceError(error),
        });
        continue;
      }
      const strongCount = candidates.filter((candidate) =>
        scoreTitle(text, candidate.title).strong
      ).length;
      const chosen = chooseAutomaticMatch(text, candidates, {
        getTitle: (candidate) => candidate.title,
      });
      if (!chosen) {
        attempts.push({
          sourceId,
          sourceLabel: meta.label,
          status: strongCount > 1 ? "ambiguous" : "no-match",
          candidateCount: candidates.length,
        });
        continue;
      }
      let resolved;
      try {
        resolved = await resolveCandidate(sourceId, chosen.candidate);
      } catch (error) {
        attempts.push({
          sourceId,
          sourceLabel: meta.label,
          status: "error",
          message: cleanSourceError(error),
        });
        continue;
      }
      if (!scoreTitle(text, resolved.title).strong) {
        attempts.push({
          sourceId,
          sourceLabel: meta.label,
          status: "title-mismatch",
          title: resolved.title,
        });
        continue;
      }
      if (!resolved.mirrors.length) {
        attempts.push({
          sourceId,
          sourceLabel: meta.label,
          status: "no-links",
          title: resolved.title,
        });
        continue;
      }
      attempts.push({
        sourceId,
        sourceLabel: meta.label,
        status: "matched",
        title: resolved.title,
      });
      return {
        match: {
          ...resolved,
          candidate: chosen.candidate,
          confidence: "strong",
        },
        attempts,
      };
    }
    return { match: null, attempts };
  }

  return {
    findAutomatic,
    resolveCandidate,
    searchSource,
    searchSources,
  };
}

const defaultEngine = createEngine();

module.exports = {
  createEngine,
  findAutomatic: defaultEngine.findAutomatic,
  resolveCandidate: defaultEngine.resolveCandidate,
  searchSource: defaultEngine.searchSource,
  searchSources: defaultEngine.searchSources,
};
