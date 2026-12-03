/**
 * إعادة بناء مربعات التظليل من حبر صورة الصفحة نفسها.
 *
 * المشكلة القديمة: الإحداثيات كانت تقديرية (ارتفاع سطر موحّد)، فانحرفت عن
 * السطور المطبوعة: يُقطع التشكيل أعلى السطر، ويبقى فراغ أسفله، ويظهر جزء من
 * سطر مجاور داخل المربع — أوضح ما يكون في آخر المصحف (المسد/الناس).
 *
 * الطريقة: السطر يُكتشف من الصورة (كثافة الحبر لكل صف)، وحدوده عند أول صف
 * فارغ/زخرفي، ثم يُقسَم أفقياً عند الفراغ الحقيقي بين الكلمات.
 *
 * الاستخدام: node tools/rebuild-shading.mjs [--write]
 */
import { Jimp } from "jimp";
import fs from "node:fs";

const WRITE = process.argv.includes("--write");
const SRC = "boxes-dump.json";
const OUTS = ["boxes-dump.json", "src/data/shading/boxes-dump.json", "ملف_التظليل/shading_data.json"];

const X0 = 48, X1 = 1212;   // منطقة النص (خارج إطار الصفحة المزخرف)
const DARK = 135;           // عتبة الحبر
const WORD_GAP_MERGE = 6;   // دمج فجوات الحروف داخل الكلمة
const MAX_LINE_HEIGHT = 165;// أطول سطر مطبوع فعلي ≈ 145
const MIN_LINE_HEIGHT = 40;

const pageNum = (src) => {
  const m = src.match(/\/pages\/(\d{1,3})\.[a-z]+$/i);
  return m ? Number(m[1]) : null;
};

const buildMask = (img) => {
  const { width, height, data } = img.bitmap;
  const M = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = X0; x <= X1; x++) {
      const i = (y * width + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (0.299 * r + 0.587 * g + 0.114 * b < DARK) M[y * width + x] = 1;
    }
  }
  return M;
};

const profileOf = (M, width, height) => {
  const prof = new Array(height).fill(0);
  for (let y = 0; y < height; y++) {
    let n = 0;
    for (let x = X0; x <= X1; x++) n += M[y * width + x];
    prof[y] = n;
  }
  return prof;
};

const wordSegments = (M, width, band) => {
  const runs = [];
  let s = -1, lastInk = -1;
  for (let x = X0; x <= X1; x++) {
    let n = 0;
    for (let y = band.top; y <= band.bottom; y++) n += M[y * width + x];
    if (n > 0) {
      if (s < 0) s = x;
      lastInk = x;
    } else if (s >= 0 && x - lastInk > WORD_GAP_MERGE) {
      runs.push({ left: s, right: lastInk });
      s = -1;
    }
  }
  if (s >= 0) runs.push({ left: s, right: lastInk });
  return runs;
};

/**
 * اكتشاف أسطر النص من الصورة: قمم كثافة الحبر (نوى السطور)، والفاصل بين
 * سطرين عند أقل كثافة حبر بينهما، ثم تضييق الحدود على الحبر الفعلي.
 * تُستثنى صفوف الزخرفة (كثافة شبه كاملة العرض).
 */
const detectLines = (prof, height) => {
  const isDeco = (y) => prof[y] > 700;
  const peaks = [];
  for (let y = 1; y < height - 1; y++) {
    if (isDeco(y) || prof[y] <= 100) continue;
    if (prof[y] >= prof[y - 1] && prof[y] >= prof[y + 1]) peaks.push({ y, v: prof[y] });
  }
  // دمج القمم المتقاربة (سطر واحد قد يحمل قمتين)
  const merged = [];
  for (const p of peaks.sort((a, b) => a.y - b.y)) {
    const last = merged[merged.length - 1];
    if (last && p.y - last.y < 45) {
      if (p.v > last.v) { last.y = p.y; last.v = p.v; }
      continue;
    }
    merged.push({ ...p });
  }
  // قمتان داخل السطر الواحد (انتفاخان) لا يُفصل بينهما إلا إذا هبط الحبر فعلاً
  const solid = [];
  for (const p of merged) {
    const last = solid[solid.length - 1];
    if (last) {
      let valleyInk = Infinity;
      for (let y = last.y + 1; y < p.y; y++) if (!isDeco(y) && prof[y] < valleyInk) valleyInk = prof[y];
      if (valleyInk > 0.35 * Math.min(last.v, p.v)) {
        if (p.v > last.v) { last.y = p.y; last.v = p.v; }
        continue;
      }
    }
    solid.push({ ...p });
  }
  merged.length = 0;
  merged.push(...solid);

  // الفاصل: أقل كثافة بين قمتين، مع تجاهل صفوف الزخرفة
  const bounds = [];
  for (let i = 0; i < merged.length; i++) {
    let top, bottom;
    if (i === 0) top = merged[0].y;
    else {
      let cut = merged[i - 1].y + 1, best = Infinity;
      for (let y = merged[i - 1].y + 1; y < merged[i].y; y++) {
        if (isDeco(y)) continue;
        if (prof[y] < best) { best = prof[y]; cut = y; }
      }
      top = cut;
    }
    if (i === merged.length - 1) bottom = merged[i].y;
    else {
      let cut = merged[i].y + 1, best = Infinity;
      for (let y = merged[i].y + 1; y < merged[i + 1].y; y++) {
        if (isDeco(y)) continue;
        if (prof[y] < best) { best = prof[y]; cut = y; }
      }
      bottom = cut - 1;
    }
    // تضييق على الحبر الفعلي + منع تجاوز الزخرفة
    while (top < merged[i].y && (prof[top] <= 2 || isDeco(top))) top++;
    while (bottom > merged[i].y && (prof[bottom] <= 2 || isDeco(bottom))) bottom--;
    if (bottom - top + 1 < 40) continue;
    bounds.push({ top, bottom });
  }

  // سطر أطول من أطول سطر مطبوع = سطران متلاصقان: يُقسم عند أقل حبر في وسطه
  const split = (band, out) => {
    const h = band.bottom - band.top + 1;
    if (h <= 165) { out.push(band); return; }
    let cut = -1, best = Infinity;
    for (let y = band.top + Math.floor(h * 0.3); y <= band.bottom - Math.floor(h * 0.3); y++) {
      if (isDeco(y)) continue;
      if (prof[y] < best) { best = prof[y]; cut = y; }
    }
    if (cut <= band.top || cut >= band.bottom) { out.push(band); return; }
    split({ top: band.top, bottom: cut - 1 }, out);
    split({ top: cut + 1, bottom: band.bottom }, out);
  };
  const final = [];
  for (const b of bounds) split(b, final);
  return final.sort((a, b) => a.top - b.top);
};

