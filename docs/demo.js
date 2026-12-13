import { highlight } from "./dist/hsptv-bbs-syntax-highlight.min.js";

const editor = document.querySelector("#source");
const preview = document.querySelector("#preview");
const sample = document.querySelector("#sample");
const theme = document.querySelector("#theme");
const layout = document.querySelector("#layout");
const workbench = document.querySelector("#workbench");
const examples = {
  repeat: editor.defaultValue,
  label: `#const LIMIT 5
count = 0

*ee
    mes count
    count++
    if count < LIMIT : goto *ee
end`,
  psetf: `// psetにアンチエイリアスをかける
//
// psetの引数に実数を入れてアンチエイリアスをかけるpsetfを定義します。
// 線形補間してます。
//
// by natade
// address & url  https://twitter.com/natadea
//
// license -> NYSL http://www.kmonos.net/nysl/

#module "m_psetf"

#define FIXEDPOINT_BIT			12
#const  FIXEDPOINT_NUM			1 << FIXEDPOINT_BIT
#define MREF_RESOURCE_ID_VRAM	66
#define BITMASK_MULTIPLE_OF_4	0xFFFFFFFC
#define BYTESIZE_RGB			3
#define ctype MULTIPLE_OF_4(%1)				(%1 + 3) & BITMASK_MULTIPLE_OF_4
#define ctype PSETF_LERP(%1, %2, %3)		((((%2 - %1) * %3) >> FIXEDPOINT_BIT) + %1)
#define PSETF_SETCOLOR(%1, %2)				c = peek(vram, address):poke vram, address, PSETF_LERP(c, %1, %2):address++
#define PSETF_SETRGB(%1)					PSETF_SETCOLOR b, %1:PSETF_SETCOLOR g, %1:PSETF_SETCOLOR r, %1
#define ctype IS_WITHIN_WINDOW(%1, %2)		( (0 <= (%1)) && ((%1) < ginfo_sx) && (0 <= (%2)) && ((%2) < ginfo_sy) )
#define PSETF_NORMALIZE(%1, %2, %3, %4)		inv = 1.0 / (%1 + %2 + %3 + %4):%1 *= inv:%2 *= inv:%3 *= inv:%4 *= inv
#define PSETF_TO_FIXEDPOINT(%1)				%1 = int(%1 * FIXEDPOINT_NUM)
#define PSETF_FLOOR(%1, %2)					if(%2 >= 0) { %1 = int(%2) } else { %1 = int(%2 - 1.0) }

#deffunc psetf double fx, double fy
	r = ginfo_r : g = ginfo_g : b = ginfo_b
	mref vram, MREF_RESOURCE_ID_VRAM
	width_size = MULTIPLE_OF_4(ginfo_sx * BYTESIZE_RGB)
	PSETF_FLOOR ix, fx
	PSETF_FLOOR iy, fy
	u = fx - ix		: v = fy - iy
	r1 = (1.0 - u) * (1.0 - v)
	r2 = u * (1.0 - v)
	r3 = (1.0 - u) * v
	r4 = u * v
	PSETF_NORMALIZE r1, r2, r3, r4
	PSETF_TO_FIXEDPOINT r1
	PSETF_TO_FIXEDPOINT r2
	PSETF_TO_FIXEDPOINT r3
	PSETF_TO_FIXEDPOINT r4

	address = (ginfo_winy - 1 - iy) * width_size + ix * BYTESIZE_RGB
	if(IS_WITHIN_WINDOW(ix, iy))			{ PSETF_SETRGB r1 } else { address += BYTESIZE_RGB }
	if(IS_WITHIN_WINDOW(ix + 1, iy)) 		{ PSETF_SETRGB r2 } else { address += BYTESIZE_RGB }
	address -= width_size + BYTESIZE_RGB + BYTESIZE_RGB
	if(IS_WITHIN_WINDOW(ix, iy + 1))		{ PSETF_SETRGB r3 } else { address += BYTESIZE_RGB }
	if(IS_WITHIN_WINDOW(ix + 1, iy + 1))	{ PSETF_SETRGB r4 }
	return
#global


#const bunkatsu		200
#const delta		2.0 * M_PI / bunkatsu
#const haba			10.0

screen 0, 800, 600

repeat
	wait 1

	redraw 0

	color 0, 0, 32
	boxf
	color 255, 255, 255

	h = 0.0
	as = 0.5 * cnt
	repeat 20
		a = as
		repeat bunkatsu
			a += delta
			x = cos(a) * h + 0.25 * ginfo_sx
			y = sin(a) * h + 0.5 * ginfo_sy
			pset x, y
			x = cos(a) * h + 0.75 * ginfo_sx
			psetf x, y
		loop
		h += haba
	loop

	redraw 1

loop`,
};

function render() {
  for (const option of document.querySelectorAll("#features input")) {
    preview.dataset[option.dataset.option] = String(option.checked);
  }
  preview.dataset.hspTheme = theme.value;
  workbench.dataset.layout = layout.value;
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
