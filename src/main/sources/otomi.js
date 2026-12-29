const { httpGetText, isChallengePage } = require("../curl");
const { hostFromUrl, hostLabel, isSupportedHost } = require("../hosts");
const { isAllowedPageUrl } = require("./registry");
const {
  absoluteUrl,
  attrValue,
  cleanText,
  firstHeading,
  metaContent,
  parseAnchors,
  titleTag,
} = require("./html");
const { confidenceFor, scoreTitle } = require("./title-match");

const BASE_URL = "https://otomi-games.com";
const SEARCH_URL = BASE_URL + "/wp-json/wp/v2/posts";

function toPageUrl(value, base = BASE_URL) {
  const href = absoluteUrl(value, base);
  if (!href) return "";
  return isAllowedPageUrl("otomi", href) ? href : "";
}

function cleanPageTitle(value) {
  return cleanText(value)
    .replace(/\s*[-–—|]\s*Otomi Games\s*$/i, "")
    .replace(/\s*[-–—|]\s*Otomi\s*$/i, "")
    .trim();
}

function parseTitle(html) {
  const heading = firstHeading(html);
  if (heading) return cleanPageTitle(heading);
  const og = cleanPageTitle(metaContent(html, "og:title"));
  if (og) return og;
  return cleanPageTitle(titleTag(html));
}

function directHref(anchor) {
  const attrs = anchor.raw.match(/^<a\b([^>]*)>/i);
  const attrText = attrs ? attrs[1] : "";
  const candidates = [
    anchor.href,
    attrValue(attrText, "data-url"),
    attrValue(attrText, "data-href"),
    attrValue(attrText, "data-link"),
    attrValue(attrText, "data-download"),
    attrValue(attrText, "data-download-url"),
  ];
  for (const candidate of candidates) {
    const url = absoluteUrl(candidate, BASE_URL);
    if (url && isSupportedHost(url)) return url;
  }
  const hs = absoluteUrl(anchor.href, BASE_URL);
  if (hs) {
    try {
      const parsed = new URL(hs);
      if (parsed.hostname.endsWith("otomi-games.com")) {
        for (const key of ["url", "link", "to", "u", "target"]) {
          const nested = parsed.searchParams.get(key);
          const url = nested ? absoluteUrl(nested, BASE_URL) : "";
          if (url && isSupportedHost(url)) return url;
        }
      }
    } catch {}
  }
  return "";
}

function mirrorLabel(anchor, host) {
  const fallback = hostLabel(host);
  const text = cleanText(anchor.text || anchor.title)
    .replace(/^download(?:\s+(?:link|now|here|game))?\s*[-–—:|]?\s*/i, "")
    .trim();
  if (!text || text.length > 80) return fallback;
  if (text.toLowerCase() === fallback.toLowerCase()) return fallback;
  return fallback + " · " + text;
}

function parseGamePage(html, pageUrl) {
  const mirrors = [];
  const seen = new Set();
  for (const anchor of parseAnchors(html)) {
    const url = directHref(anchor);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const host = hostFromUrl(url);
    mirrors.push({
      label: mirrorLabel(anchor, host),
      host,
      url,
      hostLabel: hostLabel(host),
    });
  }
  return {
    pageUrl,
    title: parseTitle(html),
    mirrors,
  };
}

function parseSearchResponse(text, query) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Otomi Games search returned an unreadable response");
  }
  if (!Array.isArray(data)) {
    throw new Error("Otomi Games search returned an unexpected response");
  }
  const candidates = [];
  for (const item of data) {
    if (!item || typeof item !== "object") continue;
    const rawTitle =
      item.title && typeof item.title === "object" ? item.title.rendered : item.title;
    const title = cleanText(rawTitle || "");
    const pageUrl = toPageUrl(item.link || "");
    if (!title || !pageUrl) continue;
    const scored = scoreTitle(query, title);
    candidates.push({
      sourceId: "otomi",
      sourceLabel: "Otomi Games",
      title,
      pageUrl,
      score: scored.score,
      confidence: confidenceFor(scored),
      exact: scored.exact,
      strong: scored.strong,
    });
  }
  return candidates;
}

function createOtomiProvider({ getText = httpGetText } = {}) {
  async function search(query, { limit = 10 } = {}) {
    const text = String(query || "").trim();
    if (text.length < 2) return [];
    const url = new URL(SEARCH_URL);
    url.searchParams.set("search", text);
    url.searchParams.set("per_page", String(Math.max(1, Math.min(50, limit))));
    url.searchParams.set("_fields", "id,link,title");
    const response = await getText(url.href);
    if (isChallengePage(response.status, response.text)) {
      throw new Error("Otomi Games blocked the request with a browser check");
    }
    if (response.status >= 400) {
      throw new Error("Otomi Games search returned HTTP " + response.status);
    }
    return parseSearchResponse(response.text, text).slice(0, limit);
  }

  async function getGame(target) {
    const input = typeof target === "string" ? { pageUrl: target } : target || {};
    const pageUrl = toPageUrl(input.pageUrl || input.sourceUrl || "");
    if (!pageUrl) throw new Error("That link is not an Otomi Games page");
    const response = await getText(pageUrl);
    if (isChallengePage(response.status, response.text)) {
      throw new Error("Otomi Games blocked the request with a browser check");
    }
    if (response.status >= 400) {
      throw new Error("Otomi Games page returned HTTP " + response.status);
    }
    const parsed = parseGamePage(response.text, pageUrl);
    return {
      sourceId: "otomi",
      sourceLabel: "Otomi Games",
      pageUrl,
      title: parsed.title || input.title || "",
      mirrors: parsed.mirrors,
    };
  }

  return {
    id: "otomi",
    label: "Otomi Games",
    search,
    getGame,
  };
}

module.exports = {
  BASE_URL,
  SEARCH_URL,
  cleanPageTitle,
  createOtomiProvider,
  parseGamePage,
  parseSearchResponse,
  parseTitle,
  toPageUrl,
};
