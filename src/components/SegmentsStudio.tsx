import React, { useEffect, useMemo, useState } from "react";
import {
  Play, Trash2, Scissors, Link2, Download, Baby, GraduationCap,
  CircleDot, Square, Check, RotateCcw, Loader2,
} from "lucide-react";
import type { AyahPart } from "@/data/ayahCoordinates";

/**
 * SegmentsStudio — المرحلة 1 و 2 من تنظيم المزامنة:
 *
 * المرحلة 1 (استماع وتسجيل حر): نسجّل مقاطع الصوت بضغطتين فقط (بداية / نهاية)
 * دون أي إلزام بالانتقال إلى آية أو ربط. لكل متحدث (المعلم والطفل) قائمة
 * مستقلة متسلسلة: segment_1, segment_2, …
 *
 * المرحلة 2 (الربط بالتظليل): نختار آية ثم نختار مقطعاً أو أكثر من مقاطع
 * المعلم (ومقاطع الطفل المقابلة لها) ونضغط «ربط بالآية» فيُبنى `parts`
 * للآية: معلم1 ← طفل1 ← معلم2 ← طفل2 … ويعمل بها المشغّل مباشرة.
 */

export type SegmentSpeaker = "teacher" | "kids";

export interface FreeSegment {
  start: number;
  end: number;
}

export interface SegmentsStudioProps {
  surahNum: number;
  surahName?: string;
  /** المتحدث الذي صوته محمّل الآن في المشغّل */
  speaker: SegmentSpeaker;
  currentTime: number;
  /** الآيات الفريدة في السورة مع عدد الأجزاء المحفوظة حالياً */
  ayahs: { ayah: number; label?: string; partsCount: number }[];
  selectedAyah: number | null;
  onSelectAyah: (ayah: number) => void;
  onPlayRange: (start: number, end: number) => void;
  onSeek: (time: number) => void;
  onApplyParts: (ayah: number, parts: AyahPart[]) => void;
  onExport: (segments: { teacher: FreeSegment[]; kids: FreeSegment[] }) => void;
  /** تصدير المصحف المظلَّل كملف ZIP (HTML + صور) — زر إضافي */
  onExportMushaf?: () => void;
  exportingMushaf?: boolean;
}

const storageKey = (surah: number, sp: SegmentSpeaker) => `mushaf:syncSegments:v1:${surah}:${sp}`;

const loadList = (surah: number, sp: SegmentSpeaker): FreeSegment[] => {
  try {
    const raw = localStorage.getItem(storageKey(surah, sp));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((s: FreeSegment) => Number.isFinite(s?.start) && Number.isFinite(s?.end) && s.end > s.start)
      .map((s: FreeSegment) => ({ start: Number(s.start), end: Number(s.end) }));
  } catch {
    return [];
  }
};

const saveList = (surah: number, sp: SegmentSpeaker, list: FreeSegment[]) => {
  try {
    localStorage.setItem(storageKey(surah, sp), JSON.stringify(list));
  } catch {
    /* ignore */
  }
};

const r2 = (n: number) => Number(n.toFixed(2));

