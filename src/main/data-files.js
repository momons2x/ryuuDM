const fs = require("node:fs");
const path = require("node:path");

const log = require("./log");

const MAX_BACKUPS = 3;

function backupDir(filePath) {
  return path.join(path.dirname(filePath), "backups");
}

function backupPrefix(filePath) {
  return path.basename(filePath, path.extname(filePath));
}

function listBackupFiles(filePath) {
  const dir = backupDir(filePath);
  const prefix = backupPrefix(filePath) + ".";
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch (error) {
    if (!error || error.code !== "ENOENT") log.warn("Could not list backups in " + dir, error);
    return [];
  }
  return names
    .filter((name) => name.startsWith(prefix) && name.endsWith(".json"))
    .sort()
    .reverse()
    .map((name) => path.join(dir, name));
}

function pruneBackups(filePath) {
  const backups = listBackupFiles(filePath);
  for (const old of backups.slice(MAX_BACKUPS)) {
    try {
      fs.rmSync(old, { force: true });
    } catch {}
  }
}

function backupFile(filePath, now = Date.now()) {
  if (!fs.existsSync(filePath)) return null;
  const dir = backupDir(filePath);
  try {
    fs.mkdirSync(dir, { recursive: true });
    let stamp = String(Number(now) || Date.now()).padStart(13, "0");
    let target = path.join(dir, backupPrefix(filePath) + "." + stamp + ".json");
    let suffix = 1;
    while (fs.existsSync(target)) {
      target = path.join(
        dir,
        backupPrefix(filePath) + "." + stamp + "-" + suffix + ".json"
      );
      suffix += 1;
    }
    fs.copyFileSync(filePath, target);
    pruneBackups(filePath);
    return target;
  } catch (error) {
    log.warn("Could not back up " + filePath, error);
    return null;
  }
}

function parseFile(filePath, validate) {
  const raw = fs.readFileSync(filePath, "utf8");
  const parsed = JSON.parse(raw);
  if (validate && !validate(parsed)) {
    throw new Error("Unexpected data in " + path.basename(filePath));
  }
  return parsed;
}

function readJsonFile(filePath, { validate } = {}) {
  try {
    return { ok: true, data: parseFile(filePath, validate), existed: true, recovered: false };
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return { ok: false, existed: false, recovered: false, error: null };
    }
    log.error("Could not read " + filePath, error);
    for (const backup of listBackupFiles(filePath)) {
      try {
        const data = parseFile(backup, validate);
        log.warn("Recovered " + path.basename(filePath) + " from " + path.basename(backup));
        return { ok: true, data, existed: true, recovered: true, backupPath: backup };
      } catch {}
    }
    return { ok: false, existed: true, recovered: false, error };
  }
}

function writeJsonFile(filePath, data) {
  const tmp = filePath + ".tmp";
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const payload = JSON.stringify(data, null, 2);
    fs.writeFileSync(tmp, payload, "utf8");
    try {
      fs.renameSync(tmp, filePath);
    } catch {
      fs.writeFileSync(filePath, payload, "utf8");
      fs.rmSync(tmp, { force: true });
    }
    return true;
  } catch (error) {
    log.error("Could not write " + filePath, error);
    return false;
  }
}

module.exports = {
  MAX_BACKUPS,
  backupFile,
  listBackupFiles,
  readJsonFile,
  writeJsonFile,
};
