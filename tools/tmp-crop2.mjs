import { Jimp } from "jimp";
const spec = [
  ["602", 1230, 1929, "masad"],
  ["603", 1240, 1929, "nas"],
  ["600", 200, 1000, "page600"],
  ["581", 200, 1000, "page581"],
];
for (const [page, y, y2, tag] of spec) {
  const img = await Jimp.read(`tools/tmp-boxes-${page}.png`);
  const c = img.clone().crop({ x: 0, y, w: 1260, h: Math.min(y2, 1929) - y });
  c.resize({ w: 980 });
  await c.write(`tools/tmp-v-${tag}.jpg`, { quality: 85 });
  console.log(`tools/tmp-v-${tag}.jpg`);
}
