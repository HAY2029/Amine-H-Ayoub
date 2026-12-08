import { useEffect, useState } from "react";
import { Volume2, VolumeX, X, Music4, Sparkles, Headphones } from "lucide-react";
import {
  GAME_SOUNDS,
  getSoundPrefs,
  saveSoundPrefs,
  preloadGameSfx,
} from "../utils/gameSfx";

/**
 * 🎚️ لوحة أصوات الألعاب — تشغيل/إيقاف، مستوى الصوت، وقائمة أصوات جديدة تُجرَّب فوراً.
 */
export default function GameSoundPanel({ onClose }: { onClose: () => void }) {
  const [prefs, setPrefs] = useState(getSoundPrefs);
  const [playingId, setPlayingId] = useState<string | null>(null);

  useEffect(() => {
    preloadGameSfx();
  }, []);

  const update = (patch: Parameters<typeof saveSoundPrefs>[0]) => {
    setPrefs(saveSoundPrefs(patch));
  };

  const preview = (id: string, play: () => void) => {
    setPlayingId(id);
    play();
    window.setTimeout(() => setPlayingId((cur) => (cur === id ? null : cur)), 650);
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label="لوحة أصوات الألعاب"
      onClick={onClose}
    >
      <div
        className="relative w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-[2rem] sm:rounded-[2rem] border-2 border-emerald-400/30 bg-gradient-to-b from-emerald-950 via-emerald-950 to-teal-950 text-emerald-50 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* رأس اللوحة */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-white/10 bg-emerald-950/90 backdrop-blur px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-400/15 text-emerald-300 border border-emerald-400/30">
              <Music4 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-black">أصوات الممكلة</h3>
              <p className="text-[10px] font-bold text-emerald-300/80">تشتغل في لحظة — بدون تحميل</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 active:scale-95 transition"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-4">
          {/* مفتاح التشغيل + مستوى الصوت */}
          <div className="rounded-3xl border border-white/10 bg-white/5 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/30">
                  {prefs.enabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                </span>
                <div>
                  <p className="text-xs font-black">{prefs.enabled ? "الأصوات مفعّلة" : "الأصوات مكتومة"}</p>
                  <p className="text-[10px] font-bold text-emerald-200/70">
                    {prefs.enabled ? "كل المؤثرات تعمل" : "اللعب بدون أي صوت"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.enabled}
                onClick={() => update({ enabled: !prefs.enabled })}
                className={`relative h-8 w-14 shrink-0 rounded-full border transition-colors ${
                  prefs.enabled ? "bg-emerald-500/80 border-emerald-300/60" : "bg-white/15 border-white/20"
                }`}
              >
                <span
                  className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${
                    prefs.enabled ? "right-1" : "right-7 opacity-80"
                  }`}
                />
              </button>
            </div>

            <div className={`space-y-1.5 transition-opacity ${prefs.enabled ? "" : "opacity-40"}`}>
              <div className="flex items-center justify-between text-[11px] font-black">
                <span className="flex items-center gap-1.5 text-emerald-100">
                  <Headphones className="h-3.5 w-3.5 text-emerald-300" /> مستوى الصوت
                </span>
                <span className="text-amber-300">{Math.round(prefs.volume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(prefs.volume * 100)}
                onChange={(e) => update({ volume: Number(e.target.value) / 100 })}
                className="w-full accent-emerald-400"
                aria-label="مستوى صوت الألعاب"
              />
            </div>
          </div>

          {/* قائمة الأصوات */}
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 px-1 text-[11px] font-black text-emerald-200/80">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" /> قائمة الأصوات — اضغط لتجربة أي صوت
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {GAME_SOUNDS.map((sound) => {
                const active = playingId === sound.id;
                return (
                  <button
                    key={sound.id}
                    type="button"
                    onClick={() => preview(sound.id, sound.play)}
                    disabled={!prefs.enabled}
                    className={`flex items-center gap-2.5 rounded-2xl border p-2.5 text-right transition-all active:scale-95 disabled:opacity-40 ${
                      active
                        ? "border-amber-300/70 bg-amber-400/20 shadow-lg"
                        : "border-white/10 bg-white/5 hover:bg-white/10"
                    }`}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-400/10 text-lg">
                      {sound.emoji}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-black">{sound.title}</span>
                      <span className="block truncate text-[10px] font-bold text-emerald-200/60">{sound.hint}</span>
                    </span>
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition ${
                        active ? "bg-amber-400 text-emerald-950" : "bg-white/10 text-emerald-200"
                      }`}
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="px-2 pb-1 text-center text-[10px] font-bold text-emerald-300/60">
            الأصوات تُحفظ على هذا الجهاز وتعمل داخل كل الألعاب والجوائز.
          </p>
        </div>
      </div>
    </div>
  );
}
