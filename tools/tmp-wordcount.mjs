import { Jimp } from "jimp";
import fs from "node:fs";
const corpus = JSON.parse(fs.readFileSync("src/data/localQuranCorpus.json","utf8"));
const dump = JSON.parse(fs.readFileSync("boxes-dump.json","utf8"));
const X0=48,X1=1212,DARK=135,MERGE=6;
const wordCount = (surah, ayah) => {
  const s = corpus.find(x=>x.app===surah);
  const a = s?.ayahs.find(y=>y.number===ayah);
  if (!a) return null;
  return a.text.replace(/[ۖۗۘۙۚۛۜ۝]/g," ").trim().split(/\s+/).filter(Boolean).length;
};
for (const page of process.argv.slice(2)) {
  const img = await Jimp.read(`public/pages/${page}.jpg`);
  const { width, height, data } = img.bitmap;
  const M = new Uint8Array(width*height);
  for (let y=0;y<height;y++) for (let x=X0;x<=X1;x++){
    const i=(y*width+x)*4,r=data[i],g=data[i+1],b=data[i+2];
    if (0.299*r+0.587*g+0.114*b<DARK) M[y*width+x]=1;
  }
  const boxes = dump[`/pages/${page}.jpg`];
  // كل مربع: عدد مقاطع الحبر داخله
  const perAyah = new Map();
  for (const b of boxes) {
    const runs=[]; let s=-1,last=-1;
    for (let x=b.x; x<=b.x+b.width; x++){
      let n=0; for(let y=b.y;y<=b.y+b.height-1;y++) n+=M[y*width+x];
      if(n>0){ if(s<0)s=x; last=x; } else if(s>=0 && x-last>MERGE){ runs.push([s,last]); s=-1; }
    }
    if(s>=0) runs.push([s,last]);
    const k = `${b.surah}:${b.ayah}`;
    if (!perAyah.has(k)) perAyah.set(k, {runs:0, pages:[]});
    perAyah.get(k).runs += runs.length;
    perAyah.get(k).pages.push(`y${b.y}-${b.y+b.height-1} x${b.x}-${b.x+b.width}`);
  }
  console.log(`\n=== ${page} ===`);
  for (const [k, v] of [...perAyah].sort((a,b)=>{
    const [s1,a1]=a[0].split(":").map(Number), [s2,a2]=b[0].split(":").map(Number);
    return s1-s2||a1-a2; })) {
    const [s,a] = k.split(":").map(Number);
    const exp = a===0 ? null : wordCount(s,a);
    const diff = exp==null ? "" : (v.runs-exp>=2 || exp-v.runs>=2) ? `  ⚠ المتوقع=${exp}` : `  (${exp})`;
    console.log(`${k.padEnd(8)} مقاطع=${String(v.runs).padEnd(3)}${diff}  ${v.pages.join(" + ")}`);
  }
}
