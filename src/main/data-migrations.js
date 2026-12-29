const { backupFile, readJsonFile, writeJsonFile } = require("./data-files");
const log = require("./log");

const SCHEMA_VERSIONS = {
  settings: 1,
  jobs: 1,
  library: 2,
};

function loadMigratedJson({
  filePath,
  currentVersion,
  getVersion,
  migrate,
  validate,
  now = Date.now(),
}) {
  const read = readJsonFile(filePath, { validate });
  if (!read.ok) {
    return { ok: false, existed: read.existed, recovered: false, data: null, migrated: false };
  }

  let fromVersion = 0;
  try {
    fromVersion = Number(getVersion(read.data));
    if (!Number.isFinite(fromVersion) || fromVersion < 0) fromVersion = 0;
  } catch {
    fromVersion = 0;
  }

  if (fromVersion >= currentVersion) {
    return {
      ok: true,
      existed: true,
      recovered: read.recovered,
      data: read.data,
      migrated: false,
    };
  }

  let data;
  try {
    data = migrate(read.data, fromVersion);
  } catch (error) {
    log.error("Could not migrate " + filePath, error);
    return { ok: false, existed: true, recovered: read.recovered, data: read.data, migrated: false };
  }

  if (!read.recovered) backupFile(filePath, now);
  writeJsonFile(filePath, data);
  return { ok: true, existed: true, recovered: read.recovered, data, migrated: true };
}

module.exports = {
  SCHEMA_VERSIONS,
  loadMigratedJson,
};
