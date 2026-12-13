const assert = require("node:assert");

const { isSupportedLink, isDirectLink } = require("../src/main/downloader");

const accepted = [
  "https://www.ryuugames.com/eng-some-game/",
  "https://ryuugames.com/game/",
  "https://cloud.ryuugames.com/file/abc",
  "https://www.mediafire.com/file/abc/file.rar",
  "https://pixeldrain.com/u/abc",
  "https://buzzheavier.com/abc",
  "https://vikingfile.com/f/abc",
  "https://datanodes.to/abc",
  "https://mega.nz/file/abc",
  "http://mega.nz/file/abc",
];

const rejected = [
  "https://example.com/game",
  "https://ryuugames.com.evil.com/game",
  "https://mediafire.com.evil.com/file",
  "ftp://ryuugames.com/game",
  "javascript:alert(1)",
  "not a url",
  "",
];

for (const link of accepted) {
  assert.strictEqual(isSupportedLink(link), true, "should accept " + link);
}

for (const link of rejected) {
  assert.strictEqual(isSupportedLink(link), false, "should reject " + link);
}

assert.strictEqual(isDirectLink("https://mega.nz/file/x"), true);
assert.strictEqual(isDirectLink("https://www.mediafire.com/file/x"), true);
assert.strictEqual(isDirectLink("https://www.ryuugames.com/game"), false);
assert.strictEqual(isDirectLink("https://cloud.ryuugames.com/file/x"), true);

console.log("PASS links");
