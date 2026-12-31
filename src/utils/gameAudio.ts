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
  | "timeout"
  | "hint"
  | "tick"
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
  /** تفعيل/إيقاف المؤثرات الصوتية (SFX) */
  enabled: boolean;
  /** كتم عام لكل أصوات الألعاب (المؤثرات + أصوات التشجيع) */
  muted: boolean;
  /** مستوى الصوت العام للألعاب (0..1) */
  volume: number;
}

export interface PlaySfxOptions {
  combo?: number;
  volume?: number;
}

const PREFS_KEY = "mushaf:gameSound:v1";
const PREFS_EVENT = "mushaf:gamesound";
const DEFAULT_PREFS: GameSoundPrefs = { enabled: true, muted: false, volume: 0.7 };

export function getSoundPrefs(): GameSoundPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<GameSoundPrefs>;
    const volume =
      typeof parsed.volume === "number" && Number.isFinite(parsed.volume)
        ? Math.min(1, Math.max(0, parsed.volume))
        : DEFAULT_PREFS.volume;
    return {
      enabled: parsed.enabled !== false,
      muted: parsed.muted === true,
      volume,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveSoundPrefs(patch: Partial<GameSoundPrefs>): GameSoundPrefs {
  const next = { ...getSoundPrefs(), ...patch };
  next.volume = Math.min(1, Math.max(0, Number.isFinite(next.volume) ? next.volume : DEFAULT_PREFS.volume));
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  if (next.muted || !next.enabled) stopAllGameAudio();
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
const activeNodes = new Set<OscillatorNode>();
const activeGroups = new Map<string, Set<OscillatorNode>>();
const lastSfxAt = new Map<string, number>();
let correctVariantIdx = 0;

const MAX_CONCURRENT_NODES = 16;
const THROTTLE_MS: Partial<Record<GameSfxName, number>> = {
  tap: 45,
  flip: 55,
  pop: 50,
  tick: 120,
  bubble: 60,
  correct: 100,
  gentleWrong: 120,
  timeout: 150,
  hint: 120,
  victory: 220,
  levelUp: 220,
  coin: 55,
  sparkle: 90,
  whoosh: 90,
};

function getCtor(): AudioCtxCtor | null {
  if (typeof window === "undefined") return null;
  try {
    const w = window as unknown as { AudioContext?: AudioCtxCtor; webkitAudioContext?: AudioCtxCtor };
    return w.AudioContext || w.webkitAudioContext || null;
  } catch {
    return null;
  }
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
  try {
    const ctx = getContext();
    if (!ctx || ctx.state !== "suspended") return;
    const p = ctx.resume();
    if (p && typeof p.catch === "function") p.catch(() => { /* ignore */ });
  } catch { /* ignore */ }
}

let unlockInstalled = false;
export function installGameAudioUnlock(): void {
  if (unlockInstalled || typeof window === "undefined") return;
  unlockInstalled = true;
  const onGesture = () => { unlockGameAudio(); };
  try {
    window.addEventListener("pointerdown", onGesture, { passive: true });
    window.addEventListener("touchstart", onGesture, { passive: true });
    window.addEventListener("click", onGesture, { passive: true });
    window.addEventListener("keydown", onGesture);
  } catch { /* ignore */ }
}

function stopNode(osc: OscillatorNode): void {
  activeNodes.delete(osc);
  try { osc.onended = null; } catch { /* ignore */ }
  try { osc.stop(); } catch { /* ignore */ }
  try { osc.disconnect(); } catch { /* ignore */ }
}

function stopGroup(group: string): void {
  const nodes = activeGroups.get(group);
  if (!nodes) return;
  nodes.forEach((osc) => stopNode(osc));
  nodes.clear();
  activeGroups.delete(group);
}

/** يوقف كل المؤثرات النشطة حالياً فوراً (عند الكتم أو الخروج من الألعاب). */
export function stopAllGameAudio(): void {
  activeNodes.forEach((osc) => stopNode(osc));
  activeNodes.clear();
  activeGroups.clear();
}

/** إغلاق كامل وإعادة تهيئة المحرك (يستخدمه «حَكيم» عند أعطال الصوت أو عند التنظيف الكامل). */
export function resetGameAudio(): void {
  stopAllGameAudio();
  try {
    if (sharedCtx && sharedCtx.state !== "closed") {
      const p = sharedCtx.close();
      if (p && typeof p.catch === "function") p.catch(() => { /* ignore */ });
    }
  } catch { /* ignore */ }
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
  if (prefs.muted || !prefs.enabled) return 0;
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
  group?: string;
}

function tone(opts: ToneOptions): void {
  const peak = outputGain(opts.volume ?? 0.2);
  if (peak <= 0) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    // منع تراكم المذبذبات في حال الضغط السريع المتواصل
    if (activeNodes.size >= MAX_CONCURRENT_NODES) {
      const first = activeNodes.values().next().value;
      if (first) stopNode(first);
    }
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
    activeNodes.add(osc);
    if (opts.group) {
      let set = activeGroups.get(opts.group);
      if (!set) {
        set = new Set();
        activeGroups.set(opts.group, set);
      }
      set.add(osc);
    }
    osc.onended = () => {
      activeNodes.delete(osc);
      if (opts.group) {
        const set = activeGroups.get(opts.group);
        if (set) {
          set.delete(osc);
          if (set.size === 0) activeGroups.delete(opts.group);
        }
      }
      try { osc.disconnect(); gain.disconnect(); } catch { /* ignore */ }
    };
    osc.start(now);
    osc.stop(now + dur + 0.03);
  } catch { /* ignore */ }
}

function shouldThrottle(name: GameSfxName): boolean {
  const minGap = THROTTLE_MS[name] ?? 0;
  if (minGap <= 0) return false;
  const now = Date.now();
  const prev = lastSfxAt.get(name) ?? 0;
  if (now - prev < minGap) return true;
  lastSfxAt.set(name, now);
  return false;
}

export function playGameSfx(name: GameSfxName, options: PlaySfxOptions = {}): void {
  if (outputGain(1) <= 0) return;
  if (shouldThrottle(name)) return;
  const vol = options.volume ?? 1;
  const combo = Math.max(1, Math.floor(options.combo ?? 1));
  switch (name) {
    case "tap":
      tone({ freq: 560, to: 460, type: "sine", duration: 0.06, volume: 0.13 * vol, group: "ui" });
      break;
    case "flip":
      stopGroup("ui");
      tone({ freq: 340, to: 640, type: "triangle", duration: 0.09, volume: 0.15 * vol, group: "ui" });
      break;
    case "correct": {
      // منع تداخل صوت خطأ أو نجاح سابق عند الإجابات السريعة
      stopGroup("feedback");
      const semis = Math.min(12, combo - 1);
      const mult = Math.pow(2, semis / 12);
      // تنوّع لطيف بين 3 تتابعات موسيقية حماسية
      const patterns = [
        [523.25, 659.25, 783.99],
        [587.33, 739.99, 880.0],
        [523.25, 659.25, 1046.5],
      ];
      const notes = patterns[correctVariantIdx % patterns.length];
      correctVariantIdx = (correctVariantIdx + 1) % patterns.length;
      notes.forEach((f, idx) => {
        tone({
          freq: f * mult,
          type: "triangle",
          duration: idx === 2 ? 0.28 : 0.17,
          volume: 0.17 * vol,
          delay: idx * 0.065,
          group: "feedback",
        });
      });
      if (combo >= 2) {
        tone({ freq: 1046.5 * mult, type: "sine", duration: 0.28, volume: 0.09 * vol, delay: 0.19, group: "feedback" });
      }
      if (combo >= 4) {
        tone({ freq: 1318.51 * mult, type: "sine", duration: 0.34, volume: 0.08 * vol, delay: 0.25, group: "feedback" });
      }
      break;
    }
    case "gentleWrong":
      stopGroup("feedback");
      tone({ freq: 311.13, to: 277.18, type: "sine", duration: 0.18, volume: 0.11 * vol, group: "feedback" });
      tone({ freq: 277.18, to: 246.94, type: "sine", duration: 0.2, volume: 0.08 * vol, delay: 0.11, group: "feedback" });
      break;
    case "timeout":
      stopGroup("feedback");
      tone({ freq: 260, to: 175, type: "triangle", duration: 0.22, volume: 0.13 * vol, group: "feedback" });
      tone({ freq: 200, to: 145, type: "sine", duration: 0.24, volume: 0.1 * vol, delay: 0.14, group: "feedback" });
      break;
    case "hint":
      tone({ freq: 440, to: 659.25, type: "triangle", duration: 0.15, volume: 0.14 * vol, group: "ui" });
      tone({ freq: 659.25, type: "sine", duration: 0.12, volume: 0.08 * vol, delay: 0.09, group: "ui" });
      break;
    case "tick":
      tone({ freq: 820, type: "sine", duration: 0.045, volume: 0.06 * vol, group: "tick" });
      break;
    case "starCollect":
      tone({ freq: 987.77, to: 1318.51, type: "sine", duration: 0.26, volume: 0.16 * vol });
      tone({ freq: 1567.98, type: "sine", duration: 0.16, volume: 0.09 * vol, delay: 0.07 });
      break;
    case "victory":
      stopGroup("feedback");
      [
        { f: 523.25, d: 0.16, t: 0 },
        { f: 659.25, d: 0.16, t: 0.11 },
        { f: 783.99, d: 0.2, t: 0.22 },
        { f: 1046.5, d: 0.55, t: 0.34 },
      ].forEach((s) => tone({ freq: s.f, type: "triangle", duration: s.d, volume: 0.2 * vol, delay: s.t, group: "feedback" }));
      tone({ freq: 1567.98, type: "sine", duration: 0.42, volume: 0.09 * vol, delay: 0.46, group: "feedback" });
      break;
    case "pop":
      tone({ freq: 420, to: 900, type: "sine", duration: 0.09, volume: 0.16 * vol, group: "ui" });
      tone({ freq: 1100, to: 700, type: "triangle", duration: 0.06, volume: 0.07 * vol, delay: 0.05, group: "ui" });
      break;
    case "whoosh":
      tone({ freq: 320, to: 1400, type: "sine", duration: 0.18, volume: 0.1 * vol });
      tone({ freq: 1400, to: 420, type: "sine", duration: 0.18, volume: 0.06 * vol, delay: 0.05 });
      break;
    case "bell":
      [880, 1320, 1760].forEach((freq, idx) => tone({ freq, type: "sine", duration: 0.5 - idx * 0.1, volume: (0.11 / (idx + 1)) * vol, delay: idx * 0.03 }));
      break;
    case "levelUp":
      stopGroup("feedback");
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((freq, idx) => tone({ freq, type: "triangle", duration: 0.22, volume: 0.16 * vol, delay: idx * 0.07, group: "feedback" }));
      tone({ freq: 1567.98, type: "sine", duration: 0.5, volume: 0.1 * vol, delay: 0.38, group: "feedback" });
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
      tone({ freq: 500, to: 1200, type: "sine", duration: 0.11, volume: 0.15 * vol, group: "ui" });
      break;
    case "waterSplash":
      [
        { f1: 580, f2: 880, delay: 0 },
        { f1: 720, f2: 1100, delay: 0.08 },
        { f1: 640, f2: 950, delay: 0.16 },
      ].forEach((w) => tone({ freq: w.f1, to: w.f2, type: "sine", duration: 0.12, volume: 0.17 * vol, delay: w.delay }));
      break;
    case "wheelSpin":
      stopGroup("wheel");
      for (let i = 0; i < 12; i++) {
        tone({ freq: 720 - i * 28, type: "triangle", duration: 0.04, volume: 0.07 * vol, delay: i * 0.06, group: "wheel" });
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
  if (outputGain(1) <= 0) return;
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
