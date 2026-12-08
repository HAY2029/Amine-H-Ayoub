/**
 * شخصية التطبيق (التميمة): جسم أخضر مستدير، عصابة رأس بلون النعناع،
 * عينان كبيرتان وفم صغير، ولهب فوق الرأس — مرسومة SVG فتبقى حادّة على كل المقاسات.
 * الستايل مسطّح (بدون تدرّجات) زي الصورة المرجعية، والأطراف بتتحرك حركة خفيفة.
 */
export default function Mascot({
  size = 180,
  className = "",
  wave = false,
  ariaLabel = "شخصية التطبيق",
}: {
  size?: number;
  className?: string;
  wave?: boolean;
  ariaLabel?: string;
}) {
  return (
    <svg
      viewBox="0 0 200 235"
      width={size}
      height={Math.round((size * 235) / 200)}
      className={className}
      role="img"
      aria-label={ariaLabel}
      style={{ overflow: "visible" }}
    >
      {/* الظل الأرضي */}
      <ellipse cx="100" cy="214" rx="48" ry="7" fill="#3B1D08" opacity="0.15" />

      {/* اللهب فوق الرأس: طبقات برتقالي ثم أصفر ثم كريمي */}
      <g className="mascot-flame">
        <path
          d="M100 2c-14 24-34 36-38 56-4 18 4 30 14 32h48c10-2 18-14 14-32-4-20-24-32-38-56z"
          fill="#F2A03C"
        />
        <path d="M70 90c-12-6-18-18-16-32 8 8 14 16 18 24z" fill="#F2A03C" />
        <path d="M130 90c12-6 18-18 16-32-8 8-14 16-18 24z" fill="#F2A03C" />
        <path
          d="M100 16c-10 20-22 30-24 46-2 14 6 24 16 26h16c10-2 18-12 16-26-2-16-14-26-24-46z"
          fill="#F8C44B"
        />
        <path
          d="M100 32c-8 16-14 24-14 36 0 12 6 18 14 18s14-6 14-18c0-12-6-20-14-36z"
          fill="#FDF2D6"
        />
      </g>

      {/* القدمان */}
      <g className="mascot-foot mascot-foot-left">
        <ellipse cx="76" cy="201" rx="16" ry="10" fill="#CDEBC7" />
      </g>
      <g className="mascot-foot mascot-foot-right">
        <ellipse cx="124" cy="201" rx="16" ry="10" fill="#CDEBC7" />
      </g>

      {/* الجسم */}
      <rect x="38" y="86" width="124" height="112" rx="30" fill="#7FA76C" />
      <ellipse cx="64" cy="104" rx="26" ry="16" fill="#FFFFFF" opacity="0.07" />

      {/* العصابة */}
      <rect x="38" y="92" width="124" height="28" rx="11" fill="#CDEBC7" />
      <rect x="38" y="92" width="124" height="9" rx="4.5" fill="#E9F7E3" />

      {/* اليدان */}
      <g transform={wave ? "rotate(-22 44 168)" : undefined}>
        <g className="mascot-arm mascot-arm-left">
          <circle cx="36" cy="168" r="15" fill="#CDEBC7" />
        </g>
      </g>
      <g className="mascot-arm mascot-arm-right">
        <circle cx="164" cy="168" r="15" fill="#CDEBC7" />
      </g>

      {/* العينان */}
      <circle cx="80" cy="150" r="20.5" fill="#EAF8E3" />
      <circle cx="120" cy="150" r="20.5" fill="#EAF8E3" />
      <circle cx="82" cy="146" r="8" fill="#1B241A" />
      <circle cx="118" cy="146" r="8" fill="#1B241A" />
      <circle cx="84.6" cy="142.4" r="2.8" fill="#FFFFFF" opacity="0.9" />
      <circle cx="120.6" cy="142.4" r="2.8" fill="#FFFFFF" opacity="0.9" />

      {/* الفم */}
      <ellipse cx="100" cy="178" rx="6.4" ry="8.2" fill="#1B241A" />
    </svg>
  );
}
