const assert = require("node:assert");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const { Downloader } = require("../src/main/downloader");
const { parseResolveGroups } = require("../src/main/ryuugames");
const { hostFromUrl } = require("../src/main/links");

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForIdle(downloader, job, timeout = 5000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (["completed", "failed"].includes(job.status) && downloader.active.size === 0) return;
    await delay(10);
  }
  throw new Error("Timed out waiting for " + job.id + " (status " + job.status + ")");
}

function codeError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function button(key, label) {
  return `<button type="button" data-link-key="${key}" data-post-id="1" data-shortcode-id="s"><span></span>${label}</button>`;
}

async function testResolveGroupParsing() {
  const html = `
  <div class="ryuu-sl-custom-section">
  <p class="ryuu-sl-custom-section-title">English</p>
  <div class="ryuu-sl-split-row"><span class="ryuu-sl-split-title">SERVER1</span>${button("1", "Mega")}</div>
  <div class="ryuu-sl-split-row"><span class="ryuu-sl-split-title">SERVER2</span>${button("2", "Mediafire")}</div>
  </div>
  <div class="ryuu-sl-custom-section">
  <p class="ryuu-sl-custom-section-title">Japanese</p>
  <div class="ryuu-sl-split-row"><span class="ryuu-sl-split-title">SERVER1</span>${button("3", "PixelDrain")}</div>
  </div>`;
  const groups = parseResolveGroups(html);
  assert.deepEqual(
    groups.map((group) => [group.section, group.name, group.buttons.map((item) => item.label)]),
    [
      ["English", "Server 1", ["Mega"]],
      ["English", "Server 2", ["Mediafire"]],
      ["Japanese", "Server 1", ["PixelDrain"]],
    ]
  );
}

async function testRyuugamesGroupOrder() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-groups-"));
  const calls = [];
  const groups = [
    {
      name: "Server 1",
      section: "",
      mirrors: [
        { label: "Mediafire", host: "mediafire.com", url: "https://mediafire.com/g1" },
        { label: "Mega", host: "mega.nz", url: "https://mega.nz/g1" },
      ],
    },
    {
      name: "Server 2",
      section: "",
      mirrors: [
        { label: "PixelDrain", host: "pixeldrain.com", url: "https://pixeldrain.com/g2" },
        { label: "Mega", host: "mega.nz", url: "https://mega.nz/g2" },
      ],
    },
  ];
  const downloader = new Downloader({
    getSettings: () => ({
      downloadDir: tmp,
      downloadConcurrency: 1,
      autoExtract: false,
      hostPriority: ["Mega", "Mediafire", "PixelDrain"],
    }),
    resolveGame: async (url) => ({
      pageUrl: url,
      title: "Group Game",
      size: "10 MB",
      groups,
      mirrors: groups.flatMap((group) => group.mirrors),
      failures: [],
    }),
    resolveHost: async (url) => {
      calls.push(url);
      throw new Error("down");
    },
  });

  const job = downloader.add("https://www.ryuugames.com/group-game/").job;
  await waitForIdle(downloader, job);
  assert.equal(job.status, "failed");
  assert.deepEqual(calls, [
    "https://mega.nz/g1",
    "https://mediafire.com/g1",
    "https://mega.nz/g2",
    "https://pixeldrain.com/g2",
  ]);
  const snapshot = downloader.snapshot().find((entry) => entry.id === job.id);
  assert.deepEqual(
    snapshot.mirrors.map((mirror) => [mirror.group, mirror.host]),
    [
      ["Server 1", "mega.nz"],
      ["Server 1", "mediafire.com"],
      ["Server 2", "mega.nz"],
      ["Server 2", "pixeldrain.com"],
    ]
  );
  assert.equal(snapshot.error.startsWith("Every mirror failed."), true);
  assert.deepEqual(
    snapshot.failures.map((failure) => [failure.sourceId, failure.group]),
    [
      ["ryuugames", "Server 1"],
      ["ryuugames", "Server 1"],
      ["ryuugames", "Server 2"],
      ["ryuugames", "Server 2"],
    ]
  );
  fs.rmSync(tmp, { recursive: true, force: true });
}

