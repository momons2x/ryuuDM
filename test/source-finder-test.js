const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { Downloader } = require("../src/main/downloader");
const {
  MAX_QUERY_LENGTH,
  normalizePreferredSource,
  resolveSourceOption,
  searchSourceOptions,
  sourceSearchOrder,
} = require("../src/main/source-finder");

const RYUUGAMES_INPUT = "https://www.ryuugames.com/manual-game/";
const OTOMI_PAGE = "https://otomi-games.com/game/manual/";

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForIdle(downloader, job, timeout = 5000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (["completed", "failed", "unsupported"].includes(job.status) && downloader.active.size === 0) {
      return;
    }
    await delay(10);
  }
  throw new Error("Timed out waiting for " + job.id + " (status " + job.status + ")");
}

async function testSearchOrder() {
  assert.deepEqual(sourceSearchOrder(), ["wwx", "otomi", "kimochi"]);
  assert.deepEqual(sourceSearchOrder({}), ["wwx", "otomi", "kimochi"]);
  assert.deepEqual(
    sourceSearchOrder({
      fallbackSources: [
        { id: "kimochi", enabled: false },
        "otomi",
        { id: "otomi", enabled: false },
        { id: "nope", enabled: true },
        { id: "kimochi", enabled: true },
      ],
    }),
    ["kimochi", "otomi", "wwx"]
  );
}

async function testSearchSources() {
  const calls = [];
  const engine = {
    searchSources: async (query, options) => {
      calls.push({ query, options });
      return {
        results: [
          {
            sourceId: "wwx",
            sourceLabel: "Wrong Label",
            error: "",
            candidates: [
              {
                pageUrl: " https://wwxgames.com/games/game-one/ ",
                title: "  Game   One  ",
                exact: 1,
                strong: 0,
              },
              { pageUrl: "https://evil.example/game/", title: "Bad Domain" },
              { pageUrl: "https://wwxgames.com/games/no-title/", title: "  " },
              { pageUrl: "ftp://wwxgames.com/game/", title: "Bad Protocol" },
            ],
          },
          {
            sourceId: "otomi",
            error: "  Search   timed   out  ",
            candidates: [
              { pageUrl: "https://otomi-games.com/game/one/", title: "Game One" },
            ],
          },
          {
            sourceId: "kimochi",
            error: "",
            candidates: [{ pageUrl: "https://kimochi.info/game-one/", title: "Kimochi Game" }],
          },
          {
            sourceId: "unknown",
            candidates: [{ pageUrl: "https://example.com/", title: "Ignored" }],
          },
        ],
      };
    },
  };
  const settings = {
    fallbackSources: [
      { id: "kimochi", enabled: false },
      { id: "otomi", enabled: true },
      { id: "wwx", enabled: true },
    ],
  };

  const result = await searchSourceOptions(engine, settings, "  Game   Title  ");
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], {
    query: "Game Title",
    options: { sourceIds: ["kimochi", "otomi", "wwx"], limit: 8 },
  });
  assert.equal(result.query, "Game Title");
  assert.deepEqual(
    result.results.map((entry) => entry.sourceId),
    ["kimochi", "otomi", "wwx"]
  );
  assert.deepEqual(result.results[2].candidates, [
    {
      sourceId: "wwx",
      sourceLabel: "WWX Games",
      title: "Game One",
      pageUrl: "https://wwxgames.com/games/game-one/",
      exact: true,
      strong: false,
    },
  ]);
  assert.equal(result.results[1].error, "Search timed out");
  assert.equal(result.candidates.length, 3);
  assert.deepEqual(result.errors, [
    { sourceId: "otomi", sourceLabel: "Otomi Games", message: "Search timed out" },
  ]);

  const longQuery = "Game " + "x".repeat(160);
  await searchSourceOptions(engine, settings, longQuery);
  assert.equal(calls[1].query.length, MAX_QUERY_LENGTH);
  assert.equal(calls[1].query, longQuery.slice(0, MAX_QUERY_LENGTH));

  let shortCalls = 0;
  const shortEngine = {
    searchSources: async () => {
      shortCalls += 1;
      return { results: [] };
    },
  };
  const short = await searchSourceOptions(shortEngine, settings, " a ");
  assert.equal(shortCalls, 0);
  assert.deepEqual(short, { query: "a", results: [], candidates: [], errors: [] });
}

