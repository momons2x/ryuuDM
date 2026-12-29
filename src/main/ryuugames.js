const { httpGetText, postForm, isChallengePage } = require("./curl");
const { decodeEntities } = require("./discover");

const RYUUGAMES_HOST = /(^|\.)ryuugames\.com$/i;
const POSTS_URL = "https://www.ryuugames.com/wp-json/wp/v2/posts";
const TAGS_URL = "https://www.ryuugames.com/wp-json/wp/v2/tags";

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

function htmlToText(html) {
  return decodeEntities(
    String(html || "")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
      .replace(/<img\b[^>]*>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|h[1-6]|li|tr|blockquote)>/gi, "\n\n")
      .replace(/<[^>]*>/g, " ")
  )
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function headingEnd(html, label) {
  const pattern = new RegExp(
    "<h[1-6]\\b[^>]*>\\s*" + label + "\\s*</h[1-6]>",
    "i"
  );
  const match = pattern.exec(html);
  return match ? match.index + match[0].length : -1;
}

function sectionBetween(html, startLabel, endLabel) {
  const start = headingEnd(html, startLabel);
  if (start < 0) return "";
  const rest = html.slice(start);
  if (!endLabel) return rest;
  const end = headingEnd(rest, endLabel);
  return end < 0 ? rest : rest.slice(0, end);
}

function descriptionSection(html) {
  const start = headingEnd(html, "DESCRIPTION");
  if (start < 0) return "";
  const rest = html.slice(start);
  const end = rest.search(/LINK\s*DOWNLOAD\b/i);
  return end < 0 ? rest : rest.slice(0, end);
}

function parseInfo(text) {
  const info = {
    title: "",
    originalTitle: "",
    language: "",
    developer: "",
    releasedAt: "",
  };

  for (const rawLine of String(text || "").split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(
      /^(Title|Original Title|Language|Developer|Released date|Release date)\s*:\s*(.*)$/i
    );
    if (!match) continue;
    const label = match[1].toLowerCase();
    const value = match[2].trim();
    if (!value || /^[-–—]$/.test(value)) continue;

    if (label === "title") info.title = value;
    else if (label === "original title") info.originalTitle = value;
    else if (label === "language") info.language = value;
    else if (label === "developer") info.developer = value;
    else info.releasedAt = value;
  }

  const released = String(info.releasedAt).match(/\d{4}-\d{2}-\d{2}/);
  if (released) info.releasedAt = released[0];
  return info;
}

function normalizeServerName(value) {
  const name = decodeEntities(String(value || "").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
  const match = name.match(/^server\s*(\d+)$/i);
  if (match) return "Server " + match[1];
  return name || "Mirrors";
}

function parseSplitGroups(html) {
  const rows = String(html || "")
    .split(/<div\b[^>]*class="[^"]*\bryuu-sl-split-row\b[^"]*"[^>]*>/i)
    .slice(1);
  const groups = [];

  for (const row of rows) {
    const nameMatch = row.match(
      /<span[^>]*class="[^"]*\bryuu-sl-split-title\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i
    );
    const name = normalizeServerName(nameMatch ? nameMatch[1] : "");
    const seen = new Set();
    const mirrors = [];

    for (const button of parseMirrorButtons(row)) {
      const key = button.key + "|" + button.label;
      if (seen.has(key) || !button.label) continue;
      seen.add(key);
      mirrors.push({ label: button.label, key: button.key });
    }

    if (mirrors.length) groups.push({ name, mirrors });
  }

  return groups;
}

function parseMirrorGroups(html) {
  const source = String(html || "");
  const groups = parseSplitGroups(source);
  if (groups.length) return groups;

  const seen = new Set();
  const mirrors = [];
  for (const button of parseMirrorButtons(source)) {
    const key = button.key + "|" + button.label;
    if (seen.has(key) || !button.label) continue;
    seen.add(key);
    mirrors.push({ label: button.label, key: button.key });
  }
  return mirrors.length ? [{ name: "Mirrors", mirrors }] : [];
}

function buttonIdentity(button) {
  return [button.postId, button.shortcodeId, button.key, button.label].join("|");
}

function parseButtonGroups(html, seenButtons) {
  const source = String(html || "");
  const rows = source
    .split(/<div\b[^>]*class="[^"]*\bryuu-sl-split-row\b[^"]*"[^>]*>/i)
    .slice(1);
  const groups = [];

  for (const row of rows) {
    const nameMatch = row.match(
      /<span[^>]*class="[^"]*\bryuu-sl-split-title\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i
    );
    const name = normalizeServerName(nameMatch ? nameMatch[1] : "");
    const buttons = [];

    for (const button of parseMirrorButtons(row)) {
      if (!button.label) continue;
      const id = buttonIdentity(button);
      if (seenButtons.has(id)) continue;
      seenButtons.add(id);
      buttons.push(button);
    }

    if (buttons.length) groups.push({ name, buttons });
  }

  if (!groups.length) {
    const buttons = [];
    for (const button of parseMirrorButtons(source)) {
      if (!button.label) continue;
      const id = buttonIdentity(button);
      if (seenButtons.has(id)) continue;
      seenButtons.add(id);
      buttons.push(button);
    }
    if (buttons.length) groups.push({ name: "Mirrors", buttons });
  }

  return groups;
}

