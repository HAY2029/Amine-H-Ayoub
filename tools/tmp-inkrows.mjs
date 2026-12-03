import { Jimp } from "jimp";
import fs from "node:fs";
const data = JSON.parse(fs.readFileSync("boxes-dump.json","utf8"));

const inkProfile = (img) => {
  const { width, height, data: px } = img.bitmap;
  const rows = [];
  for (let y = 0; y < height; y++) {
    let n = 0;
    for (let x = 40; x < 1220; x++) {
      const i = (y * width + x) * 4;
      const r = px[i], g = px[i+1], b = px[i+2];
      const lum = 0.299*r + 0.587*g + 0.114*b;
      // الحبر الداكن (نص) أو الملوّن الغامق، مع تجاهل الخلفية الكريمية
      if (lum < 120) n++;
    }
    rows.push(n);
  }
  return rows;
};

for (const page of process.argv.slice(2)) {
  const img = await Jimp.read(`public/pages/${page}.jpg`);
  const prof = inkProfile(img);
  const TH = 6;
  const bands = [];
  let start = -1;
  for (let y = 0; y < prof.length; y++) {
    if (prof[y] > TH) { if (start < 0) start = y; }
    else if (start >= 0) {
      if (y - start >= 6) bands.push([start, y-1]);
      start = -1;
    }
  }
  if (start >= 0) bands.push([start, prof.length-1]);
  console.log(`\n=== page ${page} : ${bands.length} ink bands ===`);
  console.log(bands.map(([a,b]) => `${a}-${b}(h${b-a+1})`).join("  "));
  const boxes = data[`/pages/${page}.jpg`] || [];
  const byY = new Map();
  for (const b of boxes) {
    const k = `${b.y}-${b.y+b.height-1}`;
    if (!byY.has(k)) byY.set(k, []);
    byY.get(k).push(`${b.surah}:${b.ayah}`);
  }
  console.log("--- box row bands (stored) ---");
  for (const [k, v] of byY) console.log(`  boxY ${k}  -> ${v.join(", ")}`);
}
