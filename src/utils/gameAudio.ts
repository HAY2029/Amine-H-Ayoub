/**
 * محرك مؤثرات صوتية موحّد للألعاب والشخصيات الثلاث (سِراج، وِئام، حَكيم).
 * يولّد كل الأصوات لحظياً عبر Web Audio API بدون أي ملفات MP3، فيعمل أوفلاين فوراً.
 * إعداداته مستقلة عن تلاوة القرآن، وتُكتم تلقائياً أثناء تشغيل أي آية.
 */

export type GameSfxName =
  | "tap"
  | "flip"
  | "correct"
  | "gentleWrong"
  | "starCollect"
  | "victory"
  | "pop"
  | "whoosh"
  | "bell"
  | "levelUp"
  | "coin"
  | "sparkle"
  | "drumroll"
  | "bubble"
  | "waterSplash"
  | "wheelSpin";

export type CompanionVoiceId = "siraj" | "wiam" | "hakim";

export interface GameSoundPrefs {
  enabled: boolean;
  volume: number;
}

export interface PlaySfxOptions {
  combo?: number;
  volume?: number;
}

const PREFS_KEY = "mushaf:gameSound:v1";
const PREFS_EVENT = "mushaf:gamesound";
const DEFAULT_PREFS: GameSoundPrefs = { enabled: true, volume: 0.7 };

export function getSoundPrefs(): GameSoundPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<GameSoundPrefs>;
    const volume = typeof parsed.volume === "number" ? Math.min(1, Math.max(0, parsed.volume)) : DEFAULT_PREFS.volume;
    return { enabled: parsed.enabled !== false, volume };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveSoundPrefs(patch: Partial<GameSoundPrefs>): GameSoundPrefs {
  const next = { ...getSoundPrefs(), ...patch };
  next.volume = Math.min(1, Math.max(0, next.volume));
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  if (typeof window !== "undefined") {
    try { window.dispatchEvent(new CustomEvent(PREFS_EVENT, { detail: next })); } catch { /* ignore */ }
  }
  return next;
}

