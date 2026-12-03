/**
 * مولّد تظليل المصحف الكامل من صور الصفحات نفسها.
 * ------------------------------------------------------------------
 * لكل صفحة:
 *  1) يفصل سطور النص الحقيقية (ويستبعد شريط عنوان السورة).
 *  2) يكتشف «الميداليات» (أرقام الآيات) — كل آية تنتهي بميدالية،
 *     فتصبح حدود الآية مقاسة من الصورة بدقة لا تعتمد على أي تخمين.
 *  3) يبني مربعاً **لكل سطر** تشغله الآية:
 *       - الجزء الذي تنتهي به الآية (حتى ميداليتها) على سطرها.
 *       - بداية الآية في ذيل السطر السابق (الجزء الذي لا ميدالية فيه)،
 *         وهو ما كان مفقوداً فظهرت آيات بلا تظليل في أول السطر.
 *     ارتفاع كل مربع = ارتفاع سطر الطباعة الحقيقي، فلا ينزل التظليل
 *     تحت الآية إلى السطر التالي.
 *
 * Usage:
 *   node scripts/build-mushaf-shading.mjs                 # تقرير فقط
 *   node scripts/build-mushaf-shading.mjs --report        # تقرير + فحص تغطية
 *   node scripts/build-mushaf-shading.mjs --write         # كتابة النسخة المدمجة
 *   node scripts/build-mushaf-shading.mjs --merge         # إضافة الصفحات الناقصة فقط
 *   node scripts/build-mushaf-shading.mjs --rebuild       # إعادة بناء كل الصفحات (يحفظ توقيتات الصوت)
 *   node scripts/build-mushaf-shading.mjs --page 600      # صفحة واحدة (مع --write/--rebuild)
 */
import fs from "node:fs";
import path from "node:path";
import jpeg from "jpeg-js";

const ROOT = process.cwd();
const PAGES_DIR = path.join(ROOT, "صفحة قران");
const WRITE = process.argv.includes("--write");
const MERGE = process.argv.includes("--merge");
const REBUILD = process.argv.includes("--rebuild");
const REPORT = process.argv.includes("--report");
const pageArgIdx = process.argv.indexOf("--page");
const ONLY_PAGE = pageArgIdx > -1 ? parseInt(process.argv[pageArgIdx + 1], 10) : null;

/** الصفحة 0 (الفاتحة) لها مربعات يدوية مضبوطة — لا تُولَّد آلياً أبداً */
const MANUAL_PAGES = new Set([0]);

const TARGETS = [
  "ملف_التظليل/shading_data.json",
  "boxes-dump.json",
  "src/data/shading/boxes-dump.json",
];

// ── قراءة جدول أقسام الصفحات (سور/آيات) من كود التطبيق ──────────────────────
function loadSections() {
  const src = fs.readFileSync(path.join(ROOT, "src/data/ayahCoordinates.ts"), "utf8");
  const m = src.match(/JUZ_AMMA_PAGE_SECTIONS[^=]*=\s*(\{[\s\S]*?\n\});/);
  if (!m) throw new Error("لم أجد JUZ_AMMA_PAGE_SECTIONS");
  return new Function(`return (${m[1]});`)();
}