function parseResolveGroups(html) {
  const source = String(html || "");
  const pattern =
    /<div\b[^>]*class="[^"]*\bryuu-sl-custom-section\b[^"]*"[^>]*>([\s\S]*?)(?=<div\b[^>]*class="[^"]*\bryuu-sl-custom-section\b|$)/gi;
  const blocks = [];
  let match;
  while ((match = pattern.exec(source))) {
    const block = match[1];
    const titleMatch = block.match(
      /<p\b[^>]*class="[^"]*\bryuu-sl-custom-section-title\b[^"]*"[^>]*>([\s\S]*?)<\/p>/i
    );
    const section = htmlToText(titleMatch ? titleMatch[1] : "")
      .replace(/\s+/g, " ")
      .trim();
    blocks.push({ section, html: block });
  }
  if (!blocks.length) blocks.push({ section: "", html: source });

  const seenButtons = new Set();
  const groups = [];
  for (const block of blocks) {
    for (const group of parseButtonGroups(block.html, seenButtons)) {
      groups.push({ name: group.name, section: block.section, buttons: group.buttons });
    }
  }
  return groups;
}

function parseMirrorSections(html) {
  const source = String(html || "");
  const pattern =
    /<div\b[^>]*class="[^"]*\bryuu-sl-custom-section\b[^"]*"[^>]*>([\s\S]*?)(?=<div\b[^>]*class="[^"]*\bryuu-sl-custom-section\b|$)/gi;
  const sections = [];
  let match;

  while ((match = pattern.exec(source))) {
    const block = match[1];
    const titleMatch = block.match(
      /<p\b[^>]*class="[^"]*\bryuu-sl-custom-section-title\b[^"]*"[^>]*>([\s\S]*?)<\/p>/i
    );
    const title = htmlToText(titleMatch ? titleMatch[1] : "")
      .replace(/\s+/g, " ")
      .trim();
    const groups = parseMirrorGroups(block);
    if (groups.length) sections.push({ title, groups });
  }

  if (sections.length) return sections;

  const groups = parseMirrorGroups(source);
  return groups.length ? [{ title: "", groups }] : [];
}

function parseCover(html) {
  for (const match of String(html || "").matchAll(
    /<img\b[^>]+(?:src|data-src)="([^"]+)"/gi
  )) {
    const value = decodeEntities(match[1]).replace(/\\\//g, "/");
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== "https:") continue;
      if (!RYUUGAMES_HOST.test(parsed.hostname)) continue;
      return parsed.href;
    } catch {}
  }
  return "";
}

