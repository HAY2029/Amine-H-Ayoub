// ملخّص مقاطع الحبر حول مربع: يطبع المقاطع المتصلة (بداية-نهاية، متوسط الحبر) داخل نافذة.
// node tools/_rowdump.mjs <page> <surah> <ayah> [x0] [x1] [pad]
import { Jimp } from "jimp";
import fs from "node:fs";

const page = process.argv[2];
const surah = Number(process.argv[3]);
const ayah = Number(process.argv[4]);
const data = JSON.parse(fs.readFileSync("src/data/shading/boxes-dump.json", "utf8"));
const all = data[`/pages/${page}.jpg`] || [];
const boxes = all.filter((b) => b.surah === surah && b.ayah === ayah);
if (!boxes.length) { console.log("no box"); process.exit(1); }

const img = await Jimp.read(`public/pages/${page}.jpg`);
const { width: W, height: H } = img.bitmap;

const MIN_INK = 4;   // أقل عدد بكسلات في الصف ليُعدّ حبراً
const GAP = 4;       // صفوف فارغة تفصل مقطعين

for (const b of boxes) {
  const x0 = process.argv[5] ? Number(process.argv[5]) : Math.max(2, b.x);
  const x1 = process.argv[6] ? Number(process.argv[6]) : Math.min(W - 3, b.x + b.width - 1);
  const pad = process.argv[7] ? Number(process.argv[7]) : 60;
  const prof = new Int32Array(H);
  for (let y = 0; y < H; y++) {
    let n = 0;
    for (let x = x0; x <= x1; x++) {
      const q = img.getPixelColor(x, y);
      const r = (q >> 24) & 0xff, g = (q >> 16) & 0xff, b = (q >> 8) & 0xff;
      if (0.299 * r + 0.587 * g + 0.114 * b < 150) n++;
    }
    prof[y] = n;
  }
  const yA = Math.max(0, b.y - pad), yB = Math.min(H - 1, b.y + b.height + pad);
  const segs = [];
  let s = -1, lastI = -1, gap = 0, sum = 0;
  for (let y = yA; y <= yB; y++) {
    const has = prof[y] >= MIN_INK;
    if (has) { if (s < 0) { s = y; sum = 0; } lastI = y; sum += prof[y]; gap = 0; }
    else if (s >= 0) { if (++gap > GAP) { segs.push({ a: s, z: lastI, avg: Math.round(sum / (lastI - s + 1)) }); s = -1; } }
  }
  if (s >= 0) segs.push({ a: s, z: lastI, avg: Math.round(sum / (lastI - s + 1)) });
  console.log(`\n== س${b.surah}:${b.ayah}  x=${b.x} w=${b.width}  box[y=${b.y}..${b.y + b.height - 1}] h=${b.height}  xr=[${x0}..${x1}] ==`);
  for (const g of segs) {
    const mark = (g.a <= b.y && g.z >= b.y + b.height - 1) ? "  <= غطاء كامل" : "";
    console.log(`   seg y=${g.a}..${g.z} (h=${g.z - g.a + 1}) avg=${g.avg}${mark}`);
  }
}