// ── تحليل صورة الصفحة ───────────────────────────────────────────────────────
function analyzePage(file) {
  const img = jpeg.decode(fs.readFileSync(file), { useTArray: true });
  const { width: W, height: H, data } = img;

  const ink = new Uint8Array(W * H);
  const rowInk = new Int32Array(H);
  for (let y = 0; y < H; y++) {
    for (let x = 30; x < W - 30; x++) {
      const p = (y * W + x) * 4;
      const r = data[p], g = data[p + 1], b = data[p + 2];
      const lum = (r * 30 + g * 59 + b * 11) / 100;
      if (lum < 172) {
        ink[y * W + x] = 1;
        rowInk[y]++;
      }
    }
  }

  const contentW = W - 60;

  // أعمدة الإطار الزخرفي على حافتي الصفحة: تُعدّ حبراً في كل سطر فتوسّع المربعات
  const colInk = new Int32Array(W);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) if (ink[y * W + x]) colInk[x]++;
  }
  const isBorderColumn = (x) => colInk[x] > H * 0.2;

  // شريط عنوان السورة: صفوف عريضة ممتلئة بالحبر (إطار الزخرفة)
  const denseRow = new Uint8Array(H);
  for (let y = 0; y < H; y++) if (rowInk[y] > contentW * 0.82) denseRow[y] = 1;
  for (let y = 0; y < H; y++) {
    if (!denseRow[y]) continue;
    let up = y, down = y;
    while (up > 0 && rowInk[up - 1] > contentW * 0.02) up--;
    while (down < H - 1 && rowInk[down + 1] > contentW * 0.02) down++;
    for (let k = up; k <= down; k++) denseRow[k] = 1;
    y = down;
  }

  // مكوّنات الحبر المتصلة + الفراغات المغلقة (لُبّ الميداليات)
  const label = new Int32Array(W * H).fill(-1);
  const stack = new Int32Array(W * H);
  for (let start = 0; start < W * H; start++) {
    if (!ink[start] || label[start] >= 0) continue;
    const id = start;
    let sp = 0;
    stack[sp++] = start;
    label[start] = id;
    while (sp > 0) {
      const p = stack[--sp];
      const y = (p / W) | 0, x = p - y * W;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= W) continue;
          const q = ny * W + nx;
          if (ink[q] && label[q] < 0) { label[q] = id; stack[sp++] = q; }
        }
      }
    }
  }

  const bgSeen = new Uint8Array(W * H);
  const bgStack = new Int32Array(W * H);
  const holes = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (ink[p] || bgSeen[p]) continue;
      let sp = 0;
      bgStack[sp++] = p;
      bgSeen[p] = 1;
      let x0 = W, x1 = 0, y0 = H, y1 = 0, area = 0, border = false;
      while (sp > 0) {
        const q = bgStack[--sp];
        const qy = (q / W) | 0, qx = q - qy * W;
        if (qx === 0 || qx === W - 1 || qy === 0 || qy === H - 1) border = true;
        if (qx < x0) x0 = qx; if (qx > x1) x1 = qx;
        if (qy < y0) y0 = qy; if (qy > y1) y1 = qy;
        area++;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = qy + dy;
          if (ny < 0 || ny >= H) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = qx + dx;
            if (nx < 0 || nx >= W) continue;
            const r = ny * W + nx;
            if (!ink[r] && !bgSeen[r]) { bgSeen[r] = 1; bgStack[sp++] = r; }
          }
        }
      }
      if (!border) {
        // رقم الآية داخل الميدالية = حبر داخل الفراغ الأبيض (الزخرفة الفارغة ليست ميدالية)
        let innerInk = 0;
        for (let iy = y0 + 8; iy <= y1 - 8; iy++) {
          for (let ix = x0 + 10; ix <= x1 - 10; ix++) if (ink[iy * W + ix]) innerInk++;
        }
        holes.push({ x0, x1, y0, y1, area, innerInk });
      }
    }
  }

  // مجموعة مرشّحات الميداليات: ميدالية الآية في هذا المصحف ثابتة المقاس تقريباً
  // (≈54×44)، والفراغات الصغيرة ثقوب حروف والكبيرة زخارف عناوين.
  const pool = [];
  for (const h of holes) {
    const hw = h.x1 - h.x0 + 1, hh = h.y1 - h.y0 + 1;
    if (h.area < 700 || h.area > 3600) continue;
    if (hw < 38 || hw > 72 || hh < 30 || hh > 62) continue;
    if (hw / hh < 0.5 || hw / hh > 2) continue;
    if ((h.innerInk || 0) < 20) continue;
    const cx = Math.round((h.x0 + h.x1) / 2);
    const cy = Math.round((h.y0 + h.y1) / 2);
    // زخارف الحافة ليست ميداليات آيات
    if (cx < 62 || cx > W - 56) continue;
    pool.push({ cx, cy, w: hw, h: hh, area: h.area });
  }
  // إزالة التكرار: نفس الميدالية لا تُحسب مرتين
  pool.sort((a, b) => b.area - a.area);
  const medallions = [];
  for (const m of pool) {
    if (medallions.some((k) => Math.abs(k.cx - m.cx) < 34 && Math.abs(k.cy - m.cy) < 24)) continue;
    medallions.push(m);
  }
  medallions.sort((a, b) => a.cy - b.cy || b.cx - a.cx);

  // مراكز السطور عبر قمم إسقاط الصفوف (أدقّ من نطاقات الحبر المتصلة
  // لأن تشابك التشكيل بين السطرين يدمج النطاقين)
  const sm = new Float64Array(H);
  for (let y = 0; y < H; y++) {
    const a = Math.max(0, y - 4), b = Math.min(H - 1, y + 4);
    let s = 0;
    for (let k = a; k <= b; k++) s += denseRow[k] ? 0 : rowInk[k];
    sm[y] = s / (b - a + 1) / contentW;
  }
  const peaks = [];
  for (let y = 80; y < H - 60; y++) {
    if (sm[y] < 0.06) continue;
    let isPeak = true;
    for (let d = 1; d <= 30 && isPeak; d++) {
      if (y - d >= 0 && sm[y - d] > sm[y]) isPeak = false;
      if (y + d < H && sm[y + d] > sm[y]) isPeak = false;
    }
    if (!isPeak) continue;
    if (peaks.length && y - peaks[peaks.length - 1] < 55) {
      if (sm[y] > sm[peaks[peaks.length - 1]]) peaks[peaks.length - 1] = y;
    } else peaks.push(y);
  }

  const lines = [];
  peaks.forEach((center, i) => {
    const top = i === 0 ? center - 45 : Math.floor((peaks[i - 1] + center) / 2);
    const bot = i === peaks.length - 1 ? center + 45 : Math.floor((center + peaks[i + 1]) / 2);
    // حدود السطر = نطاق الحبر المتصل حول مركز القمة (فلا يمتد إلى السطر المجاور)
    const lo = Math.max(0, top), hi = Math.min(H - 1, bot);
    let y0 = center, y1 = center;
    let gapsAllowed = 0;
    while (y0 > lo) {
      if (rowInk[y0 - 1] > 4) { y0--; gapsAllowed = 0; }
      else if (gapsAllowed < 2) { y0--; gapsAllowed++; }
      else break;
    }
    gapsAllowed = 0;
    while (y1 < hi) {
      if (rowInk[y1 + 1] > 4) { y1++; gapsAllowed = 0; }
      else if (gapsAllowed < 2) { y1++; gapsAllowed++; }
      else break;
    }
    if (y1 - y0 < 24) return;
    let x0 = W, x1 = 0;
    const colCounts = [];
    for (let x = 30; x < W - 30; x++) {
      if (isBorderColumn(x)) continue;
      let c = 0;
      for (let y = y0; y <= y1; y++) if (ink[y * W + x]) c++;
      if (c >= 4) { if (x < x0) x0 = x; if (x > x1) x1 = x; colCounts.push([x, c]); }
    }
    if (x1 <= x0) return;
    // المدى «المركزي» = كتلة الحبر الكثيفة فقط (بلا نقاط/علامات هامشية)
    let maxC = 0;
    for (const [, c] of colCounts) if (c > maxC) maxC = c;
    const cut = Math.max(4, Math.round(maxC * 0.12));
    let coreX0 = x0, coreX1 = x1;
    let runStart = -1, runEnd = -1, prev = -999;
    for (const [x, c] of colCounts) {
      if (c < cut) continue;
      if (runStart < 0 || x - prev > 30) { runStart = x; runEnd = x; }
      else runEnd = x;
      prev = x;
      if (runEnd - runStart > coreX1 - coreX0) { coreX0 = runStart; coreX1 = runEnd; }
    }
    // شريط زخرفي/عنوان: حبر يغطي عرض الصفحة كله، أو نطاق أعلى/أسفل الصفحة
    const colCoverage = (x1 - x0) / W;
    const isHeader = denseRow[center] === 1 || colCoverage > 0.95 ||
      (y1 - y0 > 150) || y0 >= H - 135 || y1 <= 90;
    lines.push({ y0, y1, x0, x1, coreX0, coreX1, isHeader, meds: [] });
  });

  // شريط العنوان أحياناً يلتصق بسطر نص (بسملة/آية) فيبتلعه نطاقه:
  // نفصله إلى مقاطع النص الحقيقية التي تحوي ميداليات.
  const split = [];
  for (const l of lines) {
    if (!l.isHeader) { split.push(l); continue; }
    const hasMed = (yA, yB) => medallions.some((m) => m.cy >= yA && m.cy <= yB);
    if (!hasMed(l.y0, l.y1)) { continue; }
    const runs = [];
    let s = -1, gap = 0;
    for (let y = l.y0; y <= l.y1; y++) {
      const isText = !denseRow[y] && rowInk[y] > 6;
      if (isText) { if (s < 0) s = y; gap = 0; }
      else if (s >= 0) { if (++gap > 3) { runs.push([s, y - gap]); s = -1; gap = 0; } }
    }
    if (s >= 0) runs.push([s, l.y1]);
    for (const [a, b] of runs) {
      if (b - a < 30 || !hasMed(a - 4, b + 4)) continue;
      let rx0 = W, rx1 = 0;
      for (let x = 30; x < W - 30; x++) {
        if (isBorderColumn(x)) continue;
        let c = 0;
        for (let y = a; y <= b; y++) if (ink[y * W + x]) c++;
        if (c >= 2) { if (x < rx0) rx0 = x; if (x > rx1) rx1 = x; }
      }
      if (rx1 - rx0 < 200 || b - a > 150) continue;
      split.push({ y0: a, y1: b, x0: rx0, x1: rx1, coreX0: rx0, coreX1: rx1, isHeader: false, meds: [] });
    }
  }
  lines.length = 0;
  lines.push(...split);

  // توزيع الميداليات على سطورها الحقيقية (وليس على شرائط العناوين الزخرفية)
  const textLines = lines.filter((l) => !l.isHeader && l.y1 - l.y0 <= 150);
  for (const m of medallions) {
    let best = null, bestDist = Infinity;
    for (const l of textLines) {
      const centre = Math.round((l.y0 + l.y1) / 2);
      const d = Math.abs(m.cy - centre);
      if (m.cy < l.y0 - 14 || m.cy > l.y1 + 14) continue;
      if (d < bestDist) { bestDist = d; best = l; }
    }
    if (!best) {
      // ميدالية التصقت بشريط زخرفي: تُعاد إلى أقرب سطر نص قريب
      for (const l of textLines) {
        const d = m.cy < l.y0 ? l.y0 - m.cy : m.cy - l.y1;
        if (d <= 70 && d < bestDist) { bestDist = d; best = l; }
      }
    }
    if (best) best.meds.push({ cx: m.cx, cy: m.cy, x0: m.cx - 38, x1: m.cx + 38, w: m.w, h: m.h, area: m.area });
  }
  for (const l of lines) l.meds.sort((a, b) => b.cx - a.cx);

  /**
   * قلب الحبر في نافذة رأسية: يتجاهل خطوط الإطار الأفقي (حبرها ضئيل في العمود)
   * فيبقى مدى البسملة الحقيقي لا عرض الصفحة.
   */
  const coreExtent = (yA, yB) => {
    const y0 = Math.max(0, Math.round(yA));
    const y1 = Math.min(H - 1, Math.round(yB));
    // كتلة الحبر الكثيفة (البسملة) لا خطوط الإطار الرفيعة على الحواف
    const counts = [];
    let maxC = 0;
    for (let x = 30; x < W - 30; x++) {
      if (isBorderColumn(x)) continue;
      let c = 0;
      for (let y = y0; y <= y1; y++) if (ink[y * W + x]) c++;
      counts.push([x, c]);
      if (c > maxC) maxC = c;
    }
    const cut = Math.max(4, Math.round(maxC * 0.12));
    let x0 = -1, x1 = -1, runStart = -1, runEnd = -1, prev = -999;
    for (const [x, c] of counts) {
      if (c < cut) continue;
      if (runStart < 0 || x - prev > 30) { runStart = x; runEnd = x; }
      else runEnd = x;
      prev = x;
      if (runEnd - runStart > x1 - x0) { x0 = runStart; x1 = runEnd; }
    }
    if (x0 < 0) return { x0: -1, x1: -1, y0: -1, y1: -1 };
    let top = -1, bottom = -1;
    for (let y = y0; y <= y1; y++) {
      let c = 0;
      for (let x = Math.max(0, x0); x <= x1; x++) if (ink[y * W + x]) c++;
      if (c >= 5) { if (top < 0) top = y; bottom = y; }
    }
    return { x0, x1, y0: top, y1: bottom };
  };

  // مدى الحبر داخل نافذة رأسية معيّنة (للبسملة)
  const inkExtent = (yA, yB) => {
    const y0 = Math.max(0, Math.round(yA));
    const y1 = Math.min(H - 1, Math.round(yB));
    let x0 = -1, x1 = -1;
    for (let x = 30; x < W - 30; x++) {
      if (isBorderColumn(x)) continue;
      let c = 0;
      for (let y = y0; y <= y1; y++) if (ink[y * W + x]) c++;
      if (c >= 2) { if (x0 < 0) x0 = x; x1 = x; }
    }
    let top = -1, bottom = -1;
    for (let y = y0; y <= y1; y++) {
      let c = 0;
      for (let x = 30; x < W - 30; x++) if (ink[y * W + x]) c++;
      if (c >= 2) { if (top < 0) top = y; bottom = y; }
    }
    return { x0, x1, y0: top, y1: bottom };
  };

  return { W, H, lines, medallions, inkExtent, coreExtent, ink, rowInk };
}

