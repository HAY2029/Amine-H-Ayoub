import React from "react";
import { cn } from "@/lib/utils";

export interface AvatarFrameProps {
  frame?: string;
  className?: string;
  children: React.ReactNode;
}

// دالة مساعدة لتوليد إحداثيات مضلع النجمة الخماسية
function getStarPoints(cx: number, cy: number, outerR: number, innerR: number, points: number = 5): string {
  const step = Math.PI / points;
  const pts: string[] = [];
  for (let i = 0; i < 2 * points; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = i * step - Math.PI / 2;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return pts.join(" ");
}

// دالة رسم نجمة فردية مشعة مع لمعان في المنتصف
function renderStar(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  fill: string,
  stroke: string = "#92400e",
  strokeW: number = 0.6,
  key?: string | number,
  points: number = 5
) {
  return (
    <g key={key}>
      <polygon
        points={getStarPoints(cx, cy, outerR, innerR, points)}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeW}
        strokeLinejoin="round"
      />
      <circle cx={cx} cy={cy} r={innerR * 0.4} fill="#FFFFFF" opacity={0.8} />
    </g>
  );
}

// دالة لتوزيع حلقة من النجوم حول محيط الدائرة
function renderStarRing(
  count: number,
  radius: number,
  outerR: number,
  innerR: number,
  fill: string,
  stroke: string,
  strokeW: number,
  skipTop: boolean = false,
  startAngle: number = -Math.PI / 2
) {
  const stars = [];
  for (let i = 0; i < count; i++) {
    const angle = startAngle + (i * 2 * Math.PI) / count;
    // تخطي المنطقة العلوية إن كان هناك تاج أو هلال
    if (skipTop && Math.abs(angle - -Math.PI / 2) < 0.45) {
      continue;
    }
    const cx = 60 + radius * Math.cos(angle);
    const cy = 60 + radius * Math.sin(angle);
    stars.push(
      renderStar(cx, cy, outerR, innerR, fill, stroke, strokeW, `star-${i}`)
    );
  }
  return stars;
}

