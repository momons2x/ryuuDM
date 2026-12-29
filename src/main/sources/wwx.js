const { httpGetText, isChallengePage } = require("../curl");
const { hostFromUrl, hostLabel, isSupportedHost } = require("../hosts");
const { isAllowedPageUrl } = require("./registry");
const {
  absoluteUrl,
  attrValue,
  cleanText,
  metaContent,
  titleTag,
} = require("./html");
const { confidenceFor, searchTitleCandidates } = require("./title-match");

const BASE_URL = "https://wwxgames.com";
const INDEX_URL = BASE_URL + "/search-index.json";
const CACHE_TTL_MS = 10 * 60 * 1000;

function parseIndex(text) {
  const data = JSON.parse(text);
  const entries = Array.isArray(data)
    ? data
    : Array.isArray(data && data.entries)
      ? data.entries
      : Array.isArray(data && data.games)
        ? data.games
        : [];
  return entries.filter(
    (entry) =>
      entry &&
      typeof entry === "object" &&
      String(entry.type || "").toLowerCase() === "game" &&
      typeof entry.title === "string" &&
      typeof entry.url === "string"
  );
}

function toPageUrl(value, base = BASE_URL) {
  const href = absoluteUrl(value, base);
  if (!href) return "";
  const url = new URL(href);
  if (!isAllowedPageUrl("wwx", url.href)) return "";
  return url.href;
}

function toDownloadPage(value) {
  const pageUrl = toPageUrl(value);
  if (!pageUrl) return "";
  const url = new URL(pageUrl);
  const match = url.pathname.match(/^\/games\/([^/]+)\/?$/i);
  if (match) {
    url.pathname = "/download/" + match[1] + "/";
  } else if (!/^\/download\/[^/]+\/?$/i.test(url.pathname)) {
    return "";
  }
  url.search = "";
  url.hash = "";
  return url.href;
}

function toGamePage(value) {
  const pageUrl = toPageUrl(value);
  if (!pageUrl) return "";
  const url = new URL(pageUrl);
  const match = url.pathname.match(/^\/download\/([^/]+)\/?$/i);
  if (match) {
    url.pathname = "/games/" + match[1] + "/";
    url.search = "";
    url.hash = "";
  }
  return url.href;
}

function parseTitle(html) {
  const serif = String(html || "").match(
    /<h1\b[^>]*>[\s\S]*?<span\b[^>]*class="[^"]*\bserif\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i
  );
  if (serif) {
    const title = cleanText(serif[1]);
    if (title) return title;
  }
  const og = metaContent(html, "og:title")
    .replace(/\s*\|\s*WWX Games\s*$/i, "")
    .replace(/\s+Download\s*$/i, "")
    .trim();
  if (og) return og;
  return titleTag(html)
    .replace(/\s*\|\s*WWX Games\s*$/i, "")
    .replace(/\s+Download\s*$/i, "")
    .trim();
}

function parseDownloadPage(html, pageUrl) {
  const gamePageUrl = toGamePage(pageUrl) || toPageUrl(pageUrl);
  const mirrors = [];
  const seen = new Set();
  const sectionRegex =
    /<section\b([^>]*class="[^"]*\bplatform-download\b[^"]*"[^>]*)>([\s\S]*?)<\/section>/gi;
  let section;
  while ((section = sectionRegex.exec(String(html || "")))) {
    const sectionAttrs = section[1];
    const sectionHtml = section[2];
    const heading = sectionHtml.match(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i);
    const platform =
      attrValue(sectionAttrs, "data-available-platform") ||
      (heading ? cleanText(heading[1]) : "") ||
      "Download";

    const cardRegex =
      /<article\b[^>]*class="[^"]*\bsource-card\b[^"]*"[^>]*>([\s\S]*?)<\/article>/gi;
    let card;
    while ((card = cardRegex.exec(sectionHtml))) {
      const anchor = card[1].match(
        /<a\b[^>]*class="[^"]*\bdownload-link\b[^"]*"[^>]*>([\s\S]*?)<\/a>/i
      );
      if (!anchor) continue;
      const href = attrValue(anchor[0], "href");
      const url = absoluteUrl(href, pageUrl);
      if (!url || !isSupportedHost(url)) continue;
      if (seen.has(url)) continue;
      seen.add(url);
      const strong = anchor[1].match(/<strong\b[^>]*>([\s\S]*?)<\/strong>/i);
      const host = hostFromUrl(url);
      const hostName = strong ? cleanText(strong[1]) : "";
      mirrors.push({
        label: platform + " · " + (hostName || hostLabel(host)),
        host,
        url,
        platform,
        hostLabel: hostName || hostLabel(host),
      });
    }
  }
  return {
    pageUrl: gamePageUrl,
    title: parseTitle(html),
    mirrors,
  };
}

