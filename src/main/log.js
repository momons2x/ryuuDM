const fs = require("node:fs");
const path = require("node:path");

const MAX_BYTES = 1024 * 1024;
const KEEP = 3;

let logDir = null;
let logFile = null;

function init(userDataDir) {
  logDir = path.join(userDataDir, "logs");
  logFile = path.join(logDir, "app.log");
  try {
    fs.mkdirSync(logDir, { recursive: true });
  } catch {}
}

function rotate() {
  let size = 0;
  try {
    size = fs.statSync(logFile).size;
  } catch {
    return;
  }
  if (size < MAX_BYTES) return;

  try {
    fs.rmSync(logFile + "." + KEEP, { force: true });
    for (let index = KEEP - 1; index >= 1; index -= 1) {
      const from = logFile + "." + index;
      const to = logFile + "." + (index + 1);
      if (fs.existsSync(from)) fs.renameSync(from, to);
    }
    fs.renameSync(logFile, logFile + ".1");
  } catch {}
}

function write(level, message, error) {
  if (!logFile) return;
  const detail = error ? " " + (error.stack || error.message || String(error)) : "";
  const line = new Date().toISOString() + " " + level + " " + message + detail + "\n";
  try {
    rotate();
    fs.appendFileSync(logFile, line, "utf8");
  } catch {}
}

function info(message, error) {
  write("INFO", message, error);
}

function warn(message, error) {
  write("WARN", message, error);
}

function error(message, failure) {
  write("ERROR", message, failure);
}

function getLogDir() {
  return logDir;
}

module.exports = { init, info, warn, error, getLogDir };
