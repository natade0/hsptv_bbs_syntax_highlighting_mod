import { highlight } from "./dist/hsptv-bbs-syntax-highlight.min.js";

const editor = document.querySelector("#source");
const preview = document.querySelector("#preview");
const sample = document.querySelector("#sample");
const theme = document.querySelector("#theme");
const examples = {
  repeat: editor.defaultValue,
  label: `#const LIMIT 5
count = 0

*ee
    mes count
    count++
    if count < LIMIT : goto *ee
end`,
};

function render() {
  for (const option of document.querySelectorAll("#features input")) {
    preview.dataset[option.dataset.option] = String(option.checked);
  }
  preview.dataset.hspTheme = theme.value;
  preview.textContent = editor.value;
  highlight(preview);
}

function loadExample() {
  editor.value = examples[sample.value];
  render();
}

editor.addEventListener("input", render);
document.querySelector("#features").addEventListener("change", render);
sample.addEventListener("change", loadExample);
document.querySelector("#reset").addEventListener("click", loadExample);
loadExample();
