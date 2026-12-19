/**
 * مؤثرات صوتية تفاعلية للألعاب والجوائز وعجلة الحظ
 * تستخدم ملفات الصوت المخصصة في `/audio/sfx/*.mp3` مع بديل فوري بـ Web Audio API عند الحاجة.
 * كل الأصوات تمر عبر إعدادات لوحة الأصوات (تشغيل/إيقاف + مستوى الصوت).
 */

const SFX_PATHS = {
  tapChime: "/audio/sfx/tap-chime.mp3",
  matchSuccess: "/audio/sfx/match-success.mp3",
  starCollect: "/audio/sfx/star-collect.mp3",
  victoryFanfare: "/audio/sfx/victory-fanfare.mp3",
  wheelSpin: "/audio/sfx/wheel-spin.mp3",
  mismatch: "/audio/sfx/mismatch.mp3",
  levelUp: "/audio/sfx/level-up.mp3",
  pop: "/audio/sfx/pop.mp3",
  coin: "/audio/sfx/coin.mp3",
  bell: "/audio/sfx/bell.mp3",
  sparkle: "/audio/sfx/sparkle.mp3",
  waterSplash: "/audio/sfx/water-splash.mp3",
  whoosh: "/audio/sfx/whoosh.mp3",
  drumroll: "/audio/sfx/drumroll.mp3",
  bubble: "/audio/sfx/bubble.mp3",
} as const;

/* ═══════════════════ إعدادات الصوت ═══════════════════ */

export interface GameSoundPrefs {
  enabled: boolean;
  volume: number; // 0 .. 1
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
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(PREFS_EVENT, { detail: next }));
  }
  return next;
}

/** الاستماع لتغييرات إعدادات الصوت (لتفعيل زر الصوت في الألعاب) */
export function subscribeSoundPrefs(cb: (prefs: GameSoundPrefs) => void): () => void {
  const handler = () => cb(getSoundPrefs());
  window.addEventListener(PREFS_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(PREFS_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

/** مستوى الصوت النهائي بعد تطبيق كتم الصوت العام */
function outVolume(volume: number): number {
  const prefs = getSoundPrefs();
  if (!prefs.enabled) return 0;
  return Math.max(0, Math.min(1, volume * prefs.volume));
}

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    if (!sharedCtx || sharedCtx.state === "closed") {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        sharedCtx = new AudioCtx();
      }
    }
    if (sharedCtx && sharedCtx.state === "suspended") {
      void sharedCtx.resume();
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

/** نغمة واحدة سريعة ومرنة (أساس كل مؤثرات Web Audio) */
function tone(opts: {
  freq: number;
  to?: number;
  type?: OscillatorType;
  duration?: number;
  volume?: number;
  delay?: number;
}): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const gainValue = outVolume(opts.volume ?? 0.2);
  if (gainValue <= 0) return;
  try {
    const now = ctx.currentTime + (opts.delay ?? 0);
    const dur = opts.duration ?? 0.14;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = opts.type ?? "sine";
    osc.frequency.setValueAtTime(opts.freq, now);
    if (opts.to && opts.to !== opts.freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), now + dur);
    }

    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  } catch {
    /* ignore */
  }
}

/* ═══════════════════ تشغيل ملفات الصوت ═══════════════════ */

function playSfxClip(
  src: string,
  options: { volume?: number; playbackRate?: number; fallback?: () => void } = {},
): { stop: () => void } {
  const { volume = 0.7, playbackRate = 1, fallback } = options;
  const finalVolume = outVolume(volume);
  if (finalVolume <= 0) {
    return { stop: () => {} };
  }
  if (typeof Audio === "undefined") {
    fallback?.();
    return { stop: () => {} };
  }
  try {
    const audio = new Audio(src);
    audio.preload = "auto";
    audio.volume = Math.min(1, finalVolume);
    if (playbackRate !== 1) {
      audio.playbackRate = playbackRate;
    }
    const p = audio.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => {
        fallback?.();
      });
    }
    return {
      stop: () => {
        try {
          audio.pause();
          audio.currentTime = 0;
        } catch {
          /* ignore */
        }
      },
    };
  } catch {
    fallback?.();
    return { stop: () => {} };
  }
}

/** تحميل مسبق لملفات المؤثرات حتى تنطلق في لحظة (بدون انتظار شبكة) */
let preloaded = false;
export function preloadGameSfx(): void {
  if (preloaded || typeof Audio === "undefined") return;
  preloaded = true;
  Object.values(SFX_PATHS).forEach((src) => {
    try {
      const audio = new Audio(src);
      audio.preload = "auto";
      audio.load();
    } catch {
      /* ignore */
    }
  });
}

/* ═══════════════════ المؤثرات الأساسية ═══════════════════ */

/** نقرة خفيفة عند قلب البطاقة أو لمس العنصر */
export function playCardFlipSfx() {
  playSfxClip(SFX_PATHS.tapChime, {
    volume: 0.55,
    fallback: () => tone({ freq: 320, to: 180, type: "sine", duration: 0.08, volume: 0.15 }),
  });
}

