import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX, X, Sparkles, Star, PartyPopper, Feather } from "lucide-react";
import {
  GAME_SOUNDS,
  getSoundPrefs,
  saveSoundPrefs,
  subscribeSoundPrefs,
  playVictoryFanfareSfx,
  playWhooshSfx,
  playCompanionGreetingSfx,
  type GameSoundPrefs,
} from "../utils/gameSfx";
import {
  isGameVoiceMuted,
  setGameVoiceMuted,
  subscribeGameVoiceMuted,
  playGameVoice,
  stopGameVoice,
} from "../utils/gameVoice";
import {
  getLiteMode,
  getPerformanceMode,
  setPerformanceMode,
  subscribeLiteMode,
  type PerformanceMode,
} from "../utils/gameFeel";

const COMPANION_NAMES: Array<{ id: "siraj" | "wiam" | "hakim"; label: string }> = [
  { id: "siraj", label: "سِراج" },
  { id: "wiam", label: "وِئام" },
  { id: "hakim", label: "حَكيم" },
];

/** لوحة صوت الألعاب: كتم عام، المؤثرات الصوتية، صوت التشجيع، مستوى الصوت، وضع الأداء، وتجربة كل المؤثرات. */
export default function GameSoundPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [prefs, setPrefs] = useState<GameSoundPrefs>(() => getSoundPrefs());
  const [voiceOn, setVoiceOn] = useState(() => !isGameVoiceMuted());
  const [perfMode, setPerfMode] = useState<PerformanceMode>(() => getPerformanceMode());
  const [lite, setLite] = useState<boolean>(() => getLiteMode());
  const [lastPlayed, setLastPlayed] = useState<string | null>(null);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    if (!open) return;
    setPrefs(getSoundPrefs());
    setVoiceOn(!isGameVoiceMuted());
    setPerfMode(getPerformanceMode());
    setLite(getLiteMode());
    const unsubPrefs = subscribeSoundPrefs(setPrefs);
    const unsubVoice = subscribeGameVoiceMuted((m) => setVoiceOn(!m));
    const unsubLite = subscribeLiteMode((isLite) => {
      setLite(isLite);
      setPerfMode(getPerformanceMode());
    });
    return () => {
      unsubPrefs();
      unsubVoice();
      unsubLite();
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, [open]);

  if (!open) return null;

  const update = (patch: Partial<GameSoundPrefs>) => setPrefs(saveSoundPrefs(patch));
  const toggleMasterMute = () => {
    const nextMuted = !prefs.muted;
    if (nextMuted) stopGameVoice();
    update({ muted: nextMuted });
  };
  const toggleVoice = () => {
    const next = !voiceOn;
    setGameVoiceMuted(!next);
    setVoiceOn(next);
  };
  const choosePerf = (mode: PerformanceMode) => {
    setPerformanceMode(mode);
    setPerfMode(mode);
    setLite(getLiteMode());
  };
  const trySound = (id: string, play: () => void) => {
    setLastPlayed(id);
    play();
  };
  const tryHype = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    playWhooshSfx();
    timersRef.current.push(window.setTimeout(() => playVictoryFanfareSfx(), 160));
    timersRef.current.push(window.setTimeout(() => playGameVoice("أنت أسطورة القرآن!"), 420));
  };
  const effectiveOn = !prefs.muted && (prefs.enabled || voiceOn);

  return (
    <div
      className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center bg-background/70 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="صوت الألعاب"
    >
      <div
        className="arena-sound-panel card-nour relative w-full max-w-md max-h-[88vh] overflow-hidden rounded-[2rem] border-2 border-indigo-400/35 bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative overflow-hidden bg-gradient-to-l from-indigo-600 via-violet-600 to-sky-500 px-4 py-3.5 text-white">
          <span aria-hidden className="pointer-events-none absolute -top-10 -left-8 h-28 w-28 rounded-full bg-amber-300/25 blur-2xl" />
          <div className="relative flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className={`w-10 h-10 rounded-2xl flex items-center justify-center border border-white/30 shadow-md ${effectiveOn ? "bg-emerald-400/25 arena-hype-pulse" : "bg-rose-500/40"}`}>
                {effectiveOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
              </span>
              <div>
                <h2 className="font-black text-base sm:text-lg leading-tight">صوت الألعاب الحماسي</h2>
                <p className="text-[11px] font-bold text-white/80">مؤثرات + تشجيع صوتي لكل إجابة</p>
              </div>
            </div>
            <button onClick={onClose} aria-label="إغلاق" className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center active:scale-95 transition-all">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto max-h-[calc(88vh-74px)]">
          {/* كتم/تشغيل عام لأصوات الألعاب */}
          <button
            type="button"
            onClick={toggleMasterMute}
            className={`w-full rounded-2xl border-2 px-3.5 py-2.5 flex items-center justify-between transition-all active:scale-[0.99] ${
              !prefs.muted
                ? "border-emerald-400/60 bg-emerald-500/10"
                : "border-rose-400/60 bg-rose-500/10"
            }`}
          >
            <span className="flex items-center gap-2 font-black text-sm text-foreground">
              {!prefs.muted ? <Volume2 className="w-4 h-4 text-emerald-600" /> : <VolumeX className="w-4 h-4 text-rose-600" />}
              {!prefs.muted ? "أصوات الألعاب مفعّلة" : "كتم عام لأصوات الألعاب"}
            </span>
            <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black text-white ${!prefs.muted ? "bg-emerald-500" : "bg-rose-500"}`}>
              {!prefs.muted ? "إيقاف الكل" : "تشغيل الكل"}
            </span>
          </button>

          <div className={`grid grid-cols-2 gap-2.5 ${prefs.muted ? "opacity-60" : ""}`}>
            <button
              type="button"
              onClick={() => update({ enabled: !prefs.enabled })}
              className={`rounded-2xl border-2 p-3 text-right transition-all active:scale-95 ${prefs.enabled && !prefs.muted ? "border-emerald-400/60 bg-emerald-500/10" : "border-border bg-secondary/40 opacity-75"}`}
            >
              <span className="flex items-center gap-1.5 font-black text-sm text-foreground">
                {prefs.enabled ? <Volume2 className="w-4 h-4 text-emerald-600" /> : <VolumeX className="w-4 h-4 text-muted-foreground" />}
                المؤثرات الصوتية
              </span>
              <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-black ${prefs.enabled && !prefs.muted ? "bg-emerald-500 text-white" : "bg-secondary text-muted-foreground"}`}>
                {prefs.enabled ? "مفعّلة" : "مكتومة"}
              </span>
            </button>
            <button
              type="button"
              onClick={toggleVoice}
              className={`rounded-2xl border-2 p-3 text-right transition-all active:scale-95 ${voiceOn && !prefs.muted ? "border-amber-400/60 bg-amber-500/10" : "border-border bg-secondary/40 opacity-75"}`}
            >
              <span className="flex items-center gap-1.5 font-black text-sm text-foreground">
                <Star className={`w-4 h-4 ${voiceOn ? "text-amber-500 fill-amber-400" : "text-muted-foreground"}`} />
                صوت التشجيع
              </span>
              <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-black ${voiceOn && !prefs.muted ? "bg-amber-500 text-white" : "bg-secondary text-muted-foreground"}`}>
                {voiceOn ? "مفعّل" : "مكتوم"}
              </span>
            </button>
          </div>

          <div className="rounded-2xl border border-border bg-secondary/30 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-black text-foreground">
              <span>مستوى الصوت</span>
              <span className="text-accent">{Math.round(prefs.volume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(prefs.volume * 100)}
              onChange={(e) => update({ volume: Number(e.target.value) / 100 })}
              aria-label="مستوى صوت الألعاب"
              className="w-full h-2 rounded-full accent-indigo-600 cursor-pointer"
            />
          </div>

          <div className="rounded-2xl border border-border bg-secondary/30 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-right">
                <p className="text-xs font-black text-foreground flex items-center gap-1">
                  <Feather className="w-3.5 h-3.5 text-emerald-600" /> وضع الأداء
                </p>
                <p className="text-[10px] font-bold text-muted-foreground">
                  الحالي: {lite ? "سريع وخفيف" : "كامل بالمؤثرات"}
                </p>
              </div>
              <div className="flex items-center gap-1">
                {([
                  { id: "auto", label: "تلقائي" },
                  { id: "lite", label: "خفيف" },
                  { id: "full", label: "كامل" },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => choosePerf(opt.id)}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-black transition-all active:scale-95 ${
                      perfMode === opt.id ? "bg-emerald-500 text-white" : "bg-secondary text-muted-foreground"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[10px] font-bold text-muted-foreground leading-relaxed">
              المؤثرات تُولَّد فوراً على الجهاز (Web Audio) وتعمل بدون إنترنت، وتُكتم تلقائياً أثناء تلاوة القرآن.
            </p>
          </div>

          <div>
            <p className="font-black text-xs text-foreground mb-2">نغمات الشخصيات الثلاث</p>
            <div className="grid grid-cols-3 gap-2">
              {COMPANION_NAMES.map((c) => (
                <button
                  key={c.id}
                  onClick={() => trySound(`voice-${c.id}`, () => playCompanionGreetingSfx(c.id))}
                  className={`rounded-xl border px-2 py-2 text-xs font-black transition-all active:scale-95 ${lastPlayed === `voice-${c.id}` ? "border-indigo-400 bg-indigo-500/10" : "border-border bg-card hover:border-indigo-400/50 hover:bg-secondary/50"}`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="font-black text-xs text-foreground inline-flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" /> جرّب المؤثرات
              </p>
              {lastPlayed && <span className="text-[10px] font-bold text-emerald-600">يعمل ✓</span>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {GAME_SOUNDS.map((sfx) => (
                <button
                  key={sfx.id}
                  onClick={() => trySound(sfx.id, sfx.play)}
                  className={`group flex items-center gap-2 rounded-xl border px-2.5 py-2 text-right transition-all active:scale-95 ${lastPlayed === sfx.id ? "border-indigo-400 bg-indigo-500/10" : "border-border bg-card hover:border-indigo-400/50 hover:bg-secondary/50"}`}
                >
                  <span className={`w-8 h-8 rounded-lg flex items-center justify-center text-base shrink-0 ${lastPlayed === sfx.id ? "bg-indigo-500 text-white" : "bg-secondary"}`}>
                    {sfx.emoji}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[11px] font-black text-foreground truncate">{sfx.title}</span>
                    <span className="block text-[9px] font-bold text-muted-foreground truncate">{sfx.hint}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={tryHype}
            className="w-full rounded-2xl bg-gradient-to-l from-amber-500 via-orange-500 to-rose-500 text-white font-black py-3 flex items-center justify-center gap-2 shadow-lg hover:brightness-110 active:scale-[0.98] transition-all arena-hype-pulse"
          >
            <PartyPopper className="w-4 h-4" /> جرّب حماس الأبطال!
          </button>
        </div>
      </div>
    </div>
  );
}
