const { httpGetText, isChallengePage } = require("./curl");

const LIBRARY_URL = "https://www.ryuugames.com/advanced-search/";
const TAGS_URL = "https://www.ryuugames.com/wp-json/wp/v2/tags";
const POSTS_URL = "https://www.ryuugames.com/wp-json/wp/v2/posts";
const SORTS = new Set(["updated", "newest", "views", "popular7", "az", "za"]);
const CATEGORY_IDS = new Set([123, 903, 22377]);
const MAX_TAGS = 20;
const MAX_EXCLUDE_TAGS = 100;
const PAGE_SIZE = 18;

const HOME_SECTIONS = [
  { key: "newEnglish", title: "New English releases", categories: [903], sort: "newest" },
  { key: "popular", title: "Popular this week", categories: [], sort: "popular7" },
  { key: "latest", title: "Latest updates", categories: [], sort: "updated" },
];

const POPULAR_TAGS = [
  { id: 245, name: "Big Breast Heroine" },
  { id: 5, name: "VN" },
  { id: 160, name: "Fantasy" },
  { id: 138, name: "Nukige" },
  { id: 21598, name: "ADV" },
  { id: 159, name: "Adventure" },
  { id: 21818, name: "Animated" },
  { id: 620, name: "RPGM" },
];

const NAMED_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  middot: "·",
  ndash: "–",
  mdash: "—",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
};

function decodeEntities(value) {
  return String(value)
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return "";
      }
    })
    .replace(/&#(\d+);/g, (_match, dec) => {
      try {
        return String.fromCodePoint(parseInt(dec, 10));
      } catch {
        return "";
      }
    })
    .replace(/&([a-z]+);/gi, (match, name) => NAMED_ENTITIES[name.toLowerCase()] ?? match);
}

function cleanText(value) {
  return decodeEntities(String(value).replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function parseCount(value) {
  const digits = String(value || "").replace(/[^\d]/g, "");
  return digits ? Number(digits) : 0;
}

function parseTotal(html) {
  const match =
    html.match(/<span[^>]*id="result-total"[^>]*>([\d.,]+)<\/span>/i) ||
    html.match(/([\d.,]+)\s+(?:games|results) found/i);
  return match ? parseCount(match[1]) : 0;
}

function parseCards(html) {
  const items = [];
  const seen = new Set();
  const cardPattern =
    /<a\b[^>]*class="[^"]*\bcatalog-card\b[^"]*"[^>]*>[\s\S]*?<\/a>/gi;

  for (const match of html.matchAll(cardPattern)) {
    const block = match[0];
    const openTag = block.slice(0, block.indexOf(">") + 1);
    const href = (openTag.match(/\bhref="([^"]+)"/) || [])[1];
    if (!href || !/^https?:\/\/www\.ryuugames\.com\//i.test(href)) continue;
    if (seen.has(href)) continue;
    const postId = Number((openTag.match(/\bdata-post="(\d+)"/) || [])[1]) || 0;

    let title = cleanText((block.match(/<h3 class="card-title">([\s\S]*?)<\/h3>/) || [])[1]);
    if (!title) continue;

    const image = ((block.match(/<img[^>]+(?:src|data-src)="([^"]+)"/i) || [])[1] || "").replace(
      /&amp;/g,
      "&"
    );
    const languages = [
      ...block.matchAll(/<span class="series-language">([\s\S]*?)<\/span>/gi),
    ]
      .map((entry) => cleanText(entry[1]))
      .filter(Boolean);
    const dateMatch = block.match(
      /<time class="card-date" datetime="([^"]*)"[^>]*>([\s\S]*?)<\/time>/i
    );
    const updatedAt = dateMatch ? dateMatch[1] : "";
    const updatedLabel = dateMatch ? cleanText(dateMatch[2]) : "";
    const views = parseCount(
      (block.match(/class="catalog-card-views"[\s\S]*?<span>([\d.,]+)<span/i) || [])[1]
    );

    seen.add(href);
    items.push({
      url: href,
      postId,
      title,
      image,
      languages,
      updatedAt,
      updatedLabel,
      views,
    });
  }

  return items;
}

function parsePageInfo(html, requestedPage) {
  const caption = html.match(
    /Page\s+(\d+)\s+of\s+(\d+)\s*\u00b7\s*([\d,]+)\s+games per page/i
  );
  if (caption) {
    return {
      page: Number(caption[1]),
      totalPages: Number(caption[2]),
      totalGames: parseCount(caption[3]) * Number(caption[2]),
    };
  }
  return { page: requestedPage, totalPages: requestedPage, totalGames: 0 };
}

function cleanCategoryIds(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(Number).filter((id) => CATEGORY_IDS.has(id)))];
}

