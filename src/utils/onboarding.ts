/**
 * أعلام خفيفة للتهيئة واختيار الملف — في وحدة مستقلة صغيرة كي لا يضطر التطبيق
 * إلى تحميل شاشتي الترحيب واختيار الطفل (أكثر من ألف سطر) في الحزمة الأولى.
 */

const ONBOARD_KEY = "mushaf:onboarded:v1";
const TERMS_KEY = "mushaf:termsAccepted:v1";
const PICKED_FLAG = "mushaf:pickedSession";
const GUIDE_KEY = "mushaf:appGuideSeen:v1";

export const hasAcceptedTerms = (): boolean => {
  try {
    return localStorage.getItem(TERMS_KEY) === "1";
  } catch {
    return false;
  }
};

export const markTermsAccepted = (): void => {
  try {
    localStorage.setItem(TERMS_KEY, "1");
  } catch {
    /* ignore */
  }
};

export const isOnboarded = (): boolean => {
  try {
    return localStorage.getItem(ONBOARD_KEY) === "1";
  } catch {
    return true;
  }
};

export const markOnboarded = (): void => {
  try {
    localStorage.setItem(ONBOARD_KEY, "1");
  } catch {
    /* ignore */
  }
};

/* ===== دليل التطبيق (شرح شامل يُعرض مرّة واحدة بعد التهيئة الأولى) ===== */
export const hasSeenAppGuide = (): boolean => {
  try {
    return localStorage.getItem(GUIDE_KEY) === "1";
  } catch {
    return true;
  }
};

export const markAppGuideSeen = (): void => {
  try {
    localStorage.setItem(GUIDE_KEY, "1");
  } catch {
    /* ignore */
  }
};

export const resetAppGuide = (): void => {
  try {
    localStorage.removeItem(GUIDE_KEY);
  } catch {
    /* ignore */
  }
};

/* ===== طلب تفعيل الودجت على الهاتف ===== */
const WIDGET_PROMPT_KEY = "mushaf:widgetPromptSeen:v1";

/**
 * الإصدار 1.1.126: لم تعد نافذة «فعّل الودجت على هاتفك» تظهر تلقائياً عند الدخول
 * من الهاتف (كانت تظهر بعد الترحيب أو دليل التطبيق). نعيد true دائماً لإيقاف
 * الظهور التلقائي؛ ويبقى الوصول إلى الودجت من الإعدادات أو من المسار #/widget.
 */
export const hasSeenWidgetPrompt = (): boolean => true;

export const markWidgetPromptSeen = (): void => {
  try {
    localStorage.setItem(WIDGET_PROMPT_KEY, "1");
  } catch {
    /* ignore */
  }
};

/* ===== شاشة التميمة عند أول فتح ===== */
const MASCOT_KEY = "mushaf:mascotIntroSeen:v1";

export const hasSeenMascotIntro = (): boolean => {
  try {
    return localStorage.getItem(MASCOT_KEY) === "1";
  } catch {
    return true;
  }
};

export const markMascotIntroSeen = (): void => {
  try {
    localStorage.setItem(MASCOT_KEY, "1");
  } catch {
    /* ignore */
  }
};

/* ===== جولة شرح التطبيق: تُفتح الأقسام للعرض أثناء الجولة فقط ===== */
let appGuideActive = false;
export const setAppGuideActive = (active: boolean): void => {
  appGuideActive = active;
  try {
    if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:guide_mode"));
  } catch { /* ignore */ }
};
export const isAppGuideActive = (): boolean => appGuideActive;

export const resetMascotIntro = (): void => {
  try {
    localStorage.removeItem(MASCOT_KEY);
  } catch {
    /* ignore */
  }
};

/** يُعلِّم أنّ ملفّاً اختير في هذه الجلسة (حتى لا تتكرّر شاشة الاختيار). */
export const markPicked = (): void => {
  try {
    sessionStorage.setItem(PICKED_FLAG, "1");
  } catch {
    /* ignore */
  }
};

export const isPicked = (): boolean => {
  try {
    return sessionStorage.getItem(PICKED_FLAG) === "1";
  } catch {
    return true;
  }
};
