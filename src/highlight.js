import { tokenize } from "./tokenize.js";

/**
 * 配色テーマの指定値
 * - `light`: ライトモード（既定）
 * - `dark`: ダークモード
 * - `auto`: OS の `prefers-color-scheme` 設定に連動
 * @typedef {"light" | "dark" | "auto"} HighlightTheme
 */

/**
 * `highlight()` / `highlightAll()` に渡す表示オプション
 * @typedef {Object} HighlightOptions
 * @property {HighlightTheme} [theme] 配色テーマ（指定時は `data-hsp-theme` 属性より優先）
 */

/**
 * コピーボタンの各状態に表示する文言セット
 * @typedef {Object} CopyLabels
 * @property {string} idle 通常時のボタンラベル
 * @property {string} copied クリップボードへのコピー成功時のメッセージ
 * @property {string} fallback Clipboard API 失敗時にテキスト選択へフォールバックした際の案内
 */

/**
 * 構文解析時に抽出した定義元およびツールチップ用のメタデータ
 * @typedef {Object} NavigationMetadata
 * @property {Map<string, HTMLElement>} symbolDefinitions 定義ディレクティブで宣言された識別子名（小文字）と定義要素のマップ
 * @property {Map<string, string>} macroTooltips `#define` / `#const` の識別子名（小文字）と整形済み定義テキストのマップ
 */

/**
 * `buildHighlightedFragment()` の戻り値
 * @typedef {Object} HighlightFragmentResult
 * @property {DocumentFragment} fragment 行単位の `<span class="hsp-line">` を収めた断片
 * @property {Map<string, HTMLElement>} symbolDefinitions 定義ディレクティブで宣言された識別子名（小文字）と定義要素のマップ
 * @property {Map<string, string>} macroTooltips `#define` / `#const` の識別子名（小文字）と整形済み定義テキストのマップ
 */

/**
 * コードブロック要素ごとに生成したコピーボタンの対応表
 * @type {WeakMap<HTMLPreElement, HTMLButtonElement>}
 */
const copyButtons = new WeakMap();

/**
 * 文書ごとに共有する定数・マクロ用ツールチップ要素の対応表
 * @type {WeakMap<Document, HTMLDivElement>}
 */
const tooltipElements = new WeakMap();

/**
 * コピー完了後のフィードバック表示を維持する時間（ミリ秒）
 * @type {number}
 */
const COPY_FEEDBACK_MS = 1500;

/**
 * マウスホバー開始から定数ポップアップを表示するまでの待機時間（ミリ秒）
 * @type {number}
 */
const TOOLTIP_DELAY_MS = 350;

/**
 * 定義元ジャンプの対象となるプリプロセッサ命令一覧
 * @type {Set<string>}
 */
const DEFINITION_DIRECTIVES = new Set([
  "#deffunc",
  "#defcfunc",
  "#modfunc",
  "#modcfunc",
  "#func",
  "#cfunc",
  "#define",
  "#const",
]);

/**
 * 定義ディレクティブと識別子名の間に挟まり得る修飾子一覧
 * @type {Set<string>}
 */
const DEFINITION_MODIFIERS = new Set(["global", "local", "ctype"]);

/**
 * 同名識別子のホバー強調対象となるトークン要素の CSS セレクター
 * @type {string}
 */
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
 * ブラウザーの言語設定に応じたコピーボタンの表示文言を返す
 * @returns {CopyLabels} 各状態のボタン文言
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
 * クリップボード API が使えない環境向けに、対象要素のテキスト全体を選択状態にする
 * @param {HTMLElement} element 選択対象の要素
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
 * 設定に従ってコードブロックの直後にコピーボタンを追加または削除する
 * @param {HTMLPreElement} pre コピー元の要素
 * @param {boolean} enabled ボタンを表示するかどうか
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
 * 文書ごとに共有する定数・マクロ用ツールチップ要素を取得または生成する
 * @param {Document} doc 対象文書
 * @returns {HTMLDivElement} ツールチップ要素
 */
function getTooltipElement(doc) {
  let tooltip = tooltipElements.get(doc);
  if (!tooltip) {
    tooltip = doc.createElement("div");
    tooltip.className = "hsp-tooltip";
    tooltip.setAttribute("role", "tooltip");
    tooltip.hidden = true;
    (doc.body ?? doc.documentElement).append(tooltip);
    if (typeof doc.addEventListener === "function") {
      doc.addEventListener("scroll", () => hideTooltip(doc), { capture: true, passive: true });
    }
    tooltipElements.set(doc, tooltip);
  }
  return tooltip;
}

/**
 * ツールチップをコードブロックのテーマに合わせ、対象要素の上または下へ配置して表示する
 * @param {HTMLElement} target ホバー対象のトークン要素
 * @param {string} text 表示する定義テキスト
 */
