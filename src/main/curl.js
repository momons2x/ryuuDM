const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const MAX_OUTPUT = 24 * 1024 * 1024;
let requestSeq = 0;
let networkProxyUrl = "";

function setCurlNetwork(network) {
  networkProxyUrl =
    network && typeof network.proxyUrl === "string" ? network.proxyUrl.trim() : "";
}

function parseResponse(headersText, originalUrl) {
  const blocks = [];
  let current = null;

  for (const line of String(headersText || "").split(/\r?\n/)) {
    const statusLine = line.match(/^HTTP\/[0-9.]+\s+(\d{3})/);
    if (statusLine) {
      if (current) blocks.push(current);
      current = { status: Number(statusLine[1]), location: "" };
      continue;
    }
    if (!current) continue;
    const location = line.match(/^Location:\s*(.+)$/i);
    if (location) current.location = location[1].trim();
  }
  if (current) blocks.push(current);
  if (!blocks.length) return { status: 0, url: originalUrl };

  let effectiveUrl = originalUrl;
  for (const block of blocks) {
    if (!block.location) continue;
    try {
      effectiveUrl = new URL(block.location, effectiveUrl).href;
    } catch {}
  }

  return { status: blocks[blocks.length - 1].status, url: effectiveUrl };
}

function readHeaders(file, originalUrl) {
  try {
    return parseResponse(fs.readFileSync(file, "utf8"), originalUrl);
  } catch {
    return { status: 0, url: originalUrl };
  } finally {
    try {
      fs.unlinkSync(file);
    } catch {}
  }
}

function runCurl(args, { timeout = 45000 } = {}) {
  const headerFile = path.join(
    os.tmpdir(),
    "ryuudm-" + process.pid + "-" + Date.now() + "-" + (requestSeq += 1) + ".hdr"
  );
  const originalUrl = args[args.length - 1];
  const withHeaders =
    args.length > 0
      ? args.slice(0, -1).concat(["-D", headerFile, args[args.length - 1]])
      : args;

  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn("curl", withHeaders, { windowsHide: true });
    } catch (error) {
      try {
        fs.unlinkSync(headerFile);
      } catch {}
      reject(error);
      return;
    }

    const out = [];
    const err = [];
    let outSize = 0;
    let settled = false;

    const finish = () => {
      try {
        fs.unlinkSync(headerFile);
      } catch {}
    };

    const timer = setTimeout(() => {
      if (settled) return;
      child.kill();
      settled = true;
      finish();
      reject(new Error("Request timed out"));
    }, timeout);

    child.stdout.on("data", (chunk) => {
      outSize += chunk.length;
      if (outSize > MAX_OUTPUT) {
        child.kill();
        return;
      }
      out.push(chunk);
    });
    child.stderr.on("data", (chunk) => err.push(chunk));

    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      finish();
      if (error.code === "ENOENT") {
        reject(new Error("curl was not found on this system"));
      } else {
        reject(error);
      }
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const body = Buffer.concat(out).toString("utf8");
      const stderr = Buffer.concat(err).toString("utf8");
      const info = readHeaders(headerFile, originalUrl);
      resolve({ code, body, stderr, bytes: outSize, status: info.status, url: info.url });
    });
  });
}

function baseArgs() {
  const args = [
    "-sS",
    "-L",
    "--compressed",
    "--max-redirs",
    "8",
    "-A",
    USER_AGENT,
    "-H",
    "Accept-Language: en-US,en;q=0.9",
    "-H",
    "Accept: text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  ];
  if (networkProxyUrl) {
    args.push("--proxy", networkProxyUrl, "--noproxy", "");
  }
  return args;
}

async function httpGetText(url, { referer, timeout } = {}) {
  const args = baseArgs();
  if (referer) args.push("-e", referer);
  args.push(url);
  const { code, body, stderr, status, url: finalUrl } = await runCurl(args, { timeout });
  if (code !== 0) {
    throw new Error(stderr.trim() || "Request failed");
  }
  return { status, url: finalUrl, text: body };
}

async function postForm(url, fields, { referer, timeout } = {}) {
  const args = baseArgs();
  args.push("-X", "POST", "-H", "Content-Type: application/x-www-form-urlencoded");
  if (referer) args.push("-e", referer);
  const bodyString = new URLSearchParams(fields).toString();
  args.push("--data-binary", bodyString);
  args.push(url);
  const { code, body, stderr, status, url: finalUrl } = await runCurl(args, { timeout });
  if (code !== 0) {
    throw new Error(stderr.trim() || "Request failed");
  }
  return { status, url: finalUrl, text: body };
}

function isChallengePage(status, text) {
  if (status === 403 || status === 503) return true;
  if (!text) return true;
  return /Just a moment\.\.\.|cf-mitigated|challenge-platform|Enable JavaScript and cookies/i.test(
    text.slice(0, 4000)
  );
}

module.exports = {
  httpGetText,
  postForm,
  isChallengePage,
  USER_AGENT,
  setCurlNetwork,
};
