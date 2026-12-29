const { decodeEntities } = require("../discover");

function cleanText(html) {
  return decodeEntities(
    String(html || "")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]*>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim();
}

function attrValue(tag, name) {
  const pattern = new RegExp(
    "\\b" + String(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") +
      "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))",
    "i"
  );
  const match = String(tag || "").match(pattern);
  if (!match) return "";
  return decodeEntities(match[1] != null ? match[1] : match[2] != null ? match[2] : match[3]).trim();
}

function parseAnchors(html) {
  const anchors = [];
  const regex = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = regex.exec(String(html || "")))) {
    const attrs = match[1];
    const inner = match[2];
    anchors.push({
      href: attrValue(attrs, "href"),
      title: attrValue(attrs, "title"),
      className: attrValue(attrs, "class"),
      text: cleanText(inner),
      inner,
      index: match.index,
      end: regex.lastIndex,
      raw: match[0],
    });
  }
  return anchors;
}

function absoluteUrl(value, base) {
  const text = String(value || "").trim();
  if (!text) return "";
  try {
    const url = new URL(text, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.href;
  } catch {
    return "";
  }
}

function metaContent(html, property) {
  const tags = String(html || "").match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const key = attrValue(tag, "property") || attrValue(tag, "name");
    if (key && key.toLowerCase() === String(property).toLowerCase()) {
      return attrValue(tag, "content");
    }
  }
  return "";
}

function firstHeading(html) {
  const match = String(html || "").match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  return match ? cleanText(match[1]) : "";
}

function titleTag(html) {
  const match = String(html || "").match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return match ? cleanText(match[1]) : "";
}

module.exports = {
  absoluteUrl,
  attrValue,
  cleanText,
  firstHeading,
  metaContent,
  parseAnchors,
  titleTag,
};