/** نغمة إجابة صحيحة / تطابق بطاقتين */
export function playMatchSuccessSfx() {
  playSfxClip(SFX_PATHS.matchSuccess, {
    volume: 0.65,
    fallback: () => {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        tone({ freq, type: "triangle", duration: 0.25, volume: 0.2, delay: idx * 0.07 });
      });
    },
  });
}

/** نغمة محاولة خاطئة لطيفة ومحفّزة (ليست منفرة للطفل) */
export function playMismatchSfx() {
  playSfxClip(SFX_PATHS.mismatch, {
    volume: 0.7,
    fallback: () => {
      tone({ freq: 330, type: "sine", duration: 0.16, volume: 0.12 });
      tone({ freq: 277, type: "sine", duration: 0.16, volume: 0.12, delay: 0.1 });
    },
  });
}

/** رنين النجمة والمكافأة (رنين كريستالي متلألئ) */
export function playStarCollectSfx() {
  playSfxClip(SFX_PATHS.starCollect, {
    volume: 0.65,
    fallback: () => tone({ freq: 987.77, to: 1318.51, type: "sine", duration: 0.35, volume: 0.25 }),
  });
}

/** احتفال الفوز باللعبة والاختبارات */
export function playVictoryFanfareSfx() {
  playSfxClip(SFX_PATHS.victoryFanfare, {
    volume: 0.72,
    fallback: () => {
      [
        { f: 523.25, t: 0, d: 0.15 },
        { f: 659.25, t: 0.12, d: 0.15 },
        { f: 783.99, t: 0.24, d: 0.2 },
        { f: 1046.5, t: 0.38, d: 0.6 },
      ].forEach(({ f, t, d }) => tone({ freq: f, type: "triangle", duration: d, volume: 0.28, delay: t }));
    },
  });
}

/** صوت دوران عجلة الحظ والمكافأة اليومية (مع رنين الجائزة في الختام) */
export function playWheelSpinSfx(): { stop: () => void } {
  return playSfxClip(SFX_PATHS.wheelSpin, { volume: 0.75 });
}

/** صوت تصاعدي متتالي يزداد حماساً حسب رقم السلسلة (Combo Streak) */
export function playComboStreakSfx(streak: number) {
  playSfxClip(streak >= 3 ? SFX_PATHS.starCollect : SFX_PATHS.tapChime, {
    volume: 0.6,
    playbackRate: Math.min(1.3, 1 + Math.max(0, streak - 1) * 0.05),
    fallback: () => {
      const freq = 440 * Math.pow(2, Math.min(streak, 12) / 12);
      tone({ freq, to: freq * 1.25, type: "sine", duration: 0.2, volume: 0.2 });
    },
  });
}

/** صوت قطرات الماء وسقاية الشجرة المباركة (فقاعات ونغمات مائية لطيفة) */
export function playWaterSplashSfx() {
  playSfxClip(SFX_PATHS.waterSplash, {
    volume: 0.7,
    fallback: () => {
      [
        { f1: 580, f2: 880, delay: 0 },
        { f1: 720, f2: 1100, delay: 0.08 },
        { f1: 640, f2: 950, delay: 0.16 },
      ].forEach(({ f1, f2, delay }) => {
        tone({ freq: f1, to: f2, type: "sine", duration: 0.12, volume: 0.2, delay });
      });
    },
  });
}

/* ═══════════════════ الأصوات الجديدة (تعمل في لحظة) ═══════════════════ */

/** نقرة خشبية قصيرة لكل زر */
export function playTapSfx() {
  playSfxClip(SFX_PATHS.tapChime, {
    volume: 0.6,
    fallback: () => tone({ freq: 260, to: 190, type: "square", duration: 0.05, volume: 0.1 }),
  });
}

/** فرقعة لطيفة عند ظهور عنصر */
export function playPopSfx() {
  playSfxClip(SFX_PATHS.pop, {
    volume: 0.65,
    fallback: () => {
      tone({ freq: 420, to: 900, type: "sine", duration: 0.09, volume: 0.18 });
      tone({ freq: 1100, to: 700, type: "triangle", duration: 0.06, volume: 0.08, delay: 0.05 });
    },
  });
}

/** صوت مرور سريع (انتقال / سحب) */
export function playWhooshSfx() {
  playSfxClip(SFX_PATHS.whoosh, {
    volume: 0.6,
    fallback: () => {
      const ctx = getAudioContext();
      const gainValue = outVolume(0.18);
      if (!ctx || gainValue <= 0) return;
      try {
        const now = ctx.currentTime;
        const dur = 0.22;
        const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
        }
        const srcNode = ctx.createBufferSource();
        srcNode.buffer = buffer;
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(700, now);
        filter.frequency.exponentialRampToValueAtTime(2400, now + dur);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(gainValue, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        srcNode.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        srcNode.start(now);
      } catch {
        /* ignore */
      }
    },
  });
}

