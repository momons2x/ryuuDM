const assert = require("node:assert");

const {
  challengeHostFor,
  driveTitle,
  googleDriveFileId,
  hostFromUrl,
  hostLabel,
  isSupportedHost,
  resolveGoogleDrive,
} = require("../src/main/hosts");
const {
  chooseAutomaticMatch,
  confidenceFor,
  normalizeTitle,
  scoreTitle,
  searchTitleCandidates,
  stripPackaging,
} = require("../src/main/sources/title-match");
const {
  createWwxProvider,
  parseDownloadPage,
  parseIndex,
} = require("../src/main/sources/wwx");
const {
  createOtomiProvider,
  parseGamePage: parseOtomiGamePage,
  parseSearchResponse: parseOtomiSearch,
} = require("../src/main/sources/otomi");
const {
  createKimochiProvider,
  parseGamePage: parseKimochiGamePage,
  parseSearchPage: parseKimochiSearch,
} = require("../src/main/sources/kimochi");
const { createEngine } = require("../src/main/sources/engine");
const {
  classifyKimochiUrl,
  isKimochiDownloadPage,
} = require("../src/main/verify-window");

function ok(text, extra = {}) {
  return { status: 200, url: extra.url || "https://example.test/", text, ...extra };
}

async function testTitleMatch() {
  assert.equal(normalizeTitle("Game [RJ01234567] (v1.2) [Final]"), "game");
  assert.equal(stripPackaging("Game + OST [RJ01234567]").trim(), "Game");
  assert.equal(normalizeTitle("School Life 2"), "school life 2");

  const exact = scoreTitle("Game", "Game");
  assert.equal(exact.strong, true);
  assert.equal(exact.exact, true);
  assert.equal(confidenceFor(exact), "strong");

  const mismatch = scoreTitle("School Life", "School Life 2");
  assert.equal(mismatch.score, 0);
  assert.equal(mismatch.strong, false);

  const loose = searchTitleCandidates("School Life", [{ title: "School Life 2" }]);
  assert.equal(loose.length, 1);
  assert.equal(loose[0].strong, false);
  assert.ok(loose[0].score <= 0.54);

  assert.equal(
    chooseAutomaticMatch("Game", [{ title: "Game" }, { title: "Game (v1.0)" }]),
    null
  );
  const unique = chooseAutomaticMatch("Game", [{ title: "Game" }, { title: "Other" }]);
  assert.equal(unique.candidate.title, "Game");
}

const wwxIndex = JSON.stringify([
  {
    type: "Game",
    title: "Confess to Me",
    url: "/games/confess-to-me/",
    image: "/assets/confess.webp",
  },
  {
    type: "Game",
    title: "School Life 2",
    url: "/games/school-life-2/",
  },
  {
    type: "Guide",
    title: "Confess to Me Guide",
    url: "/guides/confess-to-me/",
  },
]);

const wwxPage = `
<html><body>
<h1>Download<br><span class="serif">Confess to Me</span></h1>
<section class="platform-download" id="windows" data-available-platform="Windows">
  <div class="platform-heading"><h2>Windows</h2></div>
  <article class="source-card is-recommended">
    <div class="source-main"><a class="download-link" href="https://datanodes.to/w4cd/Confess-to-Me.zip"><div><strong>Datanodes</strong><span>Windows download</span></div></a></div>
  </article>
  <article class="source-card">
    <div class="source-main"><a class="download-link" href="https://mega.nz/#!9QZw!Vfm8"><div><strong>Mega</strong></div></a></div>
  </article>
  <article class="source-card">
    <div class="source-main"><a class="download-link" href="https://pixeldrain.com/u/ZNCD"><div><strong>Pixeldrain</strong></div></a></div>
  </article>
  <article class="source-card">
    <div class="source-main"><a class="download-link" href="https://workupload.com/file/Y3Qs"><div><strong>Workupload</strong></div></a></div>
  </article>
  <article class="source-card">
    <div class="source-main"><a class="download-link" href="https://store.steampowered.com/app/5187700/"><div><strong>Official Steam page</strong></div></a></div>
  </article>
</section>
<section class="platform-download" id="macos" data-available-platform="macOS">
  <article class="source-card">
    <div class="source-main"><a class="download-link" href="https://datanodes.to/w4cd/Confess-to-Me.zip"><div><strong>Datanodes</strong></div></a></div>
  </article>
  <article class="source-card">
    <div class="source-main"><a class="download-link" href="https://www.mediafire.com/file/abc/Confess.zip/file"><div><strong>Mediafire</strong></div></a></div>
  </article>
  <article class="source-card">
    <div class="source-main"><a class="download-link" href="https://drive.google.com/file/d/drive123/view"><div><strong>Google Drive</strong></div></a></div>
  </article>
</section>
<section class="download-summary"><h2>Confess to Me</h2></section>
</body></html>`;

