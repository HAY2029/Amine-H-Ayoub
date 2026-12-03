// يقارن نسخة git HEAD بنسخة العمل لملف boxes-dump.json لكل الصفحات/المربعات.
// يُظهر الفروقات في (x,y,width,height) + هل الصفحة موجودة في إحداهما فقط.
import fs from "node:fs";

const raw = fs.readFileSync("tools/tmp-head-boxes.json", "utf8").replace(/^\uFEFF/, "");
const head = JSON.parse(raw);
const work = JSON.parse(fs.readFileSync("src/data/shading/boxes-dump.json", "utf8"));

const headPages = Object.keys(head).filter((k) => k.startsWith("/pages/")).sort((a, b) => Number(a.match(/(\d+)/)[1]) - Number(b.match(/(\d+)/)[1]));
const workPages = Object.keys(work).filter((k) => k.startsWith("/pages/"));

console.log(`HEAD pages=${headPages.length}  WORK pages=${workPages.length}`);

const onlyHead = headPages.filter((k) => !work[k]);
const onlyWork = workPages.filter((k) => !head[k]);
if (onlyHead.length) console.log(`صفحات في HEAD فقط: ${onlyHead.map((k) => k.match(/(\d+)/)[1]).join(",")}`);
if (onlyWork.length) console.log(`صفحات في WORK فقط: ${onlyWork.map((k) => k.match(/(\d+)/)[1]).join(",")}`);

let sameCount = 0, diffCount = 0, lenDiff = 0;
const problems = [];

const key = (b) => `${b.surah}:${b.ayah}:${b.x}`;

for (const p of headPages) {
  if (!work[p]) continue;
  const hb = head[p], wb = work[p];
  const hmap = new Map(hb.map((b) => [key(b), b]));
  const wmap = new Map(wb.map((b) => [key(b), b]));
  if (hb.length !== wb.length) {
    lenDiff++;
    problems.push({ page: p, note: `عدد المربعات مختلف HEAD=${hb.length} WORK=${wb.length}` });
  }
  for (const [k, h] of hmap) {
    const w = wmap.get(k);
    if (!w) continue;
    const dx = w.x - h.x, dy = w.y - h.y, dw = w.width - h.width, dh = w.height - h.height;
    if (dx || dy || dw || dh) {
      diffCount++;
      problems.push({ page: p, k, head: `x=${h.x} y=${h.y} w=${h.width} h=${h.height}`, work: `x=${w.x} y=${w.y} w=${w.width} h=${w.height}`, d: `dx=${dx} dy=${dy} dw=${dw} dh=${dh}` });
    } else sameCount++;
  }
}

console.log(`\nmatch=${sameCount}  diff=${diffCount}  pageLineDiff=${lenDiff}`);
console.log(`\n== الفروقات (أول 120) ==`);
for (const pr of problems.slice(0, 120)) {
  if (pr.note) { console.log(`\nصفحة ${pr.page}: ${pr.note}`); continue; }
  console.log(`ص${pr.page.match(/(\d+)/)[1]} ${pr.k}`);
  console.log(`   HEAD ${pr.head}`);
  console.log(`   WORK ${pr.work}   [${pr.d}]`);
}
if (problems.length > 120) console.log(`\n... و${problems.length - 120} فرقاً آخر`);
