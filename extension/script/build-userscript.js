import { mkdir, readFile, writeFile } from "node:fs/promises";

const root = new URL("../../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const manifest = JSON.parse(await read("extension/manifest.json"));
const metadata = [
  "// ==UserScript==",
  `// @name ${manifest.name}`,
  "// @namespace https://twitter.com/natadea",
  `// @version ${manifest.version}`,
  ...manifest.content_scripts[0].matches.map((pattern) => `// @match ${pattern}`),
  "// @run-at document-idle",
  "// @grant none",
  "// @license MIT",
  "// ==/UserScript==",
];
const css = await Promise.all(
  manifest.content_scripts[0].css.map((path) =>
    read(path.startsWith("src/") ? path : `extension/${path}`),
  ),
);
const modules = await Promise.all(
  ["src/tokenize.js", "src/highlight.js", "extension/mod.js"].map(read),
);
const source = modules
  .map((code) => code.replace(/^import .*;\n/gm, "").replace(/^export function /gm, "function "))
  .join("\n");
const script = `${metadata.join("\n")}
(() => {
"use strict";
${source}
const style = document.createElement("style");
style.textContent = ${JSON.stringify(css.join("\n"))};
document.head.append(style);
applyMod(document);
})();
`;
await mkdir(new URL("extension/dist/", root), { recursive: true });
await writeFile(new URL("extension/dist/hsptv-bbs.user.js", root), script);