async function testWwx() {
  const parsedIndex = parseIndex(wwxIndex);
  assert.equal(parsedIndex.length, 2);

  const parsedPage = parseDownloadPage(
    wwxPage,
    "https://wwxgames.com/download/confess-to-me/"
  );
  assert.equal(parsedPage.title, "Confess to Me");
  assert.equal(parsedPage.pageUrl, "https://wwxgames.com/games/confess-to-me/");
  assert.deepEqual(
    parsedPage.mirrors.map((mirror) => mirror.label),
    [
      "Windows · Datanodes",
      "Windows · Mega",
      "Windows · Pixeldrain",
      "macOS · Mediafire",
      "macOS · Google Drive",
    ]
  );
  assert.equal(parsedPage.mirrors[0].host, "datanodes.to");
  assert.equal(parsedPage.mirrors[4].host, "drive.google.com");

  let indexCalls = 0;
  const getText = async (url) => {
    if (url.endsWith("/search-index.json")) {
      indexCalls += 1;
      return ok(wwxIndex);
    }
    if (url === "https://wwxgames.com/download/confess-to-me/") {
      return ok(wwxPage, { url });
    }
    throw new Error("Unexpected URL " + url);
  };
  const provider = createWwxProvider({ getText, now: () => 1000 });
  const exact = await provider.search("Confess to Me");
  assert.equal(indexCalls, 1);
  assert.equal(exact.length, 1);
  assert.equal(exact[0].title, "Confess to Me");
  assert.equal(exact[0].pageUrl, "https://wwxgames.com/games/confess-to-me/");
  assert.equal(exact[0].downloadPageUrl, "https://wwxgames.com/download/confess-to-me/");
  assert.equal(exact[0].strong, true);

  const loose = await provider.search("School Life");
  assert.equal(indexCalls, 1);
  assert.equal(loose.length, 1);
  assert.equal(loose[0].title, "School Life 2");
  assert.equal(loose[0].strong, false);

  const game = await provider.getGame(exact[0]);
  assert.equal(game.title, "Confess to Me");
  assert.equal(game.pageUrl, "https://wwxgames.com/games/confess-to-me/");
  assert.equal(game.mirrors.length, 5);
  assert.equal(game.mirrors.some((mirror) => /workupload|steam/i.test(mirror.url)), false);
}

const otomiSearchJson = JSON.stringify([
  {
    id: 1,
    link: "https://otomi-games.com/the-way-home/",
    title: { rendered: "The Way Home" },
  },
  {
    id: 2,
    link: "https://otomi-games.com/evil-god-korone/",
    title: { rendered: "Evil God Korone [Final]" },
  },
  {
    id: 3,
    link: "https://example.com/not-otomi/",
    title: { rendered: "Wrong Site" },
  },
]);

