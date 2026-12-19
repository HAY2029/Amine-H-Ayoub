import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, CloudDownload, Download, Loader2, RotateCw, Sparkles, Square } from "lucide-react";
import { getAllSurahs } from "@/data/quranData";
import { downloadSurahOffline } from "@/data/offlineDownload";
import { isAudioCachedOffline } from "@/data/offlineAudioCache";
import { getSurahAudioCandidates } from "@/data/audioUrls";

type SurahState = "idle" | "downloading" | "done" | "error";

interface SurahRowProps {
  number: number;
  name: string;
  ayahCount: number;
  state: SurahState;
  progress: number;
  disabled: boolean;
  onDownload: (num: number) => void;
}

/** صف واحد لكل سورة — يُعاد رسمه وحده عند تغيّر حالته فقط (سرعة أعلى). */
const SurahRow = memo(function SurahRow({ number, name, ayahCount, state, progress, disabled, onDownload }: SurahRowProps) {
  return (
    <button
      type="button"
      onClick={() => onDownload(number)}
      disabled={disabled || state === "downloading" || state === "done"}
      className={`group flex items-center justify-between gap-2 rounded-2xl border-2 px-3 py-2.5 text-right transition-all duration-200 active:scale-[0.98] ${
        state === "done"
          ? "border-emerald-500/50 bg-gradient-to-l from-emerald-500/15 to-transparent"
          : state === "error"
            ? "border-red-500/40 bg-red-500/5"
            : state === "downloading"
              ? "border-amber-500/60 bg-gradient-to-l from-amber-500/15 to-transparent"
              : "border-border/70 bg-card hover:border-amber-500/60 hover:shadow-[0_6px_18px_-10px_rgba(245,158,11,0.55)]"
      }`}
    >
      <span className="flex items-center gap-2.5 min-w-0">
        <span
          className={`w-9 h-9 shrink-0 rounded-xl text-xs font-black flex items-center justify-center shadow-sm ${
            state === "done"
              ? "bg-emerald-500 text-white"
              : "bg-gradient-to-br from-amber-400 to-amber-600 text-stone-950"
          }`}
        >
          {state === "done" ? <Check className="w-4 h-4 stroke-[3]" /> : number}
        </span>
        <span className="min-w-0">
          <span className="block font-black text-sm text-foreground truncate">سورة {name}</span>
          <span className="block text-[10px] font-bold text-muted-foreground">
            {state === "done"
              ? "جاهزة بدون إنترنت"
              : state === "downloading"
                ? "جاري التحميل..."
                : `${ayahCount} آية • اضغط للتحميل مرة واحدة`}
          </span>
        </span>
      </span>
      <span
        className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-black shrink-0 transition-colors ${
          state === "done"
            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
            : state === "downloading"
              ? "bg-amber-500 text-stone-950"
              : state === "error"
                ? "bg-red-500/15 text-red-600 dark:text-red-400"
                : "bg-amber-500/15 text-amber-700 dark:text-amber-300 group-hover:bg-amber-500 group-hover:text-stone-950"
        }`}
      >
        {state === "done" && <Check className="w-3.5 h-3.5 stroke-[3]" />}
        {state === "downloading" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
        {state === "error" && <RotateCw className="w-3.5 h-3.5" />}
        {state === "idle" && <Download className="w-3.5 h-3.5" />}
        {state === "done" ? "محمّلة" : state === "downloading" ? `${progress}%` : state === "error" ? "إعادة" : "تحميل"}
      </span>
    </button>
  );
});

/**
 * خطوة الدخول الأولى: تحميل صوت كل سورة بضغطة واحدة،
 * أو تحميل كل السور من الفاتحة إلى الناس بالترتيب.
 */
export default function OnboardingDownloadStep() {
  const surahs = useMemo(() => getAllSurahs(), []);
  const [states, setStates] = useState<Record<number, SurahState>>({});
  const [progress, setProgress] = useState<Record<number, number>>({});
  const [busyAll, setBusyAll] = useState(false);
  const [current, setCurrent] = useState<number | null>(null);

  const statesRef = useRef<Record<number, SurahState>>({});
  const lastProgressRef = useRef<Record<number, number>>({});
  const busyAllRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const aliveRef = useRef(true);

  const setSurahState = useCallback((num: number, st: SurahState) => {
    if (statesRef.current[num] === st) return;
    statesRef.current = { ...statesRef.current, [num]: st };
    setStates(statesRef.current);
  }, []);

  const setSurahProgress = useCallback((num: number, pr: number) => {
    if (lastProgressRef.current[num] === pr) return;
    lastProgressRef.current[num] = pr;
    setProgress((p) => ({ ...p, [num]: pr }));
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      // لا نلغي التحميل عند إغلاق الشاشة: يكمل في الخلفية ويُحفظ في الجهاز
      aliveRef.current = false;
    };
  }, []);

  // معرفة السور المحمّلة مسبقاً بعد أول رسم، بدفعات صغيرة حتى لا تتأخر الواجهة
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      (async () => {
        for (let i = 0; i < surahs.length; i += 6) {
          if (cancelled) return;
          const batch = surahs.slice(i, i + 6);
          const res = await Promise.all(
            batch.map(async (s) => [s.number, await isAudioCachedOffline(s.number).catch(() => false)] as const)
          );
          if (cancelled) return;
          for (const [n, ok] of res) {
            if (ok) {
              statesRef.current = { ...statesRef.current, [n]: "done" };
              lastProgressRef.current[n] = 100;
            }
          }
          setStates(statesRef.current);
          setProgress({ ...lastProgressRef.current });
        }
      })();
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [surahs]);

  const downloadOne = useCallback(async (num: number, signal?: AbortSignal): Promise<boolean> => {
    setSurahState(num, "downloading");
    setSurahProgress(num, 0);
    try {
      await downloadSurahOffline(
        num,
        getSurahAudioCandidates(num)[0],
        (pr) => {
          if (!aliveRef.current) return;
          setSurahProgress(num, pr.progress || 0);
          if (pr.status === "error") setSurahState(num, "error");
        },
        signal,
      );
      if (aliveRef.current) {
        setSurahState(num, "done");
        setSurahProgress(num, 100);
      }
      return true;
    } catch {
      if (aliveRef.current) setSurahState(num, "error");
      return false;
    }
  }, [setSurahProgress, setSurahState]);

  const handleOne = useCallback(async (num: number) => {
    if (busyAllRef.current) return;
    const st = statesRef.current[num];
    if (st === "downloading" || st === "done") return;
    await downloadOne(num);
  }, [downloadOne]);

  const handleAll = async () => {
    if (busyAllRef.current) return;
    const controller = new AbortController();
    abortRef.current = controller;
    busyAllRef.current = true;
    setBusyAll(true);
    try {
      for (const s of surahs) {
        if (controller.signal.aborted) break;
        setCurrent(s.number);
        if (statesRef.current[s.number] === "done") continue;
        await downloadOne(s.number, controller.signal);
      }
    } finally {
      busyAllRef.current = false;
      setBusyAll(false);
      setCurrent(null);
      abortRef.current = null;
    }
  };

  const stopAll = () => {
    abortRef.current?.abort();
  };

  const doneCount = surahs.reduce((acc, s) => (states[s.number] === "done" ? acc + 1 : acc), 0);
  const remaining = surahs.length - doneCount;
  const allDone = doneCount === surahs.length;
  const pct = surahs.length ? Math.round((doneCount / surahs.length) * 100) : 0;

  return (
    <div className="space-y-3.5 animate-fade-up">
      {/* ترويسة جميلة */}
      <div className="relative overflow-hidden rounded-3xl border-2 border-amber-500/30 bg-gradient-to-bl from-emerald-600 via-emerald-700 to-stone-900 p-4 text-white shadow-lg">
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.14]"
          style={{
            backgroundImage: "radial-gradient(circle, #fde68a 1.2px, transparent 1.3px)",
            backgroundSize: "20px 20px",
          }}
        />
        <span aria-hidden className="pointer-events-none absolute -top-16 -left-10 h-40 w-40 rounded-full bg-amber-400/25 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-amber-500 text-stone-950 shadow-lg">
            <CloudDownload className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h2 className="text-xl sm:text-2xl font-black leading-tight">حمّل السور بضغطة واحدة</h2>
            <p className="mt-0.5 text-[11px] sm:text-xs font-bold text-emerald-50/85 leading-relaxed">
              اضغط أي سورة لتحميل صوتها مرة واحدة، أو حمّل الكل من الفاتحة إلى الناس.
            </p>
          </div>
        </div>

        <div className="relative mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl border border-white/15 bg-white/10 px-2 py-2 backdrop-blur-sm">
            <Sparkles className="mx-auto mb-0.5 h-3.5 w-3.5 text-amber-200" />
            <div className="text-base font-black leading-none">{surahs.length}</div>
            <div className="mt-0.5 text-[9px] font-bold text-white/70">سورة</div>
          </div>
          <div className="rounded-2xl border border-emerald-300/25 bg-emerald-400/15 px-2 py-2 backdrop-blur-sm">
            <Check className="mx-auto mb-0.5 h-3.5 w-3.5 text-emerald-200" />
            <div className="text-base font-black leading-none">{doneCount}</div>
            <div className="mt-0.5 text-[9px] font-bold text-white/70">محمّلة</div>
          </div>
          <div className="rounded-2xl border border-amber-300/25 bg-amber-400/15 px-2 py-2 backdrop-blur-sm">
            <Download className="mx-auto mb-0.5 h-3.5 w-3.5 text-amber-200" />
            <div className="text-base font-black leading-none">{remaining}</div>
            <div className="mt-0.5 text-[9px] font-bold text-white/70">متبقية</div>
          </div>
        </div>
      </div>

      {/* الزر الكبير: تحميل الكل */}
      <div className="relative overflow-hidden rounded-3xl border border-amber-500/35 bg-card p-3.5 space-y-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-2 text-[11px] font-black">
          <span className="text-foreground">التقدّم الكلي</span>
          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">{pct}%</span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-secondary">
          <div
            className="h-full rounded-full bg-gradient-to-l from-amber-400 via-amber-500 to-emerald-500 transition-all duration-300"
            style={{ width: `${Math.max(2, pct)}%` }}
          />
        </div>

        {busyAll ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled
              className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-amber-500 to-amber-400 px-4 py-4 text-sm sm:text-base font-black text-stone-950 shadow-md"
            >
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>
                جاري تحميل سورة {current ?? ""}... ({doneCount}/{surahs.length})
              </span>
            </button>
            <button
              type="button"
              onClick={stopAll}
              className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-4 text-sm font-black text-red-600 dark:text-red-400 active:scale-95"
            >
              <Square className="w-4 h-4 inline-block ml-1" />
              إيقاف
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void handleAll()}
            disabled={allDone}
            className="relative w-full overflow-hidden flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-l from-amber-500 via-amber-400 to-amber-500 px-4 py-4 text-base sm:text-lg font-black text-stone-950 shadow-[0_10px_28px_-12px_rgba(245,158,11,0.85)] transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-60"
          >
            <span aria-hidden className="pointer-events-none absolute inset-0 shimmer-gold opacity-30" />
            {allDone ? <Check className="relative w-6 h-6 stroke-[3]" /> : <Download className="relative w-6 h-6 stroke-[2.5]" />}
            <span className="relative">{allDone ? "كل السور محمّلة وجاهزة" : "تحميل الكل (من الفاتحة إلى الناس)"}</span>
          </button>
        )}
        <p className="text-center text-[11px] font-bold text-muted-foreground">
          يمكنك التخطي والتحميل لاحقاً من صفحة التلاوات في أي وقت.
        </p>
      </div>

      {/* قائمة السور — زر واحد لكل سورة */}
      <div className="max-h-[38vh] overflow-y-auto px-1 pb-1 custom-scrollbar overscroll-contain">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {surahs.map((s) => (
            <SurahRow
              key={s.number}
              number={s.number}
              name={s.name}
              ayahCount={s.ayahCount}
              state={states[s.number] || "idle"}
              progress={progress[s.number] || 0}
              disabled={busyAll}
              onDownload={handleOne}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
