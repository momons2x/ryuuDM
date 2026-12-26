const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { Downloader } = require("../src/main/downloader");

function tick() {
  return new Promise((resolve) => setImmediate(resolve));
}

function statusMap(downloader) {
  return Object.fromEntries(
    downloader.snapshot().map((job) => [job.id, job.status])
  );
}

(async () => {
  const settings = { downloadConcurrency: 1, hostPriority: [], keepArchives: false };
  const downloader = new Downloader({ getSettings: () => settings });
  const started = [];
  const releases = new Map();
  downloader.process = (job, token) =>
    new Promise((resolve) => {
      started.push(job.id);
      downloader.updateRun(job, token, { status: "downloading" });
      releases.set(job.id, () => {
        downloader.updateRun(job, token, { status: "completed", progress: 100 });
        resolve();
      });
    });

  const first = downloader.createJob("https://www.ryuugames.com/one/");
  const second = downloader.createJob("https://www.ryuugames.com/two/");
  const third = downloader.createJob("https://www.ryuugames.com/three/");
  await tick();

  assert.deepEqual(started, [first.id]);
  assert.equal(downloader.active.size, 1);
  assert.deepEqual(statusMap(downloader), {
    [first.id]: "downloading",
    [second.id]: "pending",
    [third.id]: "pending",
  });

  settings.downloadConcurrency = 2;
  downloader.pump();
  await tick();
  assert.deepEqual(started, [first.id, second.id]);
  assert.equal(downloader.active.size, 2);

  releases.get(second.id)();
  await tick();
  assert.deepEqual(started, [first.id, second.id, third.id]);
  assert.equal(downloader.active.size, 2);

  releases.get(first.id)();
  releases.get(third.id)();
  await tick();
  await tick();
  assert.equal(downloader.active.size, 0);
  assert.deepEqual(statusMap(downloader), {
    [first.id]: "completed",
    [second.id]: "completed",
    [third.id]: "completed",
  });

  const queueSettings = { downloadConcurrency: 2, hostPriority: [], keepArchives: false };
  const queue = new Downloader({ getSettings: () => queueSettings });
  const startedAgain = [];
  let aborts = 0;
  queue.process = (job, token) =>
    new Promise((resolve, reject) => {
      startedAgain.push(job.id);
      queue.updateRun(job, token, { status: "downloading", progress: 40 });
      job._abort = () => {
        aborts += 1;
        reject(new Error("Paused"));
      };
    });

  const a = queue.createJob("https://www.ryuugames.com/a/");
  const b = queue.createJob("https://www.ryuugames.com/b/");
  const c = queue.createJob("https://www.ryuugames.com/c/");
  a.createdAt = 100;
  b.createdAt = 200;
  c.createdAt = 300;
  await tick();

  assert.deepEqual(startedAgain, [a.id, b.id]);
  queue.pauseAll();
  assert.deepEqual(statusMap(queue), {
    [a.id]: "paused",
    [b.id]: "paused",
    [c.id]: "paused",
  });
  assert.equal(queue.queue.length, 0);
  assert.equal(aborts, 2);
  assert.equal(queue.clearFinished(), 0, "paused jobs are not finished");

  await tick();
  await tick();
  assert.equal(queue.active.size, 0);

  queueSettings.downloadConcurrency = 1;
  assert.equal(queue.resumeAll(), 3);
  await tick();
  assert.deepEqual(startedAgain, [a.id, b.id, a.id], "resume all keeps queue order");
  assert.equal(statusMap(queue)[a.id], "downloading");
  assert.equal(statusMap(queue)[b.id], "pending");
  assert.equal(statusMap(queue)[c.id], "pending");

  queueSettings.downloadConcurrency = 2;
  queue.pump();
  await tick();
  assert.deepEqual(startedAgain, [a.id, b.id, a.id, b.id]);
  assert.equal(statusMap(queue)[c.id], "pending");

  queue.pause(c.id);
  assert.equal(statusMap(queue)[c.id], "paused");
  queue.resume(c.id);
  await tick();
  assert.equal(statusMap(queue)[c.id], "pending", "resume waits for a free slot");

  const pendingExtraction = queue.jobs.get(c.id);
  pendingExtraction.pendingExtraction = true;
  pendingExtraction.extractDir = "C:\fake\extract";
  pendingExtraction.extractProgress = 55;
  pendingExtraction.extractWarning = "Extraction stopped";
  queue.pause(c.id);
  assert.equal(queue.resumeJob(pendingExtraction), true);
  assert.equal(pendingExtraction.status, "pending");
  assert.equal(pendingExtraction.pendingExtraction, true);
  assert.equal(pendingExtraction.extractDir, null);
  assert.equal(pendingExtraction.extractProgress, null);
  assert.equal(pendingExtraction.extractWarning, null);

  const finishSettings = { downloadConcurrency: 5, hostPriority: [], keepArchives: false };
  const finishing = new Downloader({ getSettings: () => finishSettings });
  finishing.process = async (job, token) => {
    const status = job.input.includes("unsupported")
      ? "unsupported"
      : job.input.includes("fail")
        ? "failed"
        : "completed";
    finishing.updateRun(job, token, { status });
  };
  finishing.createJob("https://www.ryuugames.com/done/");
  finishing.createJob("https://www.ryuugames.com/fail/");
  finishing.createJob("https://www.ryuugames.com/unsupported/");
  await tick();
  assert.equal(finishing.clearFinished(), 3);
  assert.deepEqual(statusMap(finishing), {});
  await tick();

  const removing = new Downloader({
    getSettings: () => ({ downloadConcurrency: 1, hostPriority: [], keepArchives: false }),
  });
  let removedAbort = false;
  removing.process = (job, token) =>
    new Promise((resolve, reject) => {
      removing.updateRun(job, token, { status: "downloading" });
      job._abort = () => {
        removedAbort = true;
        reject(new Error("Removed"));
      };
    });
  const gone = removing.createJob("https://www.ryuugames.com/gone/");
  await tick();
  removing.remove(gone.id);
  await tick();
  assert.equal(removedAbort, true);
  assert.equal(removing.active.size, 0);
  assert.equal(removing.jobs.has(gone.id), false);
  assert.deepEqual(removing.snapshot(), []);

  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-queue-"));
  const staleExtract = path.join(root, "stale-extract");
  fs.mkdirSync(staleExtract, { recursive: true });
  fs.writeFileSync(path.join(staleExtract, "partial.bin"), "x");

  const restored = new Downloader({
    getSettings: () => ({ downloadConcurrency: 2, hostPriority: [], keepArchives: false }),
  });
  restored.restore([
    { id: "newer", input: "https://www.ryuugames.com/newer/", status: "pending", createdAt: 30 },
    { id: "working", input: "https://www.ryuugames.com/working/", status: "downloading", createdAt: 25 },
    { id: "extracting", input: "https://www.ryuugames.com/extract/", status: "extracting", extractDir: staleExtract, pendingExtraction: true, extractProgress: 42, createdAt: 20 },
    { id: "older", input: "https://www.ryuugames.com/older/", status: "pending", createdAt: 10 },
  ]);

  assert.deepEqual(restored.queue, ["older", "newer"], "pending jobs resume in creation order");
  const restoredMap = Object.fromEntries(restored.snapshot().map((job) => [job.id, job]));
  assert.equal(restoredMap.working.status, "paused");
  assert.equal(restoredMap.extracting.status, "paused");
  assert.equal(restoredMap.extracting.extractDir, null);
  assert.equal(restoredMap.extracting.extractProgress, null);
  assert.equal(restoredMap.extracting.pendingExtraction, true);
  assert.equal(restoredMap.older.status, "pending");
  assert.equal(fs.existsSync(staleExtract), false, "stale partial extraction is removed");

  fs.rmSync(root, { recursive: true, force: true });
  console.log("PASS queue");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