const otomiPage = `
<html><head>
<title>The Way Home - Otomi Games</title>
<meta property="og:title" content="The Way Home - Otomi Games">
</head><body>
<h1 class="entry-title">The Way Home [Final] [RJ01008367] [Travelling-Cat Camp]</h1>
<a class="button" href="https://pixeldrain.com/u/pd123">Download Pixeldrain</a>
<a class="button" href="https://otomi-games.com/go/?url=https%3A%2F%2Fmega.nz%2Ffile%2Fabc">Mega mirror</a>
<a class="button" href="https://example.com/not-supported">Other site</a>
<a class="button" href="https://otomi-games.com/the-way-home/">Self link</a>
</body></html>`;

async function testOtomi() {
  const searchItems = parseOtomiSearch(otomiSearchJson, "The Way Home");
  assert.equal(searchItems.length, 2);
  assert.equal(searchItems[0].sourceId, "otomi");
  assert.equal(searchItems[0].pageUrl, "https://otomi-games.com/the-way-home/");

  const parsed = parseOtomiGamePage(otomiPage, "https://otomi-games.com/the-way-home/");
  assert.equal(parsed.title, "The Way Home [Final] [RJ01008367] [Travelling-Cat Camp]");
  assert.deepEqual(
    parsed.mirrors.map((mirror) => mirror.url),
    [
      "https://pixeldrain.com/u/pd123",
      "https://mega.nz/file/abc",
    ]
  );
  assert.equal(parsed.mirrors[0].host, "pixeldrain.com");

  let requestedUrl = "";
  const getText = async (url) => {
    requestedUrl = url;
    if (url.startsWith("https://otomi-games.com/wp-json/wp/v2/posts")) {
      return ok(otomiSearchJson);
    }
    if (url === "https://otomi-games.com/the-way-home/") {
      return ok(otomiPage, { url });
    }
    throw new Error("Unexpected URL " + url);
  };
  const provider = createOtomiProvider({ getText });
  const results = await provider.search("The Way Home", { limit: 5 });
  assert.ok(requestedUrl.includes("search=The+Way+Home"));
  assert.ok(requestedUrl.includes("per_page=5"));
  assert.ok(requestedUrl.includes("_fields=id%2Clink%2Ctitle"));
  assert.equal(results.length, 2);
  assert.equal(results[0].title, "The Way Home");

  const game = await provider.getGame(results[0]);
  assert.equal(game.title, "The Way Home [Final] [RJ01008367] [Travelling-Cat Camp]");
  assert.equal(game.mirrors.length, 2);
  assert.equal(game.mirrors[1].label, "Mega · Mega mirror");
}

const kimochiTitle =
  "Onee-chan no Ama Ero Lesson ~Sewayaki Kyonyuu Onee-chan-sensei ni Tappuri Amaeru Mecha Ero School Life~";

const kimochiSearchPage = `
<div class="grid">
<article class="mochii-game-card group flex min-w-0 flex-col">
  <a href="https://kimochi.info/onee-chan-no-ama-ero-lesson-sewayaki-kyonyuu-onee-chan-sensei-ni-tappuri-amaeru-mecha-ero-school-life" class="mochii-card-link flex h-full flex-col">
    <div class="relative aspect-video"><img src="https://kimochi.info/wp-content/uploads/package.jpg" alt=""></div>
    <div class="flex flex-1 flex-col">
      <h3 class="mochii-card-title font-bold">${kimochiTitle}</h3>
      <span class="mochii-card-badge">Windows</span>
    </div>
  </a>
</article>
</div>`;

const kimochiTokenA = "a".repeat(32) + "." + "b".repeat(64);
const kimochiTokenB = "c".repeat(32) + "." + "d".repeat(64);

