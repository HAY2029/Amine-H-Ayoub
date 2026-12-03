// فحص شامل: لكل مربع، يقيس نطاق الحبر الحقيقي داخل مدى x الخاص بالمربع،
// ويقارنه بـ (y,height) الحالي. يطبع كل مربع انحرافه > التوليرانس.
// node tools/_refit-scan.mjs [tolY] [page]
import { Jimp } from "jimp";
import fs from "node:fs";

const TOL = Number(process.argv[2] || 12);
const ONLY = process.argv[3] || null;

const LUM = 120;     // عتبة الحبر (120 يستبعد نسيج الورق)
const MIN_INK = 3;   // أدنى بكسلات ليُعدّ الصف حبراً
const GAP = 14;      // فجوة مسموحة داخل السطر
const PAD = 6;       // الهامش المرغوب

const data = JSON.parse(fs.readFileSync("src/data/shading/boxes-dump.json", "utf8"));
const pages = Object.keys(data).filter((k) => k.startsWith("/pages/") && (!ONLY || k.includes(`/${ONLY}.`)));

let total = 0, bad = 0;
const out = {};

for (const key of pages) {
  const page = key.match(/(\d+)\.jpg/)[1];
  let img;
  try { img = await Jimp.read(`public/pages/${page}.jpg`); } catch { continue; }
  const { width: W, height: H } = img.bitmap;

  // صورة الحبر: 1 لكل بكسل داكن
  const ink = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const q = img.getPixelColor(x, y);
      const r = (q >> 24) & 0xff, g = (q >> 16) & 0xff, b = (q >> 8) & 0xff;
      if (0.299 * r + 0.587 * g + 0.114 * b < LUM) ink[y * W + x] = 1;
    }
  }
  // prefix sums لكل صف: pref[y*(W+1)+x] = عدد الحبر في الصف y حتى x (حصري)
  const pref = new Uint16Array(H * (W + 1));
  for (let y = 0; y < H; y++) {
    const rowOff = y * W, pOff = y * (W + 1);
    let acc = 0;
    for (let x = 0; x < W; x++) { pref[pOff + x] = acc; acc += ink[rowOff + x]; }
    pref[pOff + W] = acc;
  }
  const profIn = (x0, x1) => {
    const p = new Int32Array(H);
    const a = Math.max(0, x0), b = Math.min(W - 1, x1);
    for (let y = 0; y < H; y++) { const o = y * (W + 1); p[y] = pref[o + b + 1] - pref[o + a]; }
    return p;
  };

  const boxes = data[key];
  for (const b of boxes) {
    total++;
    const x0 = b.x, x1 = b.x + b.width - 1;
    const prof = profIn(x0, x1);
    // مقاطع الحبر
    const segs = [];
    let s = -1, last = -1, gap = 0;
    for (let y = 0; y < H; y++) {
      const has = prof[y] >= MIN_INK;
      if (has) { if (s < 0) s = y; last = y; gap = 0; }
      else if (s >= 0) { if (++gap > GAP) { segs.push([s, last]); s = -1; } }
    }
    if (s >= 0) segs.push([s, last]);
    if (!segs.length) { bad++; (out[page] ||= []).push({ ...b, note: "لا حبر في المدى" }); continue; }

    // اختر المقطع بأكبر تقاطع مع [b.y, b.y+b.height-1]، وإلا الأقرب للمركز
    const by0 = b.y, by1 = b.y + b.height - 1, bc = (by0 + by1) / 2;
    let best = null, bestScore = -1;
    for (const [a, z] of segs) {
      const ov = Math.max(0, Math.min(z, by1) - Math.max(a, by0) + 1);
      const dist = Math.abs((a + z) / 2 - bc);
      const score = ov * 1000 - dist;
      if (score > bestScore) { bestScore = score; best = [a, z]; }
    }
    const [a, z] = best;
    const newY = Math.max(0, a - PAD), newH = z - a + 1 + PAD * 2;
    const dy = newY - b.y, dh = newH - b.height;
    if (Math.abs(dy) > TOL || Math.abs(dh) > TOL) {
      bad++;
      (out[page] ||= []).push({ surah: b.surah, ayah: b.ayah, x: b.x, w: b.width, y: b.y, h: b.height, ny: newY, nh: newH, dy, dh, seg: `${a}..${z}` });
    }
  }
}

console.log(`total=${total} bad=${bad} (tol=${TOL})`);
for (const [page, list] of Object.entries(out).sort((a, b) => Number(a[0]) - Number(b[0]))) {
  console.log(`\n— صفحة ${page} (${list.length})`);
  for (const c of list) {
    if (c.note) { console.log(`   س${c.surah}:${c.ayah} x=${c.x} ${c.note}`); continue; }
    console.log(`   س${c.surah}:${c.ayah} x=${c.x} w=${c.w}  box[y=${c.y},h=${c.h}] → seg ${c.seg}  new[y=${c.ny},h=${c.nh}]  Δy=${c.dy} Δh=${c.dh}`);
  }
}
