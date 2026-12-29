const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "for",
  "in",
  "of",
  "on",
  "the",
  "to",
  "with",
]);

const PACKAGING_WORDS =
  /(?:crack|repack|uncensor|final|update|patch|premium|deluxe|ost|soundtrack|bonus|extras?|artbook|art book|multi|eng(?:lish)?|jpn?|japanese|chinese|android|windows|linux|mac(?:os)?)/i;

function isPackagingTag(raw) {
  const tag = String(raw || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!tag) return true;
  if (/^(?:rj|r)?\d{4,}$/i.test(tag)) return true;
  if (/^(?:v|ver\.?|version)\s*\d/i.test(tag)) return true;
  if (/(?:crack|repack|update|patch|uncensor|final|\bv\d)/i.test(tag)) return true;
  if (PACKAGING_WORDS.test(tag) && tag.split(" ").length <= 5) return true;
  return false;
}

function stripPackaging(value) {
  let text = String(value == null ? "" : value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’'`]/g, "")
    .replace(/&/g, " and ");

  text = text.replace(/[([{【]([^)\]}>】]{0,140})[)\]}>】]/g, (_match, inner) =>
    isPackagingTag(inner) ? " " : " " + inner + " "
  );
  text = text.replace(/\s*\+\s*(?:ost|soundtrack|bonus|extras?|artbook|art book)\b/gi, " ");
  text = text.replace(/\s*(?:-|:)?\s*(?:crack(?:ed)?|repack|uncensored)\s*(?:v?\d+(?:\.\d+)*)?\s*$/gi, " ");
  text = text.replace(/\b(?:v|ver\.?|version)\s*\d+(?:\.\d+)*[a-z]?\b/gi, " ");
  return text;
}

function normalizeTitle(value) {
  return stripPackaging(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokensFor(value) {
  const normalized = normalizeTitle(value);
  if (!normalized) return [];
  return normalized.split(" ").filter((token) => token && !STOP_WORDS.has(token));
}

function numericTokens(tokens) {
  return tokens.filter((token) => /^\d+$/.test(token)).sort();
}

function sameList(a, b) {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function scoreTitle(query, candidate) {
  const queryNormalized = normalizeTitle(query);
  const candidateNormalized = normalizeTitle(candidate);
  if (!queryNormalized || !candidateNormalized) {
    return { score: 0, exact: false, strong: false };
  }
  if (queryNormalized === candidateNormalized) {
    return { score: 1, exact: true, strong: true };
  }

  const queryTokens = tokensFor(query);
  const candidateTokens = tokensFor(candidate);
  if (!queryTokens.length || !candidateTokens.length) {
    return { score: 0, exact: false, strong: false };
  }
  if (!sameList(numericTokens(queryTokens), numericTokens(candidateTokens))) {
    return { score: 0, exact: false, strong: false };
  }

  const querySet = new Set(queryTokens);
  const candidateSet = new Set(candidateTokens);
  let common = 0;
  for (const token of querySet) {
    if (candidateSet.has(token)) common += 1;
  }
  if (!common) return { score: 0, exact: false, strong: false };

  const union = new Set([...querySet, ...candidateSet]).size;
  const jaccard = common / union;
  const containment = common / Math.min(querySet.size, candidateSet.size);
  const score = Math.min(1, 0.55 * containment + 0.45 * jaccard);
  const strong = containment === 1 && jaccard >= 0.8;
  return { score, exact: false, strong };
}

function confidenceFor(result) {
  if (result.exact || result.strong) return "strong";
  return result.score >= 0.55 ? "possible" : "weak";
}

function rankTitleCandidates(query, candidates, { getTitle, limit = 5 } = {}) {
  const titleOf =
    typeof getTitle === "function"
      ? getTitle
      : (candidate) => candidate && (candidate.title || candidate.name);
  const ranked = [];
  for (const candidate of Array.isArray(candidates) ? candidates : []) {
    const title = titleOf(candidate);
    const result = scoreTitle(query, title);
    if (result.score < 0.55) continue;
    ranked.push({ candidate, title: String(title || ""), ...result });
  }
  ranked.sort((a, b) => b.score - a.score || a.title.length - b.title.length);
  return ranked.slice(0, Math.max(1, limit));
}

function searchTitleCandidates(query, candidates, { getTitle, limit = 12 } = {}) {
  const titleOf =
    typeof getTitle === "function"
      ? getTitle
      : (candidate) => candidate && (candidate.title || candidate.name);
  const ranked = rankTitleCandidates(query, candidates, { getTitle: titleOf, limit });
  if (ranked.length) return ranked;

  const queryTokens = tokensFor(query);
  if (!queryTokens.length) return [];
  const querySet = new Set(queryTokens);
  const loose = [];
  for (const candidate of Array.isArray(candidates) ? candidates : []) {
    const title = String(titleOf(candidate) || "");
    const candidateTokens = tokensFor(title);
    if (!candidateTokens.length) continue;
    const candidateSet = new Set(candidateTokens);
    const hasAll = queryTokens.every((token) => candidateSet.has(token));
    if (!hasAll) continue;
    const common = queryTokens.filter((token) => candidateSet.has(token)).length;
    const union = new Set([...querySet, ...candidateSet]).size;
    const score = Math.min(0.54, 0.3 + 0.5 * (common / union));
    loose.push({ candidate, title, score, exact: false, strong: false });
  }
  loose.sort((a, b) => b.score - a.score || a.title.length - b.title.length);
  return loose.slice(0, Math.max(1, limit));
}

function chooseAutomaticMatch(query, candidates, options = {}) {
  const ranked = rankTitleCandidates(query, candidates, { ...options, limit: 10 });
  const strong = ranked.filter((entry) => entry.strong);
  if (strong.length !== 1) return null;
  const top = strong[0];
  const runnerUp = ranked.find((entry) => entry !== top);
  if (runnerUp && runnerUp.strong) return null;
  return top;
}

module.exports = {
  chooseAutomaticMatch,
  confidenceFor,
  isPackagingTag,
  normalizeTitle,
  rankTitleCandidates,
  scoreTitle,
  searchTitleCandidates,
  stripPackaging,
  tokensFor,
};
