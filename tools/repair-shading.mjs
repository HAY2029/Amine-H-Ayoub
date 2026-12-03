// تدقيق رأسٍ لمربعات التظليل مقابل حبر الصورة (طريقة عتبة الحبر القوي + فجوة محدودة،
// مغلّفة بجوار القمم لمنع دمج سطرين).
//   node tools/repair-shading.mjs            # تقرير فقط
//   node tools/repair-shading.mjs --fix      # كتابة التصحيحات في الملفات الثلاثة
import { Jimp } from "jimp";
import fs from "node:fs";
import path from "node:path";

const FIX = process.argv.includes("--fix");
const PAD_Y = 4;
const MIN_DELTA = 9;
const MAX_BOX_H = 165;
const TH = 26;      // حبر قوي
const TOL = 5;      // صفوف فارغة مسموحة داخل السطر
const X0 = 48, X1 = 1212;

const TARGETS = [
  "ملف_التظليل/shading_data.json",
  "boxes-dump.json",
  "src/data/shading/boxes-dump.json",
];

const data = JSON.parse(fs.readFileSync(TARGETS[2], "utf8"));

async function profile(file) {
  const img = await Jimp.read(file);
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
  return { W, H, prof };
}

function walk(prof, H, cy, dir) {
  let y = Math.round(cy), gap = 0, lastInk = y;
  while (true) {
    const ny = y + dir;
    if (ny <= 62 || ny >= H - 62) break;
    if (prof[ny] > TH) { y = ny; lastInk = ny; gap = 0; }
    else { y = ny; if (++gap > TOL) break; }
  }
  return lastInk;
}

const changes = [];
let scanned = 0, skipped = 0, moved = 0;

for (const [src, boxes] of Object.entries(data)) {
  if (!src.startsWith("/pages/")) continue;
  const name = src.split("/").pop();
  const file = path.join("public/pages", name);
  if (!fs.existsSync(file)) continue;
  const { H, prof } = await profile(file);
  for (const b of boxes) {
    scanned++;
    if (b.height > MAX_BOX_H) { skipped++; continue; }
    const cy = b.y + b.height / 2;
    const top = walk(prof, H, cy, -1);
    const bot = walk(prof, H, cy, 1);
    const h = bot - top + 1;
    if (h < 30 || h > MAX_BOX_H) { skipped++; continue; }
    const newY = Math.max(0, top - PAD_Y);
    const newH = Math.min(H - newY, h + PAD_Y * 2);
    const delta = Math.round((newY + newH / 2) - cy);
    if (Math.abs(delta) < MIN_DELTA) continue;
    changes.push({ src, surah: b.surah, ayah: b.ayah, oldY: b.y, oldH: b.height, newY, newH, delta });
    if (FIX) { b.y = newY; b.height = newH; }
    moved++;
  }
}

console.log(`scanned=${scanned} moved=${moved} skipped=${skipped}`);
for (const c of changes) {
  console.log(`  ${c.src} س${c.surah}:${c.ayah}  y ${c.oldY}(h${c.oldH}) → ${c.newY}(h${c.newH})  Δ=${c.delta > 0 ? "+" : ""}${c.delta}`);
}

if (FIX && changes.length) {
  const json = JSON.stringify(data);
  for (const t of TARGETS) { fs.writeFileSync(t, json); console.log("wrote", t, (json.length / 1024).toFixed(1) + "KB"); }
}