async function testResolveSourceOption() {
  const calls = [];
  const engine = {
    resolveCandidate: async (sourceId, candidate) => {
      calls.push({ sourceId, candidate });
      if (candidate.pageUrl.includes("/second/")) {
        return {
          pageUrl: "https://otomi-games.com/game/second/",
          title: "  ",
          mirrors: [],
        };
      }
      return {
        sourceId: "otomi",
        pageUrl: "https://evil.example/wrong/",
        title: "  " + "T".repeat(400) + "  ",
        mirrors: [
          { label: "PixelDrain" },
          { label: "MediaFire" },
          { label: "PixelDrain" },
          { label: "" },
          { label: "Google Drive" },
          { label: "Mega" },
          { label: "Direct" },
          { label: "Extra" },
        ],
      };
    },
  };
  const longTitle = "  Search   Title " + "x".repeat(400);
  const result = await resolveSourceOption(engine, "otomi", {
    pageUrl: "  https://otomi-games.com/game/first/  ",
    title: longTitle,
  });
  assert.equal(calls[0].sourceId, "otomi");
  assert.equal(calls[0].candidate.pageUrl, "https://otomi-games.com/game/first/");
  assert.equal(calls[0].candidate.title.length, 300);
  assert.equal(calls[0].candidate.title, longTitle.replace(/\s+/g, " ").trim().slice(0, 300));
  assert.deepEqual(result, {
    sourceId: "otomi",
    sourceLabel: "Otomi Games",
    pageUrl: "https://otomi-games.com/game/first/",
    title: "T".repeat(300),
    mirrorCount: 8,
    hosts: ["PixelDrain", "MediaFire", "Google Drive", "Mega", "Direct", "Extra"],
  });

  const second = await resolveSourceOption(engine, "otomi", {
    pageUrl: "https://otomi-games.com/game/second/",
    title: "Fallback Title",
  });
  assert.equal(second.title, "Fallback Title");
  assert.equal(second.mirrorCount, 0);
  assert.deepEqual(second.hosts, []);

  await assert.rejects(
    () =>
      resolveSourceOption(engine, "ryuugames", {
        pageUrl: "https://www.ryuugames.com/game/",
      }),
    /Pick a source page/
  );
  await assert.rejects(
    () => resolveSourceOption(engine, "unknown", { pageUrl: OTOMI_PAGE }),
    /Pick a source page/
  );
  await assert.rejects(
    () => resolveSourceOption(engine, "otomi", { pageUrl: "https://wwxgames.com/game/wrong/" }),
    /not a valid Otomi Games page/
  );
  assert.equal(calls.length, 2);
}

async function testNormalizePreferredSource() {
  assert.equal(normalizePreferredSource(RYUUGAMES_INPUT, null), null);
  assert.equal(normalizePreferredSource(RYUUGAMES_INPUT, {}), null);
  assert.equal(
    normalizePreferredSource(RYUUGAMES_INPUT, { preferredSourceId: "  " }),
    null
  );
  assert.throws(
    () =>
      normalizePreferredSource("https://wwxgames.com/games/other/", {
        preferredSourceId: "otomi",
        preferredSourceUrl: OTOMI_PAGE,
      }),
    /only be chosen for a Ryuugames game page/
  );
  assert.throws(
    () =>
      normalizePreferredSource(RYUUGAMES_INPUT, {
        preferredSourceId: "ryuugames",
        preferredSourceUrl: RYUUGAMES_INPUT,
      }),
    /Choose a source from the search results/
  );
  assert.throws(
    () =>
      normalizePreferredSource(RYUUGAMES_INPUT, {
        preferredSourceId: "nope",
        preferredSourceUrl: OTOMI_PAGE,
      }),
    /Choose a source from the search results/
  );
  assert.throws(
    () =>
      normalizePreferredSource(RYUUGAMES_INPUT, {
        preferredSourceId: "otomi",
        preferredSourceUrl: "https://kimochi.info/game/wrong/",
      }),
    /not a valid Otomi Games page/
  );
  assert.throws(
    () =>
      normalizePreferredSource(RYUUGAMES_INPUT, {
        preferredSourceId: "otomi",
        preferredSourceUrl: "javascript:alert(1)",
      }),
    /not a valid Otomi Games page/
  );

  const longTitle = "Manual  Title " + "x".repeat(400);
  const result = normalizePreferredSource(RYUUGAMES_INPUT, {
    preferredSourceId: "otomi",
    preferredSourceUrl: "  " + OTOMI_PAGE + "  ",
    preferredSourceTitle: longTitle,
  });
  assert.deepEqual(result, {
    preferredSourceId: "otomi",
    preferredSourceUrl: OTOMI_PAGE,
    preferredSourceTitle: longTitle.replace(/\s+/g, " ").trim().slice(0, 300),
  });

  const untitled = normalizePreferredSource(RYUUGAMES_INPUT, {
    preferredSourceId: "wwx",
    preferredSourceUrl: "https://wwxgames.com/games/untitled/",
  });
  assert.equal(untitled.preferredSourceTitle, "");
}