// ── بناء المربعات ───────────────────────────────────────────────────────────
const PAD_X = 6;   // توسيع أفقي بسيط حول النص
const PAD_Y = 4;   // توسيع رأسي بسيط — لا ينزل إلى السطر التالي
const GAP = 6;     // فاصل بين آيتين على السطر نفسه

const mkBox = (surah, ayah, region, label) => ({
  surah,
  ayah,
  x: Math.max(0, Math.round(region.x)),
  y: Math.max(0, Math.round(region.y)),
  width: Math.max(1, Math.round(region.w)),
  height: Math.max(1, Math.round(region.h)),
  label: label || (ayah === 0 ? "البسملة" : `الآية ${ayah}`),
  color: "#eab308",
});

function expectedList(sections) {
  const list = [];
  for (const s of sections) {
    if (s.hasBasmalah) list.push({ surah: s.surah, ayah: 0 });
    for (let a = s.startAyah; a <= s.endAyah; a++) list.push({ surah: s.surah, ayah: a });
  }
  return list;
}

function isBasmalahLine(line, W) {
  if (line.meds.length > 0) return false;
  const x0 = line.coreX0 ?? line.x0;
  const x1 = line.coreX1 ?? line.x1;
  const w = x1 - x0;
  return x0 > W * 0.12 && x1 < W * 0.92 && w > W * 0.3 && w < W * 0.8;
}

