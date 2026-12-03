import { Jimp } from "jimp";
const spec = [
  ["601", 180, 900, "p601a"],
  ["601", 1200, 1800, "p601b"],
  ["590", 150, 700, "p590"],
  ["584", 150, 560, "p584"],
];
for (const [page, y, y2, tag] of spec) {
  const img = await Jimp.read(`tools/tmp-boxes-${page}.png`);
  const c = img.clone().crop({ x: 0, y, w: 1260, h: Math.min(y2, 1929) - y });
  c.resize({ w: 980 });
  await c.write(`tools/tmp-w-${tag}.jpg`, { quality: 85 });
  console.log(`tools/tmp-w-${tag}.jpg`);
}