const kimochiPage = `
<html><head><title>${kimochiTitle} - Kimochi Gaming</title></head><body>
<h1 class="mochii-page-title line-clamp-3">${kimochiTitle}</h1>
<section id="downloads">
  <h2>DOWNLOAD</h2>
  <div class="archive-password"><code>kimochi.info</code></div>
  <div class="grid">
    <a class="group" target="_blank" href="https://kimochi.info/download/${kimochiTokenA}/?game_id=95803">
      <div><span class="material-symbols-outlined">add_to_drive</span><div class="font-headline font-bold text-sm tracking-wide truncate">Google Drive</div></div>
      <span class="material-symbols-outlined">arrow_forward</span>
    </a>
    <a class="group" target="_blank" href="https://kimochi.info/download/${kimochiTokenB}/?game_id=95803">
      <div><span class="material-symbols-outlined">whatshot</span><div class="font-headline font-bold text-sm tracking-wide truncate">MediaFire</div></div>
      <span class="material-symbols-outlined">arrow_forward</span>
    </a>
  </div>
</section>
<a href="https://example.com/not-a-host">External</a>
<a href="https://kimochi.info/similar-game">Similar Game</a>
</body></html>`;

async function testKimochi() {
  const searchItems = parseKimochiSearch(kimochiSearchPage, kimochiTitle);
  assert.equal(searchItems.length, 1);
  assert.equal(searchItems[0].sourceId, "kimochi");
  assert.equal(searchItems[0].title, kimochiTitle);
  assert.equal(
    searchItems[0].pageUrl,
    "https://kimochi.info/onee-chan-no-ama-ero-lesson-sewayaki-kyonyuu-onee-chan-sensei-ni-tappuri-amaeru-mecha-ero-school-life"
  );

  const parsed = parseKimochiGamePage(
    kimochiPage,
    "https://kimochi.info/onee-chan-no-ama-ero-lesson-sewayaki-kyonyuu-onee-chan-sensei-ni-tappuri-amaeru-mecha-ero-school-life"
  );
  assert.equal(parsed.title, kimochiTitle);
  assert.equal(parsed.mirrors.length, 2);
  assert.deepEqual(
    parsed.mirrors.map((mirror) => ({
      label: mirror.label,
      host: mirror.host,
      requiresVerification: mirror.requiresVerification,
    })),
    [
      { label: "Google Drive", host: "drive.google.com", requiresVerification: true },
      { label: "MediaFire", host: "mediafire.com", requiresVerification: true },
    ]
  );
  assert.ok(parsed.mirrors[0].url.startsWith("https://kimochi.info/download/"));

  let requestedUrl = "";
  const getText = async (url) => {
    requestedUrl = url;
    if (url.startsWith("https://kimochi.info/search/")) return ok(kimochiSearchPage);
    if (url.startsWith("https://kimochi.info/onee-chan-no-ama-ero-lesson")) {
      return ok(kimochiPage, { url });
    }
    throw new Error("Unexpected URL " + url);
  };
  const provider = createKimochiProvider({ getText });
  const results = await provider.search(kimochiTitle, { limit: 4 });
  assert.ok(requestedUrl.includes("kimochi_search=1"));
  assert.equal(results.length, 1);
  assert.equal(results[0].strong, true);

  const game = await provider.getGame(results[0]);
  assert.equal(game.title, kimochiTitle);
  assert.equal(game.mirrors.length, 2);
}

