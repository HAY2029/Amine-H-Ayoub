import { useState, useRef, useMemo, useEffect, useCallback } from "react";
import { Play, Pause, RotateCcw, Save, Check, Trash2, Wand2, Volume2, StopCircle, ArrowLeft, Link2, Mic, Loader2, Bot, Ruler, Layers, Square } from "lucide-react";
import { Link } from "react-router-dom";
import { getSavedTimings, saveSurahTimings, clearSavedSurahTimings, getSurahAyahTotal, SurahTimings, AudioSegment } from "@/data/ayahTimings";
import { getAudioPath as audioPath } from "@/data/audioUrls";
import { resolvePlayableAudioUrl } from "@/data/offlineAudioCache";
import { detectSpeechSegments, alignSegmentsToCount, scoreSegments } from "@/data/audioSilence";
import { surahs } from "@/data/surahs";

/** أسماء السور وعدد آياتها من المصدر القياسي (الفاتحة ثم يس → الناس) بدل قائمة محلية محدودة. */
const SURAH_NAMES: Record<number, string> = Object.fromEntries(surahs.map((item) => [item.number, item.name]));
const SURAH_NUMBERS: number[] = surahs.map((item) => item.number);

/**
 * تقسيم ذكي مبني على وحدة كشف الصمت المركزية (audioSilence):
 * عتبة Otsu تلقائية + VAD بعتبتين (لا تقطع الكلمات عند هدوء النبرة) +
 * تثبيت الحدود على أخفض طاقة (لا يدخل نَفَس في بداية الآية) +
 * محاذاة عدد المقاطع مع عدد الآيات باختيار أخفض طاقة في فواصل الصمت.
 */
async function detectViaSilenceModule(
  audioUrl: string,
  targetCount: number,
  minSilenceMs: number,
  thresholdFloor: number,
): Promise<{ segments: AudioSegment[]; confidence: number[]; duration: number }> {
  const res = await fetch(audioUrl);
  const buf = await res.arrayBuffer();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  let audio: AudioBuffer;
  try {
    audio = await ctx.decodeAudioData(buf);
  } finally {
    try { await ctx.close(); } catch { /* ignore */ }
  }
  const data = audio.getChannelData(0);
  const sr = audio.sampleRate;

  const frameSec = 0.02;
  const winSize = Math.max(1, Math.floor(sr * frameSec));
  const rms: number[] = [];
  for (let i = 0; i + winSize <= data.length; i += winSize) {
    let sum = 0;
    for (let j = 0; j < winSize; j++) {
      const v = data[i + j];
      sum += v * v;
    }
    rms.push(Math.sqrt(sum / winSize));
  }

  const options = {
    frameSec,
    minGapSec: Math.max(0.05, minSilenceMs / 1000),
    thresholdFloor: thresholdFloor > 0 ? thresholdFloor : undefined,
  };
  const speech = detectSpeechSegments(rms, options);
  const aligned = targetCount > 1 ? alignSegmentsToCount(speech, targetCount, frameSec, rms) : speech;
  const confidence = scoreSegments(rms, aligned, { frameSec });

  const segments: AudioSegment[] = aligned.map((s, i) => ({
    id: `${Date.now()}-${i}`,
    start: Number(s.start.toFixed(3)),
    end: Number(s.end.toFixed(3)),
    speaker: "teacher",
    label: `آية ${i + 1}`,
  }));
  return { segments, confidence, duration: audio.duration };
}

const fmt = (s: number) => {
  if (!isFinite(s)) return "0:00.00";
  const m = Math.floor(s / 60);
  const sec = (s % 60).toFixed(2).padStart(5, "0");
  return `${m}:${sec}`;
};

