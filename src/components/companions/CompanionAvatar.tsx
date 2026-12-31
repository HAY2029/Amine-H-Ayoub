import { memo } from "react";
import type { CompanionId, CompanionState } from "../../services/companionBus";
import "./companions.css";

export interface CompanionAvatarProps {
  id: CompanionId;
  state?: CompanionState;
  size?: number;
  className?: string;
}

const INK = "#1f2937";

function Eyes({ state }: { state: CompanionState }) {
  if (state === "happy") {
    return (
      <g stroke={INK} strokeWidth="3" strokeLinecap="round" fill="none">
        <path d="M33 42 q5 -6 10 0" />
        <path d="M53 42 q5 -6 10 0" />
      </g>
    );
  }
  if (state === "thinking") {
    return (
      <g fill={INK}>
        <circle cx="39" cy="44" r="4" />
        <circle cx="58" cy="40" r="4" />
        <circle cx="40.6" cy="42.6" r="1.5" fill="#ffffff" />
        <circle cx="59.6" cy="38.6" r="1.5" fill="#ffffff" />
      </g>
    );
  }
  if (state === "warning") {
    return (
      <g>
        <circle cx="38" cy="42" r="5" fill="#ffffff" stroke={INK} strokeWidth="2.5" />
        <circle cx="58" cy="42" r="5" fill="#ffffff" stroke={INK} strokeWidth="2.5" />
        <circle cx="38" cy="42" r="2.2" fill={INK} />
        <circle cx="58" cy="42" r="2.2" fill={INK} />
        <path d="M32 33 q6 -4 12 -1" stroke={INK} strokeWidth="2.5" fill="none" strokeLinecap="round" />
        <path d="M64 33 q-6 -4 -12 -1" stroke={INK} strokeWidth="2.5" fill="none" strokeLinecap="round" />
      </g>
    );
  }
  return (
    <g fill={INK}>
      <circle cx="38" cy="42" r="4.2" />
      <circle cx="58" cy="42" r="4.2" />
      <circle cx="39.4" cy="40.6" r="1.5" fill="#ffffff" />
      <circle cx="59.4" cy="40.6" r="1.5" fill="#ffffff" />
    </g>
  );
}

function Mouth({ state }: { state: CompanionState }) {
  if (state === "warning") return <ellipse cx="48" cy="56" rx="3.4" ry="4" fill={INK} />;
  if (state === "thinking") return <path d="M42 56 h10" stroke={INK} strokeWidth="2.6" strokeLinecap="round" fill="none" />;
  if (state === "helping") return <path d="M39 53 q9 8 18 0" stroke={INK} strokeWidth="2.6" strokeLinecap="round" fill="none" />;
  return <path d="M40 53 q8 6 16 0" stroke={INK} strokeWidth="2.6" strokeLinecap="round" fill="none" />;
}

/** سِراج: فانوس ودود يحرس التشغيل المحلي. */
function SirajBody() {
  return (
    <g>
      <rect x="38" y="9" width="20" height="7" rx="3.5" fill="#f59e0b" />
      <rect x="45" y="16" width="6" height="6" fill="#d97706" />
      <rect x="22" y="22" width="52" height="46" rx="16" fill="#fde68a" stroke="#d97706" strokeWidth="3" />
      <rect x="22" y="22" width="52" height="46" rx="16" fill="url(#cp-siraj-glow)" opacity="0.5" className="cp-soft-glow" />
      <rect x="30" y="68" width="36" height="7" rx="3.5" fill="#d97706" />
      <circle cx="48" cy="86" r="3.5" fill="#f59e0b" className="cp-soft-glow" />
    </g>
  );
}

/** وِئام: كرة سحابية بمسارات مدارية تنسّق المزامنة. */
function WiamBody() {
  return (
    <g>
      <circle cx="48" cy="46" r="27" fill="#bae6fd" stroke="#0284c7" strokeWidth="3" />
      <circle cx="48" cy="46" r="18" fill="#e0f2fe" />
      <g className="cp-orbit">
        <path d="M17 46 a31 12 0 1 0 62 0 a31 12 0 1 0 -62 0" fill="none" stroke="#6366f1" strokeWidth="3" strokeLinecap="round" strokeDasharray="10 8" />
        <circle cx="79" cy="46" r="4" fill="#6366f1" />
      </g>
    </g>
  );
}

/** حَكيم: بومة حكيمة بمنظار تفحص الأعطال. */
function HakimBody() {
  return (
    <g>
      <path d="M29 24 L38 30 L29 36 Z" fill="#0f766e" />
      <path d="M67 24 L58 30 L67 36 Z" fill="#0f766e" />
      <circle cx="48" cy="48" r="27" fill="#a7f3d0" stroke="#047857" strokeWidth="3" />
      <circle cx="38" cy="42" r="9" fill="#ffffff" stroke="#047857" strokeWidth="2" />
      <circle cx="58" cy="42" r="9" fill="#ffffff" stroke="#047857" strokeWidth="2" />
      <path d="M47 42 h2" stroke="#047857" strokeWidth="2" />
      <path d="M48 61 l4 4 l-4 4 l-4 -4 z" fill="#f59e0b" />
      <path d="M30 62 q8 8 18 8 q10 0 18 -8" fill="none" stroke="#047857" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
    </g>
  );
}

function CompanionAvatarInner({ id, state = "idle", size = 64, className = "" }: CompanionAvatarProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      role="img"
      aria-hidden="true"
      className={`cp-avatar cp-${id} cp-state-${state} ${className}`.trim()}
    >
      <defs>
        <radialGradient id="cp-siraj-glow" cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor="#fff7ed" />
          <stop offset="100%" stopColor="#fbbf24" />
        </radialGradient>
      </defs>
      <g className="cp-bob">
        {id === "siraj" ? <SirajBody /> : id === "wiam" ? <WiamBody /> : <HakimBody />}
        <Eyes state={state} />
        <Mouth state={state} />
      </g>
      {state === "happy" && (
        <g className="cp-sparkle" fill="#f59e0b">
          <path d="M80 14 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 z" />
        </g>
      )}
    </svg>
  );
}

const CompanionAvatar = memo(CompanionAvatarInner);
export default CompanionAvatar;