function makeExistingDownloader(status, extras = {}) {
  const calls = [];
  const downloader = new Downloader({
    engine: {
      resolveCandidate: async () => {
        throw new Error("resolveCandidate should not run");
      },
    },
    getSettings: () => ({ downloadDir: os.tmpdir(), fallbackSources: [] }),
    resolveGame: async () => {
      throw new Error("resolveGame should not run");
    },
  });
  downloader.retry = (id) => {
    calls.push(id);
  };
  const job = {
    id: "job_existing",
    input: RYUUGAMES_INPUT,
    title: "Old Title",
    status,
    sourceId: "ryuugames",
    sourceLabel: "Ryuugames",
    sourceUrl: RYUUGAMES_INPUT,
    archivePassword: "ryuugames.com",
    preferredSourceId: "wwx",
    preferredSourceUrl: "https://wwxgames.com/games/old/",
    preferredSourceTitle: "Old Title",
    pendingExtraction: false,
    extractWarning: null,
    failures: [{ host: "mega.nz" }],
    targetHost: "mega.nz",
    archivePath: path.join(os.tmpdir(), "old.zip"),
    filePath: path.join(os.tmpdir(), "old.zip"),
    descriptor: { type: "http", url: "https://example.com/old" },
    tried: ["Mega"],
    _removed: false,
    ...extras,
  };
  downloader.jobs.set(job.id, job);
  return { downloader, job, calls };
}

async function testAddFromSourceReuseRules() {
  const options = {
    preferredSourceId: "otomi",
    preferredSourceUrl: "https://otomi-games.com/game/new/",
    preferredSourceTitle: " New Title ",
  };

  const fresh = new Downloader({ getSettings: () => ({}) });
  let forwarded = null;
  const newJob = { id: "job_new" };
  fresh.add = (input, receivedOptions) => {
    forwarded = { input, receivedOptions };
    return { job: newJob, duplicate: false };
  };
  const added = fresh.addFromSource(RYUUGAMES_INPUT, options);
  assert.equal(added.duplicate, false);
  assert.equal(added.job, newJob);
  assert.deepEqual(forwarded, { input: RYUUGAMES_INPUT, receivedOptions: options });
  assert.equal(fresh.jobs.size, 0);

  for (const status of ["failed", "unsupported", "paused"]) {
    const { downloader, job, calls } = makeExistingDownloader(status);
    const result = downloader.addFromSource(RYUUGAMES_INPUT, options);
    assert.equal(result.job, job);
    assert.equal(result.duplicate, true);
    assert.equal(result.applied, true);
    assert.deepEqual(calls, [job.id]);
    assert.equal(job.preferredSourceId, "otomi");
    assert.equal(job.preferredSourceUrl, options.preferredSourceUrl);
    assert.equal(job.preferredSourceTitle, "New Title");
    assert.equal(job.sourceId, null);
    assert.equal(job.sourceLabel, null);
    assert.equal(job.sourceUrl, null);
    assert.equal(job.archivePassword, null);
    assert.equal(job.descriptor, null);
    assert.equal(job.targetHost, null);
    assert.deepEqual(job.tried, []);
    assert.equal(job.status, status);
  }

  const rejected = [
    ...["pending", "resolving", "verifying", "downloading", "extracting", "completed"].map(
      (status) => [status, {}]
    ),
    ["failed", { pendingExtraction: true }],
    ["failed", { extractWarning: "Could not extract the archive" }],
    ["failed", { pendingExtraction: true, extractWarning: "Could not extract the archive" }],
  ];
  for (const [status, extras] of rejected) {
    const { downloader, job, calls } = makeExistingDownloader(status, extras);
    const result = downloader.addFromSource(RYUUGAMES_INPUT, options);
    assert.equal(result.job, job);
    assert.equal(result.duplicate, true);
    assert.equal(result.applied, false);
    assert.deepEqual(calls, []);
    assert.equal(job.status, status);
    assert.equal(job.sourceId, "ryuugames");
    assert.equal(job.preferredSourceId, "wwx");
    assert.equal(job.targetHost, "mega.nz");
    assert.equal(job.descriptor.url, "https://example.com/old");
    assert.equal(job.pendingExtraction, Boolean(extras.pendingExtraction));
    assert.equal(job.extractWarning || null, extras.extractWarning || null);
  }
}

