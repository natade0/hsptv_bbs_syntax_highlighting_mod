import { tokenize } from "./tokenize.js";

const copyButtons = new WeakMap();

/**
 * 設定に従ってコードブロックの直後にコピーボタンを追加または削除する。
 * @param {HTMLPreElement} pre コピー元の要素。
 * @param {boolean} enabled ボタンを表示するかどうか。
 */
function updateCopyButton(pre, enabled) {
  const existing = copyButtons.get(pre);
  if (!enabled) {
    existing?.remove();
    copyButtons.delete(pre);
    return;
  }
  if (existing?.isConnected) return;
  const button = pre.ownerDocument.createElement("button");
  button.type = "button";
  button.className = "hsp-copy";
  const japanese = navigator.language.toLowerCase().startsWith("ja");
  const label = japanese ? "コピー" : "Copy";
  let resetTimer;
  button.textContent = label;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(pre.textContent);
      button.textContent = japanese ? "コピーしました" : "Copied";
    } catch {
      const range = pre.ownerDocument.createRange();
      range.selectNodeContents(pre);
      const selection = pre.ownerDocument.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      button.textContent = japanese
        ? "コードを選択しました。コピーしてください"
        : "Code selected. Press Ctrl+C or ⌘C.";
    }
    pre.classList.add("hsp-copy-feedback");
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
      button.textContent = label;
      pre.classList.remove("hsp-copy-feedback");
    }, 1500);
  });
  pre.after(button);
  copyButtons.set(pre, button);
}

/**
 * 識別子の強調と、ラベル参照から定義への往復操作を設定する。
 * @param {DocumentFragment} fragment 色分け済みの行を含む断片。
 * @param {boolean} labels ラベルへの移動を有効にするかどうか。
 */
function enableNavigation(fragment, labels) {
  const occurrences = new Map();
  const definitions = new Map();
  const destinations = new Map();
  for (const span of fragment.querySelectorAll(
    ".hsp-command, .hsp-function, .hsp-variable, .hsp-label-reference, .hsp-label-definition, .hsp-directive, .hsp-module",
  )) {
    const name = span.textContent.toLowerCase();
    if (!occurrences.has(name)) occurrences.set(name, []);
    occurrences.get(name).push(span);
    if (span.classList.contains("hsp-label-definition")) definitions.set(name, span);
  }
  /** @param {MouseEvent} event 同名の識別子を強調または解除するマウスイベント。 */
  function mark(event) {
    const name = event.currentTarget.textContent.toLowerCase();
    const symbol = event.currentTarget;
    const group = symbol.closest("pre[data-hsp-shared-symbols]")
      ? symbol.ownerDocument.querySelectorAll(
          `pre[data-hsp-shared-symbols] [data-hsp-symbol="${CSS.escape(name)}"]`,
        )
      : occurrences.get(name);
    for (const span of group) span.classList.toggle("hsp-match", event.type === "mouseenter");
  }
  for (const group of occurrences.values()) {
    for (const span of group) {
      span.dataset.hspSymbol = span.textContent.toLowerCase();
      span.addEventListener("mouseenter", mark);
      span.addEventListener("mouseleave", mark);
    }
  }
  /** @param {MouseEvent|KeyboardEvent} event ラベルの移動を開始する操作。 */
  function jump(event) {
    if (event.type === "keydown" && event.key !== "Enter") return;
    const from = event.currentTarget;
    const to = destinations.get(from);
    if (!to) return;
    event.preventDefault();
    connect(to, from);
    to.focus({ preventScroll: true });
    to.scrollIntoView({ block: "center", inline: "nearest" });
  }
  /**
   * @param {HTMLElement} from 移動元のラベル。
   * @param {HTMLElement} to 操作時にフォーカスするラベル。
   */
  function connect(from, to) {
    destinations.set(from, to);
    from.tabIndex = 0;
    from.setAttribute("role", "link");
    from.addEventListener("click", jump);
    from.addEventListener("keydown", jump);
  }
  if (!labels) return;
  for (const reference of fragment.querySelectorAll(".hsp-label-reference")) {
    const definition = definitions.get(reference.textContent.toLowerCase());
    if (definition) connect(reference, definition);
  }
}

/**
 * 元の空行と改行を保持してコードを描画し、要素の属性に応じた操作を設定する。
 * @param {HTMLPreElement} pre HSP のソースコードを含む要素。
 * @returns {void}
 */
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
  const interactive = pre.classList.contains("hsp-interactive");
  const enabled = (key, fallback) =>
    pre.dataset[key] === undefined ? fallback : pre.dataset[key] !== "false";
  const labels = enabled("hspLabels", interactive);
  pre.classList.toggle("hsp-numbered", enabled("hspLines", interactive));
  if (interactive || labels) enableNavigation(fragment, labels);
  updateCopyButton(pre, enabled("hspCopy", false));
  pre.replaceChildren(fragment);
  pre.classList.add("hsp-highlighted");
}
