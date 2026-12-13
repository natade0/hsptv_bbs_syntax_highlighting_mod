import theme from "./highlight.css";
import { highlight as render } from "./highlight.js";
export { tokenize } from "./tokenize.js";

export function highlight(pre) {
  const doc = pre.ownerDocument;
  if (!doc.querySelector("style[data-hsptv-bbs-theme]")) {
    const style = doc.createElement("style");
    style.dataset.hsptvBbsTheme = "";
    style.textContent = theme;
    doc.head.append(style);
  }
  render(pre);
}

/** Apply the bundled theme and highlight matching pre elements in a document. */
export function highlightAll(className = "language-hsp", doc = document) {
  for (const pre of doc.querySelectorAll(`pre.${CSS.escape(className)}`)) highlight(pre);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => highlightAll(), { once: true });
  } else {
    highlightAll();
  }
}
