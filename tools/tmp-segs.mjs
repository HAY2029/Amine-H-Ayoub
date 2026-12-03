import { Jimp } from "jimp";
const X0 = 10, X1 = 1250, DARK = 135;
const load = async (n) => {
  const img = await Jimp.read(`public/pages/${n}.jpg`);
  const { width, height, data } = img.bitmap;
  const M = new Uint8Array(width * height);
  const lum = new Float32Array(width * height);
  for (let y = 0; y < height; y++) for (let x = X0; x <= X1; x++) {
    const i = (y * width + x) * 4;
    const r = data[i], g = data[i+1], b = data[i+2];
    const L = 0.299*r + 0.587*g + 0.114*b;
    lum[y*width+x] = L;
    if (L < DARK) M[y*width+x] = 1;
  }
  return { img, M, lum, width, height };
};
const segs = (M, width, band) => {
  const out = []; let s = -1, last = -1;
  for (let x = X0; x <= X1; x++) {
    let n = 0;
    for (let y = band.top; y <= band.bottom; y++) n += M[y*width+x];
    if (n > 0) { if (s < 0) s = x; last = x; }
    else if (s >= 0 && x - last > 6) { out.push({l:s,r:last}); s = -1; }
  }
  if (s >= 0) out.push({l:s,r:last});
  // كثافة الحبر لكل مقطع
  return out.map(o => {
    let ink = 0;
    for (let x=o.l;x<=o.r;x++) for (let y=band.top;y<=band.bottom;y++) ink += M[y*width+x];
    return `${o.l}-${o.r}(ink${ink})`;
  });
};
const bandsOf = (M, width, height) => {
  const bands=[]; let s=-1,last=-1;
  for (let y=0;y<height;y++){
    let n=0; for(let x=X0;x<=X1;x++) n+=M[y*width+x];
    if(n>3){ if(s<0)s=y; last=y; } else if(s>=0 && y-last>2){ bands.push({top:s,bottom:last}); s=-1; }
  }
  if(s>=0)bands.push({top:s,bottom:last});
  return bands;
};
for (const [n, ys] of [["601",[180,320]],["602",[210,310]],["603",[1490,1610]],["581",[220,320]]]) {
  const { M, width, height } = await load(n);
  const bands = bandsOf(M, width, height);
  const band = bands.find(b => b.bottom > ys[0] && b.top < ys[1]) || bands[0];
  console.log(`\n${n} band ${band.top}-${band.bottom}`);
  console.log("  " + segs(M, width, band).join("  "));
}
