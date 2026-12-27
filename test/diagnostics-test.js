const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { Downloader } = require("../src/main/downloader");
const { hostFromUrl } = require("../src/main/links");

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForIdle(downloader, job, timeout = 3000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (["completed", "failed"].includes(job.status) && downloader.active.size === 0) return;
    await delay(10);
  }
  throw new Error("Timed out waiting for job " + job.id + " (status " + job.status + ")");
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-diagnostics-"));
  const archiveDownloader = new Downloader({
    getSettings: () => ({ downloadDir: tmp, downloadConcurrency: 1, autoExtract: false }),
  });

  const partPath = path.join(tmp, "Archive Game.zip.part");
  fs.writeFileSync(partPath, "partial archive");
  const archiveJob = {
    id: "job_archive_test",
    input: "https://www.ryuugames.com/archive-game/",
    title: "Archive Game",
    status: "pending",
    _runToken: 0,
    _pauseRequested: false,
    _removed: false,
    filePath: null,
    archivePath: null,
    filename: null,
    progress: 0,
    speed: 0,
  };
  archiveDownloader.jobs.set(archiveJob.id, archiveJob);
  await archiveDownloader.finishJob(archiveJob, null, tmp, partPath, "Archive Game.zip", 0);
  assert.equal(archiveJob.filePath, path.join(tmp, "Archive Game.zip"));
  assert.equal(archiveJob.archivePath, path.join(tmp, "Archive Game.zip"));
  assert.equal(fs.existsSync(partPath), false);
  assert.equal(
    archiveDownloader.snapshot().find((job) => job.id === archiveJob.id).archivePath,
    archiveJob.archivePath
  );

  const calls = { game: 0, resolveHost: [], download: [] };
  let mediafireSucceeds = false;
  const resolveGameStub = async (url) => {
    calls.game += 1;
    return {
      pageUrl: url,
      title: "Diag Game",
      size: "1 GB",
      mirrors: [
        { label: "Mega", host: "mega.nz", url: "https://mega.nz/file/abc" },
        { label: "Mediafire", host: "mediafire.com", url: "https://mediafire.com/file/game.zip" },
      ],
      failures: [
        {
          label: "Datanodes",
          host: "",
          stage: "page",
          message: "HTTP 500 from the mirror switch",
        },
      ],
    };
  };
  const downloader = new Downloader({
    getSettings: () => ({
      downloadDir: tmp,
      downloadConcurrency: 1,
      autoExtract: false,
      hostPriority: ["Mega", "Mediafire"],
    }),
    resolveGame: resolveGameStub,
    resolveHost: async (url) => {
      const host = hostFromUrl(url);
      calls.resolveHost.push(host);
      if (host === "mega.nz") {
        throw new Error("Mega is down https://mega.nz/file/abc?token=secret");
      }
      if (host === "mediafire.com") {
        return { type: "http", url, filename: "game.zip", size: null };
      }
      throw new Error("No handler for host " + host);
    },
  });
  downloader.download = async (job, descriptor) => {
    const host = hostFromUrl(descriptor.url);
    calls.download.push(host);
    if (host === "mediafire.com" && !mediafireSucceeds) {
      throw new Error("Server returned HTTP 503 https://mediafire.com/file/game.zip?token=secret");
    }
    job.filePath = path.join(tmp, "game.zip");
  };

  const added = downloader.add("https://www.ryuugames.com/diag-game/");
  assert.equal(added.duplicate, false);
  const job = added.job;
  await waitForIdle(downloader, job);
  assert.equal(job.status, "failed");
  assert.deepEqual(calls.resolveHost, ["mega.nz", "mediafire.com"]);
  assert.deepEqual(calls.download, ["mediafire.com"]);

  let snapshot = downloader.snapshot().find((entry) => entry.id === job.id);
  assert.equal(snapshot.status, "failed");
  assert.equal(snapshot.failures.length, 3);

  const [pageFailure, megaFailure, mediafireFailure] = snapshot.failures;
  assert.equal(pageFailure.host, "");
  assert.equal(pageFailure.label, "Datanodes");
  assert.equal(pageFailure.stage, "page");
  assert.equal(pageFailure.message, "HTTP 500 from the mirror switch");
  assert.ok(!Number.isNaN(Date.parse(pageFailure.at)));

  assert.equal(megaFailure.host, "mega.nz");
  assert.equal(megaFailure.label, "Mega");
  assert.equal(megaFailure.stage, "resolve");
  assert.equal(megaFailure.message, "Mega is down https://mega.nz/file/abc");
  assert.equal(megaFailure.message.includes("secret"), false);

  assert.equal(mediafireFailure.host, "mediafire.com");
  assert.equal(mediafireFailure.label, "Mediafire");
  assert.equal(mediafireFailure.stage, "download");
  assert.equal(
    mediafireFailure.message,
    "Server returned HTTP 503 https://mediafire.com/file/game.zip"
  );
  assert.equal(mediafireFailure.message.includes("secret"), false);

  assert.ok(snapshot.error.startsWith("Every mirror failed."));
  assert.equal(snapshot.error.includes("secret"), false);
  assert.equal(snapshot.host, null);
  assert.equal(snapshot.targetHost, null);

  downloader.retry(job.id);
  await waitForIdle(downloader, job);
  assert.equal(job.status, "failed");
  assert.equal(calls.game, 2, "generic retry resolves the game page again");
  assert.deepEqual(
    calls.resolveHost,
    ["mega.nz", "mediafire.com", "mega.nz", "mediafire.com"],
    "generic retry tries every mirror again"
  );
  assert.equal(job.failures.length, 3, "generic retry replaces failures instead of duplicating them");
  assert.equal(job.targetHost, null);
  assert.equal(job.failures.some((failure) => failure.stage === "page" && failure.label === "Datanodes"), true);

  downloader.retry(job.id, { host: "vikingfile.com" });
  await waitForIdle(downloader, job);
  assert.equal(job.status, "failed");
  assert.equal(calls.game, 3);
  assert.equal(calls.resolveHost.length, 4, "an unlisted target host does not call any mirror resolver");
  assert.equal(job.error, "The selected mirror is no longer available on the game page.");
  assert.equal(job.targetHost, "vikingfile.com");
  assert.equal(
    job.failures.some(
      (failure) => failure.host === "vikingfile.com" && failure.stage === "resolve"
    ),
    true
  );
  assert.equal(job.failures.length, 4);

  mediafireSucceeds = true;
  downloader.retry(job.id, { host: "mediafire.com" });
  await waitForIdle(downloader, job);
  assert.equal(job.status, "completed");
  assert.equal(job.error, null);
  assert.equal(calls.game, 4);
  assert.deepEqual(
    calls.resolveHost,
    ["mega.nz", "mediafire.com", "mega.nz", "mediafire.com", "mediafire.com"],
    "targeted retry resolves only the requested host"
  );
  assert.deepEqual(calls.download, ["mediafire.com", "mediafire.com", "mediafire.com"]);
  assert.equal(job.failures.some((failure) => failure.host === "mediafire.com"), false);
  assert.equal(job.failures.some((failure) => failure.host === "mega.nz"), true);
  assert.equal(job.failures.some((failure) => failure.host === "vikingfile.com"), true);
  assert.equal(job.filePath, path.join(tmp, "game.zip"));
  snapshot = downloader.snapshot().find((entry) => entry.id === job.id);
  assert.equal(snapshot.failures.length, 3);
  assert.equal(snapshot.targetHost, "mediafire.com");

  const capped = new Downloader({
    getSettings: () => ({ downloadDir: tmp, downloadConcurrency: 1, autoExtract: false }),
    resolveGame: async () => {
      const error = new Error("Mirror links could not be resolved");
      error.failures = Array.from({ length: 25 }, (_, index) => ({
        label: "Mirror " + (index + 1),
        host: "",
        stage: "page",
        message: "Could not resolve",
      }));
      throw error;
    },
  });
  const cappedJob = capped.add("https://www.ryuugames.com/capped/").job;
  await waitForIdle(capped, cappedJob);
  assert.equal(cappedJob.status, "failed");
  assert.equal(cappedJob.failures.length, 20);
  assert.equal(cappedJob.failures[0].label, "Mirror 7");
  assert.equal(cappedJob.failures[19].label, "Ryuugames");
  assert.equal(cappedJob.error, "Mirror links could not be resolved");

  const extractionCalls = [];
  const extractionGameCalls = { count: 0 };
  const extractionDownloader = new Downloader({
    getSettings: () => ({ downloadDir: tmp, downloadConcurrency: 2, autoExtract: true }),
    resolveGame: async () => {
      extractionGameCalls.count += 1;
      throw new Error("extraction retry must not resolve the game page");
    },
  });
  extractionDownloader.extractIfArchive = async (extractJob, dir, token) => {
    extractionCalls.push({ archivePath: extractJob.archivePath, filePath: extractJob.filePath });
    const targetDir = path.join(dir, "Extract Game");
    fs.mkdirSync(targetDir, { recursive: true });
    extractJob.pendingExtraction = false;
    extractJob.extractWarning = null;
    extractJob.extractDir = targetDir;
    extractJob.filePath = targetDir;
    extractionDownloader.updateRun(extractJob, token, {
      filePath: targetDir,
      extractDir: targetDir,
      extractWarning: null,
      pendingExtraction: false,
      filename: "Extract Game",
    });
  };

  const existingArchive = path.join(tmp, "Extract Game.zip");
  fs.writeFileSync(existingArchive, "dummy archive");
  const extractionJob = {
    id: "job_extract_retry",
    input: "https://www.ryuugames.com/extract-game/",
    title: "Extract Game",
    host: "Mediafire",
    status: "completed",
    progress: 100,
    received: 10,
    total: 10,
    speed: 0,
    filename: "Extract Game.zip",
    filePath: existingArchive,
    archivePath: existingArchive,
    error: null,
    extractDir: null,
    extractProgress: null,
    extractWarning: "Could not extract the archive: bad password",
    pendingExtraction: false,
    mirrors: [],
    tried: [],
    failures: [
      { host: "mediafire.com", label: "Mediafire", stage: "download", message: "old error" },
    ],
    targetHost: "mediafire.com",
    descriptor: null,
    createdAt: 1,
    updatedAt: 1,
    _runToken: 0,
    _pauseRequested: false,
    _removed: false,
  };
  extractionDownloader.jobs.set(extractionJob.id, extractionJob);
  extractionDownloader.retry(extractionJob.id);
  await waitForIdle(extractionDownloader, extractionJob);

  assert.equal(extractionJob.status, "completed");
  assert.equal(extractionGameCalls.count, 0, "extraction-only retry does not re-download");
  assert.equal(extractionCalls.length, 1);
  assert.equal(extractionCalls[0].archivePath, existingArchive);
  assert.equal(extractionCalls[0].filePath, existingArchive);
  assert.equal(extractionJob.filePath, path.join(tmp, "Extract Game"));
  assert.equal(extractionJob.extractDir, path.join(tmp, "Extract Game"));
  assert.equal(extractionJob.archivePath, existingArchive);
  assert.equal(extractionJob.extractWarning, null);
  assert.equal(extractionJob.failures.length, 0);
  assert.equal(extractionJob.targetHost, null);
  assert.equal(fs.existsSync(path.join(tmp, "Extract Game")), true);

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("diagnostics tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
