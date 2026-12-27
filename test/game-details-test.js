const assert = require("node:assert");

const curl = require("../src/main/curl");
const originalGetText = curl.httpGetText;
let stubHandler = null;
curl.httpGetText = async (...args) => {
  if (!stubHandler) throw new Error("Unexpected network request");
  return stubHandler(...args);
};

const {
  parseGamePost,
  parseMirrorSections,
  getGameDetails,
  getGameSource,
} = require("../src/main/ryuugames");

function button(key, label) {
  return `<button type="button" data-link-key="${key}" data-post-id="171835" data-shortcode-id="ryuu1"><span></span>${label}</button>`;
}

const content = `
<div><img src="https://www.ryuugames.com/wp-content/uploads/2026/11/cover.jpg" /></div>
<h4 class="ryuuline">INFO</h4>
<div>
Title : Test Game<br />
Original Title : -<br />
Language : <strong>English, Japanese</strong><br />
Developer: Test Studio<br />
Released date : 2026-09-04<br />
https://store.example/game<br />
18+
</div>
<h4 class="ryuuline">DESCRIPTION</h4>
<p>First paragraph &amp; more.</p>
<p><img src="https://shared.fastly.example/shot.jpg" /></p>
<p>Second paragraph.</p>
<p>LINK DOWNLOAD ( 856 MB )</p>
<div class="ryuu-sl-vip-banner"><a href="http://cloud.ryuugames.com/file">RyuuCloud</a></div>
<div class="ryuu-sl-split-row">
<span class="ryuu-sl-split-title">SERVER1</span>
${button("1a_1", "Mediafire")}
${button("1a_2", "MegaNZ")}
</div>
<div class="ryuu-sl-split-row">
<span class="ryuu-sl-split-title">SERVER2</span>
${button("1b_1", "PixelDrain")}
${button("1b_2", "VikingFile")}
</div>
<div class="ryuu-sl-split-row">
<span class="ryuu-sl-split-title">SERVER3</span>
${button("1c_1", "Datanodes")}
</div>
`;

const post = {
  id: 171835,
  date: "2026-11-23T10:27:37",
  modified: "2026-11-24T09:00:00",
  title: { rendered: "[ENG] Test Game &#038; More" },
  content: { rendered: content },
  tags: [5, 159, 5, "x"],
};

const details = parseGamePost(post);

assert.equal(details.id, 171835);
assert.equal(details.title, "[ENG] Test Game & More");
assert.equal(details.releasedAt, "2026-09-04");
assert.equal(details.modifiedAt, "2026-11-24");
assert.equal(details.size, "856 MB");
assert.equal(
  details.cover,
  "https://www.ryuugames.com/wp-content/uploads/2026/11/cover.jpg"
);
assert.equal(details.developer, "Test Studio");
assert.equal(details.language, "English, Japanese");
assert.deepEqual(details.tagIds, [5, 159]);
assert.equal(
  details.description,
  "First paragraph & more.\n\nSecond paragraph.",
  "description keeps prose and drops images and download markup"
);
assert.deepEqual(
  details.mirrorGroups.map((group) => [group.name, group.mirrors.map((mirror) => mirror.label)]),
  [
    ["Server 1", ["Mediafire", "MegaNZ"]],
    ["Server 2", ["PixelDrain", "VikingFile"]],
    ["Server 3", ["Datanodes"]],
  ]
);
assert.equal(details.mirrorSections.length, 1);
assert.equal(details.mirrorSections[0].title, "");
assert.equal(details.mirrorSections[0].groups.length, 3);
assert.equal(
  details.description.includes("RyuuCloud"),
  false,
  "vip-only direct link is not part of the description"
);

const empty = parseGamePost({ id: 1, title: { rendered: "" }, content: { rendered: "" } });
assert.equal(empty.title, "Untitled game");
assert.equal(empty.description, "");
assert.deepEqual(empty.mirrorGroups, []);
assert.deepEqual(empty.tagIds, []);

