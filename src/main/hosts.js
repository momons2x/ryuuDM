const { httpGetText } = require("./curl");

function firstMatch(text, patterns) {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) return match[1].replace(/&amp;/g, "&");
  }
  return null;
}

function decodeEntities(value) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&#0?39;/g, "'")
    .replace(/&quot;/g, '"');
}

async function resolvePixeldrain(url) {
  const id = new URL(url).pathname.split("/").filter(Boolean).pop();
  if (!id) throw new Error("Could not read the PixelDrain file id");
  const info = await httpGetText("https://pixeldrain.com/api/file/" + id + "/info");
  let data;
  try {
    data = JSON.parse(info.text);
  } catch {
    throw new Error("PixelDrain did not return file information");
  }
  if (!data.success) {
    throw new Error(data.message || "PixelDrain file is unavailable");
  }
  if (data.availability && data.availability !== "available") {
    throw new Error(
      data.availability_message || "PixelDrain reports the file is unavailable"
    );
  }
  return {
    type: "http",
    url: "https://pixeldrain.com/api/file/" + id + "?download",
    filename: data.name || null,
    size: typeof data.size === "number" ? data.size : null,
    referer: "https://pixeldrain.com/u/" + id,
  };
}

async function resolveMediafire(url) {
  const page = await httpGetText(url, { referer: "https://www.mediafire.com/" });
  if (page.status === 404 || /file is no longer available|file has been removed|Invalid or Deleted File/i.test(page.text)) {
    throw new Error("Mediafire says this file was removed");
  }
  const direct = firstMatch(page.text, [
    /href="(https:\/\/download[0-9]*\.mediafire\.com\/[^"]+)"/i,
    /id="downloadButton"[^>]*href="([^"]+)"/i,
    /href="([^"]+)"[^>]*id="downloadButton"/i,
    /"downloadUrl"\s*:\s*"([^"]+)"/i,
  ]);
  if (!direct) {
    throw new Error("Mediafire download link was not found");
  }
  return {
    type: "http",
    url: direct.replace(/\\\//g, "/"),
    filename: null,
    size: null,
    referer: page.url,
  };
}

async function resolveBuzzheavier(url) {
  const parsed = new URL(url);
  const id = parsed.pathname.split("/").filter(Boolean).pop();
  if (!id) throw new Error("Could not read the Buzzheavier file id");
  const page = await httpGetText(url, { referer: "https://buzzheavier.com/" });
  if (page.status === 404 || /file (?:was )?not found|does not exist|deleted/i.test(page.text)) {
    throw new Error("Buzzheavier says this file was not found");
  }
  const direct = firstMatch(page.text, [
    /href="(https?:\/\/buzzheavier\.com\/[^"/]+\/download[^"]*)"/i,
    /"(https?:\/\/[^"]+\/download[^"]*?)"/i,
    /href="([^"]*\/download[^"]*?)"/i,
  ]);
  return {
    type: "http",
    url: direct || "https://buzzheavier.com/" + id + "/download",
    filename: null,
    size: null,
    referer: page.url,
  };
}

async function resolveVikingfile(url) {
  const page = await httpGetText(url, { referer: "https://vikingfile.com/" });
  const base = new URL(page.url);
  const direct = firstMatch(page.text, [
    /href="(https?:\/\/[^"]+\/download\/[^"]+)"/i,
    /href="(\/download\/[^"]+)"/i,
    /window\.location(?:\.href)?\s*=\s*"([^"]+download[^"]+)"/i,
  ]);
  if (!direct) {
    throw new Error("VikingFile needs a browser session to unlock this file");
  }
  return {
    type: "http",
    url: direct.startsWith("http") ? direct : base.origin + direct,
    filename: null,
    size: null,
    referer: page.url,
  };
}

async function resolveDatanodes(url) {
  const page = await httpGetText(url, { referer: "https://datanodes.to/" });
  if (page.status === 404) throw new Error("Datanodes says this file was not found");
  const direct = firstMatch(page.text, [
    /"(https?:\/\/[^"]*datanodes[^"]*\/download[^"]*)"/i,
    /href="([^"]*\/download[^"]*?)"/i,
  ]);
  if (!direct) {
    throw new Error("Datanodes needs an in-browser countdown before the file unlocks");
  }
  return {
    type: "http",
    url: direct,
    filename: null,
    size: null,
    referer: page.url,
  };
}

function resolveMega(url) {
  if (!/^https?:\/\/mega\.nz\//i.test(url)) {
    throw new Error("Not a mega.nz link");
  }
  return { type: "mega", url, filename: null, size: null };
}

const CHALLENGE_HOST_MESSAGES = {
  "ashnk.com": "AdShrink needs a browser check, so this mirror cannot download automatically.",
  "network-loop.com": "This shortener needs a browser check, so this mirror cannot download automatically.",
  "ouo.io": "ouo.io needs a browser check, so this mirror cannot download automatically.",
  "tpi.li": "tpi.li needs a browser check, so this mirror cannot download automatically.",
  "srnky.com": "This shortener needs a browser check, so this mirror cannot download automatically.",
  "bzzhr.to": "bzzhr.to needs a browser check, so this mirror cannot download automatically.",
};

function challengeHostFor(host) {
  const name = String(host || "").toLowerCase();
  if (CHALLENGE_HOST_MESSAGES[name]) return name;
  for (const blocked of Object.keys(CHALLENGE_HOST_MESSAGES)) {
    if (name.endsWith("." + blocked)) return blocked;
  }
  return "";
}

