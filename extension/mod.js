import { highlight } from "./lib/highlight.js";

function enableSymbolNavigation(pre) {
  const occurrences = new Map();
  const definitions = new Map();
  const destinations = new Map();
  for (const span of pre.querySelectorAll(".hsp-variable, .hsp-function, .hsp-command, .hsp-module, .hsp-directive, .hsp-label-definition, .hsp-label-reference")) {
    const name = span.textContent.toLowerCase();
    if (!occurrences.has(name)) occurrences.set(name, []);
    occurrences.get(name).push(span);
    if (span.classList.contains("hsp-label-definition")) definitions.set(name, span);
  }
  for (const span of pre.querySelectorAll(".hsp-label-reference")) {
    const target = definitions.get(span.textContent.toLowerCase());
    if (target) destinations.set(span, target);
  }
  function mark(event) {
    const group = occurrences.get(event.target.textContent.toLowerCase());
    if (!group?.includes(event.target)) return;
    for (const span of group) span.classList.toggle("hsp-match", event.type === "mouseover");
  }
  pre.addEventListener("mouseover", mark);
  pre.addEventListener("mouseout", mark);
  pre.addEventListener("click", ({ target }) => {
    const destination = destinations.get(target);
    if (!destination) return;
    destinations.set(destination, target);
    destination.scrollIntoView({ block: "center", behavior: "smooth" });
  });
}

function addCopyButton(pre, source) {
  const button = pre.ownerDocument.createElement("button");
  button.type = "button";
  button.className = "hsp-copy";
  button.textContent = "コピー";
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(source);
      button.textContent = "コピーしました";
    } catch {
      const range = pre.ownerDocument.createRange();
      range.selectNodeContents(pre);
      const selection = pre.ownerDocument.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      button.textContent = "コードを選択しました。コピーしてください";
    }
  });
  pre.before(button);
}

export function applyMod(doc) {
  for (const pre of doc.querySelectorAll(".main pre:not(.hsp-bbs-code)")) {
    // 投稿フォームが付加する先頭の空行を除き、本文中の br は改行として残す。
    for (const br of pre.querySelectorAll("br")) br.replaceWith("\n");
    const source = pre.textContent.replace(/^\n+|\n+$/g, "");
    pre.textContent = source;
    highlight(pre);
    pre.classList.add("hsp-bbs-code");
    addCopyButton(pre, source);
    enableSymbolNavigation(pre);
  }
}