const externalCover = parseGamePost({
  id: 2,
  date: "2026-01-02T00:00:00",
  title: { rendered: "Cover test" },
  content: {
    rendered:
      '<img src="https://cdn.example/cover.jpg" /><h4>DESCRIPTION</h4><p>Talk.</p>',
  },
  tags: [],
});
assert.equal(externalCover.cover, "");
assert.equal(externalCover.releasedAt, "2026-01-02");

const sectioned = parseMirrorSections(`
<div class="ryuu-sl-custom-section">
<p class="ryuu-sl-custom-section-title">New! English Ver</p>
<div class="ryuu-sl-split-row">
<span class="ryuu-sl-split-title">SERVER1</span>
${button("1a_1", "Mediafire")}
</div>
</div>
<div class="ryuu-sl-custom-section">
<p class="ryuu-sl-custom-section-title">Japanese Ver</p>
<div class="ryuu-sl-split-row">
<span class="ryuu-sl-split-title">SERVEr3</span>
${button("2c_1", "Mediafire")}
</div>
</div>
`);
assert.deepEqual(
  sectioned.map((section) => [
    section.title,
    section.groups.map((group) => [group.name, group.mirrors[0].key]),
  ]),
  [
    ["New! English Ver", [["Server 1", "1a_1"]]],
    ["Japanese Ver", [["Server 3", "2c_1"]]],
  ],
  "mirror sections keep their page titles and server groups"
);

(async () => {
  const calls = [];
  stubHandler = async (url) => {
    calls.push(url);
    if (/\/posts\/171835\?/.test(url)) {
      return { status: 200, text: JSON.stringify(post) };
    }
    if (/\/tags\?/.test(url)) {
      const tags = [
        { id: 159, name: "Adventure" },
        { id: 5, name: "VN" },
      ];
      return { status: 200, text: JSON.stringify(tags) };
    }
    throw new Error("Unexpected URL " + url);
  };

  const full = await getGameDetails({
    postId: 171835,
    url: "https://www.ryuugames.com/test-game/",
  });
  assert.equal(full.title, "[ENG] Test Game & More");
  assert.deepEqual(
    full.tags,
    [
      { id: 5, name: "VN" },
      { id: 159, name: "Adventure" },
    ],
    "tag names follow the post tag order"
  );
  assert.equal(calls.length, 2, "details use the post and tag endpoints");
  assert.match(calls[0], /posts\/171835/);
  assert.match(calls[1], /tags\?/);

  stubHandler = async (url) => {
    if (/\/tags\?/.test(url)) throw new Error("tags unavailable");
    return { status: 200, text: JSON.stringify(post) };
  };
  const noTags = await getGameDetails({ postId: 171835 });
  assert.deepEqual(
    noTags.tags,
    [],
    "a tag lookup failure keeps the rest of the details"
  );

  const sourceCalls = [];
  stubHandler = async (url) => {
    sourceCalls.push(url);
    if (/\/tags\?/.test(url)) throw new Error("source checks must not fetch tags");
    if (/\/posts(?:\/|\?)/.test(url)) {
      return { status: 200, text: JSON.stringify(post) };
    }
    throw new Error("Unexpected URL " + url);
  };
  const source = await getGameSource({
    url: "https://www.ryuugames.com/test-game/",
  });
  assert.equal(source.postId, 171835);
  assert.equal(source.title, "[ENG] Test Game & More");
  assert.equal(source.modifiedAt, "2026-11-24T09:00:00");
  assert.equal(source.size, "856 MB");
  assert.equal(
    source.cover,
    "https://www.ryuugames.com/wp-content/uploads/2026/11/cover.jpg"
  );
  assert.equal(sourceCalls.length, 1, "source checks use only the post endpoint");

  curl.httpGetText = originalGetText;
  console.log("PASS game details");
})().catch((error) => {
  curl.httpGetText = originalGetText;
  console.error(error);
  process.exit(1);
});
