const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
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

function makeArchive(exe, cwd, archivePath, sourceName, password, extraArgs = []) {
  const passwordArgs = password ? ["-p" + password] : [];
  const result = spawnSync(
    exe,
    ["a", "-tzip", ...extraArgs, ...passwordArgs, archivePath, sourceName],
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

  const sourcePassword = "otomi-games.com";
  const sourceArchive = path.join(root, "otomi.zip");
  makeArchive(exe, sourceDir, sourceArchive, "hello.txt", sourcePassword);
  const sourceTarget = path.join(root, "Source Password");
  await extractArchive({
    archivePath: sourceArchive,
    targetDir: sourceTarget,
    password: sourcePassword,
  });
  assert.equal(fs.readFileSync(path.join(sourceTarget, "hello.txt"), "utf8"), payload);

  const openArchive = path.join(root, "open.zip");
  makeArchive(exe, sourceDir, openArchive, "hello.txt", "");
  const openTarget = path.join(root, "No Password");
  await extractArchive({
    archivePath: openArchive,
    targetDir: openTarget,
    password: "",
  });
  assert.equal(fs.readFileSync(path.join(openTarget, "hello.txt"), "utf8"), payload);

  let childSeen = false;
  const progress = [];
  await extractArchive({
    archivePath: goodArchive,
    targetDir: path.join(root, "With Hooks"),
    onProgress: (percent) => progress.push(percent),
    onChild: (child) => {
      childSeen = Boolean(child);
    },
  });
  assert.equal(childSeen, true, "extraction exposes the running 7-Zip child");
  assert.equal(progress.length > 0, true, "extraction reports progress");
  assert.equal(
    progress.every((value) => Number.isInteger(value) && value >= 0 && value <= 100),
    true,
    "progress values are bounded integers"
  );

  const progressSource = path.join(root, "progress-source");
  fs.mkdirSync(progressSource, { recursive: true });
  fs.writeFileSync(
    path.join(progressSource, "large.bin"),
    crypto.randomBytes(16 * 1024 * 1024)
  );
  const progressArchive = path.join(root, "progress.zip");
  makeArchive(exe, progressSource, progressArchive, "large.bin", ARCHIVE_PASSWORD, ["-mx=1"]);
  const measured = [];
  await extractArchive({
    archivePath: progressArchive,
    targetDir: path.join(root, "Measured"),
    onProgress: (percent) => measured.push(percent),
  });
  assert.equal(measured.length > 0, true, "larger archives emit progress events");
  assert.equal(
    measured.every((value) => Number.isInteger(value) && value >= 0 && value <= 100),
    true,
    "measured progress values are bounded integers"
  );

  let cancelledChild = false;
  const cancelledTarget = path.join(root, "Cancelled");
  await assert.rejects(
    () =>
      extractArchive({
        archivePath: progressArchive,
        targetDir: cancelledTarget,
        onChild: (child) => {
          cancelledChild = Boolean(child);
          child.kill();
        },
      }),
    /7-Zip|exited|cancel/i
  );
  assert.equal(cancelledChild, true, "cancellation receives the running child");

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