function createWwxProvider({ getText = httpGetText, now = Date.now } = {}) {
  let cache = null;
  let inflight = null;

  async function loadIndex() {
    if (cache && now() - cache.at < CACHE_TTL_MS) return cache.entries;
    if (inflight) return inflight;
    inflight = (async () => {
      const response = await getText(INDEX_URL);
      if (isChallengePage(response.status, response.text)) {
        throw new Error("WWX Games blocked the request with a browser check");
      }
      if (response.status >= 400) {
        throw new Error("WWX Games search index returned HTTP " + response.status);
      }
      let entries;
      try {
        entries = parseIndex(response.text);
      } catch {
        throw new Error("WWX Games search index could not be read");
      }
      cache = { at: now(), entries };
      return entries;
    })();
    try {
      return await inflight;
    } finally {
      inflight = null;
    }
  }

  async function search(query, { limit = 10 } = {}) {
    const text = String(query || "").trim();
    if (text.length < 2) return [];
    const entries = await loadIndex();
    return searchTitleCandidates(text, entries, {
      getTitle: (entry) => entry.title,
      limit,
    }).map((ranked) => {
      const pageUrl = toPageUrl(ranked.candidate.url);
      return {
        sourceId: "wwx",
        sourceLabel: "WWX Games",
        title: cleanText(ranked.title),
        pageUrl,
        downloadPageUrl: toDownloadPage(pageUrl),
        image: ranked.candidate.image || "",
        score: ranked.score,
        confidence: confidenceFor(ranked),
        exact: ranked.exact,
        strong: ranked.strong,
      };
    }).filter((candidate) => candidate.pageUrl && candidate.downloadPageUrl);
  }

  async function getGame(target) {
    const input = typeof target === "string" ? { pageUrl: target } : target || {};
    const downloadUrl =
      (input.downloadPageUrl && toDownloadPage(input.downloadPageUrl)) ||
      toDownloadPage(input.pageUrl) ||
      toDownloadPage(input.sourceUrl);
    if (!downloadUrl || !isAllowedPageUrl("wwx", downloadUrl)) {
      throw new Error("That link is not a WWX Games page");
    }
    const response = await getText(downloadUrl);
    if (isChallengePage(response.status, response.text)) {
      throw new Error("WWX Games blocked the request with a browser check");
    }
    if (response.status >= 400) {
      throw new Error("WWX Games download page returned HTTP " + response.status);
    }
    const parsed = parseDownloadPage(response.text, downloadUrl);
    const gamePageUrl =
      (input.pageUrl && toPageUrl(input.pageUrl)) ||
      parsed.pageUrl ||
      toGamePage(downloadUrl);
    return {
      sourceId: "wwx",
      sourceLabel: "WWX Games",
      pageUrl: gamePageUrl,
      downloadPageUrl: downloadUrl,
      title: parsed.title || input.title || "",
      mirrors: parsed.mirrors,
    };
  }

  return {
    id: "wwx",
    label: "WWX Games",
    search,
    getGame,
  };
}

module.exports = {
  BASE_URL,
  INDEX_URL,
  createWwxProvider,
  parseDownloadPage,
  parseIndex,
  parseTitle,
  toDownloadPage,
  toGamePage,
  toPageUrl,
};
