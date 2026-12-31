/**
 * واجهة مؤثرات الألعاب (نفس الدوال المستخدمة في كل الألعاب) فوق المحرك المحلي gameAudio.
 * كل الأصوات تُولَّد لحظياً عبر Web Audio API: تعمل أوفلاين، بلا ملفات MP3، وتُنظَّف عقدها بعد الاستخدام.
 */

import {
  playGameSfx,
  playCompanionVoice,
  stopAllGameAudio,
  unlockGameAudio,
  resetGameAudio,
  type CompanionVoiceId,
} from "./gameAudio";

export { getSoundPrefs, saveSoundPrefs, subscribeSoundPrefs, stopAllGameAudio, unlockGameAudio, resetGameAudio } from "./gameAudio";
export type { GameSoundPrefs } from "./gameAudio";

/** لا حاجة لتحميل ملفات مسبقاً: المؤثرات تُولَّد فوراً. */
export function preloadGameSfx(): void { unlockGameAudio(); }

// سلسلة الإجابات الصحيحة: ترتفع نغمة الصحيح قليلاً مع كل إجابة متتالية (نافذة 2.5 ثانية).
let successStreak = 0;
let lastSuccessAt = 0;

/** نقرة/تقليب بطاقة. */
export function playCardFlipSfx(): void { playGameSfx("flip"); }

/** إجابة صحيحة: يرتفع تردّدها تلقائياً مع سلسلة الإجابات الصحيحة. */
export function playMatchSuccessSfx(): void {
  const now = Date.now();
  successStreak = now - lastSuccessAt <= 2500 ? Math.min(12, successStreak + 1) : 1;
  lastSuccessAt = now;
  playGameSfx("correct", { combo: successStreak });
}

/** إجابة صحيحة بنغمة سلسلة محددة (اختياري). */
export function playComboMatchSuccessSfx(streak: number): void {
  successStreak = Math.max(1, Math.min(12, Math.floor(streak)));
  lastSuccessAt = Date.now();
  playGameSfx("correct", { combo: successStreak });
}

/** لطيف ومشجّع عند الخطأ (يصفّر السلسلة). */
export function playMismatchSfx(): void {
  successStreak = 0;
  lastSuccessAt = 0;
  playGameSfx("gentleWrong");
}

export function playStarCollectSfx(): void { playGameSfx("starCollect"); }
export function playVictoryFanfareSfx(): void { playGameSfx("victory"); }
export function playWheelSpinSfx(): { stop: () => void } {
  playGameSfx("wheelSpin");
  return { stop: () => { /* قصيرة جداً */ } };
}
export function playComboStreakSfx(streak: number): void {
  playGameSfx("correct", { combo: Math.max(1, Math.floor(streak)) });
}
export function playWaterSplashSfx(): void { playGameSfx("waterSplash"); }
export function playTapSfx(): void { playGameSfx("tap"); }
export function playPopSfx(): void { playGameSfx("pop"); }
export function playWhooshSfx(): void { playGameSfx("whoosh"); }
export function playBellSfx(): void { playGameSfx("bell"); }
export function playLevelUpSfx(): void { playGameSfx("levelUp"); }
export function playCoinSfx(): void { playGameSfx("coin"); }
export function playSparkleSfx(): void { playGameSfx("sparkle"); }
export function playDrumrollSfx(): void { playGameSfx("drumroll"); }
export function playGameStartSfx(): void {
  playGameSfx("whoosh");
  playGameSfx("levelUp", { volume: 0.6 });
}
export function playBubbleSfx(): void { playGameSfx("bubble"); }
export function playHintSfx(): void { playGameSfx("hint"); }
export function playTickSfx(): void { playGameSfx("tick"); }
export function playTimeoutSfx(): void { playGameSfx("timeout"); }

/** نغمة ترحيب مميزة لكل شخصية من الشخصيات الثلاث. */
export function playCompanionGreetingSfx(id: CompanionVoiceId): void { playCompanionVoice(id); }

export interface GameSoundItem {
  id: string;
  title: string;
  hint: string;
  emoji: string;
  play: () => void;
}

export const GAME_SOUNDS: GameSoundItem[] = [
  { id: "tap", title: "نقرة الزر", hint: "لمسة خفيفة لكل زر", emoji: "👆", play: playTapSfx },
  { id: "flip", title: "تقليب البطاقة", hint: "قلب بطاقة الذاكرة", emoji: "🃏", play: playCardFlipSfx },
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