function showTooltip(target, text) {
  const doc = target.ownerDocument;
  const tooltip = getTooltipElement(doc);
  const pre = target.closest("pre");
  tooltip.classList.toggle("hsp-theme-dark", Boolean(pre?.classList.contains("hsp-theme-dark")));
  tooltip.classList.toggle("hsp-theme-auto", Boolean(pre?.classList.contains("hsp-theme-auto")));
  tooltip.textContent = text;
  tooltip.hidden = false;

  if (typeof target.getBoundingClientRect !== "function") return;
  const rect = target.getBoundingClientRect();
  const tipRect = tooltip.getBoundingClientRect();
  const margin = 8;
  const viewportWidth = doc.documentElement?.clientWidth ?? 0;
  const left = Math.max(
    margin,
    Math.min(rect.left, Math.max(margin, viewportWidth - tipRect.width - margin)),
  );
  const aboveTop = rect.top - tipRect.height - margin;
  const top = aboveTop >= margin ? aboveTop : rect.bottom + margin;
  tooltip.style.left = `${Math.round(left)}px`;
  tooltip.style.top = `${Math.round(top)}px`;
}

/**
 * 表示中のツールチップを非表示にする
 * @param {Document} doc 対象文書
 */
function hideTooltip(doc) {
  const tooltip = tooltipElements.get(doc);
  if (tooltip) tooltip.hidden = true;
}

/**
 * `#define` / `#const` の値テキストをツールチップ表示用に整形する
 * @param {string[]} parts 識別子以降に収集した字句テキスト配列
 * @returns {string} 余分な空白や継続行記号を整えた定義テキスト
 */
function formatMacroDefinition(parts) {
  return parts
    .join("")
    .replace(/\\[ \t]*\r?\n[ \t]*/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * 識別子のホバー強調、ラベルおよび定義元への往復ジャンプ、定数ポップアップを設定する
 * @param {DocumentFragment} fragment 色分け済みの行を含む断片
 * @param {boolean} labels ラベル・定義元への移動と定数ポップアップを有効にするかどうか
 * @param {NavigationMetadata} metadata 構文解析時に収集した定義情報
 */
function enableNavigation(fragment, labels, metadata) {
  /** @type {Map<string, HTMLElement[]>} */
  const occurrences = new Map();
  /** @type {Map<string, HTMLElement>} */
  const labelDefinitions = new Map();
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
    if (span.classList.contains("hsp-label-definition")) labelDefinitions.set(name, span);
  }

  /** @param {MouseEvent} event 同名の識別子を強調または解除するマウスイベント */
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

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let tooltipTimer;

  /** @param {MouseEvent} event 定数・マクロのポップアップ表示を予約するイベント */
  function scheduleTooltip(event) {
    if (!(event.currentTarget instanceof HTMLElement)) return;
    const target = event.currentTarget;
    const text = target.dataset.hspTooltip;
    if (!text) return;
    clearTimeout(tooltipTimer);
    tooltipTimer = setTimeout(() => showTooltip(target, text), TOOLTIP_DELAY_MS);
  }

  /** @param {Event} event 予約中または表示中のポップアップをキャンセルするイベント */
  function cancelTooltip(event) {
    clearTimeout(tooltipTimer);
    if (event.currentTarget instanceof HTMLElement) hideTooltip(event.currentTarget.ownerDocument);
  }

  /** @param {MouseEvent | KeyboardEvent} event 定義元への移動を開始する操作 */
  function jump(event) {
    if (event instanceof KeyboardEvent && event.key !== "Enter") return;
    if (!(event.currentTarget instanceof HTMLElement)) return;
    const from = event.currentTarget;
    const to = destinations.get(from);
    if (!to) return;
    event.preventDefault();
    clearTimeout(tooltipTimer);
    hideTooltip(from.ownerDocument);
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
   * 移動元要素に操作イベントと移動先を紐づける（同一リスナーの再登録は DOM 仕様上重複しない）
   * @param {HTMLElement} from 移動元の要素
   * @param {HTMLElement} to 操作時にフォーカスする要素
   */
  function connect(from, to) {
    destinations.set(from, to);
    from.tabIndex = 0;
    from.setAttribute("role", "link");
    from.addEventListener("click", jump);
    from.addEventListener("keydown", jump);
  }

  if (!labels) return;

  // ラベル参照（通常の *label および *@f / *@b）の移動先を文書順で接続する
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
      const definition = labelDefinitions.get(name);
      if (definition) connect(label, definition);
    }
  }

  // #deffunc / #define / #const 等で定義された識別子の参照元へジャンプとツールチップを接続する
  for (const [name, definition] of metadata.symbolDefinitions) {
    const tooltipText = metadata.macroTooltips.get(name);
    for (const span of occurrences.get(name) ?? []) {
      if (span === definition) continue;
      connect(span, definition);
      if (tooltipText) {
        span.dataset.hspTooltip = tooltipText;
        span.addEventListener("mouseenter", scheduleTooltip);
        span.addEventListener("mouseleave", cancelTooltip);
        span.addEventListener("click", cancelTooltip);
      }
    }
  }
}

