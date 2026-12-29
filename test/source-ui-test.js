const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const { SOURCE_IDS, sourceList } = require("../src/main/sources/registry");

const read = (...parts) =>
  fs.readFileSync(path.join(__dirname, "..", "src", ...parts), "utf8");

const html = read("renderer", "index.html");
const renderer = read("renderer", "renderer.js");
const styles = read("renderer", "styles.css");
const preload = read("preload.js");
const main = read("main", "index.js");
const downloader = read("main", "downloader.js");
const verifyWindow = read("main", "verify-window.js");

function occurrences(text, value) {
  return text.split(value).length - 1;
}

function assertIncludes(text, value, label) {
  assert.ok(text.includes(value), label + ": " + value);
}

function assertMatches(text, pattern, label) {
  assert.ok(pattern.test(text), label);
}

const htmlIds = [
  "source-finder-open",
  "source-finder-dialog",
  "source-finder-title",
  "source-finder-close",
  "source-finder-game",
  "source-finder-form",
  "source-finder-query",
  "source-finder-search",
  "source-finder-status",
  "source-finder-error",
  "source-finder-results",
  "fallback-settings",
  "fallback-sources",
  "fallback-settings-error",
];
for (const id of htmlIds) {
  assert.equal(
    occurrences(html, 'id="' + id + '"'),
    1,
    "Page has exactly one #" + id
  );
}

const referencedIds = [
  "source-finder-open",
  "source-finder-dialog",
  "source-finder-close",
  "source-finder-form",
  "source-finder-game",
  "source-finder-query",
  "source-finder-search",
  "source-finder-status",
  "source-finder-error",
  "source-finder-results",
  "fallback-sources",
  "fallback-settings-error",
];
for (const id of referencedIds) {
  assertIncludes(
    renderer,
    'document.getElementById("' + id + '")',
    "Renderer references #" + id
  );
}

assertMatches(
  html,
  /<dialog[\s\S]*?id="source-finder-dialog"[\s\S]*?aria-labelledby="source-finder-title"[\s\S]*?>/,
  "Source finder is a labelled modal dialog"
);
assertMatches(
  html,
  /<label[^>]*for="source-finder-query"[^>]*>Game title<\/label>/,
  "Source finder query has a label"
);
assertMatches(
  html,
  /id="source-finder-status"[\s\S]*?role="status"[\s\S]*?aria-live="polite"/,
  "Source finder status is announced"
);
assertMatches(
  html,
  /id="source-finder-error"[\s\S]*?role="alert"/,
  "Source finder error is announced"
);
assertMatches(
  html,
  /id="fallback-settings-error"[^>]*role="alert"/,
  "Fallback settings error is announced"
);
assertMatches(
  html,
  /<button[^>]*data-action="find-source"[^>]*>\s*Find source\s*<\/button>/,
  "Failed job template has Find source"
);
assertMatches(
  html,
  /<button[^>]*type="button"[^>]*id="source-finder-open"[^>]*>\s*Find another source\s*<\/button>/,
  "Add panel has Find another source"
);

const sourceOptions = [
  ...renderer.matchAll(
    /\{ id: "([^"]+)", label: "([^"]+)", domain: "([^"]+)" \}/g
  ),
].map((match) => ({ id: match[1], label: match[2], domain: match[3] }));
assert.deepEqual(
  sourceOptions,
  sourceList().map(({ id, label, domain }) => ({ id, label, domain })),
  "Renderer source labels and domains match the backend registry"
);
assert.deepEqual(
  sourceOptions.map((source) => source.id),
  SOURCE_IDS,
  "Renderer source options follow registry order"
);

assertIncludes(renderer, 'verifying: "Verifying"', "Verifying status label");
assertIncludes(
  renderer,
  '["pending", "resolving", "verifying", "downloading", "extracting"]',
  "Verifying is an active queue state"
);
assertIncludes(
  renderer,
  "Finish verification in the window that opened",
  "Verifying progress message"
);
assertIncludes(renderer, '"Cancel"', "Verifying uses Cancel action");
assertIncludes(
  renderer,
  "parts.findSource.hidden = !(",
  "Find source visibility is controlled per row"
);
assertIncludes(
  renderer,
  '["failed", "unsupported"].includes(job.status) && isRyuugamesPageUrl(job.input)',
  "Find source is only offered for failed Ryuugames pages"
);
assertIncludes(
  renderer,
  'failure.sourceId === "ryuugames"',
  "Per-host retry is limited to Ryuugames failures"
);
assertIncludes(
  renderer,
  'FAILURE_STAGE_LABELS = {',
  "Failure stages are labelled"
);
assertIncludes(renderer, 'verify: "Source verification"', "Verify failure label");
assertIncludes(renderer, "via \" + currentSourceLabel", "Queue shows fallback source");
assertIncludes(renderer, "via \" + sourceLabel", "Collection shows fallback source");
assertIncludes(renderer, "preferredLabel + \" first\"", "Queue shows preferred source");

