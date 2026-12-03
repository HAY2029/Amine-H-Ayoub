import { Jimp } from "jimp";
const spec = [
  ["602", 1380, 1929],
  ["603", 1240, 1929],
  ["601", 150, 900],
  ["581", 150, 1000],
];
for (const [page, y, y2] of spec) {
  const img = await Jimp.read(`tools/tmp-boxes-${page}.png`);
  const c = img.clone().crop({ x: 0, y, w: 1260, h: Math.min(y2, 1929) - y });
  c.resize({ w: 1000 });
  await c.write(`tools/tmp-crop-${page}-${y}.jpg`, { quality: 84 });
  console.log(`tools/tmp-crop-${page}-${y}.jpg`);
}