async function testAutomaticFallbackOrder() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-fallback-"));
  const calls = { engine: [], resolveHost: [], download: [] };
  const engine = {
    resolveCandidate: async () => {
      throw new Error("manual resolve must not be used for automatic fallback");
    },
    findAutomatic: async (query, { sourceIds }) => {
      calls.engine.push({ query, sourceIds });
      if (sourceIds[0] === "wwx") {
        return {
          match: null,
          attempts: [{ sourceId: "wwx", sourceLabel: "WWX Games", status: "no-match" }],
        };
      }
      return {
        match: {
          sourceId: "otomi",
          sourceLabel: "Otomi Games",
          pageUrl: "https://otomi-games.com/game/fallback/",
          title: "Fallback Game",
          mirrors: [
            {
              label: "PixelDrain",
              host: "pixeldrain.com",
              url: "https://pixeldrain.com/u/otomi",
            },
          ],
          archivePassword: "otomi-games.com",
        },
        attempts: [{ sourceId: "otomi", sourceLabel: "Otomi Games", status: "matched" }],
      };
    },
  };
  const downloader = new Downloader({
    engine,
    getSettings: () => ({
      downloadDir: tmp,
      downloadConcurrency: 1,
      autoExtract: false,
      hostPriority: ["Mediafire", "Mega"],
      fallbackSources: [
        { id: "wwx", enabled: true },
        { id: "otomi", enabled: true },
        { id: "kimochi", enabled: false },
      ],
    }),
    resolveGame: async (url) => {
      const game = {
        pageUrl: url,
        title: "Fallback Game",
        size: "20 MB",
        mirrors: [
          { label: "Mediafire", host: "mediafire.com", url: "https://mediafire.com/ryuu" },
        ],
        failures: [],
      };
      game.groups = [{ name: "Server 1", section: "", mirrors: game.mirrors }];
      return game;
    },
    resolveHost: async (url) => {
      calls.resolveHost.push(hostFromUrl(url));
      if (url.includes("ryuu")) throw new Error("mirror dead");
      return { type: "http", url, filename: "otomi.bin", size: 10 };
    },
  });
  downloader.download = async (job, descriptor) => {
    calls.download.push(hostFromUrl(descriptor.url));
    job.filePath = path.join(tmp, "otomi.bin");
  };

  const job = downloader.add("https://www.ryuugames.com/fallback-game/").job;
  await waitForIdle(downloader, job);
  assert.equal(job.status, "completed");
  assert.deepEqual(
    calls.engine.map((call) => [call.query, call.sourceIds]),
    [
      ["Fallback Game", ["wwx"]],
      ["Fallback Game", ["otomi"]],
    ]
  );
  assert.deepEqual(calls.resolveHost, ["mediafire.com", "pixeldrain.com"]);
  assert.deepEqual(calls.download, ["pixeldrain.com"]);
  assert.equal(job.sourceId, "otomi");
  assert.equal(job.sourceLabel, "Otomi Games");
  assert.equal(job.sourceUrl, "https://otomi-games.com/game/fallback/");
  assert.equal(job.archivePassword, "otomi-games.com");
  assert.equal(
    job.failures.some(
      (failure) => failure.sourceId === "wwx" && failure.sourceLabel === "WWX Games"
    ),
    true
  );
  assert.equal(
    job.failures.some(
      (failure) =>
        failure.sourceId === "ryuugames" &&
        failure.group === "Server 1" &&
        failure.stage === "resolve"
    ),
    true
  );
  const snapshot = downloader.snapshot().find((entry) => entry.id === job.id);
  assert.equal(snapshot.sourceId, "otomi");
  assert.equal(snapshot.sourceLabel, "Otomi Games");
  assert.equal(snapshot.sourceUrl, "https://otomi-games.com/game/fallback/");
  assert.equal(snapshot.archivePassword, "otomi-games.com");
  fs.rmSync(tmp, { recursive: true, force: true });
}