function dateOnly(value) {
  const match = String(value || "").match(/\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : "";
}

function parseGamePost(post) {
  const content = String((post && post.content && post.content.rendered) || "");
  const info = parseInfo(htmlToText(sectionBetween(content, "INFO", "DESCRIPTION")));
  const description = htmlToText(descriptionSection(content))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const title = decodeEntities(
    String((post && post.title && post.title.rendered) || "")
  )
    .replace(/\s+/g, " ")
    .trim();
  const tagIds = Array.isArray(post && post.tags)
    ? [...new Set(post.tags.map(Number).filter((id) => Number.isInteger(id) && id > 0))].slice(
        0,
        100
      )
    : [];
  const mirrorSections = parseMirrorSections(content);

  return {
    id: Number(post && post.id) || 0,
    title: title || "Untitled game",
    description,
    releasedAt: info.releasedAt || dateOnly(post && post.date),
    modifiedAt: dateOnly(post && post.modified),
    size: parseSize(content),
    cover: parseCover(content),
    developer: info.developer,
    language: info.language,
    originalTitle: info.originalTitle,
    tagIds,
    mirrorGroups: mirrorSections.flatMap((section) => section.groups),
    mirrorSections,
  };
}

function slugFromUrl(pageUrl) {
  try {
    const parts = new URL(pageUrl).pathname.split("/").filter(Boolean);
    return decodeURIComponent(parts[parts.length - 1] || "");
  } catch {
    return "";
  }
}

async function fetchPost(postId, pageUrl) {
  const id = Number(postId) || 0;
  let url;

  if (Number.isInteger(id) && id > 0) {
    url = new URL(POSTS_URL + "/" + encodeURIComponent(String(id)));
  } else {
    const slug = slugFromUrl(pageUrl);
    if (!slug) throw new Error("This game page has no readable link");
    url = new URL(POSTS_URL);
    url.searchParams.set("slug", slug);
    url.searchParams.set("per_page", "1");
  }

  url.searchParams.set("_fields", "id,title,content,tags,date,modified");

  const { status, text } = await httpGetText(url.href, {
    referer: pageUrl || "https://www.ryuugames.com/",
    timeout: 30000,
  });

  if (isChallengePage(status, text)) {
    throw new Error("Ryuugames is challenging the request. Try again in a moment.");
  }
  if (status === 404) {
    throw new Error("Game details are not available for this page.");
  }
  if (status !== 200) {
    throw new Error("Ryuugames returned HTTP " + status + " for this game.");
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Ryuugames returned an unexpected game response.");
  }
  if (Array.isArray(data)) data = data[0];
  if (!data || typeof data !== "object") {
    throw new Error("Game details are not available for this page.");
  }
  return data;
}

async function fetchTagNames(ids) {
  const clean = [...new Set(ids.map(Number).filter((id) => Number.isInteger(id) && id > 0))].slice(
    0,
    100
  );
  if (!clean.length) return [];

  const url = new URL(TAGS_URL);
  url.searchParams.set("include", clean.join(","));
  url.searchParams.set("per_page", "100");
  url.searchParams.set("_fields", "id,name");

  const { status, text } = await httpGetText(url.href, { timeout: 30000 });
  if (isChallengePage(status, text)) {
    throw new Error("Ryuugames is challenging the request.");
  }
  if (status !== 200) {
    throw new Error("Ryuugames returned HTTP " + status + " for game tags.");
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Ryuugames returned an unexpected tag response.");
  }
  if (!Array.isArray(data)) {
    throw new Error("Ryuugames returned an unexpected tag response.");
  }

  const byId = new Map();
  for (const tag of data) {
    const id = Number(tag && tag.id);
    const name = decodeEntities(String((tag && tag.name) || "")).trim();
    if (Number.isInteger(id) && id > 0 && name) byId.set(id, name);
  }

  return clean
    .map((id) => ({ id, name: byId.get(id) || "" }))
    .filter((tag) => tag.name);
}

async function getGameDetails(input) {
  let safe = {};
  if (typeof input === "string") safe = { url: input };
  else if (input && typeof input === "object") safe = input;

  const postId = Number(safe.postId) || 0;
  const pageUrl = safe.url ? normalizeUrl(safe.url) : "";
  if (!pageUrl && !(Number.isInteger(postId) && postId > 0)) {
    throw new Error("Game link is missing");
  }

  const post = await fetchPost(postId, pageUrl);
  const details = parseGamePost(post);
  let tags = [];
  if (details.tagIds.length) {
    try {
      tags = await fetchTagNames(details.tagIds);
    } catch {
      tags = [];
    }
  }

  return { ...details, tags };
}

async function getGameSource(input) {
  let safe = {};
  if (typeof input === "string") safe = { url: input };
  else if (input && typeof input === "object") safe = input;

  const postId = Number(safe.postId) || 0;
  const pageUrl = safe.url ? normalizeUrl(safe.url) : "";
  if (!pageUrl && !(Number.isInteger(postId) && postId > 0)) {
    throw new Error("Game link is missing");
  }

  const post = await fetchPost(postId, pageUrl);
  const details = parseGamePost(post);

  return {
    postId: Number(post.id) || details.id || (Number.isInteger(postId) ? postId : 0),
    title: details.title,
    modifiedAt: String((post && post.modified) || "").trim(),
    size: details.size || "",
    cover: details.cover || "",
  };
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

  const groups = parseResolveGroups(page.text);
  const title = parseTitle(page.text);
  const size = parseSize(page.text);
  if (!groups.length) {
    const error = new Error("No download mirrors found on this page");
    error.title = title;
    error.size = size;
    throw error;
  }

  const mirrors = [];
  const groupsOut = [];
  const failures = [];
  const seen = new Set();
  for (const group of groups) {
    const groupMirrors = [];
    for (const button of group.buttons) {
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
        if (!hostUrl) throw new Error("The mirror link was empty");
      } catch (error) {
        failures.push({
          label: button.label || "Mirror",
          host: "",
          stage: "page",
          message: (error && error.message) || "Could not resolve this mirror link",
          group: group.name,
          section: group.section,
        });
        continue;
      }

      if (seen.has(hostUrl)) continue;
      seen.add(hostUrl);
      const mirror = {
        label: button.label,
        key: button.key,
        url: hostUrl,
        host: hostFromUrl(hostUrl),
        group: group.name,
        section: group.section,
      };
      mirrors.push(mirror);
      groupMirrors.push(mirror);
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    if (groupMirrors.length) {
      groupsOut.push({ name: group.name, section: group.section, mirrors: groupMirrors });
    }
  }

  if (!mirrors.length) {
    const error = new Error("Mirror links could not be resolved");
    error.failures = failures;
    error.title = title;
    error.size = size;
    throw error;
  }

  return { pageUrl, title, size, mirrors, groups: groupsOut, failures };
}

module.exports = {
  resolveGame,
  getGameDetails,
  getGameSource,
  normalizeUrl,
  parseTitle,
  parseSize,
  parseGamePost,
  parseMirrorGroups,
  parseMirrorSections,
  parseResolveGroups,
  htmlToText,
};