assertIncludes(renderer, "api.searchSources(query)", "Finder uses source search IPC");
assertIncludes(
  renderer,
  "api.resolveSource(candidate.sourceId",
  "Finder validates the picked page through IPC"
);
assertIncludes(
  renderer,
  "Number(resolved.mirrorCount) > 0",
  "Finder rejects pages without mirrors"
);
assertIncludes(
  renderer,
  "preferredSourceId: resolved.sourceId",
  "Finder passes the selected source"
);
assertIncludes(
  renderer,
  "preferredSourceUrl: resolved.pageUrl",
  "Finder passes the selected page URL"
);
assertIncludes(
  renderer,
  "preferredSourceTitle: title",
  "Finder passes the resolved title"
);
assertIncludes(
  renderer,
  "result && result.duplicate && !result.applied",
  "Finder rejects a queue duplicate that was not updated"
);
assertIncludes(renderer, "function openSourceFinder(", "Finder opener exists");
assertIncludes(
  renderer,
  "isRyuugamesPageUrl(input)",
  "Finder opens only for Ryuugames pages"
);
assertIncludes(
  renderer,
  "els.sourceFinderOpen.addEventListener(\"click\", () => openSourceFinder())",
  "Add panel button opens the finder"
);
assertIncludes(
  renderer,
  "els.sourceFinderForm.addEventListener(\"submit\"",
  "Finder search form is wired"
);
assertIncludes(
  renderer,
  "els.sourceFinderDialog.addEventListener(\"click\"",
  "Source finder backdrop closes the dialog"
);
assertIncludes(renderer, "openSourceFinder(job.input)", "Failed jobs open the finder");

assertIncludes(renderer, "function renderFallbackSources()", "Fallback settings renderer");
assertIncludes(renderer, "function saveFallbackSources(next)", "Fallback settings saver");
assertIncludes(
  renderer,
  "function moveFallbackSource(id, direction)",
  "Fallback source reorder handler"
);
assertMatches(
  renderer,
  /renderDownloadSettings\(\);\s*renderFallbackSources\(\);/,
  "Settings load renders fallback sources"
);
assertIncludes(
  renderer,
  "checkbox.setAttribute(\"aria-label\", \"Use \" + meta.label + \" for fallback\")",
  "Fallback toggles are labelled"
);
assertIncludes(
  renderer,
  "fallbackSources: next.map(({ id, enabled }) => ({ id, enabled }))",
  "Fallback order and toggles are persisted"
);
assertIncludes(
  renderer,
  "const sourceLabel = entry.sourceLabel || sourceLabelFor(entry.sourceId);",
  "Collection metadata reads source labels"
);

assertIncludes(styles, ".add-actions", "Add actions layout");
assertIncludes(styles, ".job-status[data-state=\"verifying\"]", "Verifying badge style");
assertIncludes(styles, ".source-list", "Fallback source list style");
assertIncludes(styles, ".source-row", "Fallback source row style");
assertIncludes(styles, ".source-finder-dialog", "Source finder dialog style");
assertIncludes(styles, ".source-finder-search-row input", "Source finder input style");
assertIncludes(styles, ".source-finder-empty", "Source finder empty state style");
assertMatches(
  styles,
  /:root\[data-theme="dark"\] \.source-finder-dialog::backdrop/,
  "Source finder has a dark backdrop"
);

assertIncludes(
  preload,
  'searchSources: (query) => ipcRenderer.invoke("sources:search", query)',
  "Preload exposes source search"
);
assertIncludes(
  preload,
  'ipcRenderer.invoke("sources:resolve", sourceId, candidate || {})',
  "Preload exposes source resolution"
);
assertIncludes(
  preload,
  'addJob: (input, options) => ipcRenderer.invoke("job:add", input, options || {})',
  "Preload forwards add options"
);

assertIncludes(main, 'ipcMain.handle("sources:search"', "Main handles source search");
assertIncludes(main, 'ipcMain.handle("sources:resolve"', "Main handles source resolution");
assertIncludes(main, "normalizePreferredSource(value, options)", "Main validates preferred source");
assertIncludes(main, "downloader.addFromSource(value, preferred)", "Main restarts with preferred source");
assertIncludes(main, "applied: Boolean(result.applied)", "Main reports whether preferred source applied");
assertIncludes(main, "normalizeFallbackSources(patch.fallbackSources)", "Settings normalize fallback sources");
assertIncludes(main, "entry.sourceUrl || entry.input", "Library opens stored source page");
assertIncludes(main, "isKnownSourcePageUrl(url.href)", "External links allow known source pages");
assertIncludes(main, "activeJobState", "Active job state list exists");
assertMatches(
  main,
  /\["downloading", "resolving", "verifying", "extracting"\]\.includes\(job && job\.status\)/,
  "Main treats verifying as active"
);

assertIncludes(downloader, "addFromSource(input, options = {})", "Downloader can reuse a job with a preferred source");
assertIncludes(
  downloader,
  '["failed", "unsupported", "paused"].includes(existing.status)',
  "Only failed, unsupported, or paused jobs can be reused"
);
assertIncludes(downloader, "!existing.pendingExtraction", "Pending extraction blocks source reuse");
assertIncludes(downloader, "!existing.extractWarning", "Extraction warnings block source reuse");
assertIncludes(downloader, "cancelKimochiVerification()", "Downloader cancels verification");
assertIncludes(verifyWindow, "function cancelKimochiVerification()", "Verification cancel helper exists");

console.log("PASS source UI");
