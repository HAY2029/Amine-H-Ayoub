// يقارن المربع القديم (أحمر) بالجديد (أخضر) لسورة المسد، مكبّراً، لفحص التطابق بصرياً.
// node tools/tmp-masad-crop.mjs
import { Jimp } from "jimp";

const CROP = { x: 40, y: 1440, w: 1180, h: 190 };
const SCALE = 2;

const img = await Jimp.read("public/pages/602.jpg");
const crop = img.crop({ x: CROP.x, y: CROP.y, w: CROP.w, h: CROP.h }).scale(SCALE);
const W = crop.bitmap.width, H = crop.bitmap.height;

const RED = 0xff0000ff, GREEN = 0x00bb00ff;

function drawBox(bx, by, bw, bh, color) {
  const x0 = Math.round((bx - CROP.x) * SCALE), y0 = Math.round((by - CROP.y) * SCALE);
  const x1 = Math.round((bx + bw - CROP.x) * SCALE), y1 = Math.round((by + bh - CROP.y) * SCALE);
  for (let t = 0; t < 3; t++) {
    for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
      for (const yy of [y0 + t, y1 - t]) if (yy >= 0 && yy < H) crop.setPixelColor(color, x, yy);
    }
    for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) {
      for (const xx of [x0 + t, x1 - t]) if (xx >= 0 && xx < W) crop.setPixelColor(color, xx, y);
    }
  }
}

// القديم (أحمر): y=1514 h=80
drawBox(572, 1514, 632, 80, RED);
drawBox(55, 1514, 517, 80, RED);
// الجديد (أخضر): y=1470 h=110
drawBox(572, 1470, 632, 110, GREEN);
drawBox(55, 1470, 517, 110, GREEN);

await crop.write("tools/masad-compare.png");
console.log(`كُتب tools/masad-compare.png  (${W}x${H})  أحمر=قديم، أخضر=جديد`);