/**
 * ソースコードを字句解析し、改行・空行を保持した行単位の DocumentFragment と定義情報を組み立てる
 * @param {Document} doc ノード生成に使う文書
 * @param {string} source 色分け対象の HSP ソースコード
 * @returns {HighlightFragmentResult} 行断片と定義メタデータ
 */
function buildHighlightedFragment(doc, source) {
  const fragment = doc.createDocumentFragment();
  const code = doc.createElement("span");
  code.className = "hsp-code";
  let line = doc.createElement("span");
  line.className = "hsp-line";
  code.append(line);
  fragment.append(code);

  /** @type {Map<string, HTMLElement>} */
  const symbolDefinitions = new Map();
  /** @type {Map<string, string>} */
  const macroTooltips = new Map();
  let pendingDirective = "";
  let capturingMacro = "";
  /** @type {string[]} */
  let macroParts = [];
  let previousNonWhitespace = "";

  const flushMacro = () => {
    if (!capturingMacro) return;
    const formatted = formatMacroDefinition(macroParts);
    if (formatted) macroTooltips.set(capturingMacro, formatted);
    capturingMacro = "";
    macroParts = [];
  };

  for (const { type, text } of tokenize(source)) {
    const lower = text.toLowerCase();
    /** @type {HTMLElement | null} */
    let createdSpan = null;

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
        if (!createdSpan) createdSpan = span;
      }
    }

    // 定義元ジャンプおよび #define / #const ポップアップ用のメタデータを収集する
    if (/^[\r\n]/.test(text)) {
      if (capturingMacro) {
        if (previousNonWhitespace === "\\") macroParts.push(text);
        else flushMacro();
      }
      pendingDirective = "";
      previousNonWhitespace = "";
      continue;
    }

    if (capturingMacro) {
      if (type !== "comment") macroParts.push(text);
    } else if (type === "directive") {
      pendingDirective = DEFINITION_DIRECTIVES.has(lower) ? lower : "";
    } else if (pendingDirective && createdSpan) {
      const isModifier =
        DEFINITION_MODIFIERS.has(lower) || (pendingDirective === "#const" && lower === "double");
      if (!isModifier && (type === "command" || type === "function" || type === "variable")) {
        if (!symbolDefinitions.has(lower)) symbolDefinitions.set(lower, createdSpan);
        if (pendingDirective === "#define" || pendingDirective === "#const") {
          capturingMacro = lower;
          macroParts = [];
        }
        pendingDirective = "";
      }
    } else if (text === ":" || text === "{" || text === "}") {
      pendingDirective = "";
    }

    if (type !== "comment" && /\S/.test(text)) previousNonWhitespace = lower;
  }
  flushMacro();

  return { fragment, symbolDefinitions, macroTooltips };
}

/**
 * `data-hsp-*` 属性の真偽値を読み取る（未指定の場合は既定値を返す）
 * @param {HTMLElement} pre 対象要素
 * @param {string} key `dataset` 上のキー名
 * @param {boolean} fallback 未指定時の既定値
 * @returns {boolean} 機能が有効であれば true
 */
function isFeatureEnabled(pre, key, fallback) {
  return pre.dataset[key] === undefined ? fallback : pre.dataset[key] !== "false";
}

/**
 * `data-hsp-theme` 属性または引数から適用するテーマを決定する
 * @param {HTMLPreElement} pre 対象要素
 * @param {HighlightOptions} [options] 呼び出し時に指定されたオプション
 * @returns {HighlightTheme} 適用するテーマ（未指定や不正値は `"light"`）
 */
function resolveTheme(pre, options) {
  const value = (options?.theme ?? pre.dataset.hspTheme ?? "light").toLowerCase();
  if (value === "dark" || value === "auto") return value;
  return "light";
}

/**
 * 元の空行と改行を保持してコードを描画し、要素の属性に応じた操作を設定する
 * @param {HTMLPreElement} pre HSP のソースコードを含む要素
 * @param {HighlightOptions} [options] テーマなどの表示オプション
 * @returns {void}
 */
export function highlight(pre, options) {
  const { fragment, symbolDefinitions, macroTooltips } = buildHighlightedFragment(
    pre.ownerDocument,
    pre.textContent ?? "",
  );
  const interactive = pre.classList.contains("hsp-interactive");
  const labels = isFeatureEnabled(pre, "hspLabels", interactive);
  const theme = resolveTheme(pre, options);

  pre.classList.toggle("hsp-numbered", isFeatureEnabled(pre, "hspLines", interactive));
  pre.classList.toggle("hsp-theme-dark", theme === "dark");
  pre.classList.toggle("hsp-theme-auto", theme === "auto");
  if (interactive || labels) {
    enableNavigation(fragment, labels, { symbolDefinitions, macroTooltips });
  }
  updateCopyButton(pre, isFeatureEnabled(pre, "hspCopy", false));

  pre.replaceChildren(fragment);
  pre.classList.add("hsp-highlighted");
}
