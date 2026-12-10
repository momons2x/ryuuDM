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
  if (host.endsWith("ryuugames.com")) {
    return { type: "http", url: mirrorUrl, filename: null, size: null };
  }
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
  "cloud.ryuugames.com": "RyuuCloud",
};

function hostLabel(host) {
  return HOST_LABELS[host] || host;
}

module.exports = { resolveHost, hostLabel };
