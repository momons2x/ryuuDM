const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Downloader } = require("../src/main/downloader");

const url = process.argv[2];
const downloadDir = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-test-"));
const settings = {
  downloadDir,
  hostPriority: [
    "PixelDrain",
    "Buzzheavier",
    "Mediafire",
    "VikingFile",
    "RyuuCloud",
    "Mega",
    "Datanodes",
  ],
};

const downloader = new Downloader({ getSettings: () => settings });
let pausedOnce = false;
let resumedOnce = false;
let finished = false;

function partFiles() {
  return fs.readdirSync(downloadDir).filter((name) => name.endsWith(".part"));
}

function done(code) {
  if (finished) return;
  finished = true;
  console.log(code === 0 ? "PASS" : "FAIL");
  process.exit(code);
}

const timeout = setTimeout(() => {
  console.error("Timed out");
  done(1);
}, 150000);

downloader.on("update", (jobs) => {
  const job = jobs[0];
  if (!job) return;
  console.log(
    [job.status, job.host || "-", job.progress + "%", job.received + "B", job.speed + "B/s"]
      .join(" | ")
      .slice(0, 160)
  );

  if (!pausedOnce && job.status === "downloading" && job.received > 3 * 1024 * 1024) {
    pausedOnce = true;
    console.log("Partial received. Pausing.");
    downloader.pause(job.id);
    setTimeout(() => {
      const before = partFiles().map((name) => fs.statSync(path.join(downloadDir, name)).size);
      console.log("Part files after pause:", before);
      if (!before.length || !before[0]) {
        console.error("No partial file to resume from");
        done(1);
        return;
      }
      resumedOnce = true;
      console.log("Resuming.");
      downloader.resume(job.id);
      setTimeout(() => {
        const jobNow = downloader.jobs.get(job.id);
        const after = partFiles().map((name) => fs.statSync(path.join(downloadDir, name)).size);
        console.log("Part files after resume:", after);
        if (!after.length || after[0] <= before[0]) {
          console.error("Resume did not grow the partial file");
          done(1);
          return;
        }
        downloader.pause(job.id);
        clearTimeout(timeout);
        fs.rmSync(downloadDir, { recursive: true, force: true });
        done(0);
      }, 12000);
    }, 1200);
  }
});

downloader.createJob(url);
