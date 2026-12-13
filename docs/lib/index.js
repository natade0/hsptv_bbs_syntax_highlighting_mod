import { highlight } from "./highlight.js";
export { highlight };
export { tokenize } from "./tokenize.js";

/** Apply the bundled theme and highlight matching pre elements in a document. */
export function highlightAll(className = "language-hsp", doc = document) {
  const blocks = doc.querySelectorAll(`pre.${CSS.escape(className)}`);
  if (!blocks.length) return;
  const href = new URL("./highlight.css", import.meta.url).href;
  if (![...doc.querySelectorAll('link[rel="stylesheet"]')].some(link => link.href === href)) {
    const link = doc.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    doc.head.append(link);
  }
  for (const pre of blocks) highlight(pre);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => highlightAll(), { once: true });
  } else {
    highlightAll();
  }
}
