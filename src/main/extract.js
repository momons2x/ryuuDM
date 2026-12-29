const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const log = require("./log");

const ARCHIVE_PASSWORD = "ryuugames.com";
const ARCHIVE_EXTENSIONS = new Set([".zip", ".rar", ".7z"]);
const LIST_TIMEOUT = 30000;
const MAX_OUTPUT = 4 * 1024 * 1024;

let cachedTool = null;

function isArchivePath(filePath) {
  return ARCHIVE_EXTENSIONS.has(path.extname(String(filePath || "")).toLowerCase());
}

function sevenZipCandidates() {
  const candidates = [];
  if (process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, "7zip", "7z.exe"));
  }
  candidates.push(path.join(__dirname, "..", "..", "vendor", "7zip", "7z.exe"));
  if (process.platform === "win32") {
    const programFiles = process.env.ProgramFiles || "C:\\Program Files";
    const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    candidates.push(path.join(programFiles, "7-Zip", "7z.exe"));
    candidates.push(path.join(programFilesX86, "7-Zip", "7z.exe"));
  }
  return candidates;
}

function resolveSevenZip() {
  if (cachedTool && fs.existsSync(cachedTool)) return cachedTool;
  for (const candidate of sevenZipCandidates()) {
    if (candidate && fs.existsSync(candidate)) {
      cachedTool = candidate;
      return candidate;
    }
  }
  throw new Error("7-Zip was not found");
}

function normalizePassword(password) {
  if (password === undefined) return ARCHIVE_PASSWORD;
  if (password === null) return "";
  return String(password).replace(/[\r\n]/g, "");
}

function passwordArgs(password) {
  return password ? ["-p" + password] : [];
}

function redact(text, password) {
  let value = String(text || "");
  if (password) value = value.split(password).join("***");
  return value;
}

function runSevenZip(
  exe,
  args,
  { timeout = 0, password = ARCHIVE_PASSWORD, onProgress, onChild } = {}
) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(exe, args, { windowsHide: true });
    } catch (error) {
      reject(error);
      return;
    }

    const out = [];
    let outSize = 0;
    let settled = false;
    let lastProgress = -1;
    let progressTail = "";

    const timer = timeout
      ? setTimeout(() => {
          if (settled) return;
          settled = true;
          child.kill();
          reject(new Error("7-Zip timed out"));
        }, timeout)
      : null;

    const append = (chunk) => {
      outSize += chunk.length;
      if (outSize <= MAX_OUTPUT) out.push(chunk);
    };

    const readProgress = (chunk) => {
      if (!onProgress) return;
      progressTail = (progressTail + chunk.toString("utf8")).slice(-2000);
      const matches = [...progressTail.matchAll(/(\d{1,3})\s*%/g)];
      if (!matches.length) return;
      const match = matches[matches.length - 1];
      const value = Math.min(100, Math.max(0, Number(match[1])));
      if (value === lastProgress) return;
      lastProgress = value;
      progressTail = progressTail.slice(match.index + match[0].length);
      onProgress(value);
    };

    const finish = (error) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (error) {
        reject(error);
        return;
      }
      resolve(Buffer.concat(out).toString("utf8"));
    };

    child.stdout.on("data", (chunk) => {
      append(chunk);
      readProgress(chunk);
    });
    child.stderr.on("data", append);
    child.on("error", (error) => finish(error));
    child.on("close", (code) => {
      if (code === 0) {
        finish(null);
        return;
      }
      const output = Buffer.concat(out).toString("utf8").trim();
      const detail = redact(output.split(/\r?\n/).filter(Boolean).slice(-3).join(" "), password);
      finish(new Error("7-Zip exited with code " + code + (detail ? ": " + detail : "")));
    });

    if (onChild) {
      try {
        onChild(child);
      } catch (error) {
        child.kill();
        finish(error);
      }
    }
  });
}

function isSafeEntry(entry) {
  const normalized = String(entry || "").replace(/\\/g, "/");
  if (!normalized) return true;
  if (normalized.startsWith("/")) return false;
  if (/^[a-zA-Z]:/.test(normalized)) return false;
  return !normalized.split("/").includes("..");
}

async function assertSafeEntries(exe, archivePath, password) {
  const output = await runSevenZip(
    exe,
    ["l", "-slt", ...passwordArgs(password), archivePath],
    { timeout: LIST_TIMEOUT, password }
  );
  let inEntries = false;
  for (const line of output.split(/\r?\n/)) {
    if (/^-{4,}$/.test(line.trim())) {
      inEntries = true;
      continue;
    }
    if (!inEntries) continue;
    const match = line.match(/^Path\s*=\s*(.*)$/);
    if (!match) continue;
    if (!isSafeEntry(match[1])) {
      throw new Error("Archive contains an unsafe path");
    }
  }
}

async function extractArchive({
  archivePath,
  targetDir,
  password = ARCHIVE_PASSWORD,
  onProgress,
  onChild,
}) {
  if (!isArchivePath(archivePath)) {
    throw new Error("Not a supported archive");
  }
  const data = await fs.promises.stat(archivePath);
  if (!data.isFile()) throw new Error("Archive is not a file");

  const exe = resolveSevenZip();
  const archivePassword = normalizePassword(password);
  await assertSafeEntries(exe, archivePath, archivePassword);
  await fs.promises.mkdir(targetDir, { recursive: true });

  log.info("Extracting archive " + path.basename(archivePath));
  await runSevenZip(
    exe,
    ["x", "-y", "-bsp1", ...passwordArgs(archivePassword), "-o" + targetDir, archivePath],
    { password: archivePassword, onProgress, onChild }
  );
  log.info("Extracted archive to " + targetDir);
  return { targetDir };
}

module.exports = {
  ARCHIVE_PASSWORD,
  isArchivePath,
  resolveSevenZip,
  extractArchive,
};
