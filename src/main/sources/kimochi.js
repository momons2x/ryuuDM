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

const BASE_URL = "https://kimochi.info";
const SEARCH_URL = BASE_URL + "/search/";

const RESERVED_PATHS = [
  /^\/$/,
  /^\/search\/?$/i,
  /^\/download(?:\/|$)/i,
  /^\/category(?:\/|$)/i,
  /^\/browse(?:\/|$)/i,
  /^\/author(?:\/|$)/i,
  /^\/tag(?:\/|$)/i,
  /^\/trending\/?$/i,
  /^\/explore\/?$/i,
  /^\/page(?:\/|$)/i,
  /^\/wp-json(?:\/|$)/i,
  /^\/wp-content(?:\/|$)/i,
  /^\/wp-admin(?:\/|$)/i,
];

function toPageUrl(value, base = BASE_URL) {
  const href = absoluteUrl(value, base);
  if (!href || !isAllowedPageUrl("kimochi", href)) return "";
  const url = new URL(href);
  if (RESERVED_PATHS.some((pattern) => pattern.test(url.pathname))) return "";
  if (url.pathname.replace(/\/+$/, "").split("/").filter(Boolean).length < 1) return "";
  url.search = "";
  url.hash = "";
  return url.href;
}

function toDownloadPage(value) {
  const href = absoluteUrl(value, BASE_URL);
  if (!href || !isAllowedPageUrl("kimochi", href)) return "";
  const url = new URL(href);
  if (!/^\/download\/[^/]+\/?$/.test(url.pathname)) return "";
  return url.href;
}

function cleanPageTitle(value) {
  return cleanText(value)
    .replace(/\s*[-–—|]\s*Kimochi Gaming\s*$/i, "")
    .trim();
}

function parseTitle(html) {
  const titleBlock = String(html || "").match(
    /<h1\b[^>]*class="[^"]*\bmochii-page-title\b[^"]*"[^>]*>([\s\S]*?)<\/h1>/i
  );
  if (titleBlock) {
    const title = cleanPageTitle(titleBlock[1]);
    if (title) return title;
  }
  const heading = firstHeading(html);
  if (heading) return cleanPageTitle(heading);
  const og = cleanPageTitle(metaContent(html, "og:title"));
  if (og) return og;
  return cleanPageTitle(titleTag(html));
}

function searchUrl(query) {
  const url = new URL(SEARCH_URL);
  url.searchParams.set("s", String(query || "").trim());
  url.searchParams.set("kimochi_search", "1");
  return url.href;
}

function cardTitle(cardHtml) {
  const heading = cardHtml.match(
    /<h[1-6]\b[^>]*class="[^"]*\bmochii-card-title\b[^"]*"[^>]*>([\s\S]*?)<\/h[1-6]>/i
  );
  return heading ? cleanPageTitle(heading[1]) : "";
}

function parseSearchPage(html, query) {
  const cards = [];
  const seen = new Set();
  const cardRegex =
    /<article\b[^>]*class="[^"]*\bmochii-game-card\b[^"]*"[^>]*>([\s\S]*?)<\/article>/gi;
  let match;
  while ((match = cardRegex.exec(String(html || "")))) {
    const cardHtml = match[1];
    const anchors = parseAnchors(cardHtml);
    const anchor =
      anchors.find((entry) => /\bmochii-card-link\b/i.test(entry.className)) ||
      anchors.find((entry) => toPageUrl(entry.href));
    if (!anchor) continue;
    const pageUrl = toPageUrl(anchor.href);
    if (!pageUrl || seen.has(pageUrl)) continue;
    const title = cardTitle(cardHtml) || cleanPageTitle(anchor.title || anchor.text);
    if (!title) continue;
    seen.add(pageUrl);
    const scored = scoreTitle(query, title);
    cards.push({
      sourceId: "kimochi",
      sourceLabel: "Kimochi",
      title,
      pageUrl,
      score: scored.score,
      confidence: confidenceFor(scored),
      exact: scored.exact,
      strong: scored.strong,
    });
  }
  cards.sort((a, b) => b.score - a.score || a.title.length - b.title.length);
  return cards;
}