function cleanTagIds(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(Number).filter((id) => Number.isInteger(id) && id > 0))].slice(
    0,
    MAX_TAGS
  );
}

function cleanExcludeTagIds(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(Number).filter((id) => Number.isInteger(id) && id > 0))].slice(
    0,
    MAX_EXCLUDE_TAGS
  );
}

// The advanced search can only include tags, so a blacklist is applied here: look up the
// tags of the games on this page, then drop the ones that carry an excluded tag.
async function fetchPostTags(postIds) {
  const ids = [...new Set(postIds.map(Number).filter((id) => Number.isInteger(id) && id > 0))];
  if (!ids.length) return new Map();

  const url = new URL(POSTS_URL);
  url.searchParams.set("include", ids.join(","));
  url.searchParams.set("per_page", "100");
  url.searchParams.set("_fields", "id,tags");

  const { status, text } = await httpGetText(url.href, { timeout: 30000 });
  if (isChallengePage(status, text)) {
    throw new Error("Ryuugames is challenging the request. Try again in a moment.");
  }
  if (status !== 200) {
    throw new Error("Ryuugames returned HTTP " + status + " for game tags.");
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Ryuugames returned an unexpected tag response.");
  }
  if (!Array.isArray(data)) {
    throw new Error("Ryuugames returned an unexpected tag response.");
  }

  const byPost = new Map();
  for (const post of data) {
    const id = Number(post && post.id);
    if (!id) continue;
    const tags = Array.isArray(post.tags) ? post.tags.map(Number) : [];
    byPost.set(id, new Set(tags));
  }
  return byPost;
}

// A game whose tags were not returned is kept: a missing lookup must not hide the library.
function excludeByTags(items, tagsByPost, excludeTags) {
  const blocked = new Set(excludeTags.map(Number));
  if (!blocked.size) return items;
  return items.filter((item) => {
    const tags = tagsByPost.get(Number(item.postId));
    if (!tags) return true;
    for (const tag of tags) {
      if (blocked.has(tag)) return false;
    }
    return true;
  });
}

async function browse({
  query = "",
  sort = "updated",
  page = 1,
  categories = [],
  tags = [],
  tagMatch = "all",
  minViews = 0,
  excludeTags = [],
} = {}) {
  const cleanQuery = String(query || "").trim().slice(0, 120);
  const cleanSort = SORTS.has(sort) ? sort : "updated";
  const cleanPage = Math.max(1, Math.min(2000, Number(page) || 1));
  const cleanCategories = cleanCategoryIds(categories);
  const cleanTags = cleanTagIds(tags);
  const cleanTagMatch = tagMatch === "any" ? "any" : "all";
  const cleanMinViews = Math.max(0, Math.min(100000000, Math.floor(Number(minViews) || 0)));
  const cleanExcludeTags = cleanExcludeTagIds(excludeTags);

  const url = new URL(LIBRARY_URL);
  if (cleanQuery) url.searchParams.set("q", cleanQuery);
  url.searchParams.set("sort", cleanSort);
  if (cleanCategories.length) url.searchParams.set("categories", cleanCategories.join(","));
  if (cleanTags.length) {
    url.searchParams.set("tags", cleanTags.join(","));
    url.searchParams.set("tag_match", cleanTagMatch);
  }
  if (cleanMinViews > 0) url.searchParams.set("min_views", String(cleanMinViews));
  if (cleanPage > 1) url.searchParams.set("paged", String(cleanPage));

  const { status, text } = await httpGetText(url.href, { timeout: 45000 });
  if (isChallengePage(status, text)) {
    throw new Error("Ryuugames is challenging the request. Try again in a moment.");
  }
  if (status !== 200) {
    throw new Error("Ryuugames returned HTTP " + status + " for the library.");
  }

  const items = parseCards(text);
  let visibleItems = items;
  if (cleanExcludeTags.length && items.length) {
    try {
      const tagsByPost = await fetchPostTags(items.map((item) => item.postId));
      visibleItems = excludeByTags(items, tagsByPost, cleanExcludeTags);
    } catch {
      // A tag lookup failure keeps the page usable rather than hiding every result.
    }
  }
  const info = parsePageInfo(text, cleanPage);
  const total = parseTotal(text) || info.totalGames;
  let totalPages = info.totalPages;
  if (total > 0) totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (!totalPages) totalPages = cleanPage;

  return {
    items: visibleItems,
    query: cleanQuery,
    sort: cleanSort,
    page: info.page || cleanPage,
    totalPages,
    total,
    hasMore: (info.page || cleanPage) < totalPages,
    categories: cleanCategories,
    tags: cleanTags,
    tagMatch: cleanTagMatch,
    minViews: cleanMinViews,
    excludeTags: cleanExcludeTags,
    excludedRemoved: items.length - visibleItems.length,
  };
}

