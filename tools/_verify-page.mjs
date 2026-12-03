// يعرض لكل مربع على صفحة: نطاقه الحالي مقابل نطاق حبر السطر المكتشف، وΔ المركز.
// node tools/_verify-page.mjs 602
import { Jimp } from "jimp";
import fs from "node:fs";

const page = process.argv[2] || "602";
const PAD_Y = 4, TH = 26, TOL = 5, X0 = 48, X1 = 1212;
const data = JSON.parse(fs.readFileSync("src/data/shading/boxes-dump.json", "utf8"));
const img = await Jimp.read(`public/pages/${page}.jpg`);
const { width: W, height: H } = img.bitmap;
const prof = new Int32Array(H);
for (let y = 0; y < H; y++) {
  let n = 0;
  for (let x = X0; x <= X1; x++) {
    const p = img.getPixelColor(x, y);
    const r = (p >> 24) & 0xff, g = (p >> 16) & 0xff, b = (p >> 8) & 0xff;
    if (0.299 * r + 0.587 * g + 0.114 * b < 120) n++;
  }
  prof[y] = n;
}
const walk = (cy, dir) => {
  let y = Math.round(cy), gap = 0, last = y;
  while (true) {
    const ny = y + dir;
    if (ny <= 62 || ny >= H - 62) break;
    if (prof[ny] > TH) { y = ny; last = ny; gap = 0; } else { y = ny; if (++gap > TOL) break; }
  }
  return last;
};

const boxes = data[`/pages/${page}.jpg`] || [];
console.log(`page ${page}: ${boxes.length} boxes`);
for (const b of boxes) {
  const cy = b.y + b.height / 2;
  const top = walk(cy, -1), bot = walk(cy, 1);
  const detY = top - PAD_Y, detH = bot - top + 1 + PAD_Y * 2;
  const dCen = Math.round((detY + detH / 2) - cy);
  const flag = Math.abs(dCen) >= 9 ? "  ⚠" : "";
  console.log(`  س${b.surah}:${b.ayah} x=${b.x} w=${b.width}  box[y=${b.y},h=${b.height}]  band[y=${top}..${bot}]  →${
    Math.abs(dCen) >= 9 ? ` new[y=${detY},h=${detH}]` : " ok"} Δc=${dCen}${flag}`);
}
