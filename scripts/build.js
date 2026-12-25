const fs = require("node:fs");
const path = require("node:path");
const { PATCHES } = require("../patches.js");

const html = fs.readFileSync("index.html", "utf8");
const files = new Set(["index.html", "texts.json", "killcoin.png", ...PATCHES.map(patch => patch.image)]);

for (const [, file] of html.matchAll(/\b(?:src|href)=["']([^"'?#]+)/g)) {
  files.add(file);
}

for (const file of files) {
  if (!/^(?:(?:betting-markets|vendor)\/)?[\w.-]+\.(?:html|js|css|svg|png|json)$/.test(file)) {
    throw new Error(`Unerwarteter Webpfad: ${file}`);
  }
  const target = path.join("dist", file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(file, target);
}

console.log(`${files.size} Webdateien in dist/ bereitgestellt.`);
