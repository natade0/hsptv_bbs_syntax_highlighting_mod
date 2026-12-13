import theme from "./highlight.css";
import { highlight as render } from "./highlight.js";
export { tokenize } from "./tokenize.js";

/**
 * 要素が属する文書にテーマを一度だけ追加し、HSP コードを色分けする。
 * @param {HTMLPreElement} pre 表示を更新するコードブロック。
 * @returns {void}
 */
export function highlight(pre) {
  const doc = pre.ownerDocument;
  if (!doc.querySelector("style[data-hsptv-bbs-theme]")) {
    const style = doc.createElement("style");
    style.dataset.hsptvBbsTheme = "";
    style.textContent = theme;
    (doc.head ?? doc.documentElement).append(style);
  }
  render(pre);
}

/**
 * 指定したクラスを持つ文書内のすべての pre 要素を色分けする。
 * @param {string} [className="language-hsp"] 先頭にドットを付けないクラス名。
 * @param {Document} [doc=document] コードブロックを検索する文書。
 * @returns {void}
 */
export function highlightAll(className = "language-hsp", doc = document) {
  const elements = /** @type {NodeListOf<HTMLPreElement>} */ (
    doc.querySelectorAll(`pre.${CSS.escape(className)}`)
  );
  for (const pre of elements) highlight(pre);
}

// ブラウザー環境ではモジュール読み込み時に既定クラス（language-hsp）を自動で色分けする
if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => highlightAll(), { once: true });
  } else {
    highlightAll();
  }
}
