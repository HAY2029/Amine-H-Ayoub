// تدقيق: يقيس مدى الحبر الحقيقي داخل نطاق x لكل مربع، ويقارنه بالمربع الحالي.
// node tools/_audit-page.mjs 602
import { Jimp } from "jimp";
import fs from "node:fs";

const page = process.argv[2];
const data = JSON.parse(fs.readFileSync("src/data/shading/boxes-dump.json", "utf8"));
const boxes = data[`/pages/${page}.jpg`] || [];
const img = await Jimp.read(`public/pages/${page}.jpg`);
const { width: W, height: H } = img.bitmap;

const LUM = 120, MIN_INK = 2, GAP = 10;
function prof(x0, x1) {
  const p = new Int32Array(H);
  const a = Math.max(0, x0), z = Math.min(W - 1, x1);
  for (let y = 0; y < H; y++) {
    let n = 0;
    for (let x = a; x <= z; x++) {
      const q = img.getPixelColor(x, y);
      const r = (q >> 24) & 0xff, g = (q >> 16) & 0xff, b = (q >> 8) & 0xff;
      if (0.299 * r + 0.587 * g + 0.114 * b < LUM) n++;
    }
    p[y] = n;
  }
  return p;
}

console.log(`page ${page}  (${W}x${H})  boxes=${boxes.length}`);
for (const b of boxes) {
  const x0 = b.x, x1 = b.x + b.width - 1;
  const p = prof(x0, x1);
  const runs = [];
  let s = -1, last = -1, gap = 0;
  for (let y = 0; y < H; y++) {
    if (p[y] >= MIN_INK) { if (s < 0) s = y; last = y; gap = 0; }
    else if (s >= 0) { if (++gap > GAP) { runs.push([s, last]); s = -1; gap = 0; } }
  }
  if (s >= 0) runs.push([s, last]);
  const by0 = b.y, by1 = b.y + b.height - 1;
  const near = runs
    .filter(([a, z]) => z >= by0 - 70 && a <= by1 + 70)
    .map(([a, z]) => {
      const ov = Math.max(0, Math.min(z, by1) - Math.max(a, by0) + 1);
      const mark = a <= by0 && z >= by1 ? "=" : a > by0 ? "↓" : z < by1 ? "↑" : "~";
      return `${a}..${z}(h${z - a + 1},ov${ov})${mark}`;
    });
  console.log(`  س${b.surah}:${b.ayah} x=${b.x} box=${by0}..${by1}(h${b.height})  →  ${near.join(" | ")}`);
}
