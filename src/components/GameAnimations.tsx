import { memo, useEffect, useMemo, useState } from "react";
import { Sparkles, Star, Trophy, CheckCircle2, Flame } from "lucide-react";
import { getLiteMode, lightVibrate, prefersReducedMotion, subscribeLiteMode } from "../utils/gameFeel";
import "./game-feel.css";

interface BurstProps {
  /** قيمة تتغيّر مع كل إجابة صحيحة لتشغيل احتفال جديد */
  triggerKey: number;
  streak?: number;
  message?: string;
  coins?: number;
}

const CONFETTI_COLORS = ["#f59e0b", "#10b981", "#0ea5e9", "#ec4899", "#a855f7", "#facc15"];

function buildParticles(count: number) {
  const safeCount = Math.max(1, count);
  return Array.from({ length: safeCount }, (_, idx) => {
    const angle = (idx / safeCount) * Math.PI * 2;
    const radius = 70 + (idx % 3) * 30;
    return {
      dx: Math.round(Math.cos(angle) * radius),
      dy: Math.round(Math.sin(angle) * radius) - 18,
      rot: (idx * 47) % 360,
      color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
      delay: Math.round((idx % 4) * 35),
      w: idx % 2 === 0 ? 10 : 8,
      h: idx % 2 === 0 ? 10 : 12,
    };
  });
}

function useLiteMode(): boolean {
  const [lite, setLite] = useState<boolean>(() => getLiteMode());
  useEffect(() => subscribeLiteMode(setLite), []);
  return lite;
}

/** احتفال حركي خفيف عند الإجابة الصحيحة (transform/opacity فقط، ويتقلّص في الوضع الخفيف). */
export const GameCelebrationBurst = memo(function GameCelebrationBurst({
  triggerKey,
  streak = 0,
  message = "إجابة صحيحة!",
  coins = 2,
}: BurstProps) {
  const [visible, setVisible] = useState(false);
  const lite = useLiteMode();
  const reduced = lite || prefersReducedMotion();

  useEffect(() => {
    if (!triggerKey) return;
    setVisible(true);
    if (streak >= 2) lightVibrate(14);
    const t = window.setTimeout(() => setVisible(false), reduced ? 750 : 1150);
    return () => window.clearTimeout(t);
  }, [triggerKey, reduced, streak]);

  const particles = useMemo(() => buildParticles(reduced ? 3 : 14), [reduced]);

  if (!triggerKey || !visible) return null;

  return (
    <div key={triggerKey} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[150] flex items-center justify-center overflow-hidden">
      {!reduced && <div className="gf-ring absolute w-36 h-36 rounded-full border-4 border-emerald-400/70" />}
      <div className="relative flex items-center justify-center">
        {particles.map((p, idx) => (
          <span
            key={idx}
            className="gf-confetti-piece"
            style={
              {
                width: p.w,
                height: p.h,
                backgroundColor: p.color,
                animationDelay: `${p.delay}ms`,
                "--gf-tx": `${p.dx}px`,
                "--gf-ty": `${p.dy}px`,
                "--gf-rot": `${p.rot}deg`,
              } as React.CSSProperties
            }
          />
        ))}
        <div className="gf-pop-in flex flex-col items-center gap-1.5 rounded-3xl bg-card border-2 border-emerald-500/60 px-6 py-3.5">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-black text-lg sm:text-xl">
            <CheckCircle2 className="w-6 h-6" />
            <span>{message}</span>
            <Sparkles className="w-5 h-5 text-amber-500" />
          </div>
          <div className="flex items-center gap-2 text-xs font-black">
            {coins > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 border border-amber-500/35">
                +{coins} <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
              </span>
            )}
            {streak >= 2 && (
              <span className="gf-combo-pulse inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-500/15 text-orange-600 border border-orange-500/35">
                <Flame className="w-3.5 h-3.5" /> سلسلة {streak}×
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});

const VICTORY_DROPS = Array.from({ length: 16 }, (_, i) => ({
  left: `${(i * 6.1 + 3) % 96}%`,
  delay: `${(i % 6) * 0.14}s`,
  dur: `${1.5 + (i % 4) * 0.3}s`,
  dx: `${(i % 2 === 0 ? 1 : -1) * (12 + (i % 3) * 10)}px`,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
}));

/** مطر احتفال خفيف لشاشة الفوز (يتوقف تماماً في الوضع الخفيف). */
export const VictoryConfettiRain = memo(function VictoryConfettiRain() {
  const lite = useLiteMode();
  if (lite || prefersReducedMotion()) return null;
  const drops = VICTORY_DROPS;
  return (
    <div aria-hidden="true" className="pointer-events-none relative w-full h-16 overflow-hidden -mb-12">
      {drops.map((d, idx) => (
        <span
          key={idx}
          className="gf-rain-piece"
          style={
            {
              left: d.left,
              width: 8,
              height: 10,
              backgroundColor: d.color,
              "--gf-delay": d.delay,
              "--gf-dur": d.dur,
              "--gf-dx": d.dx,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
});

export function VictoryTrophyBadge() {
  return (
    <div className="gf-trophy-pop relative mx-auto w-24 h-24 flex items-center justify-center">
      <div className="gf-soft-pulse absolute inset-0 rounded-full bg-amber-400/25" />
      <Trophy className="relative w-20 h-20 text-amber-500" />
      <Sparkles className="absolute -top-1 -left-1 w-6 h-6 text-amber-400" />
    </div>
  );
}

/** عدّاد سلسلة الانتصارات النابض. */
export function ComboPulse({ combo }: { combo: number }) {
  if (!combo || combo < 2) return null;
  return (
    <span key={combo} className="gf-combo-pulse inline-flex items-center gap-1 text-orange-500 font-black text-xs sm:text-sm" aria-live="polite">
      <Flame className="w-4 h-4" /> {combo}× متتالية
    </span>
  );
}

/** رسالة عائمة «+نجمة» عند الكسب. */
export function FloatingStarGain({ triggerKey, amount = 0 }: { triggerKey: number; amount?: number }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!triggerKey || !amount) return;
    setVisible(true);
    const t = window.setTimeout(() => setVisible(false), 900);
    return () => window.clearTimeout(t);
  }, [triggerKey, amount]);
  if (!triggerKey || !visible || !amount) return null;
  return (
    <span key={triggerKey} role="status" className="gf-float-up inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-extrabold text-sm">
      +{amount} نجمة <Star className="w-3.5 h-3.5 fill-current" />
    </span>
  );
}
