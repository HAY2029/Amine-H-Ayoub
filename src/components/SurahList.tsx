import { memo, useEffect, useState } from "react";
import { Mic, Plus, Check, Download } from "lucide-react";
import { SurahItem } from "@/hooks/useSurahData";
import {
  downloadingMap,
  subscribeDownloadingMap,
  type SurahDownloadState,
} from "@/data/downloadState";

interface Props {
  surahs: SurahItem[];
  currentPlaying: number | null;
  onSelect: (surah: SurahItem) => void;
  className?: string;
  customQueueOrder?: number[];
  onAddToCustomQueue?: (surah: SurahItem) => void;
}

interface CardProps {
  surah: SurahItem;
  isActive: boolean;
  queueIndex: number;
  downloadState?: SurahDownloadState;
  hasCustomQueueHandler: boolean;
  onSelect: (surah: SurahItem) => void;
  onAddToCustomQueue?: (surah: SurahItem) => void;
}

const SurahCard = memo(({ surah, isActive, queueIndex, downloadState, hasCustomQueueHandler, onSelect, onAddToCustomQueue }: CardProps) => {
  const isDownloadingThis = downloadState?.status === "downloading" || downloadState?.status === "queued";

  return (
    <button
      onClick={() => (onAddToCustomQueue ? onAddToCustomQueue(surah) : onSelect(surah))}
      className={`surah-card surface-lux lux-lift group relative flex items-center gap-2.5 sm:gap-3 p-2.5 sm:p-3 rounded-2xl border text-right min-h-[64px] w-full min-w-0 overflow-hidden focus-visible:ring-4 focus-visible:ring-amber-500 focus-visible:ring-offset-2 focus-visible:outline-none ${
        isActive
          ? "border-accent/70 bg-amber-500/20 dark:bg-amber-950/50 ring-2 ring-accent/40 shadow-[var(--shadow-lux-2)]"
          : "border-accent/25 hover:border-accent/55"
      }`}
    >
      {/* خطّ النور الذهبي أعلى البطاقة */}
      <span className="lux-hairline" aria-hidden="true" />

      {/* Active glow effect */}
      {isActive && (
        <div className="absolute inset-0 rounded-2xl bg-gradient-to-br from-amber-400/10 to-amber-600/10 animate-breathe pointer-events-none" />
      )}

      <div
        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center text-[15px] sm:text-base font-bold shrink-0 shadow-sm transition-all duration-300 ${
          isActive
            ? "bg-gradient-to-br from-amber-400 to-amber-600 text-white shadow-amber-500/40 shadow-md scale-110"
            : "bg-amber-500/15 text-amber-700 dark:text-amber-300 group-hover:bg-amber-500/25 group-hover:scale-105 group-hover:shadow-md"
        }`}
      >
        {surah.revelationType === "custom" ? <Mic className="w-4 h-4" /> : surah.number}
      </div>

      {/* Surah name */}
      <div className="flex-1 min-w-0">
        <h3 className="text-[15px] sm:text-lg font-bold font-amiri text-stone-900 dark:text-stone-100 leading-relaxed sm:leading-snug break-words">
          {surah.revelationType === "custom" ? surah.name : `سورة ${surah.name}`}
        </h3>
        {surah.ayahCount ? (
          <p className="text-xs sm:text-[11px] text-stone-600 dark:text-stone-300 mt-1 font-sans flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="whitespace-nowrap">{surah.ayahCount} آيات</span>
            {surah.type && (
              <>
                <span className="opacity-40">•</span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] sm:text-[10px] font-bold whitespace-nowrap ${
                    surah.type === "مكية"
                      ? "bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30"
                      : "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30"
                  }`}
                >
                  {surah.type}
                </span>
              </>
            )}
          </p>
        ) : null}
      </div>

      {/* مؤشر التحميل المستقل لهذه السورة وحدها */}
      {isDownloadingThis && (
        <span
          className="shrink-0 inline-flex items-center gap-1 rounded-full bg-blue-500/15 border border-blue-500/30 px-2 py-1 text-[10px] font-black text-blue-700 dark:text-blue-300 tabular-nums"
          aria-label={`جاري تحميل سورة ${surah.name} ${downloadState.progress}%`}
        >
          <Download className="w-3 h-3 animate-pulse shrink-0" />
          <span>{downloadState.progress}%</span>
        </span>
      )}

      {/* Wave animation for active */}
      {isActive && (
        <div className="flex items-center gap-[3px] h-6 shrink-0">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="w-[3px] bg-amber-600 dark:bg-amber-400 rounded-full animate-wave"
              style={{
                animationDelay: `${i * 0.15}s`,
              }}
            />
          ))}
        </div>
      )}

      {/* Hover play icon or custom queue status */}
      {hasCustomQueueHandler ? (
        <div
          className={`shrink-0 px-2 h-7 rounded-full flex items-center justify-center gap-1 text-[10px] font-black border transition-all ${
            queueIndex >= 0
              ? "bg-emerald-500 text-white border-emerald-600 shadow-xs"
              : "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30"
          }`}
        >
          {queueIndex >= 0 ? (
            <>
              <Check className="w-3 h-3" /> {queueIndex + 1}
            </>
          ) : (
            <>
              <Plus className="w-3 h-3" /> أضف
            </>
          )}
        </div>
      ) : !isActive && !isDownloadingThis && (
        <div className="hidden sm:flex shrink-0 w-8 h-8 rounded-full bg-amber-500/0 group-hover:bg-amber-500/15 items-center justify-center transition-all duration-300 opacity-0 group-hover:opacity-100 translate-x-1 group-hover:translate-x-0">
          <svg className="w-4 h-4 text-amber-600 dark:text-amber-400 mr-[-2px]" viewBox="0 0 24 24" fill="currentColor">
            <path d="M8 5v14l11-7z" />
          </svg>
        </div>
      )}
    </button>
  );
});
SurahCard.displayName = "SurahCard";

const SurahList = memo(({
  surahs,
  currentPlaying,
  onSelect,
  className = "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5",
  customQueueOrder,
  onAddToCustomQueue,
}: Props) => {
  const [, setDownloadTick] = useState(0);

  useEffect(() => {
    return subscribeDownloadingMap(() => setDownloadTick((t) => t + 1));
  }, []);

  return (
    <div className={`${className} min-w-0`}>
      {surahs.map((surah) => (
        <SurahCard
          key={surah.number}
          surah={surah}
          isActive={currentPlaying === surah.number}
          queueIndex={customQueueOrder ? customQueueOrder.indexOf(surah.number) : -1}
          downloadState={downloadingMap[surah.number]}
          hasCustomQueueHandler={!!onAddToCustomQueue}
          onSelect={onSelect}
          onAddToCustomQueue={onAddToCustomQueue}
        />
      ))}
    </div>
  );
});
SurahList.displayName = "SurahList";

export default SurahList;
