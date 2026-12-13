import { tokenize } from "./tokenize.js";

/**
 * @typedef {"light" | "dark" | "auto"} HighlightTheme
 * @typedef {{ theme?: HighlightTheme }} HighlightOptions
 */

/** @type {WeakMap<HTMLPreElement, HTMLButtonElement>} */
const copyButtons = new WeakMap();
const COPY_FEEDBACK_MS = 1500;
const SYMBOL_SELECTOR = [
  ".hsp-command",
  ".hsp-function",
  ".hsp-variable",
  ".hsp-label-reference",
  ".hsp-label-definition",
  ".hsp-directive",
  ".hsp-module",
].join(", ");

/**
 * ブラウザーの言語設定に応じたコピーボタンの表示文言を返す。
 * @returns {{ idle: string, copied: string, fallback: string }} 各状態のボタン文言。
 */
function getCopyLabels() {
  const japanese = (navigator.language ?? "").toLowerCase().startsWith("ja");
  return japanese
    ? {
        idle: "コピー",
        copied: "コピーしました",
        fallback: "コードを選択しました。コピーしてください",
      }
    : {
        idle: "Copy",
        copied: "Copied",
        fallback: "Code selected. Press Ctrl+C or ⌘C.",
      };
}

/**
 * クリップボード API が使えない環境向けに、対象要素のテキスト全体を選択状態にする。
 * @param {HTMLElement} element 選択対象の要素。
 */
function selectElementContents(element) {
  const doc = element.ownerDocument;
  const range = doc.createRange();
  range.selectNodeContents(element);
  const selection = doc.getSelection();
  if (!selection) return;
  selection.removeAllRanges();
  selection.addRange(range);
}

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

  const labels = getCopyLabels();
  const button = pre.ownerDocument.createElement("button");
  button.type = "button";
  button.className = "hsp-copy";
  button.textContent = labels.idle;

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let resetTimer;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(pre.textContent ?? "");
      button.textContent = labels.copied;
    } catch {
      selectElementContents(pre);
      button.textContent = labels.fallback;
    }
    pre.classList.add("hsp-copy-feedback");
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
      button.textContent = labels.idle;
      pre.classList.remove("hsp-copy-feedback");
    }, COPY_FEEDBACK_MS);
  });

  pre.after(button);
  copyButtons.set(pre, button);
}

/**
 * 識別子のホバー強調と、ラベル参照から定義への往復操作を設定する。
 * @param {DocumentFragment} fragment 色分け済みの行を含む断片。
 * @param {boolean} labels ラベルへの移動を有効にするかどうか。
 */
function enableNavigation(fragment, labels) {
  /** @type {Map<string, HTMLElement[]>} */
  const occurrences = new Map();
  /** @type {Map<string, HTMLElement>} */
  const definitions = new Map();
  /** @type {Map<HTMLElement, HTMLElement>} */
  const destinations = new Map();

  const symbols = /** @type {NodeListOf<HTMLElement>} */ (
    fragment.querySelectorAll(SYMBOL_SELECTOR)
  );
  for (const span of symbols) {
    const name = (span.textContent ?? "").toLowerCase();
    const list = occurrences.get(name);
    if (list) list.push(span);
    else occurrences.set(name, [span]);
    if (span.classList.contains("hsp-label-definition")) definitions.set(name, span);
  }

  /** @param {MouseEvent} event 同名の識別子を強調または解除するマウスイベント。 */
  function mark(event) {
    if (!(event.currentTarget instanceof HTMLElement)) return;
    const symbol = event.currentTarget;
    const name = symbol.dataset.hspSymbol;
    if (!name) return;
    // `data-hsp-shared-symbols` が付いた pre 同士は、ページ内の別ブロックにも強調を共有する
    const group = symbol.closest("pre[data-hsp-shared-symbols]")
      ? symbol.ownerDocument.querySelectorAll(
          `pre[data-hsp-shared-symbols] [data-hsp-symbol="${CSS.escape(name)}"]`,
        )
      : (occurrences.get(name) ?? []);
    const active = event.type === "mouseenter";
    for (const span of group) span.classList.toggle("hsp-match", active);
  }

  for (const [name, group] of occurrences) {
    for (const span of group) {
      span.dataset.hspSymbol = name;
      span.addEventListener("mouseenter", mark);
      span.addEventListener("mouseleave", mark);
    }
  }

  /** @param {MouseEvent | KeyboardEvent} event ラベルの移動を開始する操作。 */
  function jump(event) {
    if (event instanceof KeyboardEvent && event.key !== "Enter") return;
    if (!(event.currentTarget instanceof HTMLElement)) return;
    const from = event.currentTarget;
    const to = destinations.get(from);
    if (!to) return;
    event.preventDefault();
    // 移動先から元の位置へ戻れるよう、逆方向のリンクを登録する
    connect(to, from);
    to.focus({ preventScroll: true });
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    to.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "center",
      inline: "nearest",
    });
    const targetLine = to.closest(".hsp-line");
    if (targetLine instanceof HTMLElement) {
      targetLine.classList.remove("hsp-jump-target");
      // 連続ジャンプ時にもハイライトアニメーションを再再生するためリフローを挟む
      void targetLine.offsetWidth;
      targetLine.classList.add("hsp-jump-target");
      targetLine.addEventListener(
        "animationend",
        () => targetLine.classList.remove("hsp-jump-target"),
        { once: true },
      );
    }
  }

  /**
   * 移動元ラベルに操作イベントと移動先を紐づける（同一リスナーの再登録は DOM 仕様上重複しない）。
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
  const allLabels = /** @type {NodeListOf<HTMLElement>} */ (
    fragment.querySelectorAll(".hsp-label-definition, .hsp-label-reference")
  );
  /** @type {HTMLElement | undefined} */
  let prevAnonymous;
  /** @type {HTMLElement[]} */
  const pendingForward = [];

  for (const label of allLabels) {
    const name = (label.textContent ?? "").toLowerCase();
    if (label.classList.contains("hsp-label-definition")) {
      if (name === "*@") {
        // 直前までに現れた *@f / *@forward の移動先をこの *@ に確定する
        for (const ref of pendingForward) connect(ref, label);
        pendingForward.length = 0;
        prevAnonymous = label;
      }
      continue;
    }
    if (name === "*@b" || name === "*@back") {
      if (prevAnonymous) connect(label, prevAnonymous);
    } else if (name === "*@f" || name === "*@forward") {
      pendingForward.push(label);
    } else {
      const definition = definitions.get(name);
      if (definition) connect(label, definition);
    }
  }
}