async function testAddFromSourceNewJob() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-source-new-"));
  let gameCalls = 0;
  const candidateCalls = [];
  const downloader = new Downloader({
    engine: {
      resolveCandidate: async (sourceId, candidate) => {
        candidateCalls.push({ sourceId, pageUrl: candidate.pageUrl, title: candidate.title });
        return {
          sourceId: "otomi",
          sourceLabel: "Otomi Games",
          pageUrl: candidate.pageUrl,
          title: "New Otomi Game",
          archivePassword: "otomi-games.com",
          mirrors: [
            {
              label: "PixelDrain",
              host: "pixeldrain.com",
              url: "https://pixeldrain.com/u/new",
            },
          ],
        };
      },
      findAutomatic: async () => ({ match: null, attempts: [] }),
    },
    getSettings: () => ({
      downloadDir: tmp,
      downloadConcurrency: 1,
      autoExtract: false,
      fallbackSources: [{ id: "otomi", enabled: true }],
    }),
    resolveGame: async () => {
      gameCalls += 1;
      throw new Error("Ryuugames should not be used before the chosen source");
    },
    resolveHost: async (url) => ({
      type: "http",
      url,
      filename: "new.bin",
      size: 4,
    }),
  });
  downloader.download = async (job) => {
    job.filePath = path.join(tmp, "new.bin");
  };

  const added = downloader.addFromSource(RYUUGAMES_INPUT, {
    preferredSourceId: "otomi",
    preferredSourceUrl: OTOMI_PAGE,
    preferredSourceTitle: "Manual Game",
  });
  assert.equal(added.duplicate, false);
  const job = added.job;
  await waitForIdle(downloader, job);
  assert.equal(job.status, "completed");
  assert.equal(gameCalls, 0);
  assert.deepEqual(candidateCalls, [
    { sourceId: "otomi", pageUrl: OTOMI_PAGE, title: "Manual Game" },
  ]);
  assert.equal(job.title, "New Otomi Game");
  assert.equal(job.sourceId, "otomi");
  assert.equal(job.sourceLabel, "Otomi Games");
  assert.equal(job.sourceUrl, OTOMI_PAGE);
  assert.equal(job.archivePassword, "otomi-games.com");
  assert.equal(job.preferredSourceId, "otomi");
  assert.equal(job.preferredSourceUrl, OTOMI_PAGE);
  assert.deepEqual(job.failures, []);
  fs.rmSync(tmp, { recursive: true, force: true });
}

async function testAddFromSourceRestartsFailedJob() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-source-restart-"));
  let gameCalls = 0;
  const candidateCalls = [];
  const downloader = new Downloader({
    engine: {
      resolveCandidate: async (sourceId, candidate) => {
        candidateCalls.push({
          sourceId,
          pageUrl: candidate.pageUrl,
          title: candidate.title,
        });
        return {
          sourceId: "otomi",
          sourceLabel: "Otomi Games",
          pageUrl: candidate.pageUrl,
          title: "Restart Otomi Game",
          archivePassword: "otomi-games.com",
          mirrors: [
            {
              label: "PixelDrain",
              host: "pixeldrain.com",
              url: "https://pixeldrain.com/u/restart",
            },
          ],
        };
      },
      findAutomatic: async () => ({ match: null, attempts: [] }),
    },
    getSettings: () => ({
      downloadDir: tmp,
      downloadConcurrency: 1,
      autoExtract: false,
      fallbackSources: [],
    }),
    resolveGame: async () => {
      gameCalls += 1;
      throw new Error("No mirrors on the Ryuugames page");
    },
    resolveHost: async (url) => ({
      type: "http",
      url,
      filename: "restart.bin",
      size: 4,
    }),
  });
  downloader.download = async (job) => {
    job.filePath = path.join(tmp, "restart.bin");
  };

  const added = downloader.add(RYUUGAMES_INPUT);
  const job = added.job;
  await waitForIdle(downloader, job);
  assert.equal(job.status, "failed");
  assert.equal(gameCalls, 1);
  const originalId = job.id;

  const restarted = downloader.addFromSource(RYUUGAMES_INPUT, {
    preferredSourceId: "otomi",
    preferredSourceUrl: "https://otomi-games.com/game/restart/",
    preferredSourceTitle: "Restart Game",
  });
  assert.equal(restarted.duplicate, true);
  assert.equal(restarted.applied, true);
  assert.equal(restarted.job, job);
  assert.equal(job.id, originalId);
  await waitForIdle(downloader, job);

  assert.equal(job.status, "completed");
  assert.equal(gameCalls, 1);
  assert.deepEqual(candidateCalls, [
    {
      sourceId: "otomi",
      pageUrl: "https://otomi-games.com/game/restart/",
      title: "Restart Game",
    },
  ]);
  assert.equal(job.title, "Restart Otomi Game");
  assert.equal(job.sourceId, "otomi");
  assert.equal(job.sourceLabel, "Otomi Games");
  assert.equal(job.sourceUrl, "https://otomi-games.com/game/restart/");
  assert.equal(job.archivePassword, "otomi-games.com");
  assert.equal(job.preferredSourceId, "otomi");
  assert.deepEqual(job.failures, []);
  fs.rmSync(tmp, { recursive: true, force: true });
}

(async () => {
  await testSearchOrder();
  await testSearchSources();
  await testResolveSourceOption();
  await testNormalizePreferredSource();
  await testAddFromSourceReuseRules();
  await testAddFromSourceNewJob();
  await testAddFromSourceRestartsFailedJob();
  console.log("PASS source finder");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
