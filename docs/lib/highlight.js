import { tokenize } from "./tokenize.js";

function enableNavigation(fragment) {
  const occurrences = new Map();
  const definitions = new Map();
  const destinations = new Map();
  for (const span of fragment.querySelectorAll(".hsp-command, .hsp-function, .hsp-variable, .hsp-label-reference, .hsp-label-definition, .hsp-directive, .hsp-module")) {
    const name = span.textContent.toLowerCase();
    if (!occurrences.has(name)) occurrences.set(name, []);
    occurrences.get(name).push(span);
    if (span.classList.contains("hsp-label-definition")) definitions.set(name, span);
  }
  function mark(event) {
    const name = event.currentTarget.textContent.toLowerCase();
    for (const span of occurrences.get(name)) span.classList.toggle("hsp-match", event.type === "mouseenter");
  }
  for (const group of occurrences.values()) {
    for (const span of group) {
      span.addEventListener("mouseenter", mark);
      span.addEventListener("mouseleave", mark);
    }
  }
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
  function connect(from, to) {
    destinations.set(from, to);
    from.tabIndex = 0;
    from.setAttribute("role", "link");
    from.addEventListener("click", jump);
    from.addEventListener("keydown", jump);
  }
  for (const reference of fragment.querySelectorAll(".hsp-label-reference")) {
    const definition = definitions.get(reference.textContent.toLowerCase());
    if (definition) connect(reference, definition);
  }
}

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
  if (pre.classList.contains("hsp-interactive")) enableNavigation(fragment);
  pre.replaceChildren(fragment);
  pre.classList.add("hsp-highlighted");
}
