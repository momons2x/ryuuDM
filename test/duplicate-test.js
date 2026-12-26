const assert = require("node:assert");

const { Downloader, linkKey } = require("../src/main/downloader");

const settings = { downloadConcurrency: 2, hostPriority: [], keepArchives: false };
const downloader = new Downloader({ getSettings: () => settings });
downloader.pump = () => {};

assert.equal(
  linkKey("https://www.ryuugames.com/Some-Game/"),
  "ryuugames.com/some-game"
);
assert.equal(
  linkKey("http://ryuugames.com/Some-Game"),
  "ryuugames.com/some-game"
);
assert.equal(
  linkKey("https://www.pixeldrain.com/u/AbC123/"),
  "pixeldrain.com/u/AbC123"
);
assert.equal(
  linkKey("https://mega.nz/file/abc#key1"),
  "mega.nz/file/abc#key1"
);
assert.notEqual(
  linkKey("https://mega.nz/file/abc#key1"),
  linkKey("https://mega.nz/file/abc#key2")
);

const addedGame = downloader.add("https://www.ryuugames.com/Some-Game/");
assert.equal(addedGame.duplicate, false);
assert.equal(addedGame.job.status, "pending");

const sameGame = downloader.add("http://ryuugames.com/some-game");
assert.equal(sameGame.duplicate, true);
assert.equal(sameGame.job, addedGame.job);
assert.equal(downloader.jobs.size, 1);

const direct = downloader.add("https://www.pixeldrain.com/u/AbC123/");
assert.equal(direct.duplicate, false);
const sameDirect = downloader.add("https://pixeldrain.com/u/AbC123");
assert.equal(sameDirect.duplicate, true);
assert.equal(sameDirect.job, direct.job);

const megaOne = downloader.add("https://mega.nz/file/abc#key1");
const megaTwo = downloader.add("https://mega.nz/file/abc#key2");
assert.equal(megaOne.duplicate, false);
assert.equal(megaTwo.duplicate, false);
assert.notEqual(megaOne.job.id, megaTwo.job.id);

const tokenOne = downloader.add("https://buzzheavier.com/file?token=1");
const tokenTwo = downloader.add("https://buzzheavier.com/file?token=2");
assert.equal(tokenOne.duplicate, false);
assert.equal(tokenTwo.duplicate, false);
assert.notEqual(tokenOne.job.id, tokenTwo.job.id);

assert.equal(downloader.findDuplicate("https://www.ryuugames.com/other/"), null);

downloader.remove(addedGame.job.id);
const readdedGame = downloader.add("https://ryuugames.com/Some-Game");
assert.equal(readdedGame.duplicate, false);
assert.notEqual(readdedGame.job.id, addedGame.job.id);

const restored = new Downloader({ getSettings: () => settings });
restored.pump = () => {};
restored.restore([
  {
    id: "saved",
    input: "https://www.ryuugames.com/saved/",
    status: "completed",
    createdAt: 1,
  },
]);
const restoredDuplicate = restored.add("https://ryuugames.com/saved");
assert.equal(restoredDuplicate.duplicate, true);
assert.equal(restoredDuplicate.job.id, "saved");
assert.equal(restored.jobs.size, 1);

console.log("PASS duplicate");