export function subscribeSoundPrefs(cb: (prefs: GameSoundPrefs) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => cb(getSoundPrefs());
  window.addEventListener(PREFS_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(PREFS_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

type AudioCtxCtor = typeof AudioContext;
let sharedCtx: AudioContext | null = null;

function getCtor(): AudioCtxCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { AudioContext?: AudioCtxCtor; webkitAudioContext?: AudioCtxCtor };
  return w.AudioContext || w.webkitAudioContext || null;
}

export function isGameAudioSupported(): boolean {
  return !!getCtor();
}

function getContext(): AudioContext | null {
  try {
    if (!sharedCtx || sharedCtx.state === "closed") {
      const Ctor = getCtor();
      if (!Ctor) return null;
      sharedCtx = new Ctor();
    }
    if (sharedCtx.state === "suspended") {
      const p = sharedCtx.resume();
      if (p && typeof p.catch === "function") p.catch(() => { /* ignore */ });
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

/** يفتح/يستأنف AudioContext بعد أول لمسة (شرط Safari وWebView والأندرويد القديم). */
export function unlockGameAudio(): void {
  getContext();
}

let unlockInstalled = false;
export function installGameAudioUnlock(): void {
  if (unlockInstalled || typeof window === "undefined") return;
  unlockInstalled = true;
  const onGesture = () => { unlockGameAudio(); };
  try {
    window.addEventListener("pointerdown", onGesture, { passive: true });
    window.addEventListener("touchstart", onGesture, { passive: true });
    window.addEventListener("keydown", onGesture);
  } catch { /* ignore */ }
}

/** إغلاق كامل وإعادة تهيئة المحرك (يستخدمه «حَكيم» عند أعطال الصوت). */
export function resetGameAudio(): void {
  try { if (sharedCtx && sharedCtx.state !== "closed") void sharedCtx.close(); } catch { /* ignore */ }
  sharedCtx = null;
}

/** هل توجد آية قرآنية أو مقطع صوتي يعمل الآن؟ نمنع تداخل المؤثرات معه. */
export function isRecitationAudioPlaying(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const els = document.querySelectorAll("audio");
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      try {
        if (!el.paused && !el.ended && el.currentTime > 0.05 && !el.muted && el.volume > 0) return true;
      } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
  return false;
}

function outputGain(mult: number): number {
  const prefs = getSoundPrefs();
  if (!prefs.enabled) return 0;
  if (isRecitationAudioPlaying()) return 0;
  const m = Math.max(0, Math.min(1, mult));
  return Math.max(0, Math.min(1, prefs.volume * m));
}

interface ToneOptions {
  freq: number;
  to?: number;
  type?: OscillatorType;
  duration?: number;
  volume?: number;
  delay?: number;
}

function tone(opts: ToneOptions): void {
  const ctx = getContext();
  const peak = outputGain(opts.volume ?? 0.2);
  if (!ctx || peak <= 0) return;
  try {
    const now = ctx.currentTime + Math.max(0, opts.delay ?? 0);
    const dur = Math.max(0.03, opts.duration ?? 0.14);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.type ?? "sine";
    osc.frequency.setValueAtTime(Math.max(20, opts.freq), now);
    if (opts.to && opts.to !== opts.freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), now + dur);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      try { osc.disconnect(); gain.disconnect(); } catch { /* ignore */ }
    };
    osc.start(now);
    osc.stop(now + dur + 0.03);
  } catch { /* ignore */ }
}

export function playGameSfx(name: GameSfxName, options: PlaySfxOptions = {}): void {
  const vol = options.volume ?? 1;
  const combo = Math.max(1, Math.floor(options.combo ?? 1));
  switch (name) {
    case "tap":
      tone({ freq: 560, to: 460, type: "sine", duration: 0.06, volume: 0.13 * vol });
      break;
    case "flip":
      tone({ freq: 340, to: 640, type: "triangle", duration: 0.09, volume: 0.15 * vol });
      break;
    case "correct": {
      const semis = Math.min(12, combo - 1);
      const mult = Math.pow(2, semis / 12);
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((f, idx) => {
        tone({ freq: f * mult, type: "triangle", duration: idx === 2 ? 0.26 : 0.18, volume: 0.17 * vol, delay: idx * 0.07 });
      });
      if (combo >= 3) {
        tone({ freq: 1046.5 * mult, type: "sine", duration: 0.3, volume: 0.1 * vol, delay: 0.2 });
      }
      break;
    }
    case "gentleWrong":
      tone({ freq: 311.13, to: 277.18, type: "sine", duration: 0.18, volume: 0.1 * vol });
      tone({ freq: 277.18, to: 246.94, type: "sine", duration: 0.2, volume: 0.08 * vol, delay: 0.12 });
      break;
    case "starCollect":
      tone({ freq: 987.77, to: 1318.51, type: "sine", duration: 0.26, volume: 0.16 * vol });
      tone({ freq: 1567.98, type: "sine", duration: 0.16, volume: 0.09 * vol, delay: 0.07 });
      break;
    case "victory":
      [
        { f: 523.25, d: 0.16, t: 0 },
        { f: 659.25, d: 0.16, t: 0.12 },
        { f: 783.99, d: 0.2, t: 0.24 },
        { f: 1046.5, d: 0.55, t: 0.38 },
      ].forEach((s) => tone({ freq: s.f, type: "triangle", duration: s.d, volume: 0.2 * vol, delay: s.t }));
      tone({ freq: 1567.98, type: "sine", duration: 0.4, volume: 0.08 * vol, delay: 0.5 });
      break;
    case "pop":
      tone({ freq: 420, to: 900, type: "sine", duration: 0.09, volume: 0.16 * vol });
      tone({ freq: 1100, to: 700, type: "triangle", duration: 0.06, volume: 0.07 * vol, delay: 0.05 });
      break;
    case "whoosh":
      tone({ freq: 320, to: 1400, type: "sine", duration: 0.18, volume: 0.1 * vol });
      tone({ freq: 1400, to: 420, type: "sine", duration: 0.18, volume: 0.06 * vol, delay: 0.05 });
      break;
    case "bell":
      [880, 1320, 1760].forEach((freq, idx) => tone({ freq, type: "sine", duration: 0.5 - idx * 0.1, volume: 0.11 / (idx + 1) * vol, delay: idx * 0.03 }));
      break;
    case "levelUp":
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((freq, idx) => tone({ freq, type: "triangle", duration: 0.22, volume: 0.16 * vol, delay: idx * 0.07 }));
      tone({ freq: 1567.98, type: "sine", duration: 0.5, volume: 0.1 * vol, delay: 0.38 });
      break;
    case "coin":
      tone({ freq: 1318.51, type: "square", duration: 0.05, volume: 0.06 * vol });
      tone({ freq: 1760, type: "square", duration: 0.16, volume: 0.06 * vol, delay: 0.05 });
      break;
    case "sparkle":
      [1568, 1976, 2349, 2637].forEach((freq, idx) => tone({ freq, type: "sine", duration: 0.18, volume: 0.07 * vol, delay: idx * 0.04 }));
      break;
    case "drumroll":
      for (let i = 0; i < 10; i++) {
        tone({ freq: 140 + (i % 2) * 30, to: 90, type: "triangle", duration: 0.05, volume: 0.1 * vol, delay: i * 0.045 });
      }
      break;
    case "bubble":
      tone({ freq: 500, to: 1200, type: "sine", duration: 0.11, volume: 0.15 * vol });
      break;
    case "waterSplash":
      [
        { f1: 580, f2: 880, delay: 0 },
        { f1: 720, f2: 1100, delay: 0.08 },
        { f1: 640, f2: 950, delay: 0.16 },
      ].forEach((w) => tone({ freq: w.f1, to: w.f2, type: "sine", duration: 0.12, volume: 0.17 * vol, delay: w.delay }));
      break;
    case "wheelSpin":
      for (let i = 0; i < 12; i++) {
        tone({ freq: 720 - i * 28, type: "triangle", duration: 0.04, volume: 0.07 * vol, delay: i * 0.06 });
      }
      break;
    default:
      break;
  }
}

export function playTap(): void { playGameSfx("tap"); }
export function playFlip(): void { playGameSfx("flip"); }
export function playCorrect(combo = 1): void { playGameSfx("correct", { combo }); }
export function playGentleWrong(): void { playGameSfx("gentleWrong"); }
export function playStarCollect(): void { playGameSfx("starCollect"); }
export function playVictory(): void { playGameSfx("victory"); }

/** نغمة ترحيب قصيرة ومميزة لكل شخصية. */
export function playCompanionVoice(id: CompanionVoiceId): void {
  const prefs = getSoundPrefs();
  if (!prefs.enabled || isRecitationAudioPlaying()) return;
  if (id === "siraj") {
    [392, 523.25, 587.33].forEach((freq, idx) => tone({ freq, type: "triangle", duration: 0.2, volume: 0.15, delay: idx * 0.09 }));
    tone({ freq: 783.99, type: "sine", duration: 0.32, volume: 0.09, delay: 0.3 });
    return;
  }
  if (id === "wiam") {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => tone({ freq, type: "sine", duration: 0.22, volume: 0.13, delay: idx * 0.07 }));
    return;
  }
  [329.63, 392, 493.88].forEach((freq, idx) => tone({ freq, type: "triangle", duration: 0.24, volume: 0.15, delay: idx * 0.1 }));
  tone({ freq: 659.25, type: "sine", duration: 0.3, volume: 0.09, delay: 0.34 });
}

// فتح المحرك بأمان عند أول لمسة بعد تحميل الوحدة.
installGameAudioUnlock();