async function testEngine() {
  const wwxUrl = "https://wwxgames.com/games/confess-to-me/";
  const kimochiUrl =
    "https://kimochi.info/onee-chan-no-ama-ero-lesson-sewayaki-kyonyuu-onee-chan-sensei-ni-tappuri-amaeru-mecha-ero-school-life";
  const token = "e".repeat(32) + "." + "f".repeat(64);
  const engine = createEngine({
    providers: {
      wwx: {
        search: async () => {
          throw new Error("WWX Games blocked the request with a browser check");
        },
        getGame: async () => {
          throw new Error("should not resolve");
        },
      },
      otomi: {
        search: async () => [
          { title: "Same Game", pageUrl: "https://otomi-games.com/same-game/" },
          { title: "Same Game (v1.0)", pageUrl: "https://otomi-games.com/same-game-v1/" },
        ],
        getGame: async () => {
          throw new Error("should not resolve an ambiguous match");
        },
      },
      kimochi: {
        search: async () => [{ title: "Same Game", pageUrl: kimochiUrl }],
        getGame: async () => ({
          title: "Same Game",
          pageUrl: kimochiUrl,
          mirrors: [
            {
              label: "Google Drive",
              host: "drive.google.com",
              url: "https://kimochi.info/download/" + token + "/?game_id=1",
              requiresVerification: true,
            },
          ],
        }),
      },
    },
  });

  const auto = await engine.findAutomatic("Same Game", {
    sourceIds: ["wwx", "otomi", "kimochi"],
  });
  assert.ok(auto.match);
  assert.equal(auto.match.sourceId, "kimochi");
  assert.equal(auto.match.archivePassword, "kimochi.info");
  assert.equal(auto.match.mirrors[0].requiresVerification, true);
  assert.deepEqual(
    auto.attempts.map((attempt) => attempt.status),
    ["error", "ambiguous", "matched"]
  );
  assert.equal(auto.attempts[0].message, "WWX Games blocked the request with a browser check");

  const manualEngine = createEngine({
    providers: {
      wwx: {
        search: async () => [{ title: "Confess to Me", pageUrl: wwxUrl }],
        getGame: async () => ({ title: "Confess to Me", pageUrl: wwxUrl, mirrors: [] }),
      },
      otomi: {
        search: async () => {
          throw new Error("Otomi Games search returned HTTP 503");
        },
        getGame: async () => {
          throw new Error("should not resolve");
        },
      },
      kimochi: {
        search: async () => [{ title: "Confess to Me", pageUrl: kimochiUrl }],
        getGame: async () => ({ title: "Confess to Me", pageUrl: kimochiUrl, mirrors: [] }),
      },
    },
  });
  const manual = await manualEngine.searchSources("Confess to Me", {
    sourceIds: ["wwx", "otomi", "kimochi"],
  });
  assert.deepEqual(
    manual.results.map((result) => [result.sourceId, result.candidates.length, result.error]),
    [
      ["wwx", 1, null],
      ["otomi", 0, "Otomi Games search returned HTTP 503"],
      ["kimochi", 1, null],
    ]
  );
  assert.deepEqual(
    manual.candidates.map((candidate) => candidate.sourceId),
    ["wwx", "kimochi"]
  );
  assert.equal(manual.errors.length, 1);

  const resolveEngine = createEngine({
    providers: {
      otomi: {
        search: async () => [],
        getGame: async () => ({
          title: "Resolve Me",
          pageUrl: "https://otomi-games.com/resolve-me/",
          mirrors: [
            { label: "Pixeldrain", host: "pixeldrain.com", url: "https://pixeldrain.com/u/abc" },
            { label: "Pixeldrain again", host: "pixeldrain.com", url: "https://pixeldrain.com/u/abc" },
            { label: "Unsupported", host: "workupload.com", url: "https://workupload.com/file/abc" },
            { label: "Bad URL", host: "example.com", url: "https://example.com/file" },
          ],
        }),
      },
    },
  });
  const resolved = await resolveEngine.resolveCandidate({
    sourceId: "otomi",
    title: "Resolve Me",
    pageUrl: "https://otomi-games.com/resolve-me/",
  });
  assert.equal(resolved.mirrors.length, 1);
  assert.equal(resolved.mirrors[0].url, "https://pixeldrain.com/u/abc");
  assert.equal(resolved.archivePassword, "otomi-games.com");
}