export default function AvatarFrame({ frame, className, children }: AvatarFrameProps) {
  if (!frame || frame === "frame-none") {
    return (
      <div className={cn("relative inline-flex items-center justify-center shrink-0", className)}>
        {children}
      </div>
    );
  }

  const renderFrameSvg = () => {
    switch (frame) {
      // 1. إطار براعم النجوم الأولى (3 نجوم)
      case "frame-starter-stars":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="starterGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FDE047" />
                <stop offset="50%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#D97706" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r="49" fill="none" stroke="url(#starterGold)" strokeWidth="3" opacity="0.9" />
            <circle cx="60" cy="60" r="46.5" fill="none" stroke="#FEF08A" strokeWidth="1" strokeDasharray="3 2" />
            {renderStar(60, 10, 6.5, 3, "#FDE047", "#B45309", 0.8, "top")}
            {renderStar(20, 85, 6, 2.8, "#FDE047", "#B45309", 0.8, "bot-left")}
            {renderStar(100, 85, 6, 2.8, "#FDE047", "#B45309", 0.8, "bot-right")}
          </svg>
        );

      // 2. إطار النجوم البرونزية (4 نجوم)
      case "frame-stars-bronze":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="bronzeGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#E2A76F" />
                <stop offset="50%" stopColor="#CD7F32" />
                <stop offset="100%" stopColor="#8C5A2B" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r="49" fill="none" stroke="url(#bronzeGrad)" strokeWidth="3.5" />
            <circle cx="60" cy="60" r="46" fill="none" stroke="#FDE68A" strokeWidth="1" />
            {renderStarRing(4, 50, 6, 2.8, "#F59E0B", "#78350F", 0.8)}
          </svg>
        );

      // 3. إطار النجوم الفضية (6 نجوم)
      case "frame-stars-silver":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="silverGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="50%" stopColor="#CBD5E1" />
                <stop offset="100%" stopColor="#94A3B8" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r="50" fill="none" stroke="url(#silverGrad)" strokeWidth="3.5" />
            <circle cx="60" cy="60" r="46.5" fill="none" stroke="#FFFFFF" strokeWidth="1.2" strokeDasharray="4 2" />
            {renderStarRing(6, 50.5, 5.8, 2.6, "#FFFFFF", "#64748B", 0.8)}
          </svg>
        );

      // 4. إطار النجوم الذهبية الملكية (8 نجوم)
      case "frame-stars-gold":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="goldGrad2" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FEF08A" />
                <stop offset="35%" stopColor="#F59E0B" />
                <stop offset="70%" stopColor="#D97706" />
                <stop offset="100%" stopColor="#B45309" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r="50" fill="none" stroke="url(#goldGrad2)" strokeWidth="4.2" />
            <circle cx="60" cy="60" r="46.5" fill="none" stroke="#FFFBEB" strokeWidth="1.2" />
            {renderStarRing(8, 51, 6.2, 2.8, "#FDE047", "#92400E", 0.9)}
          </svg>
        );

      // 5. إطار كوكبة النجوم الزمردية (8 نجوم)
      case "frame-stars-emerald":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="emeraldGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#6EE7B7" />
                <stop offset="50%" stopColor="#10B981" />
                <stop offset="100%" stopColor="#047857" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r="50" fill="none" stroke="url(#emeraldGrad)" strokeWidth="4" />
            <circle cx="60" cy="60" r="46.5" fill="none" stroke="#FDE047" strokeWidth="1.5" />
            {renderStarRing(8, 51, 6, 2.7, "#A7F3D0", "#065F46", 0.9)}
          </svg>
        );

      // 6. إطار نجوم الياقوت القرمزي (8 نجوم)
      case "frame-stars-ruby":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="rubyGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FDA4AF" />
                <stop offset="50%" stopColor="#E11D48" />
                <stop offset="100%" stopColor="#9F1239" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r="50" fill="none" stroke="url(#rubyGrad)" strokeWidth="4.2" />
            <circle cx="60" cy="60" r="46.5" fill="none" stroke="#FEF08A" strokeWidth="1.2" strokeDasharray="3 2" />
            {renderStarRing(8, 51, 6, 2.7, "#FECDD3", "#881337", 0.9)}
          </svg>
        );

      // 7. إطار النجوم اللازوردية البحرية (10 نجوم)
      case "frame-stars-sapphire":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="sapphireGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#93C5FD" />
                <stop offset="50%" stopColor="#2563EB" />
                <stop offset="100%" stopColor="#1E3A8A" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r="50.5" fill="none" stroke="url(#sapphireGrad)" strokeWidth="4.2" />
            <circle cx="60" cy="60" r="47" fill="none" stroke="#DBEAFE" strokeWidth="1.2" />
            {renderStarRing(10, 51.5, 5.5, 2.4, "#BFDBFE", "#1E3A8A", 0.8)}
          </svg>
        );

      // 8. إطار شفق النجوم البنفسجي (10 نجوم)
      case "frame-stars-amethyst":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="amethystGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#D8B4FE" />
                <stop offset="50%" stopColor="#9333EA" />
                <stop offset="100%" stopColor="#581C87" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r="50.5" fill="none" stroke="url(#amethystGrad)" strokeWidth="4.2" />
            <circle cx="60" cy="60" r="47" fill="none" stroke="#F3E8FF" strokeWidth="1" strokeDasharray="3 2" />
            {renderStarRing(10, 51.5, 5.5, 2.4, "#F3E8FF", "#581C87", 0.8)}
          </svg>
        );

      // 9. إطار مجرة النجوم الكونية (12 نجمة)
      case "frame-stars-galaxy":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="galaxyGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="35%" stopColor="#818CF8" />
                <stop offset="70%" stopColor="#EC4899" />
                <stop offset="100%" stopColor="#F59E0B" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r="51" fill="none" stroke="url(#galaxyGrad)" strokeWidth="4.5" />
            <circle cx="60" cy="60" r="47.5" fill="none" stroke="#FFFFFF" strokeWidth="1" opacity="0.8" />
            {renderStarRing(12, 52, 5.2, 2.2, "#FFFFFF", "#4C1D95", 0.8)}
          </svg>
        );

      // 10. إطار النجوم الماسية الملكية (12 نجمة)
      case "frame-stars-diamond":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="diamondGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="40%" stopColor="#7DD3FC" />
                <stop offset="80%" stopColor="#0284C7" />
                <stop offset="100%" stopColor="#0369A1" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r="51" fill="none" stroke="url(#diamondGrad)" strokeWidth="4.5" />
            <circle cx="60" cy="60" r="47.5" fill="none" stroke="#E0F2FE" strokeWidth="1.2" strokeDasharray="4 2" />
            {renderStarRing(12, 52, 5.4, 2.3, "#E0F2FE", "#0369A1", 0.8)}
          </svg>
        );

      // 11. إطار هلال النور ونجوم التهجد (10 نجوم + هلال)
      case "frame-stars-crescent":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="crescentGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FEF08A" />
                <stop offset="60%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#B45309" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r="50.5" fill="none" stroke="url(#crescentGold)" strokeWidth="4.2" />
            <circle cx="60" cy="60" r="47" fill="none" stroke="#FEF08A" strokeWidth="1" />
            {/* الهلال الذهبي في القمة */}
            <path
              d="M53 14 C53 4, 66 1, 73 2 C63 8, 62 17, 69 22 C61 22, 53 19, 53 14 Z"
              fill="url(#crescentGold)"
              stroke="#B45309"
              strokeWidth="0.8"
            />
            {renderStarRing(10, 51.5, 5.2, 2.3, "#FEF08A", "#92400E", 0.8, true)}
          </svg>
        );

      // 12. إطار تاج النجوم وحفظة القرآن (تاج + 12 نجمة)
      case "frame-stars-crown":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="crownGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FDE047" />
                <stop offset="50%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#B45309" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r="51" fill="none" stroke="url(#crownGold)" strokeWidth="4.2" />
            <circle cx="60" cy="60" r="47.5" fill="none" stroke="#FFFBEB" strokeWidth="1.2" strokeDasharray="3 2" />
            {/* التاج الذهبي في القمة */}
            <g transform="translate(60, 9) scale(0.95)">
              <path
                d="M-18 6 L-13 -6 L0 1 L13 -6 L18 6 Z"
                fill="url(#crownGold)"
                stroke="#92400E"
                strokeWidth="1"
                strokeLinejoin="round"
              />
              <circle cx="-13" cy="-6" r="1.8" fill="#EF4444" />
              <circle cx="0" cy="1" r="2.2" fill="#3B82F6" />
              <circle cx="13" cy="-6" r="1.8" fill="#10B981" />
            </g>
            {renderStarRing(12, 52, 5, 2.2, "#FEF08A", "#92400E", 0.8, true)}
          </svg>
        );

      // 13. إطار النجوم الأندلسية الثمانية (16 نجمة)
      case "frame-stars-andalus":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="andalusGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FDE047" />
                <stop offset="40%" stopColor="#D97706" />
                <stop offset="80%" stopColor="#059669" />
                <stop offset="100%" stopColor="#047857" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r="51.5" fill="none" stroke="url(#andalusGold)" strokeWidth="4.5" />
            <circle cx="60" cy="60" r="48" fill="none" stroke="#FEF08A" strokeWidth="1" strokeDasharray="2 2" />
            {/* زخرفة النجوم الأندلسية الثمانية المشتركة */}
            {renderStarRing(16, 52.5, 4.8, 2.1, "#FEF08A", "#78350F", 0.7, false, 0)}
          </svg>
        );

      // 14. إطار شمس النجوم المتوهجة (سوبرنوفا - 16 نجمة)
      case "frame-stars-supernova":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="supernovaGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FDE047" />
                <stop offset="40%" stopColor="#F97316" />
                <stop offset="80%" stopColor="#EF4444" />
                <stop offset="100%" stopColor="#B91C1C" />
              </linearGradient>
            </defs>
            {/* أشعة الشمس النجمية */}
            {Array.from({ length: 16 }).map((_, i) => {
              const a = (i * 2 * Math.PI) / 16;
              const x1 = 60 + 48 * Math.cos(a);
              const y1 = 60 + 48 * Math.sin(a);
              const x2 = 60 + 56 * Math.cos(a);
              const y2 = 60 + 56 * Math.sin(a);
              return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#F59E0B" strokeWidth="1.5" opacity="0.6" />;
            })}
            <circle cx="60" cy="60" r="51.5" fill="none" stroke="url(#supernovaGrad)" strokeWidth="4.5" />
            {renderStarRing(16, 52.5, 4.8, 2.1, "#FEF08A", "#991B1B", 0.8)}
          </svg>
        );

      // 15. إطار سلطان النجوم والوقار الأعظم (20 نجمة أسطورية + تاج ملكي)
      case "frame-stars-sultan":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="sultanGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FFFBEB" />
                <stop offset="30%" stopColor="#FDE047" />
                <stop offset="60%" stopColor="#D97706" />
                <stop offset="100%" stopColor="#78350F" />
              </linearGradient>
              <radialGradient id="sultanAura" cx="50%" cy="50%" r="50%">
                <stop offset="80%" stopColor="rgba(245, 158, 11, 0)" />
                <stop offset="100%" stopColor="rgba(245, 158, 11, 0.4)" />
              </radialGradient>
            </defs>
            {/* هالة فخمة خلفية */}
            <circle cx="60" cy="60" r="56" fill="url(#sultanAura)" />
            {/* حزام مزدوج مذهب */}
            <circle cx="60" cy="60" r="52" fill="none" stroke="url(#sultanGold)" strokeWidth="4.8" />
            <circle cx="60" cy="60" r="48" fill="none" stroke="#FEF08A" strokeWidth="1.4" strokeDasharray="3 1.5" />
            {/* تاج السلطان الفاخر */}
            <g transform="translate(60, 8) scale(1.1)">
              <path
                d="M-20 6 L-15 -7 L-7 -1 L0 -9 L7 -1 L15 -7 L20 6 Z"
                fill="url(#sultanGold)"
                stroke="#78350F"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
              <circle cx="-15" cy="-7" r="1.8" fill="#EF4444" />
              <circle cx="0" cy="-9" r="2.2" fill="#38BDF8" />
              <circle cx="15" cy="-7" r="1.8" fill="#10B981" />
              {/* ماسة وسط التاج */}
              <polygon points="0,-1 2.5,2 0,5 -2.5,2" fill="#FFFFFF" />
            </g>
            {/* 20 نجمة أسطورية بالتناوب (ذهبية وماسية) */}
            {Array.from({ length: 20 }).map((_, i) => {
              const a = -Math.PI / 2 + (i * 2 * Math.PI) / 20;
              if (Math.abs(a - -Math.PI / 2) < 0.45) return null;
              const cx = 60 + 53 * Math.cos(a);
              const cy = 60 + 53 * Math.sin(a);
              const isDiamond = i % 2 === 1;
              const fill = isDiamond ? "#E0F2FE" : "#FDE047";
              const stroke = isDiamond ? "#0284C7" : "#92400E";
              return renderStar(cx, cy, 4.8, 2.1, fill, stroke, 0.7, `sultan-star-${i}`);
            })}
          </svg>
        );

      // 16. إطار أجنحة النور والوقار الملائكي (18 نجمة + جناحان مذهبان يمتدان أفقياً)
      case "frame-stars-wings":
        return (
          <svg viewBox="-20 0 160 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="wingGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FFFBEB" />
                <stop offset="40%" stopColor="#FDE047" />
                <stop offset="80%" stopColor="#D97706" />
                <stop offset="100%" stopColor="#92400E" />
              </linearGradient>
              <radialGradient id="wingAura" cx="50%" cy="50%" r="50%">
                <stop offset="60%" stopColor="rgba(253, 224, 71, 0.35)" />
                <stop offset="100%" stopColor="rgba(253, 224, 71, 0)" />
              </radialGradient>
            </defs>
            <circle cx="60" cy="60" r="56" fill="url(#wingAura)" />
            {/* الجناح الأيمن الممتد أفقياً */}
            <g transform="translate(60, 60)">
              {/* الجناح الأيمن */}
              <path
                d="M 45 -5 C 65 -25, 95 -20, 105 -5 C 98 12, 80 25, 52 18 C 75 30, 85 45, 68 55 C 56 45, 48 30, 44 15 Z"
                fill="url(#wingGold)"
                stroke="#B45309"
                strokeWidth="1.2"
                opacity="0.95"
              />
              {/* ريش فرعي مضيء للجناح الأيمن */}
              <path d="M 52 -10 C 70 -30, 90 -35, 98 -22 C 86 -8, 68 2, 50 2 Z" fill="#FFFBEB" opacity="0.8" />
              {/* الجناح الأيسر المتناظر الممتد أفقياً */}
              <path
                d="M -45 -5 C -65 -25, -95 -20, -105 -5 C -98 12, -80 25, -52 18 C -75 30, -85 45, -68 55 C -56 45, -48 30, -44 15 Z"
                fill="url(#wingGold)"
                stroke="#B45309"
                strokeWidth="1.2"
                opacity="0.95"
              />
              {/* ريش فرعي مضيء للجناح الأيسر */}
              <path d="M -52 -10 C -70 -30, -90 -35, -98 -22 C -86 -8, -68 2, -50 2 Z" fill="#FFFBEB" opacity="0.8" />
            </g>
            {/* الحلقة الملكية المحيطة */}
            <circle cx="60" cy="60" r="51.5" fill="none" stroke="url(#wingGold)" strokeWidth="4.5" />
            <circle cx="60" cy="60" r="47.5" fill="none" stroke="#FFFFFF" strokeWidth="1.2" strokeDasharray="3 2" />
            {/* تاج النور في القمة */}
            {renderStar(60, 6, 7.5, 3.4, "#FEF08A", "#92400E", 0.9, "wing-top-star")}
            {/* 18 نجمة محيطية */}
            {renderStarRing(18, 52.5, 4.6, 2, "#FDE047", "#92400E", 0.7, true)}
          </svg>
        );

      // 17. إطار محراب القبة النبوية والمآذن (16 نجمة + قبة زمردية ومئذنتان جانبيتان)
      case "frame-stars-mihrab":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="mihrabEmerald" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#A7F3D0" />
                <stop offset="40%" stopColor="#10B981" />
                <stop offset="80%" stopColor="#047857" />
                <stop offset="100%" stopColor="#064E3B" />
              </linearGradient>
              <linearGradient id="mihrabGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FEF08A" />
                <stop offset="60%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#B45309" />
              </linearGradient>
            </defs>
            {/* القوس والمحراب في القمة */}
            <path
              d="M 40 22 C 40 5, 52 -2, 60 -7 C 68 -2, 80 5, 80 22 Z"
              fill="url(#mihrabEmerald)"
              stroke="#064E3B"
              strokeWidth="1.4"
            />
            {/* هلال القبة */}
            <path
              d="M 60 -14 A 4 4 0 1 1 60 -6 A 3.2 3.2 0 1 0 60 -14 Z"
              fill="url(#mihrabGold)"
              stroke="#92400E"
              strokeWidth="0.6"
            />
            {/* المئذنة اليمنى على الجانب */}
            <g transform="translate(108, 38)">
              <rect x="-3" y="0" width="6" height="35" rx="1.5" fill="url(#mihrabGold)" stroke="#78350F" strokeWidth="0.8" />
              <polygon points="0,-8 4,0 -4,0" fill="#047857" stroke="#064E3B" strokeWidth="0.6" />
              <circle cx="0" cy="-10" r="1.5" fill="#FDE047" />
            </g>
            {/* المئذنة اليسرى على الجانب */}
            <g transform="translate(12, 38)">
              <rect x="-3" y="0" width="6" height="35" rx="1.5" fill="url(#mihrabGold)" stroke="#78350F" strokeWidth="0.8" />
              <polygon points="0,-8 4,0 -4,0" fill="#047857" stroke="#064E3B" strokeWidth="0.6" />
              <circle cx="0" cy="-10" r="1.5" fill="#FDE047" />
            </g>
            {/* الحلقة المحيطية الزمردية المذهبة */}
            <circle cx="60" cy="60" r="51.5" fill="none" stroke="url(#mihrabGold)" strokeWidth="4.5" />
            <circle cx="60" cy="60" r="47.5" fill="none" stroke="url(#mihrabEmerald)" strokeWidth="1.8" />
            {/* 16 نجمة زمردية وذهبية بالتناوب */}
            {Array.from({ length: 16 }).map((_, i) => {
              const a = -Math.PI / 2 + (i * 2 * Math.PI) / 16;
              if (Math.abs(a - -Math.PI / 2) < 0.48) return null;
              const cx = 60 + 52.5 * Math.cos(a);
              const cy = 60 + 52.5 * Math.sin(a);
              const isEm = i % 2 === 0;
              return renderStar(cx, cy, 4.8, 2.1, isEm ? "#6EE7B7" : "#FDE047", isEm ? "#065F46" : "#92400E", 0.7, `mihrab-star-${i}`);
            })}
          </svg>
        );

      // 18. إطار شفق الأورورا الكوني المتلألئ (20 كوكباً ونجمة نوردية شفقية)
      case "frame-stars-aurora":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="auroraGlow" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#22D3EE" />
                <stop offset="35%" stopColor="#34D399" />
                <stop offset="70%" stopColor="#A855F7" />
                <stop offset="100%" stopColor="#EC4899" />
              </linearGradient>
              <radialGradient id="auroraNebula" cx="50%" cy="50%" r="50%">
                <stop offset="70%" stopColor="rgba(34, 211, 238, 0)" />
                <stop offset="100%" stopColor="rgba(168, 85, 247, 0.45)" />
              </radialGradient>
            </defs>
            <circle cx="60" cy="60" r="57" fill="url(#auroraNebula)" />
            {/* تموجات شفقية متراكبة */}
            <circle cx="60" cy="60" r="53" fill="none" stroke="url(#auroraGlow)" strokeWidth="4.8" opacity="0.9" />
            <circle cx="60" cy="60" r="49" fill="none" stroke="#FFFFFF" strokeWidth="1.2" strokeDasharray="4 2 1 2" />
            <circle cx="60" cy="60" r="46.5" fill="none" stroke="#67E8F9" strokeWidth="0.8" opacity="0.7" />
            {/* 20 نجمة أورورا ماسية متدرجة الألوان */}
            {Array.from({ length: 20 }).map((_, i) => {
              const a = -Math.PI / 2 + (i * 2 * Math.PI) / 20;
              const cx = 60 + 53 * Math.cos(a);
              const cy = 60 + 53 * Math.sin(a);
              const colors = ["#E0F2FE", "#CFFAFE", "#D1FAE5", "#F3E8FF", "#FCE7F3"];
              const strokes = ["#0284C7", "#0891B2", "#059669", "#7C3AED", "#DB2777"];
              const c = colors[i % colors.length];
              const s = strokes[i % strokes.length];
              return renderStar(cx, cy, 4.6, 2, c, s, 0.7, `aurora-star-${i}`);
            })}
          </svg>
        );

      // 19. إطار مصحف الفتح ونور الآيات المبين (24 نجمة + حامل المصحف والأنوار الصاعدة)
      case "frame-stars-mushaf":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="mushafGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FFFBEB" />
                <stop offset="30%" stopColor="#FDE047" />
                <stop offset="70%" stopColor="#D97706" />
                <stop offset="100%" stopColor="#78350F" />
              </linearGradient>
              <linearGradient id="rehalWood" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#D97706" />
                <stop offset="100%" stopColor="#78350F" />
              </linearGradient>
            </defs>
            {/* أشعة نورانية صاعدة من أسفل المصحف */}
            {Array.from({ length: 9 }).map((_, i) => {
              const ang = -Math.PI / 2 + ((i - 4) * Math.PI) / 14;
              const x1 = 60 + 44 * Math.cos(ang);
              const y1 = 60 + 44 * Math.sin(ang);
              const x2 = 60 + 54 * Math.cos(ang);
              const y2 = 60 + 54 * Math.sin(ang);
              return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#FEF08A" strokeWidth="1.2" opacity="0.6" />;
            })}
            {/* حزام مزدوج فاخر */}
            <circle cx="60" cy="60" r="52" fill="none" stroke="url(#mushafGold)" strokeWidth="4.6" />
            <circle cx="60" cy="60" r="48" fill="none" stroke="#FFFBEB" strokeWidth="1.2" strokeDasharray="3 1.5" />
            {/* رحل ومصحف مفتوح في الأسفل */}
            <g transform="translate(60, 108)">
              {/* أرجل الرحل المتقاطعة */}
              <path d="M -12 8 L 12 -4 M -12 -4 L 12 8" stroke="url(#rehalWood)" strokeWidth="2.4" strokeLinecap="round" />
              {/* صفحات المصحف المفتوح */}
              <path
                d="M -15 -2 C -8 -7, -2 -5, 0 -2 C 2 -5, 8 -7, 15 -2 L 14 4 C 8 0, 2 2, 0 4 C -2 2, -8 0, -14 4 Z"
                fill="#FFFBEB"
                stroke="#B45309"
                strokeWidth="1"
              />
              {/* لمعان ذهبي وسط المصحف */}
              <circle cx="0" cy="0" r="2.2" fill="#F59E0B" />
            </g>
            {/* 24 نجمة ملكية محيطية */}
            {Array.from({ length: 24 }).map((_, i) => {
              const a = -Math.PI / 2 + (i * 2 * Math.PI) / 24;
              // تخطي المنطقة السفلية عند المصحف
              if (Math.abs(a - Math.PI / 2) < 0.38) return null;
              const cx = 60 + 53 * Math.cos(a);
              const cy = 60 + 53 * Math.sin(a);
              return renderStar(cx, cy, 4.4, 1.9, "#FDE047", "#92400E", 0.6, `mushaf-star-${i}`);
            })}
          </svg>
        );

      // 20. إطار شمس الفرقان الأعظم (28 نجمة ملكية + 32 شعاعاً شمسياً وهالة ذهبية قصوى)
      case "frame-stars-fajr":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="fajrGrandGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="25%" stopColor="#FEF08A" />
                <stop offset="55%" stopColor="#F59E0B" />
                <stop offset="85%" stopColor="#D97706" />
                <stop offset="100%" stopColor="#78350F" />
              </linearGradient>
              <radialGradient id="fajrAura" cx="50%" cy="50%" r="50%">
                <stop offset="50%" stopColor="rgba(245, 158, 11, 0)" />
                <stop offset="85%" stopColor="rgba(245, 158, 11, 0.45)" />
                <stop offset="100%" stopColor="rgba(253, 224, 71, 0.7)" />
              </radialGradient>
            </defs>
            <circle cx="60" cy="60" r="59" fill="url(#fajrAura)" />
            {/* 32 شعاعاً شمسياً متبادل الطول */}
            {Array.from({ length: 32 }).map((_, i) => {
              const a = (i * 2 * Math.PI) / 32;
              const isLong = i % 2 === 0;
              const r1 = 51;
              const r2 = isLong ? 59 : 55;
              return (
                <line
                  key={i}
                  x1={60 + r1 * Math.cos(a)}
                  y1={60 + r1 * Math.sin(a)}
                  x2={60 + r2 * Math.cos(a)}
                  y2={60 + r2 * Math.sin(a)}
                  stroke={isLong ? "#FDE047" : "#F59E0B"}
                  strokeWidth={isLong ? "2" : "1.2"}
                  opacity="0.85"
                />
              );
            })}
            {/* حزام ثلاثي ملكي مذهب وماسي */}
            <circle cx="60" cy="60" r="53" fill="none" stroke="url(#fajrGrandGold)" strokeWidth="5" />
            <circle cx="60" cy="60" r="49" fill="none" stroke="#FFFFFF" strokeWidth="1.5" strokeDasharray="3 1.5" />
            <circle cx="60" cy="60" r="46.5" fill="none" stroke="#FDE047" strokeWidth="1" />
            {/* التاج الإمبراطوري في القمة */}
            <g transform="translate(60, 6) scale(1.15)">
              <path
                d="M-22 6 L-16 -8 L-8 -1 L0 -11 L8 -1 L16 -8 L22 6 Z"
                fill="url(#fajrGrandGold)"
                stroke="#78350F"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
              <circle cx="-16" cy="-8" r="2" fill="#E11D48" />
              <circle cx="0" cy="-11" r="2.5" fill="#38BDF8" />
              <circle cx="16" cy="-8" r="2" fill="#10B981" />
              <polygon points="0,-2 3,2 0,6 -3,2" fill="#FFFFFF" />
            </g>
            {/* 28 نجمة ملكية محيطية بالتناوب بين الذهبي والماسي الناصع */}
            {Array.from({ length: 28 }).map((_, i) => {
              const a = -Math.PI / 2 + (i * 2 * Math.PI) / 28;
              if (Math.abs(a - -Math.PI / 2) < 0.42) return null;
              const cx = 60 + 53.5 * Math.cos(a);
              const cy = 60 + 53.5 * Math.sin(a);
              const isDiamond = i % 2 === 1;
              const fill = isDiamond ? "#FFFFFF" : "#FDE047";
              const stroke = isDiamond ? "#0284C7" : "#78350F";
              return renderStar(cx, cy, 4.4, 1.9, fill, stroke, 0.65, `fajr-star-${i}`);
            })}
          </svg>
        );

      // 21. إطار النور المكي الذهبي (أسود + ذهب + 14 نجمة)
      case "frame-stars-kaaba":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="kaabaGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FEF08A" />
                <stop offset="50%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#B45309" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r="51" fill="none" stroke="#18181B" strokeWidth="6" />
            <circle cx="60" cy="60" r="53.5" fill="none" stroke="url(#kaabaGold)" strokeWidth="2" />
            <circle cx="60" cy="60" r="48" fill="none" stroke="url(#kaabaGold)" strokeWidth="1.6" strokeDasharray="4 2" />
            {renderStarRing(14, 51, 5.2, 2.3, "#FDE047", "#78350F", 0.7)}
          </svg>
        );

      // 22. إطار بحر اللؤلؤ والمرجان (فيروز + لؤلؤ + 16 نجمة)
      case "frame-stars-aqua":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="aquaGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#5EEAD4" />
                <stop offset="50%" stopColor="#06B6D4" />
                <stop offset="100%" stopColor="#0E7490" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r="51" fill="none" stroke="url(#aquaGrad)" strokeWidth="4.5" />
            <circle cx="60" cy="60" r="47" fill="none" stroke="#ECFDF5" strokeWidth="1.3" strokeDasharray="3 3" />
            {renderStarRing(16, 51.5, 4.8, 2.1, "#F0FDFA", "#0E7490", 0.7)}
          </svg>
        );

      // 23. إطار الياقوت الأندلسي الملكي (ياقوت + ذهب + 18 نجمة)
      case "frame-stars-andalus-rose":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="rubyGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FB7185" />
                <stop offset="50%" stopColor="#E11D48" />
                <stop offset="100%" stopColor="#9F1239" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r="51.5" fill="none" stroke="url(#rubyGrad)" strokeWidth="4.5" />
            <circle cx="60" cy="60" r="48" fill="none" stroke="#FDE047" strokeWidth="1.5" />
            {renderStarRing(18, 52, 4.7, 2.1, "#FDE047", "#9F1239", 0.7)}
          </svg>
        );

      // 24. إطار لهيب الهمة والعنقاء (هالة نارية ذهبية + 22 نجمة)
      case "frame-stars-phoenix":
        return (
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20">
            <defs>
              <linearGradient id="phoenixGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FEF08A" />
                <stop offset="45%" stopColor="#F97316" />
                <stop offset="100%" stopColor="#DC2626" />
              </linearGradient>
            </defs>
            <circle cx="60" cy="60" r="52" fill="none" stroke="url(#phoenixGrad)" strokeWidth="5" />
            <circle cx="60" cy="60" r="47.5" fill="none" stroke="#FEF08A" strokeWidth="1.4" strokeDasharray="5 2" />
            {renderStarRing(22, 52.5, 4.5, 2.0, "#FEF08A", "#C2410C", 0.65)}
          </svg>
        );

      default:
        return null;
    }
  };

  return (
    <div className={cn("relative inline-flex items-center justify-center shrink-0", className)}>
      {/* العنصر الداخلي (الأفاتار) مع حاشية بنسبة دقيقة لتتسع للإطار والنجوم */}
      <div className="w-full h-full rounded-full overflow-hidden p-[8.5%] flex items-center justify-center">
        {children}
      </div>
      {/* طبقة الإطار والنجوم ممتدة بعرض أكبر أفقياً لتبدو عريضة وفخمة ومريحة حول الوجه */}
      <div className="absolute inset-0 pointer-events-none scale-x-[1.12] scale-y-[1.02] flex items-center justify-center z-20 overflow-visible">
        {renderFrameSvg()}
      </div>
    </div>
  );
}
