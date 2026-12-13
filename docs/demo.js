import { highlight } from "./lib/index.js";

const editor = document.querySelector("#source");
const preview = document.querySelector("#preview");
const sample = document.querySelector("#sample");
const examples = {
  repeat: editor.defaultValue,
  label: `#const LIMIT 5
count = 0

*ee
    mes count
    count++
    if count < LIMIT : goto *ee
end`
};

function render() {
  preview.textContent = editor.value;
  highlight(preview);
}

function loadExample() {
  editor.value = examples[sample.value];
  render();
}

editor.addEventListener("input", render);
sample.addEventListener("change", loadExample);
document.querySelector("#reset").addEventListener("click", loadExample);
loadExample();