async function testManualPreferredSource() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-manual-"));
  const calls = { candidate: [], game: 0, automatic: 0 };
  const engine = {
    resolveCandidate: async (sourceId, candidate) => {
      calls.candidate.push([sourceId, candidate.pageUrl]);
      return {
        sourceId: "otomi",
        sourceLabel: "Otomi Games",
        pageUrl: "https://otomi-games.com/game/manual/",
        title: "Manual Game",
        mirrors: [
          {
            label: "PixelDrain",
            host: "pixeldrain.com",
            url: "https://pixeldrain.com/u/manual",
          },
        ],
        archivePassword: "otomi-games.com",
      };
    },
    findAutomatic: async () => {
      calls.automatic += 1;
      return { match: null, attempts: [] };
    },
  };
  const downloader = new Downloader({
    engine,
    getSettings: () => ({
      downloadDir: tmp,
      downloadConcurrency: 1,
      autoExtract: false,
      fallbackSources: [
        { id: "wwx", enabled: true },
        { id: "otomi", enabled: true },
        { id: "kimochi", enabled: true },
      ],
    }),
    resolveGame: async () => {
      calls.game += 1;
      throw new Error("Ryuugames should not be used when the manual source succeeds");
    },
    resolveHost: async (url) => ({ type: "http", url, filename: "manual.bin", size: 5 }),
  });
  downloader.download = async (job) => {
    job.filePath = path.join(tmp, "manual.bin");
  };

  const added = downloader.add("https://www.ryuugames.com/manual-game/", {
    preferredSourceId: "otomi",
    preferredSourceUrl: "https://otomi-games.com/game/manual/",
    preferredSourceTitle: "Manual Game",
  });
  const job = added.job;
  await waitForIdle(downloader, job);
  assert.equal(job.status, "completed");
  assert.deepEqual(calls.candidate, [
    ["otomi", "https://otomi-games.com/game/manual/"],
  ]);
  assert.equal(calls.game, 0);
  assert.equal(calls.automatic, 0);
  assert.equal(job.sourceId, "otomi");
  assert.equal(job.sourceUrl, "https://otomi-games.com/game/manual/");
  assert.equal(job.preferredSourceId, "otomi");
  assert.equal(job.preferredSourceUrl, "https://otomi-games.com/game/manual/");
  fs.rmSync(tmp, { recursive: true, force: true });
}

async function testManualPreferredThenRyuugames() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-manual-fallback-"));
  const order = [];
  let automatic = 0;
  const engine = {
    resolveCandidate: async (sourceId) => {
      order.push("resolveCandidate:" + sourceId);
      throw new Error("Otomi page unavailable");
    },
    findAutomatic: async () => {
      automatic += 1;
      return { match: null, attempts: [] };
    },
  };
  const downloader = new Downloader({
    engine,
    getSettings: () => ({
      downloadDir: tmp,
      downloadConcurrency: 1,
      autoExtract: false,
      fallbackSources: [
        { id: "wwx", enabled: true },
        { id: "otomi", enabled: true },
        { id: "kimochi", enabled: true },
      ],
    }),
    resolveGame: async (url) => {
      order.push("resolveGame");
      const mirrors = [
        { label: "Mega", host: "mega.nz", url: "https://mega.nz/manual" },
      ];
      return {
        pageUrl: url,
        title: "Ryuugames Manual",
        size: "12 MB",
        groups: [{ name: "Server 1", section: "", mirrors }],
        mirrors,
        failures: [],
      };
    },
    resolveHost: async (url) => ({ type: "http", url, filename: "ryuu.bin", size: 5 }),
  });
  downloader.download = async (job) => {
    job.filePath = path.join(tmp, "ryuu.bin");
  };

  const job = downloader.add("https://www.ryuugames.com/ryuugames-manual/", {
    preferredSourceId: "otomi",
    preferredSourceUrl: "https://otomi-games.com/game/manual/",
    preferredSourceTitle: "Ryuugames Manual",
  }).job;
  await waitForIdle(downloader, job);
  assert.equal(job.status, "completed");
  assert.deepEqual(order, ["resolveCandidate:otomi", "resolveGame"]);
  assert.equal(automatic, 0);
  assert.equal(job.sourceId, "ryuugames");
  assert.equal(job.sourceLabel, "Ryuugames");
  assert.equal(job.archivePassword, "ryuugames.com");
  assert.equal(
    job.failures.some(
      (failure) => failure.sourceId === "otomi" && failure.stage === "page"
    ),
    true
  );
  fs.rmSync(tmp, { recursive: true, force: true });
}