let homeCache = null;

async function homeSections(excludeTags = []) {
  const cleanExcludeTags = cleanExcludeTagIds(excludeTags);
  const cacheKey = cleanExcludeTags.join(",");
  if (homeCache && homeCache.key === cacheKey && homeCache.expires > Date.now()) {
    return homeCache.data;
  }

  const settled = await Promise.allSettled(
    HOME_SECTIONS.map((section) =>
      browse({
        categories: section.categories,
        sort: section.sort,
        page: 1,
        excludeTags: cleanExcludeTags,
      })
    )
  );

  const sections = [];
  let firstError = null;
  settled.forEach((entry, index) => {
    if (entry.status === "fulfilled") {
      const source = HOME_SECTIONS[index];
      sections.push({
        key: source.key,
        title: source.title,
        sort: source.sort,
        categories: source.categories,
        items: entry.value.items.slice(0, 8),
      });
    } else if (!firstError) {
      firstError = entry.reason;
    }
  });

  if (!sections.length) {
    throw firstError || new Error("Could not load recommendations.");
  }

  const data = { sections, tags: POPULAR_TAGS };
  if (sections.length === HOME_SECTIONS.length) {
    homeCache = { key: cacheKey, data, expires: Date.now() + 120000 };
  }
  return data;
}

async function searchTags(query = "") {
  const cleanQuery = String(query || "").trim().slice(0, 60);
  const url = new URL(TAGS_URL);
  url.searchParams.set("per_page", "12");
  url.searchParams.set("orderby", "count");
  url.searchParams.set("order", "desc");
  url.searchParams.set("hide_empty", "true");
  if (cleanQuery) url.searchParams.set("search", cleanQuery);

  const { status, text } = await httpGetText(url.href, { timeout: 30000 });
  if (isChallengePage(status, text)) {
    throw new Error("Ryuugames is challenging the request. Try again in a moment.");
  }
  if (status !== 200) {
    throw new Error("Ryuugames returned HTTP " + status + " for tags.");
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Ryuugames returned an unexpected tag response.");
  }
  if (!Array.isArray(data)) {
    throw new Error("Ryuugames returned an unexpected tag response.");
  }

  return data
    .map((tag) => ({
      id: Number(tag.id) || 0,
      name: decodeEntities(tag.name || ""),
      count: Number(tag.count) || 0,
    }))
    .filter((tag) => tag.id > 0 && tag.name)
    .slice(0, 12);
}

module.exports = {
  browse,
  homeSections,
  searchTags,
  parseCards,
  parsePageInfo,
  parseTotal,
  decodeEntities,
  fetchPostTags,
  excludeByTags,
  cleanExcludeTagIds,
  SORTS,
};
