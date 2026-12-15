import { buildZipBlob, type ZipEntry } from "./zipStore";
import {
  AYAH_COORDINATES,
  getPageAyahBoxes,
  getSavedAyahCoordinates,
  type AyahBox,
} from "@/data/ayahCoordinates";
import {
  getAllPageImages,
  getCustomPages,
  normalizeImageKey,
  pageNumForKey,
} from "@/data/customPages";
import { isTauri, saveBase64Image } from "@/utils/tauriUtils";

export interface ShadingExportPage {
  /** معرّف الصفحة في التطبيق (مثل /pages/0.jpg) */
  src: string;
  /** اسم الصفحة الظاهر في القائمة */
  label: string;
  /** رابط صورة الصفحة (مسار نسبي أو data URL) */
  imageUrl: string;
  /** مربعات التظليل كما تظهر في المصحف */
  boxes: AyahBox[];
}

export interface ShadingExportResult {
  blob: Blob;
  pages: number;
  boxes: number;
  missing: number;
}

const EXT_BY_TYPE: Record<string, string> = {
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
};

const fileNameForPage = (src: string, ext: string): string => {
  const m = src.match(/\/pages\/(\d+)\./i);
  if (m) return `pages/${m[1]}.${ext}`;
  const clean = src.replace(/^\/+/, "").replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "page";
  return `pages/${clean}.${ext}`;
};

