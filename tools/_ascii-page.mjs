// يعرض الصفحة كـ ASCII (تقليل دقة) لفحص التخطيط والحبر بدون صور.
// الاستخدام: node tools/_ascii-page.mjs 602
import { Jimp } from "jimp";

const page = process.argv[2] || "602";
const img = await Jimp.read(`public/pages/${page}.jpg`);
const { width: W, height: H } = img.bitmap;

const COLS = 84;
const ROWS = 96;
const cw = W / COLS, ch = H / ROWS;

let out = "";
for (let r = 0; r < ROWS; r++) {
  let line = "";
  const y0 = Math.floor(r * ch), y1 = Math.min(H, Math.ceil((r + 1) * ch));
  for (let c = 0; c < COLS; c++) {
    const x0 = Math.floor(c * cw), x1 = Math.min(W, Math.ceil((c + 1) * cw));
    let dark = 0, tot = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const p = img.getPixelColor(x, y);
        const R = (p >> 24) & 0xff, G = (p >> 16) & 0xff, B = (p >> 8) & 0xff;
        const lum = (R * 30 + G * 59 + B * 11) / 100;
        tot++;
        if (lum < 172) dark++;
      }
    }
    const ratio = dark / tot;
    line += ratio > 0.5 ? "#" : ratio > 0.25 ? "*" : ratio > 0.08 ? "." : " ";
  }
  out += String(Math.round(r * ch)).padStart(4) + "|" + line + "|\n";
}
console.log(`page ${page} (${W}x${H})  cols:${COLS} cw=${cw.toFixed(1)} rows:${ROWS} ch=${ch.toFixed(1)}`);
console.log("     x=0" + " ".repeat(Math.round(COLS / 2) - 4) + `x=${Math.round(W / 2)}` + " ".repeat(COLS - Math.round(COLS / 2) - 8) + `x=${W}`);
console.log(out);
