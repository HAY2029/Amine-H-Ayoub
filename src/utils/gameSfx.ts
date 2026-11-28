/**
 * 🎵 مؤثرات صوتية تفاعلية للألعاب والجوائز وعجلة الحظ
 * تستخدم ملفات الصوت المخصصة في `/audio/sfx/*.mp3` مع بديل فوري بـ Web Audio API عند الحاجة.
 */

const SFX_PATHS = {
  tapChime: "/audio/sfx/tap-chime.mp3",
  matchSuccess: "/audio/sfx/match-success.mp3",
  starCollect: "/audio/sfx/star-collect.mp3",
  victoryFanfare: "/audio/sfx/victory-fanfare.mp3",
  wheelSpin: "/audio/sfx/wheel-spin.mp3",
} as const;

let sharedCtx: AudioContext | null = null;

function playSfxClip(
  src: string,
  options: { volume?: number; playbackRate?: number; fallback?: () => void } = {},
): { stop: () => void } {
  const { volume = 0.7, playbackRate = 1, fallback } = options;
  if (typeof Audio === "undefined") {
    fallback?.();
    return { stop: () => {} };
  }
  try {
    const audio = new Audio(src);
    audio.volume = volume;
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

/**
 * نقرة خفيفة عند قلب البطاقة أو لمس العنصر
 */
export function playCardFlipSfx() {
  playSfxClip(SFX_PATHS.tapChime, {
    volume: 0.55,
    fallback: () => {
      const ctx = getAudioContext();
      if (!ctx) return;
      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const now = ctx.currentTime;

        osc.type = "sine";
        osc.frequency.setValueAtTime(320, now);
        osc.frequency.exponentialRampToValueAtTime(180, now + 0.08);

        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now);
        osc.stop(now + 0.08);
      } catch {
        /* ignore */
      }
    },
  });
}

/**
 * نغمة إجابة صحيحة / تطابق بطاقتين
 */
export function playMatchSuccessSfx() {
  playSfxClip(SFX_PATHS.matchSuccess, {
    volume: 0.65,
    fallback: () => {
      const ctx = getAudioContext();
      if (!ctx) return;
      try {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        const now = ctx.currentTime;

        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const noteTime = now + idx * 0.07;

          osc.type = "triangle";
          osc.frequency.setValueAtTime(freq, noteTime);

          gain.gain.setValueAtTime(0.2, noteTime);
          gain.gain.exponentialRampToValueAtTime(0.001, noteTime + 0.25);

          osc.connect(gain);
          gain.connect(ctx.destination);

          osc.start(noteTime);
          osc.stop(noteTime + 0.25);
        });
      } catch {
        /* ignore */
      }
    },
  });
}

/**
 * نغمة محاولة خاطئة لطيفة ومحفّزة (ليست منفرة للطفل)
 */
export function playMismatchSfx() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = [330, 277]; // E4, C#4

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const noteTime = now + idx * 0.1;

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, noteTime);

      gain.gain.setValueAtTime(0.12, noteTime);
      gain.gain.exponentialRampToValueAtTime(0.001, noteTime + 0.16);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(noteTime);
      osc.stop(noteTime + 0.16);
    });
  } catch {
    /* ignore */
  }
}

/**
 * رنين النجمة والمكافأة (رنين كريستالي متلألئ)
 */
export function playStarCollectSfx() {
  playSfxClip(SFX_PATHS.starCollect, {
    volume: 0.65,
    fallback: () => {
      const ctx = getAudioContext();
      if (!ctx) return;
      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = "sine";
        osc.frequency.setValueAtTime(987.77, now);
        osc.frequency.exponentialRampToValueAtTime(1318.51, now + 0.15);

        gain.gain.setValueAtTime(0.25, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now);
        osc.stop(now + 0.35);
      } catch {
        /* ignore */
      }
    },
  });
}

/**
 * احتفال الفوز باللعبة والاختبارات
 */
export function playVictoryFanfareSfx() {
  playSfxClip(SFX_PATHS.victoryFanfare, {
    volume: 0.72,
    fallback: () => {
      const ctx = getAudioContext();
      if (!ctx) return;
      try {
        const now = ctx.currentTime;
        const chord = [
          { f: 523.25, t: 0, d: 0.15 },
          { f: 659.25, t: 0.12, d: 0.15 },
          { f: 783.99, t: 0.24, d: 0.2 },
          { f: 1046.5, t: 0.38, d: 0.6 },
        ];

        chord.forEach(({ f, t, d }) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const start = now + t;

          osc.type = "triangle";
          osc.frequency.setValueAtTime(f, start);

          gain.gain.setValueAtTime(0.28, start);
          gain.gain.exponentialRampToValueAtTime(0.001, start + d);

          osc.connect(gain);
          gain.connect(ctx.destination);

          osc.start(start);
          osc.stop(start + d);
        });
      } catch {
        /* ignore */
      }
    },
  });
}

/**
 * صوت دوران عجلة الحظ والمكافأة اليومية (مع رنين الجائزة في الختام)
 */
export function playWheelSpinSfx(): { stop: () => void } {
  return playSfxClip(SFX_PATHS.wheelSpin, { volume: 0.75 });
}

/**
 * صوت تصاعدي متتالي يزداد حماساً حسب رقم السلسلة (Combo Streak)
 */
export function playComboStreakSfx(streak: number) {
  playSfxClip(streak >= 3 ? SFX_PATHS.starCollect : SFX_PATHS.tapChime, {
    volume: 0.6,
    playbackRate: Math.min(1.3, 1 + Math.max(0, streak - 1) * 0.05),
    fallback: () => {
      const ctx = getAudioContext();
      if (!ctx) return;
      try {
        const now = ctx.currentTime;
        const baseFreq = 440;
        const semitones = Math.min(streak, 12);
        const freq = baseFreq * Math.pow(2, semitones / 12);

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.25, now + 0.12);

        gain.gain.setValueAtTime(0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now);
        osc.stop(now + 0.2);
      } catch {
        /* ignore */
      }
    },
  });
}

/**
 * صوت قطرات الماء وسقاية الشجرة المباركة (فقاعات ونغمات مائية لطيفة)
 */
export function playWaterSplashSfx() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const drops = [
      { f1: 580, f2: 880, delay: 0 },
      { f1: 720, f2: 1100, delay: 0.08 },
      { f1: 640, f2: 950, delay: 0.16 },
    ];

    drops.forEach(({ f1, f2, delay }) => {
      const t = now + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(f1, t);
      osc.frequency.exponentialRampToValueAtTime(f2, t + 0.09);

      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(t);
      osc.stop(t + 0.12);
    });
  } catch {
    /* ignore */
  }
}
