import { Jimp } from "jimp";
const spec = [
  ["602", 1370, 1929, "f602"],
  ["603", 1240, 1929, "f603"],
  ["601", 1400, 1929, "f601"],
  ["600", 480, 1200, "f600"],
];
for (const [page, y, y2, tag] of spec) {
  const img = await Jimp.read(`tools/tmp-boxes-${page}.png`);
  const c = img.clone().crop({ x: 0, y, w: 1260, h: Math.min(y2, 1929) - y });
  c.resize({ w: 1000 });
  await c.write(`tools/tmp-x-${tag}.jpg`, { quality: 86 });
}
console.log("done");
