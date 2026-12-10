const { resolveGame } = require("../src/main/ryuugames");
const { resolveHost, hostLabel } = require("../src/main/hosts");

async function main() {
  const url =
    process.argv[2] ||
    "https://www.ryuugames.com/eng-femboy-futa-cozy-cafe-uncensored-v1-5/";

  console.log("Resolving:", url);
  const game = await resolveGame(url);
  console.log("Title:", game.title);
  console.log("Size:", game.size || "not listed");
  console.log("Mirrors:", game.mirrors.length);

  for (const mirror of game.mirrors) {
    const label = hostLabel(mirror.host);
    process.stdout.write("- " + label + " (" + mirror.host + "): ");
    try {
      const result = await resolveHost(mirror.url);
      if (result.type === "mega") {
        const { File } = require("megajs");
        const file = File.fromURL(result.url);
        await file.loadAttributes();
        console.log("OK, mega file " + file.name + " (" + file.size + " bytes)");
      } else {
        console.log("OK -> " + result.url);
      }
    } catch (error) {
      console.log("FAIL -> " + error.message);
    }
  }
}

main().catch((error) => {
  console.error("ERROR:", error.message);
  process.exitCode = 1;
});
