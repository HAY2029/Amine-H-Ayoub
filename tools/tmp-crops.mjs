import { Jimp } from "jimp";
import fs from "node:fs";
const data = JSON.parse(fs.readFileSync("tools/tmp-shots.json", "utf8")).out;
for (const item of data) {
  if (!item.geom || !item.geom.rects?.length) continue;
  const [iw, ih, ix, iy] = item.geom.img;
  const [rx, ry, rw, rh] = item.geom.rects[0];
  const sx = ix + (rx / 1260) * iw;
  const sy = iy + (ry / 1929) * ih;
  const sw = (rw / 1260) * iw;
  const sh = (rh / 1929) * ih;
  const pad = 70;
  const img = await Jimp.read(item.file);
  const cx = Math.max(0, Math.round(sx - pad));
  const cy = Math.max(0, Math.round(sy - pad));
  const cw = Math.min(img.bitmap.width - cx, Math.round(sw + pad * 2));
  const ch = Math.min(img.bitmap.height - cy, Math.round(sh + pad * 2));
  const c = img.clone().crop({ x: cx, y: cy, w: cw, h: ch });
  const scale = Math.min(3, 1000 / cw);
  c.resize({ w: Math.round(cw * scale) });
  const out = item.file.replace("tools/shot-", "tools/crop-");
  await c.write(out, { quality: 90 });
  console.log(out, `${cw}x${ch} -> x${Math.round(scale*100)}%`);
}
