import { readFile } from "node:fs/promises";
import terser from "@rollup/plugin-terser";

const file = "hsptv-bbs-syntax-highlight.min.js";
export default {
  input: "src/index.js",
  output: ["dist", "docs/dist"].map((dir) => ({ file: `${dir}/${file}`, format: "es" })),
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