async function testVerifyHelpers() {
  const tokenUrl = "https://kimochi.info/download/" + "a".repeat(32) + "." + "b".repeat(64) + "/?game_id=1";
  assert.equal(isKimochiDownloadPage(tokenUrl), true);
  assert.equal(isKimochiDownloadPage("https://kimochi.info/download/file/?dl=abc"), false);
  assert.equal(isKimochiDownloadPage("https://kimochi.info/onee-chan/"), false);
  assert.equal(isKimochiDownloadPage("https://example.com/download/abc/"), false);

  assert.equal(classifyKimochiUrl(tokenUrl).kind, "kimochi");
  assert.equal(
    classifyKimochiUrl("https://www.mediafire.com/file/abc/Game.zip/file").kind,
    "final"
  );
  assert.equal(
    classifyKimochiUrl("https://drive.google.com/file/d/abc/view").kind,
    "final"
  );
  assert.equal(classifyKimochiUrl("https://example.com/file/abc").kind, "unsupported");
  assert.equal(classifyKimochiUrl("javascript:alert(1)").kind, "ignore");
}

async function testHosts() {
  assert.equal(googleDriveFileId("https://drive.google.com/file/d/abc_123-XYZ/view"), "abc_123-XYZ");
  assert.equal(googleDriveFileId("https://drive.google.com/open?id=abc_123"), "abc_123");
  assert.equal(googleDriveFileId("https://drive.google.com/uc?id=abc_123&export=download"), "abc_123");
  assert.equal(googleDriveFileId("https://drive.usercontent.google.com/download?id=abc_123"), "abc_123");
  assert.equal(googleDriveFileId("https://drive.google.com/drive/folders/abc_123"), "");
  assert.equal(googleDriveFileId("https://drive.google.com/"), "");
  assert.equal(driveTitle('<meta property="og:title" content="My Game - Google Drive">'), "My Game");
  assert.equal(driveTitle("<title>My Game - Google Drive</title>"), "My Game");

  assert.equal(isSupportedHost("https://drive.google.com/file/d/abc/view"), true);
  assert.equal(isSupportedHost("https://cloud.ryuugames.com/file.zip"), true);
  assert.equal(isSupportedHost("https://workupload.com/file/abc"), false);
  assert.equal(isSupportedHost("https://store.steampowered.com/app/1/"), false);
  assert.equal(hostFromUrl("https://www.MediaFire.com/file/abc"), "mediafire.com");
  assert.equal(hostLabel("drive.usercontent.google.com"), "Google Drive");
  assert.equal(hostLabel("cloud.ryuugames.com"), "RyuuCloud");
  assert.equal(hostLabel("ashnk.com"), "ashnk.com");
  assert.equal(challengeHostFor("sub.ouo.io"), "ouo.io");
  assert.equal(challengeHostFor("example.com"), "");

  let calls = 0;
  const drive = await resolveGoogleDrive(
    "https://drive.google.com/file/d/abc_123/view",
    {
      getText: async (url) => {
        calls += 1;
        assert.equal(url, "https://drive.google.com/file/d/abc_123/view");
        return ok('<meta property="og:title" content="My Game - Google Drive">');
      },
    }
  );
  assert.equal(calls, 1);
  assert.equal(drive.type, "http");
  assert.equal(
    drive.url,
    "https://drive.usercontent.google.com/download?id=abc_123&export=download&confirm=t"
  );
  assert.equal(drive.filename, "My Game");

  await assert.rejects(
    () =>
      resolveGoogleDrive("https://drive.google.com/drive/folders/abc", {
        getText: async () => {
          throw new Error("should not fetch a folder");
        },
      }),
    /folders are not supported/
  );
  await assert.rejects(
    () =>
      resolveGoogleDrive("https://drive.google.com/file/d/abc/view", {
        getText: async () => ok("quota exceeded", { status: 200 }),
      }),
    /will not share this file/
  );
  await assert.rejects(
    () =>
      resolveGoogleDrive("https://drive.google.com/file/d/abc/view", {
        getText: async () => ok("not found", { status: 404 }),
      }),
    /was not found/
  );
}

(async () => {
  await testTitleMatch();
  await testWwx();
  await testOtomi();
  await testKimochi();
  await testEngine();
  await testVerifyHelpers();
  await testHosts();
  console.log("PASS sources");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
