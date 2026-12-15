const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const {
  ARCHIVE_PASSWORD,
  isArchivePath,
  resolveSevenZip,
  extractArchive,
} = require("../src/main/extract");

assert.equal(isArchivePath("game.zip"), true);
assert.equal(isArchivePath("game.RAR"), true);
assert.equal(isArchivePath("game.7z"), true);
assert.equal(isArchivePath("game.zip.part"), false);
assert.equal(isArchivePath("game.txt"), false);
assert.equal(isArchivePath(""), false);

function makeArchive(exe, cwd, archivePath, sourceName, password) {
  const result = spawnSync(
    exe,
    ["a", "-tzip", "-p" + password, archivePath, sourceName],
    { cwd, windowsHide: true, encoding: "utf8" }
  );
  assert.equal(
    result.status,
    0,
    "could not create test archive: " + (result.stderr || result.stdout)
  );
}

(async () => {
  const exe = resolveSevenZip();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-extract-"));
  const sourceDir = path.join(root, "source");
  fs.mkdirSync(sourceDir, { recursive: true });
  const payload = "hello from ryuudm";
  fs.writeFileSync(path.join(sourceDir, "hello.txt"), payload, "utf8");

  const goodArchive = path.join(root, "game.zip");
  makeArchive(exe, sourceDir, goodArchive, "hello.txt", ARCHIVE_PASSWORD);

  const targetDir = path.join(root, "Game Name");
  await extractArchive({ archivePath: goodArchive, targetDir });
  const extracted = path.join(targetDir, "hello.txt");
  assert.equal(fs.existsSync(extracted), true);
  assert.equal(fs.readFileSync(extracted, "utf8"), payload);

  const badArchive = path.join(root, "wrong.zip");
  makeArchive(exe, sourceDir, badArchive, "hello.txt", "not-the-password");
  await assert.rejects(
    () => extractArchive({ archivePath: badArchive, targetDir: path.join(root, "Wrong") }),
    /7-Zip|password|Wrong|unsafe|archive/i
  );

  fs.rmSync(root, { recursive: true, force: true });
  console.log("PASS extract");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
