import { tokenize } from "./tokenize.js";

/** Highlight one pre element. Its text, including blank lines, remains copyable. */
export function highlight(pre) {
  const doc = pre.ownerDocument;
  const fragment = doc.createDocumentFragment();
  let line = doc.createElement("span");
  line.className = "hsp-line";
  fragment.append(line);

  for (const { type, text } of tokenize(pre.textContent)) {
    for (const part of text.split(/(\r\n|\r|\n)/)) {
      if (!part) continue;
      if (/^[\r\n]/.test(part)) {
        line = doc.createElement("span");
        line.className = "hsp-line";
        fragment.append(part, line);
      } else if (type === "plain") {
        line.append(part);
      } else {
        const span = doc.createElement("span");
        span.className = `hsp-${type}`;
        span.textContent = part;
        line.append(span);
      }
    }
  }
  pre.replaceChildren(fragment);
  pre.classList.add("hsp-highlighted");
}