const corpus = JSON.parse(fs.readFileSync("src/data/localQuranCorpus.json", "utf8"));
const ayahWords = (surah, ayah) => {
  const s = corpus.find((x) => x.app === surah);
  const a = s?.ayahs.find((y) => y.number === ayah);
  if (!a) return null;
  return a.text.replace(/[؜-؟ۖ-ۭ]/g, " ").trim().split(/\s+/).filter(Boolean).length;
};

const dump = JSON.parse(fs.readFileSync(SRC, "utf8"));
const report = [];

for (const [src, boxes] of Object.entries(dump)) {
  const n = pageNum(src);
  if (n == null || n === 0 || !Array.isArray(boxes) || boxes.length === 0) continue;
  const file = `public/pages/${n}.jpg`;
  if (!fs.existsSync(file)) { report.push(`${n}: ⚠ لا صورة`); continue; }

  const img = await Jimp.read(file);
  const { width, height } = img.bitmap;
  const M = buildMask(img);
  const prof = profileOf(M, width, height);
  const lines = detectLines(prof, height);

  // ربط كل مربع بالسطر الذي يتقاطع معه أكثر
  const groups = new Map();
  const issues = [];
  let orphan = 0;
  for (const b of boxes) {
    let best = -1, bestOv = 0;
    lines.forEach((band, i) => {
      const ov = Math.min(b.y + b.height, band.bottom) - Math.max(b.y, band.top);
      if (ov > bestOv) { bestOv = ov; best = i; }
    });
    if (best < 0 || bestOv <= 0) { orphan++; continue; }
    if (!groups.has(best)) groups.set(best, []);
    groups.get(best).push(b);
  }

  const boxCountByAyah = new Map();
  for (const b of boxes) {
    const k = `${b.surah}:${b.ayah}`;
    boxCountByAyah.set(k, (boxCountByAyah.get(k) || 0) + 1);
  }

  let changed = 0;
  for (const [idx, rowBoxes] of groups) {
    const band = lines[idx];
    const segs = wordSegments(M, width, band);
    if (segs.length === 0) { issues.push(`سطر ${band.top}: بلا حبر`); continue; }
    const inkLeft = Math.min(...segs.map((s) => s.left));
    const inkRight = Math.max(...segs.map((s) => s.right));
    const ordered = [...rowBoxes].sort((a, b) => b.x - a.x); // من اليمين

    // كل فراغ حقيقي بين كلمتين = موضع قطع صالح
    const gaps = [];
    for (let i = 0; i < segs.length - 1; i++) gaps.push((segs[i].right + segs[i + 1].left) / 2);

    // قطع السطر إلى أجزاء بعدد مربعاته، بحدود على فراغات الكلمات الحقيقية.
    // المرساة: مواضع المربعات القديمة إن كانت موثوقة، وإلا نسبة الكلمات من نص القرآن.
    const partition = (anchors) => {
      const used = new Set();
      const edges = [inkRight];
      for (let i = 0; i < ordered.length - 1; i++) {
        const prev = edges[edges.length - 1];
        const remaining = ordered.length - i - 1;
        const floor = inkLeft + remaining * 6;
        let bestGap = null, bestDist = Infinity;
        for (const g of gaps) {
          if (used.has(g) || g >= prev - 2 || g <= floor) continue;
          const d = Math.abs(g - anchors[i]);
          if (d < bestDist) { bestDist = d; bestGap = g; }
        }
        if (bestGap == null) {
          let cut = -1, cutInk = Infinity;
          for (let x = Math.ceil(floor); x <= Math.floor(prev - 2); x++) {
            let ink = 0;
            for (let y = band.top; y <= band.bottom; y++) ink += M[y * width + x];
            if (ink < cutInk) { cutInk = ink; cut = x; }
          }
          if (cut < 0) return null;
          bestGap = cut;
        }
        used.add(bestGap);
        edges.push(bestGap);
      }
      edges.push(inkLeft);
      const widths = ordered.map((b, i) => Math.round(edges[i]) - Math.round(edges[i + 1]));
      if (widths.some((w) => w < 55)) return null;
      return edges;
    };

    // (أ) مرساة المواضع القديمة
    let edges = partition(ordered.slice(0, -1).map((b) => b.x));

    // (ب) إن فشلت: مرساة نسبة كلمات الآيات (لصفوف ذات بيانات تقديرية)
    if (!edges) {
      const weights = ordered.map((b) => {
        const total = boxCountByAyah.get(`${b.surah}:${b.ayah}`) || 1;
        const w = ayahWords(b.surah, b.ayah);
        return total === 1 && w ? w : null;
      });
      if (weights.every((w) => w != null)) {
        const sum = weights.reduce((a, b) => a + b, 0);
        let acc = 0;
        const anchors = [];
        for (let i = 0; i < ordered.length - 1; i++) {
          acc += weights[i];
          anchors.push(inkRight - (inkRight - inkLeft) * (acc / sum));
        }
        edges = partition(anchors);
      }
    }

    if (!edges) {
      issues.push(`سطر ${band.top}: قطع أفقي غير موثوق (أُبقيت المواضع القديمة)`);
      ordered.forEach((box) => {
        box.y = band.top;
        box.height = band.bottom - band.top + 1;
        changed++;
      });
    } else {
      ordered.forEach((box, i) => {
        const newX = Math.round(Math.max(0, edges[i + 1]));
        const newRight = Math.round(Math.min(1260, edges[i]));
        const newH = band.bottom - band.top + 1;
        if (box.x !== newX || box.y !== band.top || box.width !== newRight - newX || box.height !== newH) changed++;
        box.x = newX; box.y = band.top;
        box.width = newRight - newX; box.height = newH;
      });
    }

    // تحقق: لا حبر خارج المربعات في السطر، ولا حبر في فجوات القطع
    let uncovered = 0;
    for (let x = X0; x <= X1; x++) {
      if (rowBoxes.some((b) => x >= b.x && x <= b.x + b.width)) continue;
      for (let y = band.top; y <= band.bottom; y++) uncovered += M[y * width + x];
    }
    if (uncovered > 0) issues.push(`سطر ${band.top}: حبر غير مغطّى=${uncovered}`);
    const byX = [...rowBoxes].sort((a, b) => a.x - b.x);
    for (let i = 0; i < byX.length - 1; i++) {
      let ink = 0;
      for (let x = byX[i].x + byX[i].width + 1; x < byX[i + 1].x; x++)
        for (let y = band.top; y <= band.bottom; y++) ink += M[y * width + x];
      if (ink > 0) issues.push(`فجوة ${byX[i].x + byX[i].width}-${byX[i + 1].x}: حبر=${ink}`);
    }
  }

  report.push(`${n}: أسطر=${lines.length} مربعات=${boxes.length} مصحّح=${changed}${orphan ? ` بلا سطر=${orphan}` : ""}${issues.length ? " ⚠ " + issues.slice(0, 5).join(" ; ") : " ✔"}`);
}

