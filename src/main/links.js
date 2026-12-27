const RYUUGAMES_HOST = /(^|\.)ryuugames\.com$/i;

function bareHost(value) {
  return String(value || "").replace(/^www\./i, "").toLowerCase();
}

function hostFromUrl(url) {
  try {
    return bareHost(new URL(url).hostname);
  } catch {
    return "";
  }
}

function linkKey(value) {
  try {
    const parsed = new URL(String(value || "").trim());
    const host = bareHost(parsed.hostname);
    const pathname = parsed.pathname.replace(/\/+$/, "");
    if (RYUUGAMES_HOST.test(host)) return (host + pathname).toLowerCase();
    return host + pathname + parsed.search + parsed.hash;
  } catch {
    return String(value || "").trim().toLowerCase();
  }
}

function isRyuugamesPage(value) {
  try {
    const parsed = new URL(String(value || "").trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    return RYUUGAMES_HOST.test(parsed.hostname);
  } catch {
    return false;
  }
}

module.exports = {
  RYUUGAMES_HOST,
  bareHost,
  hostFromUrl,
  linkKey,
  isRyuugamesPage,
};
