const assert = require("node:assert");
const { parseCards, excludeByTags, cleanExcludeTagIds } = require("../src/main/discover");

function card(id, title, href) {
  const post = id === null ? "" : ` data-post="${id}"`;
  return `<a class="catalog-card"${post} href="${href}"><h3 class="card-title">${title}</h3></a>`;
}

const html = [
  card(101, "Alpha", "https://www.ryuugames.com/alpha/"),
  card(null, "Beta", "https://www.ryuugames.com/beta/"),
  card(101, "Alpha again", "https://www.ryuugames.com/alpha/"),
  card(103, "Gamma", "https://www.ryuugames.com/gamma/"),
].join("\n");

const items = parseCards(html);
assert.equal(items.length, 3, "duplicate url is dropped");
assert.deepEqual(
  items.map((item) => item.postId),
  [101, 0, 103],
  "post id is read from data-post and defaults to 0"
);

const tagged = [{ postId: 1 }, { postId: 2 }, { postId: 3 }];
const tagsByPost = new Map([
  [1, new Set([5, 25448])],
  [2, new Set([5])],
  [3, new Set([25448])],
]);

assert.deepEqual(
  excludeByTags(tagged, tagsByPost, [25448]).map((item) => item.postId),
  [2],
  "games with an excluded tag are removed"
);
assert.equal(
  excludeByTags(tagged, tagsByPost, []).length,
  3,
  "an empty blacklist keeps every game"
);
assert.equal(
  excludeByTags(tagged, tagsByPost, [159]).length,
  3,
  "a blacklist that matches nothing keeps every game"
);

const noTagData = new Map([[1, new Set([25448])]]);
assert.deepEqual(
  excludeByTags(tagged, noTagData, [25448]).map((item) => item.postId),
  [2, 3],
  "games without tag data are kept"
);

assert.deepEqual(cleanExcludeTagIds([3, 3, "4", 0, -1, "x", null]), [3, 4]);
assert.deepEqual(cleanExcludeTagIds("nope"), []);
const many = Array.from({ length: 130 }, (_, index) => index + 1);
assert.equal(cleanExcludeTagIds(many).length, 100, "blacklist is capped at 100 tags");

console.log("PASS blacklist");
