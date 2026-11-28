import { useEffect, useState } from "react";
import { Sparkles, Star, Trophy, CheckCircle2 } from "lucide-react";

interface BurstProps {
  /** Incremented or timestamp value on each correct answer to trigger a fresh burst */
  triggerKey: number;
  streak?: number;
  message?: string;
  coins?: number;
}

const CONFETTI_COLORS = [
  "#f59e0b",
  "#10b981",
  "#0ea5e9",
  "#ec4899",
  "#a855f7",
  "#facc15",
];

const PARTICLES = Array.from({ length: 16 }, (_, idx) => {
  const angle = (idx / 16) * Math.PI * 2;
  const radius = 85 + (idx % 3) * 35;
  return {
    dx: Math.round(Math.cos(angle) * radius),
    dy: Math.round(Math.sin(angle) * radius) - 20,
    rot: (idx * 47) % 360,
    color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
    delay: (idx % 4) * 35,
    size: idx % 2 === 0 ? "w-2.5 h-2.5" : "w-2 h-3",
  };
});

/**
 * احتفال حركي غني عند الإجابة الصحيحة داخل الألعاب (بدون أي إيموجي)
 */
export function GameCelebrationBurst({
  triggerKey,
  streak = 0,
  message = "إجابة صحيحة!",
  coins = 2,
}: BurstProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!triggerKey) return;
    setVisible(true);
    const t = window.setTimeout(() => setVisible(false), 1150);
    return () => window.clearTimeout(t);
  }, [triggerKey]);

  if (!triggerKey || !visible) return null;

  return (
    <div
      key={triggerKey}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[150] flex items-center justify-center overflow-hidden"
    >
      {/* حلقة وهج متوسّعة */}
      <div className="absolute w-36 h-36 rounded-full border-4 border-emerald-400/70 animate-glow-ring-expand" />

      {/* شظايا احتفالية متطايرة */}
      <div className="relative flex items-center justify-center">
        {PARTICLES.map((p, idx) => (
          <span
            key={idx}
            className={`absolute rounded-sm ${p.size} animate-confetti-radial`}
            style={
              {
                backgroundColor: p.color,
                "--tx": `${p.dx}px`,
                "--ty": `${p.dy}px`,
                "--rot": `${p.rot}deg`,
                animationDelay: `${p.delay}ms`,
              } as React.CSSProperties
            }
          />
        ))}

        {/* شارة التشجيع والنجوم العائمة */}
        <div className="animate-correct-banner-pop flex flex-col items-center gap-1.5 rounded-3xl bg-card/95 backdrop-blur-md border-2 border-emerald-500/60 px-6 py-3.5 shadow-2xl shadow-emerald-500/25">
          <div className="flex items-center gap-2 text-emerald-500 font-black text-lg sm:text-xl">
            <CheckCircle2 className="w-6 h-6 text-emerald-500" />
            <span>{message}</span>
            <Sparkles className="w-5 h-5 text-amber-400" />
          </div>
          <div className="flex items-center gap-2 text-xs font-black">
            {coins > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-500 border border-amber-500/35">
                +{coins} <Star className="w-3.5 h-3.5 fill-amber-500" />
              </span>
            )}
            {streak >= 2 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-500/20 text-orange-500 border border-orange-500/35">
                سلسلة {streak}×
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * تيجان ونجوم متساقطة لشاشات الفوز في الألعاب (بدون إيموجي)
 */
export function VictoryConfettiRain() {
  const drops = Array.from({ length: 18 }, (_, i) => ({
    left: `${(i * 5.7 + 3) % 96}%`,
    delay: `${(i % 6) * 0.18}s`,
    dur: `${1.5 + (i % 4) * 0.35}s`,
    dx: `${(i % 2 === 0 ? 1 : -1) * (15 + (i % 3) * 12)}px`,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  }));

  return (
    <div aria-hidden="true" className="pointer-events-none relative w-full h-16 overflow-hidden -mb-12">
      {drops.map((d, idx) => (
        <span
          key={idx}
          className="confetti-piece"
          style={
            {
              left: d.left,
              backgroundColor: d.color,
              "--delay": d.delay,
              "--dur": d.dur,
              "--dx": d.dx,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

export function VictoryTrophyBadge() {
  return (
    <div className="relative mx-auto w-24 h-24 flex items-center justify-center animate-correct-burst">
      <div className="absolute inset-0 rounded-full bg-amber-400/25 blur-xl animate-pulse" />
      <Trophy className="relative w-20 h-20 text-amber-400 drop-shadow-xl animate-bounce" />
      <Sparkles className="absolute -top-1 -left-1 w-6 h-6 text-amber-300 animate-spin" style={{ animationDuration: "5s" }} />
    </div>
  );
}