async function testTargetedRetryStaysOnRyuugames() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-target-"));
  const calls = { game: 0, host: [], engine: 0 };
  const settings = {
    downloadDir: tmp,
    downloadConcurrency: 1,
    autoExtract: false,
    hostPriority: ["Mega", "Mediafire"],
  };
  const engine = {
    resolveCandidate: async () => {
      throw new Error("should not resolve candidates");
    },
    findAutomatic: async () => {
      calls.engine += 1;
      return { match: null, attempts: [] };
    },
  };
  const downloader = new Downloader({
    engine,
    getSettings: () => settings,
    resolveGame: async (url) => {
      calls.game += 1;
      const mirrors = [
        { label: "Mega", host: "mega.nz", url: "https://mega.nz/target" },
        { label: "Mediafire", host: "mediafire.com", url: "https://mediafire.com/target" },
      ];
      return {
        pageUrl: url,
        title: "Target Game",
        groups: [{ name: "Server 1", section: "", mirrors }],
        mirrors,
        failures: [],
      };
    },
    resolveHost: async (url) => {
      calls.host.push(url);
      throw new Error("down");
    },
  });

  const job = downloader.add("https://www.ryuugames.com/target-game/").job;
  await waitForIdle(downloader, job);
  assert.equal(job.status, "failed");

  settings.fallbackSources = [
    { id: "wwx", enabled: true },
    { id: "otomi", enabled: true },
    { id: "kimochi", enabled: true },
  ];
  downloader.retry(job.id, { host: "mega.nz" });
  await waitForIdle(downloader, job);
  assert.equal(job.status, "failed");
  assert.equal(job.targetHost, "mega.nz");
  assert.equal(calls.game, 2);
  assert.equal(calls.engine, 0);
  assert.deepEqual(calls.host, [
    "https://mega.nz/target",
    "https://mediafire.com/target",
    "https://mega.nz/target",
  ]);
  fs.rmSync(tmp, { recursive: true, force: true });
}

async function testKimochiVerificationRetry() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-kimochi-"));
  const verified = [];
  const resolved = [];
  const statuses = [];
  const engine = {
    resolveCandidate: async () => {
      throw new Error("should not resolve candidates");
    },
    findAutomatic: async (query, { sourceIds }) => {
      assert.equal(query, "Kimochi Game");
      assert.deepEqual(sourceIds, ["kimochi"]);
      return {
        match: {
          sourceId: "kimochi",
          sourceLabel: "Kimochi",
          pageUrl: "https://kimochi.info/kimochi-game/",
          title: "Kimochi Game",
          archivePassword: "kimochi.info",
          mirrors: [
            {
              label: "Google Drive",
              host: "drive.google.com",
              url: "https://kimochi.info/download/token1/",
              requiresVerification: true,
            },
            {
              label: "Google Drive",
              host: "drive.google.com",
              url: "https://kimochi.info/download/token2/",
              requiresVerification: true,
            },
            {
              label: "MediaFire",
              host: "mediafire.com",
              url: "https://kimochi.info/download/token3/",
              requiresVerification: true,
            },
          ],
        },
        attempts: [{ sourceId: "kimochi", sourceLabel: "Kimochi", status: "matched" }],
      };
    },
  };
  const downloader = new Downloader({
    engine,
    verifyKimochi: async ({ url }) => {
      verified.push(url);
      if (verified.length === 1) throw codeError("VERIFY_TIMEOUT", "Kimochi verification timed out");
      return { url: "https://mediafire.com/file/verified", host: "mediafire.com" };
    },
    getSettings: () => ({
      downloadDir: tmp,
      downloadConcurrency: 1,
      autoExtract: false,
      fallbackSources: [{ id: "kimochi", enabled: true }],
    }),
    resolveGame: async () => {
      const error = new Error("No download mirrors found on this page");
      error.title = "Kimochi Game";
      throw error;
    },
    resolveHost: async (url) => {
      resolved.push(url);
      return { type: "http", url, filename: "kimochi.bin", size: 5 };
    },
  });
  downloader.download = async (job) => {
    job.filePath = path.join(tmp, "kimochi.bin");
  };
  downloader.on("update", (jobs) => {
    for (const entry of jobs) {
      if (entry.status === "verifying") statuses.push(entry.status);
    }
  });

  const job = downloader.add("https://www.ryuugames.com/kimochi-game/").job;
  await waitForIdle(downloader, job);
  assert.equal(job.status, "completed");
  assert.deepEqual(verified, [
    "https://kimochi.info/download/token1/",
    "https://kimochi.info/download/token2/",
  ]);
  assert.deepEqual(resolved, ["https://mediafire.com/file/verified"]);
  assert.equal(statuses.includes("verifying"), true);
  assert.equal(job.sourceId, "kimochi");
  assert.equal(job.sourceLabel, "Kimochi");
  assert.equal(job.sourceUrl, "https://kimochi.info/kimochi-game/");
  assert.equal(job.archivePassword, "kimochi.info");
  assert.equal(
    job.failures.some(
      (failure) =>
        failure.stage === "verify" &&
        failure.sourceId === "kimochi" &&
        failure.host === "kimochi.info" &&
        failure.label === "Google Drive"
    ),
    true
  );
  fs.rmSync(tmp, { recursive: true, force: true });
}

