import { highlight } from "../src/highlight.js";

export function applyMod(doc) {
  for (const pre of doc.querySelectorAll(".main pre:not(.hsp-bbs-code)")) {
    // 投稿フォームが付加する先頭の空行を除き、本文中の br は改行として残す。
    for (const br of pre.querySelectorAll("br")) br.replaceWith("\n");
    const source = pre.textContent.replace(/^\n+|\n+$/g, "");
    pre.textContent = source;
    pre.classList.add("hsp-bbs-code", "hsp-interactive");
    pre.dataset.hspSharedSymbols = "";
    pre.dataset.hspCopy = "true";
    highlight(pre);

  }
}