function median(nums) {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/**
 * ضبط عدد الميداليات على عدد الآيات المتوقعة: نُبقي الأقرب لمقاس ميدالية
 * الصفحة ونستبعد الزخارف الشاذة (أو نُكمل الناقص من المرشّحات).
 */
function selectMedallions(lines, expected) {
  const C = expected.filter((a) => a.ayah > 0).length;
  const textLines = lines.filter((l) => !l.isHeader);
  const all = textLines.flatMap((l) => l.meds);
  if (all.length === C) return;
  if (all.length > C) {
    const mw = median(all.map((m) => m.w));
    const mh = median(all.map((m) => m.h));
    const ma = median(all.map((m) => m.area));
    const score = (m) => Math.abs(m.w - mw) * 4 + Math.abs(m.h - mh) * 4 + Math.abs(m.area - ma) / 50;
    const chosen = new Set([...all].sort((a, b) => score(a) - score(b)).slice(0, C));
    for (const l of textLines) l.meds = l.meds.filter((m) => chosen.has(m));
  }
}

function buildBoxes(sections, analysis) {
  const expected = expectedList(sections);
  const { W, lines } = analysis;
  selectMedallions(lines, expected);
  let ptr = 0;
  const out = [];
  const unassigned = [];

  /** areas (segments) waiting for the ayah that closes later on a following line */
  let pending = [];

  const lineRegion = (line, extraPadY = PAD_Y) => ({
    x: line.x0 - PAD_X,
    y: line.y0 - extraPadY,
    w: line.x1 - line.x0 + PAD_X * 2,
    h: line.y1 - line.y0 + extraPadY * 2,
  });

  const assign = (item, regions) => {
    for (const r of regions) {
      if (r.w < 12 || r.h < 12) continue;
      out.push(mkBox(item.surah, item.ayah, r));
    }
  };

  for (const line of lines) {
    if (line.isHeader) continue;

    if (isBasmalahLine(line, W) && ptr < expected.length && expected[ptr].ayah === 0) {
      // البسملة قصيرة ومعزولة: نأخذ مداها المركزي لا عرض الصفحة
      assign(expected[ptr++], [{
        x: (line.coreX0 ?? line.x0) - PAD_X,
        y: line.y0 - PAD_Y,
        w: (line.coreX1 ?? line.x1) - (line.coreX0 ?? line.x0) + PAD_X * 2,
        h: line.y1 - line.y0 + PAD_Y * 2,
      }]);
      pending = [];
      continue;
    }

    // سطر استمرار لآية تبدأ في سطر سابق ولا ينتهي فيها شيء
    if (line.meds.length === 0) {
      pending.push(lineRegion(line));
      continue;
    }

    // بسملة متوقعة لكن السطر ليس بسملة → تمريرها بلا مربع (حماية)
    if (ptr < expected.length && expected[ptr].ayah === 0) ptr++;

    const meds = line.meds.slice().sort((a, b) => b.cx - a.cx); // يمين → يسار
    for (let j = 0; j < meds.length; j++) {
      if (ptr >= expected.length) { unassigned.push("medallion-beyond-expected"); break; }
      const item = expected[ptr++];
      const regions = pending.slice();
      pending = [];

      // المقطع المنتهي عند الميدالية: من حافة الميدالية اليسرى إلى حدّ ما قبلها
      const rightEdge = j === 0 ? line.x1 + PAD_X : meds[j - 1].x0 - GAP;
      const leftEdge = meds[j].x0;
      if (rightEdge - leftEdge > 20) {
        regions.push({
          x: leftEdge,
          y: line.y0 - PAD_Y,
          w: rightEdge - leftEdge,
          h: line.y1 - line.y0 + PAD_Y * 2,
        });
      }
      assign(item, regions);
    }

    // ذيل السطر (يسار آخر ميدالية) = بداية الآية التي تكتمل في سطر لاحق
    const tailLeft = meds[meds.length - 1].x0 - GAP;
    if (tailLeft - (line.x0 - PAD_X) > 30) {
      pending.push({
        x: line.x0 - PAD_X,
        y: line.y0 - PAD_Y,
        w: tailLeft - (line.x0 - PAD_X),
        h: line.y1 - line.y0 + PAD_Y * 2,
      });
    }
  }

  // آيات متبقية بلا ميدالية مكتشفة: تُغلق على آخر مقطع معلّق (أو آخر سطر نص)
  const remaining = expected.slice(ptr);
  if (remaining.length > 0 && pending.length === 0) {
    // لا مقطع معلّق: نأخذ المربع الأقصى يساراً على آخر سطر ونقسمه على الآيات المتبقية
    const lastLine = [...lines].reverse().find(l => !l.isHeader && l.y1 - l.y0 <= 150);
    if (lastLine) {
      const rowBoxes = out.filter(b => b.y < lastLine.y1 && b.y + b.height > lastLine.y0)
        .sort((a, b) => a.x - b.x);
      const target = rowBoxes[0];
      if (target && target.width > 90 * remaining.length) {
        const parts = remaining.length + 1;
        const w = Math.floor(target.width / parts);
        target.width = w - 4;
        for (let i = 0; i < remaining.length; i++) {
          out.push(mkBox(remaining[i].surah, remaining[i].ayah, {
            x: target.x + w * (i + 1),
            y: target.y,
            w: w - 4,
            h: target.height,
          }));
        }
        unassigned.push(`split-last:${remaining.length}`);
        ptr = expected.length;
      }
    }
  }
  if (remaining.length > 0) {
    // نوزّع المقاطع المعلّقة على الآيات المتبقية بالترتيب (مقطع لكل آية)
    const pool = pending.slice();
    for (let i = 0; i < remaining.length; i++) {
      if (!pool.length) break;
      const region = pool[Math.min(i, pool.length - 1)];
      if (pool.length === 1 && remaining.length > 1) {
        // عدة آيات على مقطع واحد: تُقسم من اليمين إلى اليسار بدقة نسبية
        const each = Math.floor(region.w / remaining.length);
        if (each < 30) { assign(remaining[i], [region]); continue; }
        assign(remaining[i], [{
          x: region.x + region.w - each * (i + 1),
          y: region.y,
          w: each - (i === remaining.length - 1 ? 0 : 4),
          h: region.h,
        }]);
      } else {
        assign(remaining[i], [region]);
      }
    }
    unassigned.push(`missing-medallions:${remaining.length}`);
  }

  // البسملة التي لم يُكتشف سطرها: حبرها يقع فوق سطر الآية الأولى مباشرة
  for (const s of sections) {
    if (!s.hasBasmalah) continue;
    if (out.some((b) => b.surah === s.surah && b.ayah === 0)) continue;
    const a1 = out.filter((b) => b.surah === s.surah && b.ayah === 1)
      .sort((a, b) => a.y - b.y)[0];
    if (!a1) continue;
    const ext = analysis.coreExtent(a1.y - 130, a1.y - 6);
    if (ext.x0 < 0 || ext.y0 < 0) continue;
    out.push(mkBox(s.surah, 0, {
      x: ext.x0 - PAD_X,
      y: ext.y0 - PAD_Y,
      w: ext.x1 - ext.x0 + PAD_X * 2,
      h: ext.y1 - ext.y0 + PAD_Y * 2,
    }, "البسملة"));
  }

  return { boxes: out, leftover: remaining.length, unassigned };
}

// ── فحص التغطية: هل كل حبر في الصفحة داخل مربع؟ ─────────────────────────────
function verifyPage(analysis, boxes, sections) {
  const { lines, W } = analysis;
  const problems = [];
  const covered = (line, x) =>
    boxes.some(b => b.y <= line.y0 + 2 && b.y + b.height >= line.y1 - 2 &&
      x >= b.x && x <= b.x + b.width);

  for (const line of lines) {
    if (line.isHeader) continue;
    const runs = [];
    let startX = -1;
    for (let x = 30; x < W - 30; x++) {
      let c = 0;
      for (let y = line.y0; y <= line.y1; y++) if (analysis.ink[y * W + x]) c++;
      const has = c >= 2;
      if (has && startX < 0) startX = x;
      if (!has && startX >= 0) {
        if (x - startX > 26 && !covered(line, Math.round((startX + x) / 2))) runs.push([startX, x]);
        startX = -1;
      }
    }
    if (startX >= 0 && W - 30 - startX > 26 && !covered(line, Math.round((startX + W - 30) / 2))) {
      runs.push([startX, W - 30]);
    }
    for (const [a, b] of runs) problems.push(`سطر ${line.y0}-${line.y1}: بلا تظليل ${a}-${b}`);
  }

  // كل آية يجب أن يكون لها مربع واحد على الأقل
  const have = new Set(boxes.map(b => `${b.surah}-${b.ayah}`));
  for (const s of sections) {
    if (s.hasBasmalah && !have.has(`${s.surah}-0`)) problems.push(`بسملة ${s.surah} بلا مربع`);
    for (let a = s.startAyah; a <= s.endAyah; a++) {
      if (!have.has(`${s.surah}-${a}`)) problems.push(`آية ${s.surah}:${a} بلا مربع`);
    }
  }

  // لا مربع يمتد فوق سطرين
  const tall = boxes.filter(b => b.height > 185);
  for (const b of tall) problems.push(`مربع طويل ${b.surah}:${b.ayah} h=${b.height}`);

  return { problems, coverage: lines.filter(l => !l.isHeader).length };
}

// ── التنفيذ ────────────────────────────────────────────────────────────────
const sectionsTable = loadSections();
const files = fs.readdirSync(PAGES_DIR).filter(f => /\.jpe?g$/i.test(f));
const out = {};
const report = [];
const problemsByPage = {};

for (const f of files) {
  const num = parseInt(f, 10);
  if (isNaN(num)) continue;
  if (MANUAL_PAGES.has(num)) { report.push(`${f}: مربعات يدوية — تُترك كما هي`); continue; }
  if (ONLY_PAGE !== null && num !== ONLY_PAGE) continue;
  const sections = sectionsTable[num];
  if (!sections) { report.push(`${f}: بلا أقسام معروفة — تُخطّى`); continue; }

  const analysis = analyzePage(path.join(PAGES_DIR, f));
  const expectedCount = expectedList(sections).length;
  const medCount = analysis.medallions.length;
  const { boxes, leftover, unassigned } = buildBoxes(sections, analysis);
  out[`/pages/${f}`] = boxes;

  let line = `${f}: سطور=${analysis.lines.filter(l => !l.isHeader).length} ميداليات=${medCount} ` +
    `متوقع=${expectedCount} مربعات=${boxes.length} متبقٍ=${leftover}`;
  if (unassigned.length) line += ` [${unassigned.join(", ")}]`;
  if (REPORT) {
    const v = verifyPage(analysis, boxes, sections);
    problemsByPage[`/pages/${f}`] = v.problems;
    if (v.problems.length) line += ` مشاكل=${v.problems.length}`;
  }
  report.push(line);
}

console.log(report.join("\n"));
const total = Object.values(out).reduce((n, b) => n + b.length, 0);
console.log("pages:", Object.keys(out).length, "boxes:", total);

if (REPORT) {
  const entries = Object.entries(problemsByPage).filter(([, p]) => p.length);
  if (!entries.length) console.log("✅ لا مشاكل تغطية");
  for (const [src, problems] of entries) {
    console.log(`— ${src}`);
    problems.forEach(p => console.log("   ", p));
  }
}

const pick = (obj) => {
  if (ONLY_PAGE === null) return obj;
  return Object.fromEntries(Object.entries(obj).filter(([k]) => k.startsWith(`/pages/${ONLY_PAGE}.`)));
};

const AUDIO_KEYS = ["audioStart", "audioEnd", "kidsStart", "kidsEnd", "parts", "speaker", "pages", "opacity"];
const carryAudio = (gen, old) => gen.map((box) => {
  const src0 = old.find((x) => x.surah === box.surah && x.ayah === box.ayah &&
    AUDIO_KEYS.some((k) => x[k] !== undefined));
  if (!src0) return box;
  const copy = { ...box };
  for (const k of AUDIO_KEYS) if (src0[k] !== undefined) copy[k] = src0[k];
  return copy;
});

if (WRITE) {
  const payload = pick(out);
  const json = JSON.stringify(payload, null, 0);
  for (const target of TARGETS) {
    fs.writeFileSync(path.join(ROOT, target), json);
    console.log("wrote", target, (json.length / 1024).toFixed(1) + "KB");
  }
}

if (MERGE) {
  const generated = pick(out);
  for (const target of TARGETS) {
    const abs = path.join(ROOT, target);
    let existing = {};
    if (fs.existsSync(abs)) {
      try { existing = JSON.parse(fs.readFileSync(abs, "utf8")); } catch { existing = {}; }
    }
    const added = [];
    const merged = { ...existing };
    for (const [src, boxes] of Object.entries(generated)) {
      if (!boxes.length) continue;
      if (merged[src]) continue;
      merged[src] = boxes;
      added.push(src);
    }
    fs.writeFileSync(abs, JSON.stringify(merged, null, 0));
    const t = Object.values(merged).reduce((n, b) => n + b.length, 0);
    console.log(`${target}: صفحات=${Object.keys(merged).length} مربعات=${t} مضاف=[${added.join(", ")}]`);
  }
}

if (REBUILD) {
  const generated = pick(out);
  for (const target of TARGETS) {
    const abs = path.join(ROOT, target);
    let existing = {};
    try { existing = JSON.parse(fs.readFileSync(abs, "utf8")); } catch { existing = {}; }
    const merged = { ...existing };
    const log = [];
    for (const [src, gen] of Object.entries(generated)) {
      if (!gen.length) continue;
      const old = existing[src] || [];
      merged[src] = carryAudio(gen, old);
      log.push(`${src}: ${old.length}→${merged[src].length}`);
    }
    fs.writeFileSync(abs, JSON.stringify(merged, null, 0));
    console.log(target, log.join(" "));
  }
}
