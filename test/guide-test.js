const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(
  path.join(__dirname, "..", "src", "renderer", "index.html"),
  "utf8"
);

function unique(values, label) {
  const seen = new Set();
  for (const value of values) {
    assert.ok(!seen.has(value), "Duplicate " + label + ": " + value);
    seen.add(value);
  }
  return seen;
}

const guideMatch = /<dialog\b[^>]*class="guide-dialog"[^>]*>([\s\S]*?)<\/dialog>/.exec(html);
assert.ok(guideMatch, "Guide dialog is present");
const guideHtml = guideMatch[1];

const navTopics = [...guideHtml.matchAll(/data-guide-nav="([^"]+)"/g)].map((match) => match[1]);
const optionTopics = [...guideHtml.matchAll(/<option value="([^"]+)"/g)].map((match) => match[1]);
const sectionTags = [...guideHtml.matchAll(/<section\b[^>]*data-guide-section="([^"]+)"[^>]*>/g)];
const sectionTopics = sectionTags.map((match) => match[1]);

const navSet = unique(navTopics, "guide nav topic");
const optionSet = unique(optionTopics, "guide option topic");
const sectionSet = unique(sectionTopics, "guide section topic");

assert.ok(navTopics.length >= 8, "Guide has topic navigation");
assert.deepEqual(optionTopics, navTopics, "Mobile topic select matches guide navigation");
assert.deepEqual(sectionTopics, navTopics, "Guide sections match guide navigation");
assert.equal(navSet.size, optionSet.size);
assert.equal(navSet.size, sectionSet.size);

for (const match of sectionTags) {
  const topic = match[1];
  const tag = match[0];
  const id = /\bid="([^"]+)"/.exec(tag);
  assert.ok(id, "Section has an id: " + topic);
  assert.equal(id[1], "guide-" + topic, "Section id follows topic name: " + topic);
  assert.equal(/\bhidden\b/.test(tag), topic !== "start", "Only Start is visible initially: " + topic);
}

const triggerTopics = [...html.matchAll(/data-guide-topic="([^"]+)"/g)].map((match) => match[1]);
assert.ok(triggerTopics.length >= 8, "Contextual guide links are present");
for (const topic of triggerTopics) {
  assert.ok(sectionSet.has(topic), "Guide link points to a known topic: " + topic);
}

const sectionChunks = guideHtml.split(/<section\b[^>]*data-guide-section="[^"]+"[^>]*>/).slice(1);
for (let index = 0; index < sectionChunks.length; index += 1) {
  const chunk = sectionChunks[index].split("</section>")[0];
  const text = chunk.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  assert.ok(text.length > 180, "Guide topic has useful content: " + sectionTopics[index]);
  assert.ok(
    /<h3\b[^>]*class="guide-section-title"[^>]*>[^<]+<\/h3>/.test(chunk),
    "Guide topic has a heading: " + sectionTopics[index]
  );
}

assert.ok(!guideHtml.includes("\u2014"), "Guide copy has no em dashes");

const requiredIds = [
  "open-guide",
  "welcome-guide",
  "guide-dialog",
  "guide-close",
  "guide-select",
  "guide-nav",
  "guide-content",
];
for (const id of requiredIds) {
  assert.ok(html.includes('id="' + id + '"'), "Page includes #" + id);
}

const script = fs.readFileSync(
  path.join(__dirname, "..", "src", "renderer", "renderer.js"),
  "utf8"
);
assert.ok(script.includes('closest("[data-guide-topic]")'), "Contextual guide links are wired");
assert.ok(script.includes("function openGuide("), "Guide opens from a central helper");
assert.ok(script.includes("function showGuideTopic("), "Guide topic switching is wired");

console.log("guide tests passed");
