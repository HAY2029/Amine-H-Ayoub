// يطبع أبعاد كل صور الصفحات للتأكد من تجانسها.
import { Jimp } from "jimp";
import fs from "node:fs";

const dir = "public/pages";
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".jpg")).sort();
const dims = new Map();
for (const f of files) {
  const img = await Jimp.read(`${dir}/${f}`);
  const { width, height } = img.bitmap;
  const k = `${width}x${height}`;
  dims.set(k, (dims.get(k) || 0) + 1);
}
console.log("عدد الصور:", files.length);
for (const [k, n] of dims) console.log(`  ${k} → ${n} صفحة`);