const STANDALONE_HTML = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>المصحف المظلَّل</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #14120f; color: #f5f0e6; font-family: "Segoe UI", Tahoma, Arial, sans-serif; }
  header { position: sticky; top: 0; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; padding: 10px 12px; background: rgba(20,18,15,.92); border-bottom: 1px solid #3a3123; backdrop-filter: blur(6px); }
  header h1 { margin: 0 8px; font-size: 17px; color: #fbbf24; }
  button, select { font: inherit; font-size: 13px; font-weight: 700; color: #f5f0e6; background: #2a2318; border: 1px solid #4b3f2a; border-radius: 10px; padding: 7px 12px; cursor: pointer; }
  button:hover { background: #3a3020; }
  button:active { transform: scale(.97); }
  select { max-width: 240px; }
  main { display: flex; justify-content: center; padding: 14px 10px 130px; }
  .page-wrap { position: relative; width: min(92vw, 760px); aspect-ratio: 1260 / 1929; background: #fffdf8; border-radius: 10px; overflow: hidden; box-shadow: 0 10px 40px rgba(0,0,0,.5); }
  .page-wrap img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: fill; user-select: none; }
  .page-wrap svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  .box { fill: transparent; stroke: rgba(245, 158, 11, .28); stroke-width: 2.5; cursor: pointer; transition: fill .15s, stroke .15s; }
  .box:hover { fill: rgba(245, 158, 11, .14); stroke: rgba(245, 158, 11, .75); }
  .box.active-teacher { fill: rgba(245, 158, 11, .38); stroke: #f59e0b; stroke-width: 5; filter: drop-shadow(0 0 8px rgba(245,158,11,.8)); }
  .box.active-kids { fill: rgba(14, 165, 233, .35); stroke: #0ea5e9; stroke-width: 5; filter: drop-shadow(0 0 8px rgba(14,165,233,.8)); }
  .box.selected { fill: rgba(245, 158, 11, .22); stroke: #fbbf24; stroke-width: 4; }
  footer { position: fixed; bottom: 0; left: 0; right: 0; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px; padding: 10px 12px; background: rgba(20,18,15,.95); border-top: 1px solid #3a3123; }
  audio { width: min(92vw, 520px); height: 40px; }
  #status { font-size: 13px; font-weight: 700; color: #d6cbb5; min-width: 120px; text-align: center; }
  .hint { font-size: 11px; color: #a89b82; text-align: center; margin-top: 6px; }
</style>
</head>
<body>
<header>
  <h1>المصحف المظلَّل</h1>
  <button id="prevBtn" type="button">◀ السابقة</button>
  <select id="pageSelect"></select>
  <button id="nextBtn" type="button">التالية ▶</button>
</header>
<main>
  <div>
    <div class="page-wrap" id="pageWrap">
      <img id="pageImg" alt="">
      <svg id="overlay" viewBox="0 0 1260 1929" preserveAspectRatio="none"></svg>
    </div>
    <div class="hint">اضغط على أي آية لتشغيل تلاوتها مع إضاءة التظليل. الأصفر للمعلّم والأزرق للطفل.</div>
  </div>
</main>
<footer>
  <span id="status">جاهز</span>
  <audio id="player" controls preload="metadata"></audio>
</footer>
<script src="shading-data.js"></script>
<script>
(function () {
  var DATA = window.MUSHAF_DATA || { pages: [] };
  var PAGE_SIZE = { width: 1260, height: 1929 };
  var AUDIO_BASES = [
    "https://huggingface.co/datasets/hammoualiyoucef20/quran-audio/resolve/main/",
    "https://archive.org/download/quran-audio-files-for-kids/"
  ];
  var pages = DATA.pages || [];
  var current = 0;
  var selectedBox = null;
  var activeBox = null;
  var activeKind = "";
  var activeIndex = -1;
  var currentSurah = 0;
  var baseIndex = 0;

  var img = document.getElementById("pageImg");
  var svg = document.getElementById("overlay");
  var sel = document.getElementById("pageSelect");
  var player = document.getElementById("player");
  var statusEl = document.getElementById("status");

  function boxTimeRange(box) {
    var startT = null, endT = null, kStart = null, kEnd = null;
    if (typeof box.audioStart === "number" && typeof box.audioEnd === "number" && box.audioEnd > box.audioStart) {
      startT = box.audioStart; endT = box.audioEnd;
    } else if (Array.isArray(box.parts) && box.parts.length) {
      var first = box.parts[0], last = box.parts[box.parts.length - 1];
      if (typeof first.tStart === "number" && typeof last.tEnd === "number" && last.tEnd > first.tStart) {
        startT = first.tStart; endT = last.tEnd;
      }
    }
    if (typeof box.kidsStart === "number" && typeof box.kidsEnd === "number" && box.kidsEnd > box.kidsStart) {
      kStart = box.kidsStart; kEnd = box.kidsEnd;
    }
    return { startT: startT, endT: endT, kStart: kStart, kEnd: kEnd };
  }

  function fillPageSelect() {
    pages.forEach(function (p, i) {
      var opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = p.label || p.src;
      sel.appendChild(opt);
    });
  }

  function findBoxIndex(box) {
    var list = (pages[current] && pages[current].boxes) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] === box) return i;
    }
    return -1;
  }

  function render() {
    var page = pages[current];
    if (!page) return;
    img.src = page.image;
    img.alt = page.label || "";
    sel.value = String(current);
    svg.innerHTML = "";
    page.boxes.forEach(function (box, i) {
      var rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("x", String(box.x));
      rect.setAttribute("y", String(box.y));
      rect.setAttribute("width", String(box.width));
      rect.setAttribute("height", String(box.height));
      rect.setAttribute("rx", "22");
      rect.setAttribute("ry", "18");
      rect.setAttribute("class", "box");
      var title = document.createElementNS("http://www.w3.org/2000/svg", "title");
      title.textContent = (box.label || ("آية " + box.ayah)) + " - سورة " + box.surah;
      rect.appendChild(title);
      rect.addEventListener("click", function () { onBoxClick(box); });
      svg.appendChild(rect);
      box.__el = rect;
      box.__page = current;
    });
    highlight();
  }

  function highlight() {
    pages.forEach(function (p, pi) {
      (p.boxes || []).forEach(function (box) {
        if (!box.__el) return;
        var cls = "box";
        if (box === activeBox) {
          cls += activeKind === "kids" ? " active-kids" : " active-teacher";
        } else if (box === selectedBox && pi === current) {
          cls += " selected";
        }
        box.__el.setAttribute("class", cls);
      });
    });
  }

  function setStatus(t) { statusEl.textContent = t; }

  function loadSurah(surah, startAt, autoplay) {
    if (!surah || surah < 1) return;
    var url = AUDIO_BASES[baseIndex] + surah + ".mp3";
    var changed = currentSurah !== surah || !player.src;
    currentSurah = surah;
    if (changed) {
      player.src = url;
      player.onloadedmetadata = function () {
        if (typeof startAt === "number" && isFinite(startAt)) {
          try { player.currentTime = startAt; } catch (e) {}
        }
        if (autoplay) player.play().catch(function () {});
      };
    } else {
      if (typeof startAt === "number" && isFinite(startAt)) {
        try { player.currentTime = startAt; } catch (e) {}
      }
      if (autoplay) player.play().catch(function () {});
    }
  }

  player.addEventListener("error", function () {
    if (baseIndex < AUDIO_BASES.length - 1) {
      baseIndex++;
      var s = currentSurah;
      currentSurah = 0;
      loadSurah(s, player.currentTime || 0, !player.paused);
    } else {
      setStatus("تعذّر تحميل الصوت (تحتاج إنترنت)");
    }
  });

  function onBoxClick(box) {
    selectedBox = box;
    var r = boxTimeRange(box);
    var startAt = r.startT;
    if (startAt === null) startAt = r.kStart;
    if (startAt === null) {
      highlight();
      setStatus("هذه الآية بلا توقيت صوت");
      return;
    }
    baseIndex = 0;
    setStatus("سورة " + box.surah + " - " + (box.label || ("آية " + box.ayah)));
    loadSurah(box.surah, startAt, true);
    highlight();
  }

  var rafId = 0;
  function tick() {
    rafId = 0;
    if (!player.paused && !player.ended) {
      var t = player.currentTime;
      var found = null;
      var foundKind = "";
      var foundPage = -1;
      pages.forEach(function (p, pi) {
        (p.boxes || []).forEach(function (box) {
          if (box.surah !== currentSurah) return;
          var r = boxTimeRange(box);
          if (r.kStart !== null && t >= r.kStart - 0.05 && t <= r.kEnd + 0.15) {
            found = box; foundKind = "kids"; foundPage = pi;
          } else if (found === null && r.startT !== null && t >= r.startT - 0.05 && t <= r.endT + 0.15) {
            found = box; foundKind = "teacher"; foundPage = pi;
          }
        });
      });
      if (found && found !== activeBox) {
        activeBox = found;
        activeKind = foundKind;
        if (foundPage >= 0 && foundPage !== current) {
          current = foundPage;
          render();
        } else {
          highlight();
        }
      } else if (!found && activeBox) {
        activeBox = null; activeKind = "";
        highlight();
      }
    }
    if (!player.paused && !player.ended) {
      rafId = window.setTimeout(tick, 90);
    }
  }
  function startTick() { if (!rafId) rafId = window.setTimeout(tick, 90); }
  player.addEventListener("play", function () { setStatus("جارٍ التشغيل"); startTick(); });
  player.addEventListener("pause", function () { if (!player.ended) setStatus("متوقف"); });
  player.addEventListener("ended", function () { activeBox = null; activeKind = ""; highlight(); setStatus("انتهى"); });

  document.getElementById("prevBtn").addEventListener("click", function () {
    if (current > 0) { current--; render(); }
  });
  document.getElementById("nextBtn").addEventListener("click", function () {
    if (current < pages.length - 1) { current++; render(); }
  });
  sel.addEventListener("change", function () {
    current = parseInt(sel.value, 10) || 0;
    render();
  });

  if (!pages.length) {
    setStatus("لا توجد صفحات في الملف");
  } else {
    fillPageSelect();
    render();
    setStatus("جاهز - " + pages.length + " صفحة");
  }
})();
</script>
</body>
</html>
`;

/** يجلب صورة الصفحة كبايتات (يدعم المسارات النسبية و data URL) */
const fetchImageBytes = async (url: string): Promise<{ bytes: Uint8Array; type: string } | null> => {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.size) return null;
    if (blob.type && !blob.type.startsWith("image/")) return null;
    return { bytes: new Uint8Array(await blob.arrayBuffer()), type: blob.type || "image/jpeg" };
  } catch {
    return null;
  }
};

/**
 * يبني ملف ZIP فيه:
 *  - index.html: قارئ مستقل يعرض صور المصحف مع التظليل ويشغّل الصوت
 *  - shading-data.js: بيانات الصفحات والمربعات
 *  - pages/*: صور صفحات المصحف
 */
export const buildShadingHtmlZip = async (pages: ShadingExportPage[]): Promise<ShadingExportResult> => {
  const enc = new TextEncoder();
  const entries: ZipEntry[] = [];
  const dataPages: Array<{ src: string; label: string; image: string; boxes: AyahBox[] }> = [];
  let missing = 0;
  let boxesCount = 0;

  for (const page of pages) {
    if (!page.imageUrl || page.boxes.length === 0) {
      missing++;
      continue;
    }
    const img = await fetchImageBytes(page.imageUrl);
    if (!img) {
      missing++;
      continue;
    }
    const ext = EXT_BY_TYPE[img.type] || "jpg";
    const imageName = fileNameForPage(page.src, ext);
    entries.push({ name: imageName, data: img.bytes });
    dataPages.push({
      src: page.src,
      label: page.label || page.src,
      image: imageName,
      boxes: page.boxes,
    });
    boxesCount += page.boxes.length;
  }

  const dataJs =
    "window.MUSHAF_DATA = " +
    JSON.stringify({ exportedAt: new Date().toISOString(), pages: dataPages }) +
    ";\n";

  entries.push({ name: "index.html", data: enc.encode(STANDALONE_HTML) });
  entries.push({ name: "shading-data.js", data: enc.encode(dataJs) });

  return {
    blob: buildZipBlob(entries),
    pages: dataPages.length,
    boxes: boxesCount,
    missing,
  };
};

/** يجمع كل صفحات التظليل المحفوظة + صورها (المخصّصة من الذاكرة/السيرفر أو صفحات المصحف) */
export const collectShadingExportPages = async (): Promise<ShadingExportPage[]> => {
  const saved = getSavedAyahCoordinates();
  const srcSet = new Set<string>([...Object.keys(saved), ...Object.keys(AYAH_COORDINATES)]);
  let imgs: Record<string, string> = {};
  try {
    imgs = (await getAllPageImages()) || {};
  } catch {
    imgs = {};
  }
  const customList = getCustomPages();
  const out: ShadingExportPage[] = [];
  for (const src of srcSet) {
    const boxes = getPageAyahBoxes(src);
    if (!boxes.length) continue;
    const norm = normalizeImageKey(src) || src;
    const custom = imgs[src] || imgs[norm] || "";
    let imageUrl = "";
    if (custom && (custom.startsWith("data:") || custom.startsWith("http") || custom.startsWith("blob:"))) {
      imageUrl = custom;
    } else if (!src.startsWith("custom:") && !src.startsWith("/custom:")) {
      imageUrl = src;
    }
    if (!imageUrl) continue;
    const info = customList.find((p) => p.src === src || normalizeImageKey(p.src) === norm);
    const num = pageNumForKey(src);
    const label =
      info?.name ||
      (Number.isFinite(num) && num !== Number.MAX_SAFE_INTEGER ? `صفحة ${num}` : src);
    out.push({ src, label, imageUrl, boxes });
  }
  return out;
};

/**
 * يجهّز ملف ZIP (HTML + صور + تظليل) ويبدأ تنزيله: mushaf-shaded-YYYY-MM-DD.zip
 * نفس الدالة تُستعمل من كل أماكن التصدير (المصحف، أدوات التظليل، ربط الصوت).
 */
export const downloadShadedMushafZip = async (): Promise<{
  result: ShadingExportResult;
  fileName: string;
}> => {
  const pages = await collectShadingExportPages();
  const result = await buildShadingHtmlZip(pages);
  const fileName = `mushaf-shaded-${new Date().toISOString().slice(0, 10)}.zip`;
  if (result.pages > 0) {
    // على سطح المكتب (Tauri): يُحفظ في نفس مجلد التصدير الوحيد
    // Pictures/مصحف-أيوب-أمين عبر نفس دالة الحفظ المستعملة للصور.
    let savedPath: string | null = null;
    if (isTauri()) {
      try {
        const bytes = new Uint8Array(await result.blob.arrayBuffer());
        let binary = "";
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
        }
        savedPath = await saveBase64Image(btoa(binary), fileName);
      } catch {
        savedPath = null;
      }
    }
    if (!savedPath) {
      // المتصفح: مسار التنزيل الافتراضي فقط
      const url = URL.createObjectURL(result.blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }
  }
  return { result, fileName };
};
