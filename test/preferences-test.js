const assert = require("node:assert");

const {
  CONCURRENCY_MIN,
  CONCURRENCY_MAX,
  DEFAULT_CONCURRENCY,
  MAX_FAVORITES,
  MAX_PRESETS,
  preferenceDefaults,
  normalizeConcurrency,
  normalizeAutoExtract,
  normalizeKeepArchives,
  normalizeGameUrl,
  gameKey,
  normalizeFavorite,
  normalizeFavorites,
  normalizeFilterPreset,
  normalizeFilterPresets,
} = require("../src/main/preferences");

assert.equal(CONCURRENCY_MIN, 1);
assert.equal(CONCURRENCY_MAX, 5);
assert.equal(DEFAULT_CONCURRENCY, 2);

const defaultsA = preferenceDefaults();
const defaultsB = preferenceDefaults();
assert.deepEqual(defaultsA, {
  downloadConcurrency: 2,
  autoExtract: true,
  keepArchives: false,
  favorites: [],
  filterPresets: [],
});
defaultsA.favorites.push({ url: "https://www.ryuugames.com/x/" });
assert.deepEqual(defaultsB.favorites, [], "default arrays are not shared");

assert.equal(normalizeConcurrency(undefined), 2);
assert.equal(normalizeConcurrency("not a number"), 2);
assert.equal(normalizeConcurrency(Infinity), 2);
assert.equal(normalizeConcurrency(0), 1);
assert.equal(normalizeConcurrency(-4), 1);
assert.equal(normalizeConcurrency(9), 5);
assert.equal(normalizeConcurrency(2.6), 3);
assert.equal(normalizeConcurrency("4"), 4);

assert.equal(normalizeAutoExtract(undefined), true);
assert.equal(normalizeAutoExtract(false), false);
assert.equal(normalizeAutoExtract("false"), true);
assert.equal(normalizeKeepArchives(undefined), false);
assert.equal(normalizeKeepArchives(true), true);
assert.equal(normalizeKeepArchives(1), false);

assert.equal(
  normalizeGameUrl(" https://www.ryuugames.com/eng-game/#screens "),
  "https://www.ryuugames.com/eng-game/"
);
assert.equal(normalizeGameUrl("http://ryuugames.com/game/?x=1"), "http://ryuugames.com/game/?x=1");
assert.equal(normalizeGameUrl("https://sub.ryuugames.com/game/"), "https://sub.ryuugames.com/game/");
assert.equal(normalizeGameUrl("https://example.com/game/"), "");
assert.equal(normalizeGameUrl("javascript:alert(1)"), "");
assert.equal(normalizeGameUrl("not a url"), "");

assert.equal(
  gameKey("https://ryuugames.com/Game-Name/"),
  gameKey("http://www.ryuugames.com/game-name")
);
assert.equal(gameKey("https://example.com/game/"), "");

const favorite = normalizeFavorite(
  {
    url: "https://www.ryuugames.com/game/",
    postId: 17,
    title: "  A   saved   game  ",
    image: " https://cdn.example/cover.jpg ",
    languages: ["English", "English", " Japanese ", "", null],
    updatedLabel: "2 days ago",
    updatedAt: "2026-12-01T00:00:00",
    views: 1234,
    addedAt: 0,
  },
  500
);
assert.deepEqual(favorite, {
  url: "https://www.ryuugames.com/game/",
  postId: 17,
  title: "A saved game",
  image: "https://cdn.example/cover.jpg",
  languages: ["English", "Japanese"],
  updatedAt: "2026-12-01T00:00:00",
  updatedLabel: "2 days ago",
  views: 1234,
  addedAt: 500,
});
assert.equal(normalizeFavorite(null), null);
assert.equal(normalizeFavorite({ url: "https://example.com/nope/" }), null);
assert.equal(normalizeFavorite({ url: "https://www.ryuugames.com/x/", postId: -2 }).postId, 0);

const manyFavorites = [
  {
    url: "https://www.ryuugames.com/game/",
    title: "First",
    addedAt: 10,
  },
  {
    url: "https://ryuugames.com/game/",
    title: "Duplicate spelling",
    addedAt: 11,
  },
  { url: "https://example.com/ignored/", title: "Ignored" },
];
for (let index = 0; index < MAX_FAVORITES + 12; index += 1) {
  manyFavorites.push({
    url: "https://www.ryuugames.com/game-" + index + "/",
    title: "Game " + index,
    addedAt: 100 + index,
  });
}
const favorites = normalizeFavorites(manyFavorites, 1);
assert.equal(favorites.length, MAX_FAVORITES);
assert.equal(favorites[0].title, "First");
assert.equal(
  favorites.some((entry) => entry.title === "Duplicate spelling"),
  false
);

const preset = normalizeFilterPreset(
  {
    name: "  English   fantasy ",
    query: "  magic  ",
    sort: "nonsense",
    categories: [123, "123", 0, -1, 903, 123],
    tags: Array.from({ length: 24 }, (_, index) => ({
      id: index + 1,
      name: "Tag " + (index + 1),
    })),
    tagMatch: "any",
    minViews: 10000.4,
    createdAt: 42,
  },
  99
);
assert.equal(preset.name, "English fantasy");
assert.equal(preset.query, "magic");
assert.equal(preset.sort, "updated");
assert.deepEqual(preset.categories, [123, 903]);
assert.equal(preset.tags.length, 20);
assert.equal(preset.tagMatch, "any");
assert.equal(preset.minViews, 10000);
assert.equal(preset.createdAt, 42);
assert.equal(typeof preset.id, "string");
assert.equal(normalizeFilterPreset({ name: "   " }), null);
assert.equal(
  normalizeFilterPreset({ name: "No sort", sort: "views", tags: [{ id: "x", name: "Bad" }] }).sort,
  "views"
);
assert.deepEqual(normalizeFilterPreset({ name: "Bad data", tags: [{ id: "x", name: "Bad" }] }).tags, []);

const manyPresets = [
  { id: "same", name: "First", createdAt: 1 },
  { id: "same", name: "Duplicate", createdAt: 2 },
];
for (let index = 0; index < MAX_PRESETS + 5; index += 1) {
  manyPresets.push({
    id: "preset_" + index,
    name: "Preset " + index,
    categories: [123],
    createdAt: index + 1,
  });
}
const presets = normalizeFilterPresets(manyPresets, 100);
assert.equal(presets.length, MAX_PRESETS);
assert.equal(presets[0].name, "First");
assert.equal(presets.some((entry) => entry.name === "Duplicate"), false);
assert.deepEqual(normalizeFilterPresets("not an array"), []);

console.log("PASS preferences");