function googleDriveFileId(url) {
  const parsed = new URL(url);
  const parts = parsed.pathname.split("/").filter(Boolean);
  const fileIndex = parts.indexOf("file");
  if (fileIndex !== -1 && parts[fileIndex + 1] === "d" && parts[fileIndex + 2]) {
    return parts[fileIndex + 2];
  }
  const id = parsed.searchParams.get("id");
  return id && /^[a-zA-Z0-9_-]+$/.test(id) ? id : "";
}

function driveTitle(text) {
  const meta = firstMatch(text, [
    /<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i,
    /<meta[^>]+content="([^"]+)"[^>]+property="og:title"/i,
  ]);
  if (meta) return decodeEntities(meta).replace(/\s*-\s*Google Drive\s*$/i, "").trim();
  const title = firstMatch(text, [/<title[^>]*>([\s\S]*?)<\/title>/i]);
  if (!title) return null;
  return decodeEntities(title).replace(/\s*-\s*Google Drive\s*$/i, "").trim() || null;
}

async function resolveGoogleDrive(url, { getText = httpGetText } = {}) {
  if (/\/drive\/folders\//i.test(new URL(url).pathname)) {
    throw new Error("Google Drive folders are not supported");
  }
  const id = googleDriveFileId(url);
  if (!id) throw new Error("Could not read the Google Drive file id");

  const view = await getText("https://drive.google.com/file/d/" + id + "/view", {
    referer: "https://drive.google.com/",
  });
  if (/\/drive\/folders\//i.test(view.url || "")) {
    throw new Error("Google Drive folders are not supported");
  }
  if (view.status === 404) throw new Error("Google Drive says this file was not found");
  if (
    /quota exceeded|too many users have viewed or downloaded this file|can't view or download this file at this time|access denied|request access/i.test(
      view.text.slice(0, 12000)
    )
  ) {
    throw new Error("Google Drive will not share this file right now");
  }
  if (view.status >= 400) {
    throw new Error("Google Drive returned HTTP " + view.status);
  }

  return {
    type: "http",
    url:
      "https://drive.usercontent.google.com/download?id=" +
      encodeURIComponent(id) +
      "&export=download&confirm=t",
    filename: driveTitle(view.text),
    size: null,
    referer: "https://drive.google.com/",
  };
}

async function resolveHost(mirrorUrl) {
  const host = new URL(mirrorUrl).hostname.replace(/^www\./, "").toLowerCase();
  if (host.endsWith("mega.nz")) return resolveMega(mirrorUrl);
  if (host.endsWith("pixeldrain.com")) return resolvePixeldrain(mirrorUrl);
  if (host.endsWith("mediafire.com")) return resolveMediafire(mirrorUrl);
  if (host.endsWith("buzzheavier.com")) return resolveBuzzheavier(mirrorUrl);
  if (host.endsWith("vikingfile.com") || host.endsWith("vik1ngf1le.online")) {
    return resolveVikingfile(mirrorUrl);
  }
  if (host.endsWith("datanodes.to")) return resolveDatanodes(mirrorUrl);
  if (host.endsWith("drive.google.com") || host.endsWith("drive.usercontent.google.com")) {
    return resolveGoogleDrive(mirrorUrl);
  }
  if (host.endsWith("ryuugames.com")) {
    return { type: "http", url: mirrorUrl, filename: null, size: null };
  }
  const blocked = challengeHostFor(host);
  if (blocked) throw new Error(CHALLENGE_HOST_MESSAGES[blocked]);
  throw new Error("No handler for host " + host);
}

const HOST_LABELS = {
  "mega.nz": "Mega",
  "pixeldrain.com": "PixelDrain",
  "mediafire.com": "Mediafire",
  "buzzheavier.com": "Buzzheavier",
  "vikingfile.com": "VikingFile",
  "vik1ngf1le.online": "VikingFile",
  "datanodes.to": "Datanodes",
  "drive.google.com": "Google Drive",
  "drive.usercontent.google.com": "Google Drive",
  "cloud.ryuugames.com": "RyuuCloud",
};

const SUPPORTED_HOSTS = [
  "mega.nz",
  "pixeldrain.com",
  "mediafire.com",
  "buzzheavier.com",
  "vikingfile.com",
  "vik1ngf1le.online",
  "datanodes.to",
  "drive.google.com",
  "drive.usercontent.google.com",
  "ryuugames.com",
];

function hostFromUrl(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  try {
    return new URL(text).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return text.replace(/^www\./, "").toLowerCase();
  }
}

function isSupportedHost(value) {
  const host = hostFromUrl(value);
  if (!host) return false;
  return SUPPORTED_HOSTS.some((domain) => host === domain || host.endsWith("." + domain));
}

function hostLabel(host) {
  const name = hostFromUrl(host);
  if (name.endsWith("drive.google.com") || name.endsWith("drive.usercontent.google.com")) {
    return "Google Drive";
  }
  if (name.endsWith("ryuugames.com")) return name === "cloud.ryuugames.com" ? "RyuuCloud" : "Ryuugames";
  for (const [domain, label] of Object.entries(HOST_LABELS)) {
    if (name === domain || name.endsWith("." + domain)) return label;
  }
  return host;
}

module.exports = {
  CHALLENGE_HOST_MESSAGES,
  SUPPORTED_HOSTS,
  challengeHostFor,
  driveTitle,
  googleDriveFileId,
  hostFromUrl,
  hostLabel,
  isSupportedHost,
  resolveGoogleDrive,
  resolveHost,
};
