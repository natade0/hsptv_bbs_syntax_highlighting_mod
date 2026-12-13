import { highlight } from "./lib/highlight.js";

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
    pre.classList.add("hsp-bbs-code", "hsp-interactive");
    highlight(pre);
    addCopyButton(pre, source);
  }
}
