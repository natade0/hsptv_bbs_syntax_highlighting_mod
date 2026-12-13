import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import terser from "@rollup/plugin-terser";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const repository = (
  typeof pkg.repository === "string" ? pkg.repository : (pkg.repository?.url ?? "")
)
  .replace(/^git\+/, "")
  .replace(/\.git$/, "");
const banner = [
  "/*!",
  ` * ${pkg.name} v${pkg.version}`,
  ...(repository ? [` * ${repository}`] : []),
  ...(pkg.author ? [` * Author: ${pkg.author}`] : []),
  ...(pkg.license ? [` * @license ${pkg.license}`] : []),
  " */",
].join("\n");

const file = "hsptv-bbs-syntax-highlight.min.js";
export default {
  input: "src/index.js",
  output: ["dist", "docs/dist"].map((dir) => ({
    file: `${dir}/${file}`,
    format: "es",
    banner,
  })),
  plugins: [
    {
      name: "inline-theme",
      async load(id) {
        if (!id.endsWith(".css")) return null;
        const css = await readFile(id, "utf8");
        return `export default ${JSON.stringify(css)};`;
      },
    },
    terser({ maxWorkers: 1 }),
  ],
};
