import { useEffect, useState } from "react";
import CompanionHost from "./companions/CompanionHost";
import OnboardingFlow, { hasCompletedOnboarding } from "./OnboardingFlow";
import { isAppGuideActive, isOnboarded } from "../utils/onboarding";

/**
 * شريط حالة الشبكة صار جزءاً من الشخصيات الثلاث:
 * - «سِراج» عند انقطاع الإنترنت (مع زر فحص الاتصال والانتقال للمتاح أوفلاين).
 * - «وِئام» عند عودة الإنترنت وبعد المزامنة.
 * - «حَكيم» عند وقوع عطل فعلي.
 * هذا الغلاف يحافظ على نفس نقطة التركيب في App.tsx بدون تغييرها،
 * ويعرض شاشة التعريف المتتابعة OnboardingFlow عند أول تشغيل فقط.
 */
const ONBOARDING_FLOW_ENABLED = false;

export default function NetworkStatusBar() {
  const [showIntro, setShowIntro] = useState(false);

  useEffect(() => {
    if (!ONBOARDING_FLOW_ENABLED) return;
    try {
      if (!isOnboarded() && !hasCompletedOnboarding() && !isAppGuideActive()) {
        setShowIntro(true);
      }
    } catch {
      /* تجاهل */
    }
  }, []);

  return (
    <>
      <CompanionHost />
      {ONBOARDING_FLOW_ENABLED && showIntro && <OnboardingFlow onFinish={() => setShowIntro(false)} />}
    </>
  );
}