async function testKimochiVerificationCancel() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-kimochi-cancel-"));
  let verifyCalls = 0;
  let resolveCalls = 0;
  const engine = {
    resolveCandidate: async () => {
      throw new Error("should not resolve candidates");
    },
    findAutomatic: async () => ({
      match: {
        sourceId: "kimochi",
        sourceLabel: "Kimochi",
        pageUrl: "https://kimochi.info/cancel/",
        title: "Cancel Game",
        archivePassword: "kimochi.info",
        mirrors: [
          {
            label: "Google Drive",
            host: "drive.google.com",
            url: "https://kimochi.info/download/cancel1/",
            requiresVerification: true,
          },
          {
            label: "MediaFire",
            host: "mediafire.com",
            url: "https://kimochi.info/download/cancel2/",
            requiresVerification: true,
          },
        ],
      },
      attempts: [{ sourceId: "kimochi", sourceLabel: "Kimochi", status: "matched" }],
    }),
  };
  const downloader = new Downloader({
    engine,
    verifyKimochi: async () => {
      verifyCalls += 1;
      throw codeError("VERIFY_CANCELLED", "Kimochi verification was closed");
    },
    getSettings: () => ({
      downloadDir: tmp,
      downloadConcurrency: 1,
      autoExtract: false,
      fallbackSources: [{ id: "kimochi", enabled: true }],
    }),
    resolveGame: async () => {
      const error = new Error("No download mirrors found on this page");
      error.title = "Cancel Game";
      throw error;
    },
    resolveHost: async (url) => {
      resolveCalls += 1;
      return { type: "http", url, filename: "cancel.bin", size: 5 };
    },
  });

  const job = downloader.add("https://www.ryuugames.com/cancel-game/").job;
  await waitForIdle(downloader, job);
  assert.equal(job.status, "failed");
  assert.equal(verifyCalls, 1);
  assert.equal(resolveCalls, 0);
  assert.equal(
    job.failures.some(
      (failure) =>
        failure.stage === "verify" &&
        failure.sourceId === "kimochi" &&
        failure.message.includes("closed")
    ),
    true
  );
  fs.rmSync(tmp, { recursive: true, force: true });
}