function mirrorLabel(anchor) {
  const truncate = anchor.inner.match(
    /class="[^"]*\btruncate\b[^"]*"[^>]*>([\s\S]*?)<\/(?:div|span)>/i
  );
  let label = cleanText(truncate ? truncate[1] : anchor.inner);
  if (/google\s*drive/i.test(label)) return "Google Drive";
  if (/mediafire/i.test(label)) return "MediaFire";
  label = label
    .replace(
      /\b(?:add_to_drive|arrow_forward|whatshot|folder_zip|download|open_in_new|link|cloud_download)\b/gi,
      " "
    )
    .replace(/\s+/g, " ")
    .trim();
  return label || "Download";
}

function hostForLabel(label, url) {
  if (/google\s*drive/i.test(label)) return "drive.google.com";
  if (/mediafire/i.test(label)) return "mediafire.com";
  return hostFromUrl(url) || "kimochi.info";
}

function parseGamePage(html, pageUrl) {
  const mirrors = [];
  const seen = new Set();
  for (const anchor of parseAnchors(html)) {
    const href = absoluteUrl(anchor.href, pageUrl || BASE_URL);
    if (!href) continue;
    const downloadPage = toDownloadPage(href);
    if (downloadPage) {
      if (seen.has(downloadPage)) continue;
      seen.add(downloadPage);
      const label = mirrorLabel(anchor);
      const host = hostForLabel(label, downloadPage);
      mirrors.push({
        label,
        host,
        url: downloadPage,
        hostLabel: host === "kimochi.info" ? "Kimochi" : hostLabel(host),
        requiresVerification: true,
      });
      continue;
    }
    if (!isSupportedHost(href)) continue;
    const url = new URL(href);
    url.hash = "";
    const key = url.href;
    if (seen.has(key)) continue;
    seen.add(key);
    const host = hostFromUrl(key);
    const label = mirrorLabel(anchor);
    mirrors.push({
      label: /^Google Drive$|^MediaFire$/i.test(label) ? label : hostLabel(host),
      host,
      url: key,
      hostLabel: hostLabel(host),
      requiresVerification: false,
    });
  }
  return {
    pageUrl,
    title: parseTitle(html),
    mirrors,
  };
}

function createKimochiProvider({ getText = httpGetText } = {}) {
  async function search(query, { limit = 12 } = {}) {
    const text = String(query || "").trim();
    if (text.length < 2) return [];
    const response = await getText(searchUrl(text));
    if (isChallengePage(response.status, response.text)) {
      throw new Error("Kimochi blocked the request with a browser check");
    }
    if (response.status >= 400) {
      throw new Error("Kimochi search returned HTTP " + response.status);
    }
    return parseSearchPage(response.text, text).slice(0, limit);
  }

  async function getGame(target) {
    const input = typeof target === "string" ? { pageUrl: target } : target || {};
    const pageUrl = toPageUrl(input.pageUrl || input.sourceUrl || "");
    if (!pageUrl) throw new Error("That link is not a Kimochi game page");
    const response = await getText(pageUrl);
    if (isChallengePage(response.status, response.text)) {
      throw new Error("Kimochi blocked the request with a browser check");
    }
    if (response.status >= 400) {
      throw new Error("Kimochi page returned HTTP " + response.status);
    }
    const parsed = parseGamePage(response.text, pageUrl);
    return {
      sourceId: "kimochi",
      sourceLabel: "Kimochi",
      pageUrl,
      title: parsed.title || input.title || "",
      mirrors: parsed.mirrors,
    };
  }

  return {
    id: "kimochi",
    label: "Kimochi",
    search,
    getGame,
  };
}

module.exports = {
  BASE_URL,
  SEARCH_URL,
  cleanPageTitle,
  createKimochiProvider,
  hostForLabel,
  mirrorLabel,
  parseGamePage,
  parseSearchPage,
  parseTitle,
  searchUrl,
  toDownloadPage,
  toPageUrl,
};
