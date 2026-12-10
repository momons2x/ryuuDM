const { httpGetText, postForm, isChallengePage } = require("./curl");

const RYUUGAMES_HOST = /(^|\.)ryuugames\.com$/i;

function normalizeUrl(input) {
  const trimmed = String(input || "").trim();
  if (!trimmed) throw new Error("Empty link");
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Not a valid URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http and https links are supported");
  }
  if (!RYUUGAMES_HOST.test(parsed.hostname)) {
    throw new Error("Only ryuugames.com links are supported");
  }
  parsed.protocol = "https:";
  return parsed.toString();
}

function decodeEntities(value) {
  return value
    .replace(/&#0?39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#8211;/g, "-")
    .replace(/&#8217;/g, "'");
}

function parseTitle(html) {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return "Untitled game";
  return decodeEntities(match[1].replace(/\s+/g, " ").trim()).replace(
    /\s*-\s*Ryuugames\s*$/i,
    ""
  );
}

function parseSize(html) {
  const match = html.match(/LINK DOWNLOAD\s*\(\s*([0-9.,]+\s*[KMGT]?B)\s*\)/i);
  return match ? match[1].replace(/\s+/g, " ").trim() : null;
}

function parseMirrorButtons(html) {
  const buttons = [];
  const regex =
    /data-link-key="([^"]+)"\s+data-post-id="([^"]+)"\s+data-shortcode-id="([^"]+)"[^>]*>\s*<span[^>]*><\/span>\s*([^<]+?)\s*<\/button>/gi;
  let match;
  while ((match = regex.exec(html))) {
    buttons.push({
      key: match[1],
      postId: match[2],
      shortcodeId: match[3],
      label: decodeEntities(match[4].trim()),
    });
  }
  return buttons;
}

function parseHostField(html) {
  const match = html.match(/name="host"\s+value="([^"]+)"/i);
  if (!match) return null;
  try {
    const decoded = Buffer.from(match[1], "base64").toString("utf8");
    const parsed = JSON.parse(decoded);
    return typeof parsed.url === "string" ? parsed.url : null;
  } catch {
    return null;
  }
}

function hostFromUrl(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

async function resolveGame(rawUrl, { onProgress } = {}) {
  const pageUrl = normalizeUrl(rawUrl);
  if (onProgress) onProgress("Opening page");

  const page = await httpGetText(pageUrl, { referer: "https://www.ryuugames.com/" });
  if (isChallengePage(page.status, page.text)) {
    throw new Error(
      "Cloudflare blocked the request. Try again, or open the link in a browser first."
    );
  }

  const buttons = parseMirrorButtons(page.text);
  if (!buttons.length) {
    throw new Error("No download mirrors found on this page");
  }

  const title = parseTitle(page.text);
  const size = parseSize(page.text);

  const mirrors = [];
  const seen = new Set();
  for (const button of buttons) {
    if (onProgress) onProgress("Resolving " + button.label);
    let hostUrl = null;
    try {
      const response = await postForm(
        "https://www.ryuugames.com/processing/",
        {
          ryuu_sl_action: "process",
          post_id: button.postId,
          shortcode_id: button.shortcodeId,
          link_key: button.key,
        },
        { referer: pageUrl }
      );
      hostUrl = parseHostField(response.text);
    } catch (error) {
      hostUrl = null;
    }

    if (!hostUrl || seen.has(hostUrl)) continue;
    seen.add(hostUrl);
    mirrors.push({
      label: button.label,
      key: button.key,
      url: hostUrl,
      host: hostFromUrl(hostUrl),
    });
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  if (!mirrors.length) {
    throw new Error("Mirror links could not be resolved");
  }

  return { pageUrl, title, size, mirrors };
}

module.exports = { resolveGame, normalizeUrl, parseTitle, parseSize };