const TimingsRecorder = () => {
  const [surahNum, setSurahNum] = useState(1);
  const [audioUrl, setAudioUrl] = useState<string>(() => audioPath(1));
  const [segments, setSegments] = useState<AudioSegment[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [detecting, setDetecting] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [playingSegId, setPlayingSegId] = useState<string | null>(null);
  const [silenceThreshold, setSilenceThreshold] = useState(0.012);
  const [minSilenceMs, setMinSilenceMs] = useState(250);
  const [confidence, setConfidence] = useState<number[]>([]);
  // ── توليد توقيتات مجموعة سور بدفعة واحدة ──
  const [batchFrom, setBatchFrom] = useState(78);
  const [batchTo, setBatchTo] = useState(114);
  const [skipExisting, setSkipExisting] = useState(true);
  const [batch, setBatch] = useState({
    running: false, total: 0, done: 0, failed: 0, skipped: 0, current: 0,
  });
  const batchCancelRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const stopAtRef = useRef<{ end: number; id: string } | null>(null);
  const isSeekingRef = useRef(false);
  const expectedStartTimeRef = useRef(0);

  useEffect(() => {
    const saved = getSavedTimings()[surahNum];
    if (saved) {
      setSegments(saved.segments || []);
    } else {
      setSegments([]);
    }
    let alive = true;
    const raw = audioPath(surahNum);
    setAudioUrl(raw);
    resolvePlayableAudioUrl(surahNum, raw, "teacher").then((playable) => {
      if (alive && playable) setAudioUrl(playable);
    }).catch(() => {});
    return () => { alive = false; };
  }, [surahNum]);

  const togglePlay = () => {
    const a = audioRef.current; if (!a) return;
    if (isPlaying) { a.pause(); setPlayingSegId(null); stopAtRef.current = null; }
    else a.play().catch(() => {});
  };

  const resetAll = () => {
    setSegments([]);
    setConfidence([]);
    setPlayingSegId(null);
    stopAtRef.current = null;
    const a = audioRef.current; if (a) { a.pause(); a.currentTime = 0; }
  };

  const autoDetectSegments = async (forceCount = 0) => {
    const a = audioRef.current; if (!a) return;
    setDetecting(true);
    try {
      const { segments: detected, confidence: scores } = await detectViaSilenceModule(
        a.src, forceCount, minSilenceMs, silenceThreshold
      );
      const surahName = SURAH_NAMES[surahNum] || `سورة ${surahNum}`;
      const labeled = detected.map((seg, index) => ({
        ...seg,
        label: `${surahName} - مقطع ${index + 1}`
      }));
      setSegments(labeled);
      setConfidence(scores);
    } finally { setDetecting(false); }
  };

  /**
   * أتمتة على مستوى الكتالوج: تولّد توقيتات الآيات لمدى سور متتالٍ في مرور واحد،
   * وتحفظ كل سورة فور انتهائها (فلا يضيع العمل إن انقطع النت)،
   * مع تخطّي ما له توقيتات محفوظة وإمكانية الإيقاف في أي لحظة.
   */
  const runBatch = async () => {
    if (batch.running) return;
    const from = Math.min(batchFrom, batchTo);
    const to = Math.max(batchFrom, batchTo);
    const targets = SURAH_NUMBERS.filter((n) => n >= from && n <= to);
    if (targets.length === 0) return;

    const a = audioRef.current;
    if (a) { a.pause(); setPlayingSegId(null); stopAtRef.current = null; }

    batchCancelRef.current = false;
    let done = 0;
    let failed = 0;
    let skipped = 0;
    setBatch({ running: true, total: targets.length, done, failed, skipped, current: targets[0] });

    for (const num of targets) {
      if (batchCancelRef.current) break;
      setBatch((prev) => ({ ...prev, current: num }));

      const existing = getSavedTimings()[num];
      if (skipExisting && existing && Array.isArray(existing.teacher) && existing.teacher.length > 0) {
        skipped += 1;
        setBatch((prev) => ({ ...prev, skipped }));
        continue;
      }

      try {
        const name = SURAH_NAMES[num] || `سورة ${num}`;
        const playable = await resolvePlayableAudioUrl(num, audioPath(num), "teacher").catch(() => audioPath(num));
        const { segments: detected } = await detectViaSilenceModule(
          playable || audioPath(num),
          getSurahAyahTotal(num),
          minSilenceMs,
          silenceThreshold,
        );
        const labeled = detected.map((seg, index) => ({ ...seg, label: `${name} - آية ${index + 1}` }));
        const teacher = labeled.map((seg) => seg.start);
        await saveSurahTimings(num, { teacher, segments: labeled });
        done += 1;
      } catch {
        failed += 1;
      }
      setBatch((prev) => ({ ...prev, done, failed }));
    }

    setBatch((prev) => ({ ...prev, running: false }));
    if (done > 0) {
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 1500);
    }
  };

  const deleteSegment = useCallback((id: string) => {
    const index = segments.findIndex(seg => seg.id === id);
    setSegments(items => items.filter(seg => seg.id !== id));
    if (index >= 0) setConfidence(prev => prev.filter((_, i) => i !== index));
    if (playingSegId === id) {
      const a = audioRef.current;
      if (a) a.pause();
      setPlayingSegId(null);
      stopAtRef.current = null;
    }
  }, [playingSegId, segments]);

  const mergeWithNext = useCallback((index: number) => {
    setSegments(items => {
      if (index >= items.length - 1) return items;
      const current = items[index];
      const next = items[index + 1];
      const merged: AudioSegment = {
        ...current,
        end: next.end,
      };
      return [
        ...items.slice(0, index),
        merged,
        ...items.slice(index + 2),
      ];
    });
    setConfidence(prev => prev.filter((_, i) => i !== index + 1));
    setPlayingSegId(null);
    stopAtRef.current = null;
    const a = audioRef.current; if (a) a.pause();
  }, []);

  const playSegment = useCallback((seg: AudioSegment) => {
    const a = audioRef.current; if (!a) return;
    if (playingSegId === seg.id) {
      a.pause();
      setPlayingSegId(null);
      stopAtRef.current = null;
      return;
    }
    isSeekingRef.current = true;
    expectedStartTimeRef.current = seg.start;
    a.currentTime = seg.start;
    stopAtRef.current = { end: seg.end, id: seg.id };
    setPlayingSegId(seg.id);
    a.play().catch(() => {});
  }, [playingSegId]);

  const onTimeUpdate = useCallback(() => {
    const a = audioRef.current; if (!a) return;
    setCurrent(a.currentTime);
    if (a.seeking) return;
    if (isSeekingRef.current) {
      if (Math.abs(a.currentTime - expectedStartTimeRef.current) < 0.15) {
        isSeekingRef.current = false;
      } else {
        return;
      }
    }
    if (stopAtRef.current && a.currentTime >= stopAtRef.current.end - 0.02) {
      a.pause();
      setPlayingSegId(null);
      stopAtRef.current = null;
    }
  }, []);

  const applyAndSave = () => {
    const teacher = segments.filter(s => s.speaker === "teacher").map(s => s.start);
    const kids = segments.filter(s => s.speaker === "kids").map(s => s.start);
    const payload: SurahTimings = { teacher, segments };
    if (kids.length > 0) { payload.kids = kids; payload.kidsStart = kids[0]; }
    saveSurahTimings(surahNum, payload);
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 1500);
  };

  const clearSaved = () => {
    clearSavedSurahTimings(surahNum);
    resetAll();
  };

  const updateSegment = (id: string, patch: Partial<AudioSegment>) => {
    setSegments(items => items.map(seg => seg.id === id ? { ...seg, ...patch } : seg));
  };

  // Find which segment is currently active based on playback position
  const activeSegIndex = useMemo(() => {
    for (let i = segments.length - 1; i >= 0; i--) {
      if (current >= segments[i].start && current < segments[i].end) return i;
    }
    return -1;
  }, [current, segments]);

  return (
    <div className="min-h-screen page-nour text-foreground p-4" dir="rtl">
      <div className="max-w-2xl mx-auto space-y-4">
        <header className="text-center py-3">
          <h1 className="text-2xl font-bold font-amiri bg-gradient-to-r from-amber-300 to-emerald-300 bg-clip-text text-transparent">
            <Mic className="w-4 h-4 inline-block" /> تقسيم الصوت للآيات
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            تقسيم ذكي عالي الدقة · استماع · حذف
          </p>
        </header>

        {/* Surah selector */}
        <div className="card-nour backdrop-blur p-4 animate-fade-up">
          <label className="text-sm font-bold text-muted-foreground block mb-2">اختر السورة:</label>
          <select
            value={surahNum}
            onChange={(e) => setSurahNum(parseInt(e.target.value, 10))}
            className="w-full p-3 rounded-xl bg-secondary border border-border text-secondary-foreground font-amiri text-lg"
          >
            {Object.entries(SURAH_NAMES).map(([n, name]) => (
              <option key={n} value={n}>
                {n} — {name} ({getSurahAyahTotal(parseInt(n, 10))} آيات)
              </option>
            ))}
          </select>
        </div>

        {/* Audio player */}
        <div className="card-nour backdrop-blur p-4 space-y-4">
          <audio
            ref={audioRef}
            src={audioUrl}
            crossOrigin="anonymous"
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onTimeUpdate={onTimeUpdate}
            onSeeked={() => { isSeekingRef.current = false; }}
            onLoadedMetadata={(e) => setDuration((e.target as HTMLAudioElement).duration)}
          />

          <div className="flex items-center gap-3">
            <button
              onClick={togglePlay}
              className="w-14 h-14 rounded-full bg-gradient-to-br from-emerald-500 to-emerald-600 text-white flex items-center justify-center shadow-lg shadow-emerald-500/30 active:scale-95 transition-transform"
            >
              {isPlaying ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 mr-[-2px]" />}
            </button>
            <div className="flex-1">
              <input
                type="range" min={0} max={duration || 0} step={0.01}
                value={current}
                onChange={(e) => { const a = audioRef.current; if (a) a.currentTime = parseFloat(e.target.value); }}
                className="w-full accent-emerald-500"
                dir="ltr"
              />
              <div className="flex justify-between text-xs tabular-nums text-muted-foreground mt-1" dir="ltr">
                <span className="font-bold text-emerald-400">{fmt(current)}</span>
                <span>{fmt(duration)}</span>
              </div>
            </div>
          </div>

          {/* AI Detection */}
          <div className="rounded-xl bg-violet-950/50 border border-violet-500/30 p-4 space-y-3">
            <p className="text-sm font-bold text-violet-300 flex items-center gap-2">
              <Wand2 className="w-4 h-4" /> تقسيم ذكي AI عالي الدقة
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="block">
                <span className="text-violet-300">أرضية حد الصمت: {silenceThreshold.toFixed(3)}</span>
                <input type="range" min={0.003} max={0.05} step={0.001}
                  value={silenceThreshold} onChange={(e) => setSilenceThreshold(parseFloat(e.target.value))}
                  className="w-full accent-violet-500" dir="ltr" />
              </label>
              <label className="block">
                <span className="text-violet-300">أقل صمت (مل): {minSilenceMs}</span>
                <input type="range" min={100} max={1500} step={25}
                  value={minSilenceMs} onChange={(e) => setMinSilenceMs(parseInt(e.target.value, 10))}
                  className="w-full accent-violet-500" dir="ltr" />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => autoDetectSegments(0)}
                disabled={detecting || !duration || batch.running}
                className="p-3 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-white font-bold disabled:opacity-40 flex items-center justify-center gap-1 shadow-lg shadow-violet-500/20 active:scale-[0.98] transition-transform text-xs"
              >
                {detecting ? <><Loader2 className="w-4 h-4 inline-block" /> تحليل...</> : <><Bot className="w-4 h-4 inline-block" /> كشف كل المقاطع</>}
              </button>
              <button
                onClick={() => autoDetectSegments(getSurahAyahTotal(surahNum))}
                disabled={detecting || !duration || batch.running}
                className="p-3 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 text-white font-bold disabled:opacity-40 flex items-center justify-center gap-1 shadow-lg shadow-amber-500/20 active:scale-[0.98] transition-transform text-xs"
              >
                {detecting ? <><Loader2 className="w-4 h-4 inline-block" /> تحليل...</> : <><Ruler className="w-4 h-4 inline-block" /> تقسيم {getSurahAyahTotal(surahNum)} آية</>}
              </button>
            </div>
            <p className="text-[10px] text-violet-400 text-center">
              "كشف كل المقاطع" يجد جميع الفواصل الطبيعية · "تقسيم" يُطابق عدد الآيات — العتبة تُحسب آلياً (Otsu) وتُرفع عند الحاجة
            </p>
          </div>
        </div>

        {/* Batch generation across surahs */}
        <div className="card-nour backdrop-blur p-4 space-y-3">
          <p className="text-sm font-bold flex items-center gap-2">
            <Layers className="w-4 h-4" /> توليد توقيتات مجموعة سور
          </p>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            يحلّل التلاوة آلياً ويكشف حدود الآيات بالصمت، ثم يحفظ كل سورة فوراً — بلا إدخال يدوي.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs">
              <span className="text-muted-foreground">من سورة</span>
              <input
                type="number"
                min={1}
                max={114}
                value={batchFrom}
                onChange={(e) => setBatchFrom(parseInt(e.target.value, 10) || 1)}
                disabled={batch.running}
                className="mt-1 w-full rounded-lg border border-border bg-secondary px-2 py-2 text-center font-bold tabular-nums text-secondary-foreground"
                dir="ltr"
              />
            </label>
            <label className="block text-xs">
              <span className="text-muted-foreground">إلى سورة</span>
              <input
                type="number"
                min={1}
                max={114}
                value={batchTo}
                onChange={(e) => setBatchTo(parseInt(e.target.value, 10) || 114)}
                disabled={batch.running}
                className="mt-1 w-full rounded-lg border border-border bg-secondary px-2 py-2 text-center font-bold tabular-nums text-secondary-foreground"
                dir="ltr"
              />
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
            <input
              type="checkbox"
              checked={skipExisting}
              onChange={(e) => setSkipExisting(e.target.checked)}
              disabled={batch.running}
              className="accent-emerald-500"
            />
            تخطّي السور التي لها توقيتات محفوظة
          </label>

          <div className="flex gap-2">
            <button
              onClick={() => void runBatch()}
              disabled={batch.running}
              className="flex-1 p-3 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white font-bold text-xs disabled:opacity-40 flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
            >
              {batch.running
                ? <><Loader2 className="w-4 h-4 inline-block" /> جارٍ التحليل… سورة {batch.current}</>
                : <><Layers className="w-4 h-4 inline-block" /> ابدأ التوليد</>}
            </button>
            {batch.running && (
              <button
                onClick={() => { batchCancelRef.current = true; }}
                className="px-4 rounded-xl bg-red-950/50 border border-red-500/30 text-red-400 font-bold text-xs flex items-center justify-center gap-1"
              >
                <Square className="w-4 h-4" /> إيقاف
              </button>
            )}
          </div>

          {batch.total > 0 && (
            <div className="space-y-1.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-secondary" dir="ltr">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-500 transition-all"
                  style={{ width: `${Math.round(((batch.done + batch.failed + batch.skipped) / batch.total) * 100)}%` }}
                />
              </div>
              <p className="text-center text-[11px] font-bold text-muted-foreground tabular-nums">
                تم {batch.done} · فشل {batch.failed} · تخطّي {batch.skipped} من {batch.total}
              </p>
            </div>
          )}
        </div>

        {/* Action buttons */}
        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={applyAndSave}
            className={`p-3 rounded-xl font-bold text-white shadow-lg active:scale-95 flex items-center justify-center gap-2 transition-all ${savedFlash ? "bg-emerald-600 shadow-emerald-500/30" : "bg-gradient-to-r from-blue-600 to-blue-700 shadow-blue-500/20"}`}
          >
            {savedFlash ? <><Check className="w-5 h-5" /> تم الحفظ</> : <><Save className="w-5 h-5" /> حفظ</>}
          </button>
           <button
            onClick={clearSaved}
            className="p-3 rounded-xl bg-red-950/50 border border-red-500/30 text-red-400 font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform"
          >
            <Trash2 className="w-5 h-5" /> حذف الكل
          </button>
        </div>

        {/* Link to calibrate */}
        {segments.length > 0 && (
          <Link
            to="/calibrate"
            className="block w-full p-3 rounded-xl bg-gradient-to-r from-violet-600/20 to-amber-600/20 border border-violet-500/30 text-center font-bold text-sm text-violet-300 hover:text-white hover:border-violet-400 transition-all active:scale-[0.98]"
          >
            <div className="flex items-center justify-center gap-2">
              <ArrowLeft className="w-4 h-4" />
              <span>الانتقال لصفحة المعايرة (ربط الصوت بتظليل الآيات)</span>
            </div>
            <p className="text-xs text-violet-400/70 mt-1">بعد الحفظ، اذهب لصفحة /calibrate لربط المقاطع بالتظليل</p>
          </Link>
        )}

        {/* Segments list */}
        {segments.length > 0 && (
          <div className="card-nour backdrop-blur p-4">
            <p className="font-bold mb-3 text-sm text-muted-foreground">
              المقاطع ({segments.length}):
            </p>
            <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
              {segments.map((seg, i) => {
                const isActive = i === activeSegIndex;
                const isSegPlaying = playingSegId === seg.id;
                return (
                  <div
                    key={seg.id}
                    className={`rounded-xl p-3 transition-all border ${
                      isActive
                        ? "bg-emerald-950/50 border-emerald-500/50 shadow-lg shadow-emerald-500/10"
                        : isSegPlaying
                        ? "bg-violet-950/50 border-violet-500/50"
                        : "bg-muted border-border"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {/* Play button */}
                      <button
                        onClick={() => playSegment(seg)}
                        className={`w-10 h-10 rounded-full flex items-center justify-center transition-all shrink-0 ${
                          isSegPlaying
                            ? "bg-red-500 text-white shadow-lg shadow-red-500/30"
                            : "bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600 hover:text-white"
                        }`}
                      >
                        {isSegPlaying ? <StopCircle className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                      </button>

                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <input
                          value={seg.label || ""}
                          onChange={(e) => updateSegment(seg.id, { label: e.target.value })}
                          className="bg-transparent text-sm font-bold w-full outline-none text-foreground placeholder:text-muted-foreground"
                          placeholder={`مقطع ${i + 1}`}
                        />
                        <div className="text-xs text-muted-foreground font-mono" dir="ltr">
                          {fmt(seg.start)} → {fmt(seg.end)} · {(seg.end - seg.start).toFixed(1)}s
                        </div>
                        {confidence[i] !== undefined && (
                          <div className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            confidence[i] >= 0.7
                              ? "bg-emerald-950/60 text-emerald-400"
                              : confidence[i] >= 0.45
                              ? "bg-amber-950/60 text-amber-400"
                              : "bg-red-950/60 text-red-400"
                          }`}>
                            ثقة الكشف {Math.round(confidence[i] * 100)}%
                          </div>
                        )}
                      </div>

                      {/* Speaker */}
                      <select
                        value={seg.speaker}
                        onChange={(e) => updateSegment(seg.id, { speaker: e.target.value as AudioSegment["speaker"] })}
                        className="rounded-lg bg-secondary text-secondary-foreground border-0 px-2 py-1 text-xs"
                      >
                        <option value="teacher">معلم</option>
                        <option value="kids">طفل</option>
                      </select>

                      {/* Merge & Delete */}
                      <div className="flex gap-1">
                        {i < segments.length - 1 && (
                          <button
                            onClick={() => mergeWithNext(i)}
                            title="دمج مع المقطع التالي"
                            className="w-9 h-9 rounded-lg bg-blue-950/50 text-blue-400 flex items-center justify-center hover:bg-blue-600 hover:text-white transition-colors"
                          >
                            <Link2 className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          onClick={() => deleteSegment(seg.id)}
                          title="حذف المقطع"
                          className="w-9 h-9 rounded-lg bg-red-950/50 text-red-400 flex items-center justify-center hover:bg-red-600 hover:text-white transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Reset */}
        <button
          onClick={resetAll}
          className="w-full p-3 rounded-xl bg-card border border-border text-muted-foreground font-bold flex items-center justify-center gap-2 active:scale-95 transition-transform"
        >
          <RotateCcw className="w-4 h-4" /> إعادة من الصفر
        </button>
      </div>
    </div>
  );
};

export default TimingsRecorder;