/**
 * ソースコードを字句解析し、改行・空行を保持した行単位の DocumentFragment を組み立てる。
 * @param {Document} doc ノード生成に使う文書。
 * @param {string} source 色分け対象の HSP ソースコード。
 * @returns {DocumentFragment} 行ごとの span を含む断片。
 */
function buildHighlightedFragment(doc, source) {
  const fragment = doc.createDocumentFragment();
  const code = doc.createElement("span");
  code.className = "hsp-code";
  let line = doc.createElement("span");
  line.className = "hsp-line";
  code.append(line);
  fragment.append(code);

  for (const { type, text } of tokenize(source)) {
    // 複数行コメント・複数行文字列の途中にある改行も分割して行番号と整合させる
    for (const part of text.split(/(\r\n|\r|\n)/)) {
      if (!part) continue;
      if (/^[\r\n]/.test(part)) {
        line = doc.createElement("span");
        line.className = "hsp-line";
        code.append(part, line);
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
  return fragment;
}

/**
 * `data-hsp-*` 属性の真偽値を読み取る。未指定の場合は既定値を返す。
 * @param {HTMLElement} pre 対象要素。
 * @param {string} key `dataset` 上のキー名。
 * @param {boolean} fallback 未指定時の既定値。
 * @returns {boolean} 機能が有効であれば true。
 */
function isFeatureEnabled(pre, key, fallback) {
  return pre.dataset[key] === undefined ? fallback : pre.dataset[key] !== "false";
}

/**
 * `data-hsp-theme` 属性または引数から適用するテーマを決定する。
 * @param {HTMLPreElement} pre 対象要素。
 * @param {HighlightOptions} [options] 呼び出し時に指定されたオプション。
 * @returns {HighlightTheme} 適用するテーマ（未指定や不正値は `"light"`）。
 */
function resolveTheme(pre, options) {
  const value = (options?.theme ?? pre.dataset.hspTheme ?? "light").toLowerCase();
  if (value === "dark" || value === "auto") return value;
  return "light";
}

/**
 * 元の空行と改行を保持してコードを描画し、要素の属性に応じた操作を設定する。
 * @param {HTMLPreElement} pre HSP のソースコードを含む要素。
 * @param {HighlightOptions} [options] テーマなどの表示オプション。
 * @returns {void}
 */
export function highlight(pre, options) {
  const fragment = buildHighlightedFragment(pre.ownerDocument, pre.textContent ?? "");
  const interactive = pre.classList.contains("hsp-interactive");
  const labels = isFeatureEnabled(pre, "hspLabels", interactive);
  const theme = resolveTheme(pre, options);

  pre.classList.toggle("hsp-numbered", isFeatureEnabled(pre, "hspLines", interactive));
  pre.classList.toggle("hsp-theme-dark", theme === "dark");
  pre.classList.toggle("hsp-theme-auto", theme === "auto");
  if (interactive || labels) enableNavigation(fragment, labels);
  updateCopyButton(pre, isFeatureEnabled(pre, "hspCopy", false));

  pre.replaceChildren(fragment);
  pre.classList.add("hsp-highlighted");
}