async function testHttpReliability() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-reliability-"));
  let hits = 0;
  const server = http.createServer((request, response) => {
    hits += 1;
    if (request.url === "/flaky.bin") {
      if (hits < 3) {
        response.writeHead(503, { "Content-Type": "text/plain" });
        response.end("busy");
        return;
      }
      response.writeHead(200, {
        "Content-Type": "application/octet-stream",
        "Content-Length": "2",
      });
      response.end("ok");
      return;
    }
    response.writeHead(404, { "Content-Type": "text/plain" });
    response.end("missing");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;

  const downloader = new Downloader({
    retryDelay: async () => {},
    getSettings: () => ({
      downloadDir: tmp,
      downloadConcurrency: 1,
      autoExtract: false,
    }),
    resolveGame: async (url) => ({
      pageUrl: url,
      title: "Flaky Game",
      mirrors: [{ label: "Local", host: "127.0.0.1", url: base + "/flaky.bin" }],
      failures: [],
    }),
    resolveHost: async (url) => ({
      type: "http",
      url,
      filename: url.endsWith("flaky.bin") ? "flaky.bin" : "missing.bin",
      size: url.endsWith("flaky.bin") ? 2 : 0,
      referer: base + "/",
    }),
  });
  const job = downloader.add("https://www.ryuugames.com/flaky-game/").job;
  await waitForIdle(downloader, job);
  assert.equal(job.status, "completed");
  assert.equal(hits, 3);
  assert.equal(fs.readFileSync(path.join(tmp, "flaky.bin"), "utf8"), "ok");
  assert.equal(fs.existsSync(path.join(tmp, "flaky.bin.part")), false);

  const missingPart = path.join(tmp, "missing.bin.part");
  fs.writeFileSync(missingPart, "stale");
  let missingResolve = 0;
  const missing = new Downloader({
    retryDelay: async () => {},
    getSettings: () => ({
      downloadDir: tmp,
      downloadConcurrency: 1,
      autoExtract: false,
    }),
    resolveGame: async (url) => ({
      pageUrl: url,
      title: "Missing Game",
      mirrors: [{ label: "Local", host: "127.0.0.1", url: base + "/missing.bin" }],
      failures: [],
    }),
    resolveHost: async (url) => {
      missingResolve += 1;
      return { type: "http", url, filename: "missing.bin", size: 0, referer: base + "/" };
    },
  });
  const missingJob = missing.add("https://www.ryuugames.com/missing-game/").job;
  await waitForIdle(missing, missingJob);
  assert.equal(missingJob.status, "failed");
  assert.equal(missingResolve, 1);
  assert.equal(fs.existsSync(missingPart), false);

  const beforeDiskCheck = hits;
  let diskResolve = 0;
  const smallDisk = new Downloader({
    getSettings: () => ({
      downloadDir: tmp,
      downloadConcurrency: 1,
      autoExtract: false,
    }),
    resolveGame: async (url) => ({
      pageUrl: url,
      title: "Large Game",
      mirrors: [{ label: "Local", host: "127.0.0.1", url: base + "/large.bin" }],
      failures: [],
    }),
    resolveHost: async (url) => {
      diskResolve += 1;
      return {
        type: "http",
        url,
        filename: "large.bin",
        size: 10 * 1024 * 1024,
        referer: base + "/",
      };
    },
  });
  smallDisk.freeDiskBytes = async () => 1024;
  const diskJob = smallDisk.add("https://www.ryuugames.com/large-game/").job;
  await waitForIdle(smallDisk, diskJob);
  assert.equal(diskJob.status, "failed");
  assert.equal(diskResolve, 1);
  assert.equal(hits, beforeDiskCheck);
  assert.equal(diskJob.error.includes("Not enough free disk space"), true);

  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmp, { recursive: true, force: true });
}

async function testExtractionPasswordPropagation() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-passwords-"));
  const passwords = [];
  const downloader = new Downloader({
    extractArchive: async ({ targetDir, password }) => {
      passwords.push(password);
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(path.join(targetDir, "file.txt"), "ok");
    },
    getSettings: () => ({
      downloadDir: tmp,
      keepArchives: true,
      autoExtract: true,
    }),
  });

  for (const [index, password] of ["otomi-games.com", "", undefined].entries()) {
    const archivePath = path.join(tmp, "archive-" + index + ".zip");
    fs.writeFileSync(archivePath, "dummy");
    const job = {
      id: "job_password_" + index,
      input: "https://otomi-games.com/game/password/",
      title: "Password Game " + index,
      status: "downloading",
      filePath: archivePath,
      archivePath,
      archivePassword: password,
      extractDir: null,
      extractProgress: null,
      extractWarning: null,
      pendingExtraction: false,
      mirrors: [],
      tried: [],
      failures: [],
      targetHost: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      _runToken: 1,
      _pauseRequested: false,
      _removed: false,
    };
    downloader.jobs.set(job.id, job);
    await downloader.extractIfArchive(job, tmp, 1);
    assert.equal(job.extractWarning, null);
    assert.equal(fs.existsSync(job.extractDir), true);
  }
  assert.deepEqual(passwords, ["otomi-games.com", "", undefined]);
  fs.rmSync(tmp, { recursive: true, force: true });
}

(async () => {
  await testResolveGroupParsing();
  await testRyuugamesGroupOrder();
  await testAutomaticFallbackOrder();
  await testManualPreferredSource();
  await testManualPreferredThenRyuugames();
  await testTargetedRetryStaysOnRyuugames();
  await testKimochiVerificationRetry();
  await testKimochiVerificationCancel();
  await testHttpReliability();
  await testExtractionPasswordPropagation();
  console.log("PASS fallback");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