/**
 * تصحيحات مدقّقة يدوياً بعد المعاينة البصرية:
 * 603 (الناس): كان مربع الآية 2 يمتد على كلمة «إِلَٰهِ» من الآية 3.
 * الحدّ الصحيح = ميدالية رقم الآية 2 (سطر 1382-1484).
 */
const PATCH = {
  "/pages/603.jpg": {
    set: [{ surah: 114, ayah: 2, x: 290, width: 332 }],
    add: [{ surah: 114, ayah: 3, x: 59, y: 1382, width: 226, height: 103, color: "#eab308" }],
  },
};
for (const [src, ops] of Object.entries(PATCH)) {
  const list = dump[src];
  if (!Array.isArray(list)) continue;
  for (const op of ops.set || []) {
    const box = list.find((b) => b.surah === op.surah && b.ayah === op.ayah && b.width > 200);
    if (box) Object.assign(box, op);
  }
  for (const extra of ops.add || []) {
    if (!list.some((b) => b.surah === extra.surah && b.ayah === extra.ayah && b.y === extra.y)) list.push(extra);
  }
  list.sort((a, b) => a.y - b.y || b.x - a.x);
}

if (WRITE) {
  const json = JSON.stringify(dump, null, 2);
  for (const out of OUTS) {
    const dir = out.split("/").slice(0, -1).join("/");
    if (dir) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(out, json);
  }
  console.log("✔ كُتب:", OUTS.join(" | "));
}
console.log(report.join("\n"));