const fmt = (sec: number): string => {
  if (!Number.isFinite(sec) || sec < 0) return "--:--.--";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 100);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms).padStart(2, "0")}`;
};

const speakerWord = (sp: SegmentSpeaker) => (sp === "kids" ? "الطفل" : "المعلم");

export default function SegmentsStudio({
  surahNum,
  surahName,
  speaker,
  currentTime,
  ayahs,
  selectedAyah,
  onSelectAyah,
  onPlayRange,
  onSeek,
  onApplyParts,
  onExport,
  onExportMushaf,
  exportingMushaf,
}: SegmentsStudioProps) {
  const [teacher, setTeacher] = useState<FreeSegment[]>([]);
  const [kids, setKids] = useState<FreeSegment[]>([]);
  const [loadedSurah, setLoadedSurah] = useState<number | null>(null);
  // بداية المقطع المفتوح (قيد التسجيل) لكل متحدث على حدة
  const [openStart, setOpenStart] = useState<Record<SegmentSpeaker, number | null>>({ teacher: null, kids: null });
  const [message, setMessage] = useState<string>("");
  // المقاطع المختارة للربط (أرقام تبدأ من 1)
  const [teacherPicked, setTeacherPicked] = useState<number[]>([]);
  const [kidsPicked, setKidsPicked] = useState<number[]>([]);

  // تحميل مقاطع السورة (محفوظة محلياً) عند تبديل السورة
  useEffect(() => {
    setTeacher(loadList(surahNum, "teacher"));
    setKids(loadList(surahNum, "kids"));
    setOpenStart({ teacher: null, kids: null });
    setTeacherPicked([]);
    setKidsPicked([]);
    setMessage("");
    setLoadedSurah(surahNum);
  }, [surahNum]);

  // حفظ تلقائي بعد التحميل فقط (لا نكتب فوق القوائم قبل قراءتها)
  useEffect(() => {
    if (loadedSurah !== surahNum) return;
    saveList(surahNum, "teacher", teacher);
  }, [teacher, surahNum, loadedSurah]);
  useEffect(() => {
    if (loadedSurah !== surahNum) return;
    saveList(surahNum, "kids", kids);
  }, [kids, surahNum, loadedSurah]);

  const lists = { teacher, kids } as Record<SegmentSpeaker, FreeSegment[]>;
  const setList = (sp: SegmentSpeaker, next: FreeSegment[]) => {
    if (sp === "teacher") setTeacher(next);
    else setKids(next);
  };
  const shiftList = (sp: SegmentSpeaker, shift: number) => {
    setList(sp, lists[sp].map((s) => ({ start: Math.max(0, r2(s.start + shift)), end: Math.max(0.05, r2(s.end + shift)) })));
  };

  /** زر التسجيل: ضغطة أولى = بداية المقطع · ضغطة ثانية = نهايته وإضافته للقائمة */
  const toggleRecord = (sp: SegmentSpeaker) => {
    if (sp !== speaker) {
      setMessage(`شغّل تبويب ${speakerWord(sp)} أولاً لتسجيل مقاطعه (الصوت المحمّل الآن صوت ${speakerWord(speaker)}).`);
      return;
    }
    const now = r2(currentTime);
    const start = openStart[sp];
    if (start === null) {
      setOpenStart({ ...openStart, [sp]: now });
      setMessage(`بدأ المقطع ${lists[sp].length + 1} ل${speakerWord(sp)} عند ${fmt(now)} — اضغط الزر مرة أخرى عند نهايته.`);
      return;
    }
    if (now <= start + 0.05) {
      setMessage("المقطع فارغ: حرّك الصوت بعد البداية ثم أنهِ المقطع.");
      return;
    }
    setList(sp, [...lists[sp], { start: r2(start), end: now }]);
    setOpenStart({ ...openStart, [sp]: null });
    setMessage(`أُضيف المقطع ${lists[sp].length + 1}: ${fmt(start)} → ${fmt(now)}.`);
  };

  /** تعديل سريع مع حماية الترتيب: البداية تبقى قبل النهاية دائماً */
  const updateSegment = (sp: SegmentSpeaker, index: number, patch: Partial<FreeSegment>) => {
    setList(
      sp,
      lists[sp].map((s, i) => {
        if (i !== index) return s;
        const next = { ...s, ...patch };
        if (patch.start !== undefined && next.start >= next.end) next.start = Math.max(0, r2(next.end - 0.05));
        if (patch.end !== undefined && next.end <= next.start) next.end = r2(next.start + 0.05);
        return { start: Math.max(0, r2(next.start)), end: r2(next.end) };
      }),
    );
  };

  const deleteSegment = (sp: SegmentSpeaker, index: number) => {
    setList(sp, lists[sp].filter((_, i) => i !== index));
    const pick = sp === "teacher" ? teacherPicked : kidsPicked;
    const shift = (n: number) => (n === index + 1 ? null : n > index + 1 ? n - 1 : n);
    const next = pick.map(shift).filter((n): n is number => n !== null);
    if (sp === "teacher") setTeacherPicked(next);
    else setKidsPicked(next);
  };

  const togglePick = (sp: SegmentSpeaker, n: number) => {
    const pick = sp === "teacher" ? teacherPicked : kidsPicked;
    const next = pick.includes(n) ? pick.filter((x) => x !== n) : [...pick, n].sort((a, b) => a - b);
    if (sp === "teacher") setTeacherPicked(next);
    else setKidsPicked(next);
  };

  /**
   * بناء الأجزاء: المعلم المختار بالترتيب، والطفل المقابل له.
   * إن لم تختر مقاطع طفل صريحة يُؤخذ الطفل الذي يحمل نفس أرقام مقاطع المعلم.
   */
  const plannedParts = useMemo<AyahPart[]>(() => {
    const tSel = [...teacherPicked].sort((a, b) => a - b);
    const kSel = [...kidsPicked].sort((a, b) => a - b);
    const kEff = kSel.length > 0
      ? kSel
      : tSel.filter((n) => n <= kids.length);
    const count = Math.max(tSel.length, kEff.length);
    const out: AyahPart[] = [];
    for (let i = 0; i < count; i++) {
      const t = tSel[i] ? teacher[tSel[i] - 1] : undefined;
      const k = kEff[i] ? kids[kEff[i] - 1] : undefined;
      if (!t && !k) continue;
      out.push({
        id: `seg_${surahNum}_${tSel[i] ?? "x"}_${kEff[i] ?? "x"}_${i}`,
        tStart: t ? r2(t.start) : 0,
        tEnd: t ? r2(t.end) : 0,
        ...(k ? { kStart: r2(k.start), kEnd: r2(k.end) } : {}),
      });
    }
    return out;
  }, [teacherPicked, kidsPicked, teacher, kids, surahNum]);

  const linkToAyah = () => {
    if (selectedAyah === null) {
      setMessage("اختر آية أولاً من قائمة الآيات.");
      return;
    }
    if (plannedParts.length === 0) {
      setMessage("اختر مقطعاً واحداً على الأقل من المعلم أو الطفل.");
      return;
    }
    onApplyParts(selectedAyah, plannedParts);
    setMessage(`تم ربط ${plannedParts.length} جزءاً بالآية ${selectedAyah}. اضغط «حفظ الكل» لتثبيت التوقيت.`);
  };

  const stepPreview = plannedParts
    .map((p, i) => {
      const t = p.tEnd > p.tStart ? `م${i + 1}` : "";
      const k = p.kStart !== undefined && p.kEnd !== undefined && p.kEnd > p.kStart ? `ط${i + 1}` : "";
      return [t, k].filter(Boolean).join(" ← ");
    })
    .filter(Boolean)
    .join(" ← ");

  const renderList = (sp: SegmentSpeaker) => {
    const list = lists[sp];
    const picked = sp === "teacher" ? teacherPicked : kidsPicked;
    const isOpen = openStart[sp] !== null;
    const accent = sp === "kids"
      ? { text: "text-sky-300", border: "border-sky-500/40", bg: "bg-sky-500/15", solid: "bg-sky-500" }
      : { text: "text-amber-300", border: "border-amber-500/40", bg: "bg-amber-500/15", solid: "bg-amber-500" };

    return (
      <div key={sp} className={`bg-black/40 border ${accent.border} rounded-2xl p-3 space-y-2.5`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className={`text-xs font-black flex items-center gap-1.5 ${accent.text}`}>
            {sp === "kids" ? <Baby className="w-4 h-4" /> : <GraduationCap className="w-4 h-4" />}
            <span>مقاطع {speakerWord(sp)}</span>
            <span className="text-[10px] font-mono text-stone-400">({list.length})</span>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => shiftList(sp, -0.1)}
              className="px-2 py-1 rounded-lg text-[10px] font-mono font-bold bg-white/5 hover:bg-white/10 text-stone-300 border border-white/10"
              title="إزاحة كل المقاطع 0.1 ثانية للخلف"
            >
              ‹ 0.1s
            </button>
            <button
              onClick={() => shiftList(sp, 0.1)}
              className="px-2 py-1 rounded-lg text-[10px] font-mono font-bold bg-white/5 hover:bg-white/10 text-stone-300 border border-white/10"
              title="إزاحة كل المقاطع 0.1 ثانية للأمام"
            >
              0.1s ›
            </button>
            <button
              onClick={() => toggleRecord(sp)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-black flex items-center gap-1.5 transition-all active:scale-95 ${
                isOpen ? "bg-red-500 text-white" : `${accent.solid} text-black`
              } ${sp !== speaker ? "opacity-60" : ""}`}
              title={isOpen ? "إنهاء المقطع وإضافته للقائمة" : "بداية مقطع من وقت الصوت الحالي"}
            >
              {isOpen ? <Square className="w-3.5 h-3.5" /> : <CircleDot className="w-3.5 h-3.5" />}
              <span>{isOpen ? `إنهاء المقطع ${list.length + 1}` : "تسجيل مقطع"}</span>
            </button>
          </div>
        </div>

        {isOpen && (
          <p className="text-[10px] font-mono text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-2 py-1">
            المقطع {list.length + 1} مفتوح من {fmt(openStart[sp]!)} — يتابع حتى تضغط «إنهاء المقطع».
          </p>
        )}

        {list.length === 0 ? (
          <p className="text-[10px] text-stone-500 text-center py-2 border border-dashed border-white/10 rounded-lg">
            لا مقاطع بعد. استمع للملف وسجّل بداية ونهاية كل وقفة.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
            {list.map((seg, i) => {
              const n = i + 1;
              const isPicked = picked.includes(n);
              return (
                <div
                  key={`${sp}-${n}-${seg.start}-${seg.end}`}
                  className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] ${
                    isPicked ? `${accent.bg} ${accent.border}` : "bg-white/[0.03] border-white/10"
                  }`}
                >
                  <button
                    onClick={() => togglePick(sp, n)}
                    className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 ${
                      isPicked ? `${accent.solid} text-black border-transparent` : "border-white/20 text-transparent"
                    }`}
                    title="اختيار هذا المقطع للربط"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                  <span className="font-mono font-bold text-stone-300 min-w-[62px]">segment_{n}</span>
                  <input
                    type="number"
                    step="0.05"
                    value={seg.start}
                    onChange={(e) => updateSegment(sp, i, { start: Number(e.target.value) })}
                    className="w-[74px] bg-black/50 border border-white/10 rounded-md px-1 py-0.5 font-mono text-[10px] text-white outline-none focus:border-cyan-400/60"
                    title="بداية المقطع (ثانية)"
                  />
                  <span className="text-stone-500">→</span>
                  <input
                    type="number"
                    step="0.05"
                    value={seg.end}
                    onChange={(e) => updateSegment(sp, i, { end: Number(e.target.value) })}
                    className="w-[74px] bg-black/50 border border-white/10 rounded-md px-1 py-0.5 font-mono text-[10px] text-white outline-none focus:border-cyan-400/60"
                    title="نهاية المقطع (ثانية)"
                  />
                  <span className="flex-1" />
                  <button
                    onClick={() => (sp === speaker ? onPlayRange(seg.start, seg.end) : setMessage(`شغّل تبويب ${speakerWord(sp)} للاستماع لمقاطعه.`))}
                    className={`p-1 rounded-md ${sp === speaker ? "hover:bg-white/10 text-emerald-300" : "text-stone-600"}`}
                    title="معاينة المقطع"
                  >
                    <Play className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => onSeek(seg.start)}
                    className="p-1 rounded-md hover:bg-white/10 text-stone-300"
                    title="الانتقال إلى بداية المقطع"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => deleteSegment(sp, i)}
                    className="p-1 rounded-md hover:bg-red-500/20 text-red-300"
                    title="حذف المقطع"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="bg-stone-900/80 border border-cyan-400/20 rounded-2xl p-4 shadow-xl space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-sm font-black text-white flex items-center gap-2">
          <Scissors className="w-4 h-4 text-cyan-300" />
          <span>تسجيل المقاطع ثم ربطها بالتظليل</span>
          <span className="text-[10px] font-mono text-cyan-300/80">
            {surahName ? `سورة ${surahName}` : `سورة ${surahNum}`}
          </span>
        </span>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => onExport({ teacher, kids })}
            className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/40 flex items-center gap-1.5 active:scale-95 transition-all"
            title="تنزيل ملف JSON نظيف: المقاطع والآيات بأجزائها"
          >
            <Download className="w-3.5 h-3.5" />
            تصدير JSON
          </button>
          {onExportMushaf && (
            <button
              onClick={onExportMushaf}
              disabled={exportingMushaf}
              className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-500/40 flex items-center gap-1.5 active:scale-95 transition-all disabled:opacity-60"
              title="تنزيل ملف ZIP فيه صفحة HTML + صور المصحف + التظليل — افتح index.html بعد فك الضغط"
            >
              {exportingMushaf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              تصدير المصحف المظلَّل (HTML)
            </button>
          )}
          <button
            onClick={() => {
              setTeacher(loadList(surahNum, "teacher"));
              setKids(loadList(surahNum, "kids"));
              setMessage("أُعيد تحميل المقاطع المحفوظة لهذه السورة.");
            }}
            className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-white/5 hover:bg-white/10 text-stone-300 border border-white/10 flex items-center gap-1.5 active:scale-95"
            title="إعادة تحميل المقاطع المحفوظة محلياً"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            تحديث
          </button>
        </div>
      </div>

      <p className="text-[10px] leading-relaxed text-stone-400">
        المرحلة 1: استمع وسجّل المقاطع ({fmt(currentTime)} الآن). المرحلة 2: اختر آية، ثم اختر مقاطع المعلم ومقاطع الطفل المقابلة، واضغط «ربط بالآية».
        الترتيب: معلم 1 ← طفل 1 ← معلم 2 ← طفل 2 …
      </p>

      {message && (
        <p className="text-[10px] font-bold text-emerald-200 bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-2.5 py-1.5">
          {message}
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {renderList("teacher")}
        {renderList("kids")}
      </div>

      {/* المرحلة 2: اختيار الآية ثم الربط */}
      <div className="bg-black/40 border border-fuchsia-500/25 rounded-2xl p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs font-black text-fuchsia-200 flex items-center gap-1.5">
            <Link2 className="w-4 h-4" />
            <span>ربط المقاطع بالآية</span>
          </span>
          <span className="text-[10px] font-mono text-stone-400">
            {selectedAyah !== null ? `الآية المختارة: ${selectedAyah}` : "لم تُختر آية"}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap max-h-36 overflow-y-auto pr-1">
          {ayahs.length === 0 && (
            <span className="text-[10px] text-stone-500">لا آيات محمّلة لهذه السورة.</span>
          )}
          {ayahs.map((a) => (
            <button
              key={`pick-ayah-${a.ayah}`}
              onClick={() => onSelectAyah(a.ayah)}
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-all ${
                selectedAyah === a.ayah
                  ? "bg-fuchsia-500 text-black border-fuchsia-400"
                  : "bg-white/5 text-stone-200 border-white/10 hover:bg-white/10"
              }`}
              title={a.partsCount > 0 ? `${a.partsCount} جزء محفوظ` : "لا أجزاء محفوظة"}
            >
              {a.label || (a.ayah === 0 ? "البسملة" : `الآية ${a.ayah}`)}
              {a.partsCount > 0 && <span className="ms-1 text-[9px] font-mono opacity-70">({a.partsCount})</span>}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-bold text-amber-300">مقاطع المعلم:</span>
            {teacher.length === 0 && <span className="text-[10px] text-stone-500">—</span>}
            {teacher.map((_, i) => (
              <button
                key={`pick-t-${i}`}
                onClick={() => togglePick("teacher", i + 1)}
                className={`w-8 h-7 rounded-lg text-[10px] font-mono font-black border ${
                  teacherPicked.includes(i + 1)
                    ? "bg-amber-400 text-black border-amber-300"
                    : "bg-white/5 text-stone-300 border-white/10 hover:bg-white/10"
                }`}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-bold text-sky-300">مقاطع الطفل:</span>
            {kids.length === 0 && <span className="text-[10px] text-stone-500">—</span>}
            {kids.map((_, i) => (
              <button
                key={`pick-k-${i}`}
                onClick={() => togglePick("kids", i + 1)}
                className={`w-8 h-7 rounded-lg text-[10px] font-mono font-black border ${
                  kidsPicked.includes(i + 1)
                    ? "bg-sky-400 text-black border-sky-300"
                    : "bg-white/5 text-stone-300 border-white/10 hover:bg-white/10"
                }`}
              >
                {i + 1}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[10px] font-mono text-stone-400">
            {plannedParts.length > 0 ? stepPreview : "لا اختيار بعد"}
          </span>
          <button
            onClick={linkToAyah}
            disabled={selectedAyah === null || plannedParts.length === 0}
            className="px-4 py-2 rounded-xl text-[11px] font-black bg-fuchsia-500 hover:bg-fuchsia-400 text-black disabled:opacity-40 disabled:hover:bg-fuchsia-500 flex items-center gap-1.5 active:scale-95 transition-all"
          >
            <Link2 className="w-3.5 h-3.5" />
            ربط بالآية
          </button>
        </div>
      </div>
    </div>
  );
}