/** جرس صغير لطيف */
export function playBellSfx() {
  playSfxClip(SFX_PATHS.bell, {
    volume: 0.65,
    fallback: () => {
      [880, 1320, 1760].forEach((freq, idx) => {
        tone({ freq, type: "sine", duration: 0.5 - idx * 0.1, volume: 0.12 / (idx + 1), delay: idx * 0.03 });
      });
    },
  });
}

/** ترقية مستوى / فتح إنجاز */
export function playLevelUpSfx() {
  playSfxClip(SFX_PATHS.levelUp, {
    volume: 0.7,
    fallback: () => {
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((freq, idx) => {
        tone({ freq, type: "triangle", duration: 0.22, volume: 0.18, delay: idx * 0.07 });
      });
      tone({ freq: 1567.98, type: "sine", duration: 0.5, volume: 0.14, delay: 0.38 });
    },
  });
}

/** رنين نجمة/عملة معدنية */
export function playCoinSfx() {
  playSfxClip(SFX_PATHS.coin, {
    volume: 0.65,
    fallback: () => {
      tone({ freq: 1318.51, type: "square", duration: 0.06, volume: 0.09 });
      tone({ freq: 1760, type: "square", duration: 0.18, volume: 0.09, delay: 0.06 });
    },
  });
}

/** تطاير شرارات sparkling */
export function playSparkleSfx() {
  playSfxClip(SFX_PATHS.sparkle, {
    volume: 0.65,
    fallback: () => {
      [1568, 1976, 2349, 2637].forEach((freq, idx) => {
        tone({ freq, type: "sine", duration: 0.18, volume: 0.07, delay: idx * 0.04 });
      });
    },
  });
}

/** طبلة تشويق قصيرة قبل الكشف عن النتيجة */
export function playDrumrollSfx() {
  playSfxClip(SFX_PATHS.drumroll, {
    volume: 0.7,
    fallback: () => {
      for (let i = 0; i < 10; i++) {
        tone({ freq: 140 + (i % 2) * 30, to: 90, type: "triangle", duration: 0.05, volume: 0.12, delay: i * 0.045 });
      }
    },
  });
}

/** نغمة بدء اللعبة الحماسية: مرور سريع + صعود مشرق */
export function playGameStartSfx() {
  playWhooshSfx();
  playSfxClip(SFX_PATHS.levelUp, {
    volume: 0.5,
    playbackRate: 1.25,
    fallback: () => {
      [523.25, 659.25, 880].forEach((freq, idx) => {
        tone({ freq, type: "triangle", duration: 0.16, volume: 0.18, delay: idx * 0.05 });
      });
    },
  });
}

/** فقاعة مائية عند اللمس */
export function playBubbleSfx() {
  playSfxClip(SFX_PATHS.bubble, {
    volume: 0.65,
    fallback: () => tone({ freq: 500, to: 1200, type: "sine", duration: 0.11, volume: 0.16 }),
  });
}

/* ═══════════════════ قائمة الأصوات للوحة التحكم ═══════════════════ */

export interface GameSoundItem {
  id: string;
  title: string;
  hint: string;
  emoji: string;
  play: () => void;
}

export const GAME_SOUNDS: GameSoundItem[] = [
  { id: "tap", title: "نقرة الزر", hint: "لمسة خفيفة لكل زر", emoji: "👆", play: playTapSfx },
  { id: "pop", title: "فرقعة ظهور", hint: "ظهور بطاقة أو عنصر", emoji: "🎈", play: playPopSfx },
  { id: "whoosh", title: "مرور سريع", hint: "انتقال بين الشاشات", emoji: "💨", play: playWhooshSfx },
  { id: "success", title: "إجابة صحيحة", hint: "تطابق أو إجابة موفقة", emoji: "✅", play: playMatchSuccessSfx },
  { id: "wrong", title: "محاولة لطيفة", hint: "تنبيه غير منفّر للطفل", emoji: "🤔", play: playMismatchSfx },
  { id: "star", title: "جمع نجمة", hint: "نجمة أو مكافأة", emoji: "⭐", play: playStarCollectSfx },
  { id: "coin", title: "رنين النجوم", hint: "زيادة الرصيد", emoji: "🪙", play: playCoinSfx },
  { id: "bell", title: "جرس لطيف", hint: "تنبيه أو تذكير", emoji: "🔔", play: playBellSfx },
  { id: "sparkle", title: "شرارات سحرية", hint: "لمعة وإنجاز", emoji: "✨", play: playSparkleSfx },
  { id: "bubble", title: "فقاعة ماء", hint: "الحدائق والماء", emoji: "💧", play: playBubbleSfx },
  { id: "drumroll", title: "طبلة التشويق", hint: "قبل كشف النتيجة", emoji: "🥁", play: playDrumrollSfx },
  { id: "levelup", title: "ترقية المستوى", hint: "فتح إنجاز جديد", emoji: "🚀", play: playLevelUpSfx },
  { id: "victory", title: "احتفال الفوز", hint: "إتمام اللعبة", emoji: "🏆", play: playVictoryFanfareSfx },
  { id: "combo", title: "سلسلة متتالية", hint: "إجابات صحيحة متتابعة", emoji: "🔥", play: () => playComboStreakSfx(4) },
];
