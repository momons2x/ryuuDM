const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { Store } = require("../src/main/store");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ryuudm-theme-"));
const downloads = path.join(dir, "downloads");

try {
  const store = new Store(dir, downloads);
  assert.equal(store.getSettings().theme, "light");

  store.updateSettings({ theme: "dark" });
  const reloaded = new Store(dir, downloads);
  assert.equal(reloaded.getSettings().theme, "dark");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log("PASS theme");
