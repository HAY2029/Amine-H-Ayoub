import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HashRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { setupTauriCloseHandler, closeTauriApp } from "./utils/tauriUtils";
import { isOnboarded, hasSeenAppGuide, hasSeenWidgetPrompt, isAppGuideActive } from "./utils/onboarding";
import { isPhoneOrTablet } from "./utils/notifications";
import WidgetPrompt from "./components/WidgetPrompt";
import { isKidsMode, setKidsLocked, isParentSessionUnlocked, unlockParentSession } from "./data/kidsLock";
import ParentalGateModal from "./components/ParentalGateModal";
import { Toaster as Sonner } from "./components/ui/sonner";
import { Toaster } from "./components/ui/toaster";
import { TooltipProvider } from "./components/ui/tooltip";
import { useEffect, useState, useCallback, lazy, Suspense, startTransition, type ReactNode } from "react";
const SiteLinksOverlay = lazy(() => import("./components/SiteLinksOverlay"));
import { AudioContextProvider, bumpAudioRouteEpoch } from "./contexts/audioContext";
const Index = lazy(() => import("./pages/Index.tsx"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));
const QuranReader = lazy(() => import("./pages/QuranReader.tsx"));
const KidsGames = lazy(() => import("./pages/KidsGames.tsx"));
const KidsShop = lazy(() => import("./pages/KidsShop.tsx"));
import { applyTheme, getTheme } from "./utils/theme";
import { syncKidsProfileFromServer } from "./data/kidsProfile";
const SettingsPage = lazy(() => import("./pages/SettingsPage.tsx"));
const ParentDashboard = lazy(() => import("./pages/ParentDashboard.tsx"));
const CustomAudioManager = lazy(() => import("./pages/CustomAudioManager.tsx"));
const AudioUploadPage = lazy(() => import("./pages/AudioUploadPage.tsx"));
const UploadDeskPage = lazy(() => import("./pages/UploadDeskPage.tsx"));
const WidgetPage = lazy(() => import("./pages/WidgetPage.tsx"));
const WelcomeOverlay = lazy(() => import("./components/WelcomeOverlay.tsx"));

const ErrorPage = lazy(() => import("./pages/ErrorPage.tsx"));
const AdminReleasesPanel = lazy(() => import("./pages/AdminReleasesPanel.tsx"));
const LegendaryDownloadHub = lazy(() => import("./components/LegendaryDownloadHub.tsx"));
// ===== أدوات المعلّم والمصحف (معايرة التظليل / التوقيت / التقسيم / الربط) =====
const TeacherTools = lazy(() => import("./pages/TeacherTools.tsx"));
const QuranStudent = lazy(() => import("./pages/QuranStudent.tsx"));
const QuizPage = lazy(() => import("./pages/QuizPage.tsx"));
const AyahCalibration = lazy(() => import("./pages/AyahCalibration.tsx"));
const TimingsRecorder = lazy(() => import("./pages/TimingsRecorder.tsx"));
const ShadingPage = lazy(() => import("./pages/ShadingPage.tsx"));
const LinkAudioPage = lazy(() => import("./pages/LinkAudioPage.tsx"));
const RecitationMethods = lazy(() => import("./pages/RecitationMethods.tsx"));
const AudioSplitterPage = lazy(() => import("./pages/AudioSplitterPage.tsx"));
const ImageManager = lazy(() => import("./pages/ImageManager.tsx"));
const MushafUploadPage = lazy(() => import("./pages/MushafUploadPage.tsx"));
const SortPagesPage = lazy(() => import("./pages/SortPagesPage.tsx"));
const RecitationPage = lazy(() => import("./pages/RecitationPage.tsx"));
const ShadingSettingsPage = lazy(() => import("./pages/ShadingSettingsPage.tsx"));
const SurahShadingPage = lazy(() => import("./pages/SurahShadingPage.tsx"));
const AudioShadingSyncPage = lazy(() => import("./pages/AudioShadingSyncPage.tsx"));
const ShadingToolsPage = lazy(() => import("./pages/ShadingToolsPage.tsx"));
import { getProfile, getProfiles, isGamesLocked } from "./data/kidsProfile";
import { toast } from "./hooks/use-toast";
//  شاشات ثقيلة لا تظهر إلا عند الحاجة: تُحمَّل في حزمة مستقلة بعد أول رسم
const ProfilePicker = lazy(() => import("./components/ProfilePicker.tsx"));
const CloudLoginPrompt = lazy(() => import("./components/CloudLoginPrompt.tsx"));
const GlobalPlayerWrapper = lazy(() =>
  import("./GlobalPlayerWrapper").then((m) => ({ default: m.GlobalPlayerWrapper }))
);
import { CLOUD_PROMPT_EVENT, type CloudPromptKind } from "./data/cloudPrompt";
import { identifyActiveProfile } from "./utils/posthog.ts";
import { claimDailyRewards, incrementStreak } from "./data/dailyRewards";
import { setupRemoteControlListeners } from "./utils/controllerNavigation";
import NetworkStatusBar from "./components/NetworkStatusBar";
import ChildProfileGate from "./components/ChildProfileGate";
import AppGuide from "./components/AppGuide";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      retry: 1,
    },
  },
});

//  غلاف انتقال موحّد: كل صفحة تدخل بحركة ظهور واحدة مع حماية Suspense ثابتة لكل مسار
// (بلا شاشة تحميل: الصفحة تظهر مباشرة بدل تغطية الشاشة بمؤشّر دوّار)
const PageTransition = ({ children }: { children: ReactNode }) => {
  const location = useLocation();
  return (
    <Suspense fallback={null}>
      <div key={location.pathname} className="page-transition">
        {children}
      </div>
    </Suspense>
  );
};

//  عند الانتقال بين الصفحات: يوقف أي صوت يعمل (المصحف/التلاوات/الألعاب)
// حتى لا يستمرّ التشغيل في الخلفية عند مغادرة الصفحة، ويستثني الصفحات
// التي يُفترض أن يستمرّ فيها الصوت (المصحف والتلاوات) عند التنقل بينهما.
const AUDIO_PERSIST_ROUTES = ["/", "/audio", "/mushaf", "/sync-audio", "/surah-shading", "/timings", "/link-audio"];

const NavigationAudioGuard = () => {
  const location = useLocation();
  useEffect(() => {
    const path = location.pathname;
    // عند مغادرة صفحات التلاوة/المصحف: نرفع رقم الجلسة لإلغاء أي تشغيل قيد التحميل فوراً قبل أن يبدأ لاحقاً
    if (!AUDIO_PERSIST_ROUTES.includes(path)) {
      bumpAudioRouteEpoch();
      const el = (window as unknown as { __globalAudioEl?: HTMLAudioElement }).__globalAudioEl;
      if (el) {
        try {
          el.pause();
          el.removeAttribute("src");
          el.load();
        } catch { /* ignore */ }
      }
      try {
        document.querySelectorAll("audio").forEach((a) => {
          try {
            if (!a.paused) a.pause();
            a.removeAttribute("src");
            a.load();
          } catch { /* ignore */ }
        });
      } catch { /* ignore */ }
    }
    // إيقاف أصوات التشجيع في الألعاب
    try {
      const gv = (window as any).__stopGameVoice;
      if (typeof gv === "function") gv();
    } catch { /* ignore */ }
    // إيقاف النطق المحلي (Web Speech API) حتى لا يستمر الكلام في الخلفية
    try {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    } catch { /* ignore */ }
  }, [location.pathname]);
  return null;
};

// المسار الرئيسي يفتح صفحة الصوت (التلاوات) — المصحف قيد التطوير
// ملاحظة: نعرض الصفحة مباشرة بدل إعادة التوجيه إلى /audio حتى لا يظهر المسار "/" كأنه فارغ،
// مع إبقاء المسار /audio يعمل كما هو عند الدخول عليه من شريط التنقل.
const HomeRoute = () => {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    // إن كان مسار الجذر يحمل معاملات query فقط (بدون hash)، حوّل إلى /audio مع الحفاظ عليها.
    // لا نعيد توجيه الروابط التي تحتوي على hash (مثل #/sync-audio) لأن React Router HashRouter
    // يتعامل معها مباشرة وعرض الصفحة المقصودة.
    if (location.search && !location.hash) {
      startTransition(() => {
        navigate(`/audio${location.search}`, { replace: true });
      });
    }
  }, [location.search, location.hash, navigate]);

  return <Index />;
};

// ── وضع الأطفال: مسارات الطفل الآمنة ═ مسارات الوالدين المحميّة برمز ──
// صفحات الوالدين/المعلّم لم تعد مسموحة تلقائياً في وضع الأطفال (كانت الإعدادات
// ولوحة وليّ الأمر مفتوحتين مباشرة): الوصول إليها يتطلّب رمز وليّ الأمر أولاً،
// حتى لو وصل الطفل إلى الرابط مباشرة أو بإعادة التوجيه من صفحة أخرى.
const KID_SAFE_ROUTES = new Set([
  "/", "/audio", "/mushaf", "/games", "/shop", "/profiles", "/download", "/releases", "/error", "/widget",
]);

const PARENT_ROUTES = new Set([
  "/settings", "/parent", "/manage-audio", "/custom-audio", "/upload", "/upload-desk",
  "/teacher-tools", "/student", "/quiz", "/exam", "/ayah-calibrate", "/calibrate", "/timings",
  "/shading", "/shading-tools", "/tadleel", "/link", "/recitation-methods", "/audio-splitter",
  "/image-manager", "/mushaf-upload", "/sort", "/recitation", "/surah-shading", "/shading-settings",
  "/new-shading", "/shading-box", "/sync-audio", "/audio-shading-sync", "/admin/releases",
]);

const PARENT_ROUTE_TITLES: Record<string, string> = {
  "/settings": "الدخول إلى الإعدادات",
  "/parent": "الدخول إلى لوحة وليّ الأمر",
};

// أقسام لا تُفتح إلا بعد تسجيل حساب طفل واحد على الأقل (حماية/تخصيص تجربة الطفل)
const CHILD_ACCOUNT_ROUTES = new Set(["/settings", "/games", "/shop"]);
const CHILD_ACCOUNT_LABELS: Record<string, string> = {
  "/settings": "إعدادات وليّ الأمر",
  "/games": "ركن الألعاب",
  "/shop": "المتجر",
};

function KidsModeGuard({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  // مُشغّل إعادة الرسم بعد نجاح التحقق (قيمة مُهملة، الغرض تحديث الحالة فقط)
  const [gateTick, setGateTick] = useState(0);

  const path = location.pathname;
  const inKidsMode = isKidsMode();
  // بوابة حساب الطفل: لا ألعاب ولا إعدادات قبل وجود ملف طفل
    // أثناء جولة شرح التطبيق: تُفتح كل الأقسام للعرض فقط بلا بوابات
  const guideMode = isAppGuideActive();
  const needsChildAccount = !guideMode && CHILD_ACCOUNT_ROUTES.has(path) && getProfiles().length === 0;
  // قرار متزامن أثناء الرسم: الصفحة لا تُركَّب قبل التحقق فلا تظهر خلف الرمز إطلاقاً
  const gated = !guideMode && inKidsMode && PARENT_ROUTES.has(path) && !isParentSessionUnlocked();
  const gamesLockedGated = !guideMode && inKidsMode && (path === "/games" || path === "/shop") && isGamesLocked();

  useEffect(() => {
    const checkMode = () => {
      if (!isKidsMode()) return;
      // أثناء جولة شرح التطبيق: لا تُطبَّق بوابات الطرد
      if (isAppGuideActive()) return;
      const p = location.pathname;
      // إذا كانت البوابة ظاهرة (لا يوجد حساب طفل) نتركها تعرض رسالتها بدل الطرد
      if (CHILD_ACCOUNT_ROUTES.has(p) && getProfiles().length === 0) return;
      // غلق كل طريق لخروج الطفل إلى الألعاب أو المتجر قبل إتمام دراسته
      if ((p === "/games" || p === "/shop") && isGamesLocked()) {
        toast({
          title: "الألعاب مقفلة",
          description: "أكمل ورد دراستك وتلاوتك أولاً لتفتح الألعاب يا بطل!",
          variant: "destructive",
        });
        startTransition(() => {
          navigate("/audio", { replace: true });
        });
        return;
      }
      if (KID_SAFE_ROUTES.has(p) || PARENT_ROUTES.has(p)) return;
      startTransition(() => {
        navigate("/audio", { replace: true });
      });
    };
    checkMode();
    window.addEventListener("mushaf:kidsmode", checkMode);
    window.addEventListener("mushaf:appmode", checkMode);
    window.addEventListener("mushaf:reading_progress", checkMode);
    return () => {
      window.removeEventListener("mushaf:kidsmode", checkMode);
      window.removeEventListener("mushaf:appmode", checkMode);
      window.removeEventListener("mushaf:reading_progress", checkMode);
    };
  }, [location.pathname, navigate, gateTick]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isKidsMode()) {
        e.preventDefault();
        e.returnValue = "وضع الأطفال مقفل لحماية طفلك.";
        return e.returnValue;
      }
    };

    const handlePopState = () => {
      if (!isKidsMode()) return;
      if (isAppGuideActive()) return;
      const p = window.location.hash.replace(/^#/, "").split("?")[0] || "/";
      if (CHILD_ACCOUNT_ROUTES.has(p) && getProfiles().length === 0) return;
      if ((p === "/games" || p === "/shop") && isGamesLocked()) {
        toast({
          title: "الألعاب مقفلة",
          description: "أكمل ورد دراستك وتلاوتك أولاً لتفتح الألعاب!",
          variant: "destructive",
        });
        startTransition(() => {
          navigate("/audio", { replace: true });
        });
        return;
      }
      // مسارات الوالدين تُعرض بقفل رمز (وليس تحويلاً)، فلا نطردها هنا
      const allowed = KID_SAFE_ROUTES.has(p) || PARENT_ROUTES.has(p);
      if (!allowed) {
        startTransition(() => {
          navigate("/audio", { replace: true });
        });
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("popstate", handlePopState);
    };
  }, [navigate]);

  // إعادة التقييم فوراً عند إضافة/تغيير حساب طفل
  useEffect(() => {
    // تحديث الحالة بعد انتهاء الرسم الحالي: بعض الأحداث العامة ("mushaf:activeprofile")
    // قد تُطلق من داخل دالة تهيئة أثناء رسم مكوّن آخر، فيرفض React تحديث هذا المكوّن حينها.
    const bump = () => { queueMicrotask(() => setGateTick((n) => n + 1)); };
    window.addEventListener("mushaf:activeprofile", bump);
    window.addEventListener("mushaf:guide_mode", bump);
    window.addEventListener("storage", bump);
    return () => {
      window.removeEventListener("mushaf:activeprofile", bump);
      window.removeEventListener("mushaf:guide_mode", bump);
      window.removeEventListener("storage", bump);
    };
  }, []);

  if (needsChildAccount) {
    return <ChildProfileGate routeLabel={CHILD_ACCOUNT_LABELS[path]} />;
  }

  if (gamesLockedGated) {
    return null;
  }

  if (!gated) return <>{children}</>;

  return (
    <ParentalGateModal
      title={PARENT_ROUTE_TITLES[path] || "منطقة الوالدين — الوصول مقفل"}
      onSuccess={() => {
        unlockParentSession();
        setGateTick((n) => n + 1);
      }}
      onCancel={() => {
        startTransition(() => {
          navigate("/audio", { replace: true });
        });
      }}
    />
  );
}

/** جولة شرح التطبيق: تُعرض من جذر التطبيق حتى تبقى مفتوحة أثناء تنقّلها بين الصفحات. */
function AppGuideHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener("mushaf:open_app_guide", onOpen);
    return () => window.removeEventListener("mushaf:open_app_guide", onOpen);
  }, []);
  return open ? (
    <AppGuide
      onClose={() => {
        setOpen(false);
        if (isPhoneOrTablet() && !hasSeenWidgetPrompt()) {
          window.setTimeout(() => window.dispatchEvent(new Event("mushaf:open_widget_prompt")), 350);
        }
      }}
    />
  ) : null;
}

const TEACHER_TOOLS_ENABLED = import.meta.env.VITE_TEACHER_TOOLS !== "false";

const App = () => {
  const [showSiteLinks, setShowSiteLinks] = useState(false);
  useEffect(() => {
    const onPrompt = () => setShowWidgetPrompt(true);
    window.addEventListener("mushaf:open_widget_prompt", onPrompt);
    return () => window.removeEventListener("mushaf:open_widget_prompt", onPrompt);
  }, []);
  //  نافذة الودجت: نعرض صفحة الودجت مباشرة حتى لو لم يُطبَّق المسار من عنوان النافذة
  const [isWidgetWindow, setIsWidgetWindow] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
    let alive = true;
    void import("@tauri-apps/api/window")
      .then(({ getCurrentWindow }) => {
        if (alive && getCurrentWindow().label === "widget") setIsWidgetWindow(true);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  // الدخول مباشرة إلى التطبيق: بلا شاشات ترحيب أو تعريف أو اختيار ملف.
  const [cloudPrompt, setCloudPrompt] = useState<CloudPromptKind | null>(null);
  // شاشة الترحيب في أول تشغيل (تهيئة) — تُعرض مرّة واحدة ثم تُخفى
  const [showWelcome, setShowWelcome] = useState(() => !isOnboarded());
  // طلب تفعيل الودجت على الهاتف — أول مرة فقط
  const [showWidgetPrompt, setShowWidgetPrompt] = useState(false);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      const kind = (event as CustomEvent<CloudPromptKind>).detail;
      setCloudPrompt(kind === "child" ? "child" : "parent");
    };
    window.addEventListener(CLOUD_PROMPT_EVENT, onPrompt);
    return () => window.removeEventListener(CLOUD_PROMPT_EVENT, onPrompt);
  }, []);
  const [showExitGate, setShowExitGate] = useState(false);

  //  الودجت: عند الضغط على زر داخله ينتقل التطبيق الرئيسي إلى الصفحة المطلوبة
  useEffect(() => {
    const applyWidgetNav = () => {
      try {
        if (window.location.hash.startsWith("#/widget")) return;
        const pending = localStorage.getItem("mushaf:widgetNav");
        if (!pending || !pending.startsWith("/")) return;
        localStorage.removeItem("mushaf:widgetNav");
        window.location.hash = `#${pending}`;
      } catch { /* ignore */ }
    };
    window.addEventListener("focus", applyWidgetNav);
    window.addEventListener("storage", applyWidgetNav);
    return () => {
      window.removeEventListener("focus", applyWidgetNav);
      window.removeEventListener("storage", applyWidgetNav);
    };
  }, []);

  // مسح one-time لبيانات التوقيت (ليس التظليل) بناءً على طلب المستخدم
  useEffect(() => {
    try {
      if (localStorage.getItem("mushaf:timingClear:v1")) return;
      localStorage.removeItem("mushaf:ayahTimings:v1");
      localStorage.removeItem("mushaf:surahLink:v1");
      localStorage.removeItem("mushaf:surahTiming:v1");
      localStorage.setItem("mushaf:timingClear:v1", "1");
      // best-effort: حذف من TiDB store
      fetch("/api/store", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "mushaf:ayahTimings:v1" }) }).catch(() => {});
      fetch("/api/store", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "mushaf:surahLink:v1" }) }).catch(() => {});
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    // Security: Block right-click context menu
    const blockContextMenu = (e: MouseEvent) => e.preventDefault();
    document.addEventListener("contextmenu", blockContextMenu);

    // Security: Block dev tools shortcuts
    const blockDevTools = (e: KeyboardEvent) => {
      // F12
      if (e.key === "F12") e.preventDefault();
      // Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+Shift+C
      if (e.ctrlKey && e.shiftKey && (e.key === "I" || e.key === "J" || e.key === "C" || e.key === "i" || e.key === "j" || e.key === "c")) {
        e.preventDefault();
      }
      // Ctrl+U (View Source)
      if (e.ctrlKey && (e.key === "U" || e.key === "u")) {
        e.preventDefault();
      }
    };
    document.addEventListener("keydown", blockDevTools);

    const unlistenPromise = setupTauriCloseHandler(() => {
      setShowExitGate(true);
    });

    const handleGlobalExitRequest = () => {
      setShowExitGate(true);
    };
    window.addEventListener("mushaf:request_exit", handleGlobalExitRequest);

    return () => {
      document.removeEventListener("contextmenu", blockContextMenu);
      document.removeEventListener("keydown", blockDevTools);
      unlistenPromise.then((unsub) => unsub && unsub());
      window.removeEventListener("mushaf:request_exit", handleGlobalExitRequest);
    };
  }, []);

  useEffect(() => {
    applyTheme(getTheme());
    // مزامنة البيانات في الخلفية دون أن توقف إكمال بقية المهام عند فشل طلب واحد.
    //  الأداء: كل وحدة مزامنة تُستورد عند الحاجة فقط (بعد الإقلاع).
    // قبل ذلك كانت هذه الوحدات — ومعها حزمة Supabase كاملة — تُحمَّل مع الشاشة الأولى
    // رغم أن عملها يبدأ بعد 1.5 ثانية أصلاً، فكانت تُبطئ فتح التطبيق على الهواتف.
    const syncTimer = setTimeout(() => {
      const tasks: Array<() => Promise<unknown>> = [
        () => import("./data/ayahCoordinates").then((m) => m.syncCoordinatesFromServer()),
        () => import("./data/ayahTimings").then((m) => m.syncTimingsFromServer()),
        () => import("./data/customPages").then((m) => m.syncCustomPagesFromServer()),
        () => import("./data/surahRegions").then((m) => m.syncSurahRegionsFromServer()),
        () => import("./data/bookmarks").then((m) => m.syncBookmarksFromServer()),
        () => import("./data/kidsProfile").then((m) => m.syncKidsProfileFromServer()),
        () => import("./data/titles").then((m) => m.syncAdminDataFromServer()),
        () => import("./data/customPages").then((m) => m.syncAllShadingFromServer()),
      ];
      tasks.forEach((run) => {
        run().catch(() => { /* offline or server unavailable */ });
      });
    }, 1500);

    // تسجيل فتح التطبيق: يُستورد عند الحاجة فقط كي لا تجذب حزمة التحليلات
    // (Supabase + PostHog) أي شيء إلى التحميل الأول للواجهة.
    void import("./utils/analytics").then(({ logAppOpen }) => logAppOpen());

    // تعريف صاحب الجلسة في PostHog (طفل أو ولي أمر) — وعند كل تبديل ملف
    identifyActiveProfile();
    window.addEventListener("mushaf:activeprofile", identifyActiveProfile);

    // المكافآت اليومية — تحميل من السيرفر في الخلفية ومطالبتها مرة واحدة يومياً
    setTimeout(() => {
      claimDailyRewards().then((res) => {
        if (res.success && res.reward) {
          incrementStreak();
          toast({
            title: res.reward.message || "مكافأة اليوم وصلت!",
            description: `تم إضافة ${res.totalAdded} نجمة إلى حسابك`,
          });
        }
      }).catch(() => { /* ignore */ });
    }, 2000);

    // ملاحظة: أُزيل الرفع التلقائي لملف الإحداثيات عند الإقلاع.
    // كان يستبدل ملف التظليل على السيرفر بمحتوى المتصفح (وقد يمسح تظليل صفحات كاملة عند أول فتح)،
    // كما كان يُعيد تحميل الصفحة مراراً في وضع التطوير (HMR). الحفظ الآن فقط من زر «حفظ التظليل بالسيرفر».

    // تم إزالة فحص التحديثات التلقائي

    //  ربط لوحة المفاتيح وأذرع التحكم بالتطبيق بالكامل (بدون وضع التلفاز)
    const cleanupRemote = setupRemoteControlListeners();

    // إيقاف حركات الواجهة مؤقتاً فقط عندما يكون التطبيق في الخلفية لتوفير البطارية والمعالج
    const syncVisibilityAttr = () => {
      if (document.visibilityState === "hidden") {
        document.documentElement.dataset.pageHidden = "true";
      } else {
        delete document.documentElement.dataset.pageHidden;
      }
    };
    syncVisibilityAttr();
    document.addEventListener("visibilitychange", syncVisibilityAttr);

    return () => {
      clearTimeout(syncTimer);
      cleanupRemote();
      window.removeEventListener("mushaf:activeprofile", identifyActiveProfile);
      document.removeEventListener("visibilitychange", syncVisibilityAttr);
      delete document.documentElement.dataset.pageHidden;
    };
  }, []);


  // مزامنة تلقائية لنسخة التقدّم في الحساب: رفع بعد أي تغيير وتنزيل عند نسخة أحدث.
  useEffect(() => {
    let stop: (() => void) | undefined;
    let cancelled = false;
    void import("./data/cloudAutoSync").then((m) => {
      if (cancelled) return;
      stop = m.startCloudAutoSync();
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);

  // Ctrl+5 shortcut to toggle site links overlay
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === '5') {
        e.preventDefault();
        setShowSiteLinks(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
      <AudioContextProvider>
      {isWidgetWindow ? (
        <WidgetPage />
      ) : showWelcome ? (
        <Suspense fallback={null}>
          <WelcomeOverlay
            onDone={() => {
              setShowWelcome(false);
              if (!hasSeenAppGuide()) {
                // عرض الشرح العام أولاً، ثم يُطلب تفعيل الودجت عند إغلاقه
                window.setTimeout(() => window.dispatchEvent(new Event("mushaf:open_app_guide")), 700);
              } else if (isPhoneOrTablet() && !hasSeenWidgetPrompt()) {
                window.setTimeout(() => setShowWidgetPrompt(true), 700);
              }
            }}
          />
        </Suspense>
      ) : (
      <>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          {/*  شريط تنبيه الانقطاع المؤقت وعودة الاتصال بالإنترنت */}
          <NetworkStatusBar />
          <HashRouter basename={import.meta.env.BASE_URL} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <NavigationAudioGuard />
            <KidsModeGuard>
              <Suspense fallback={null}>
                <Routes>
                  {/* صفحة الصفحة/الانتقال: كل تغيير مسار يشغّل حركة دخول موحدة */}
                  <Route path="/" element={<PageTransition><HomeRoute /></PageTransition>} />
                  <Route path="/audio" element={<PageTransition><Index /></PageTransition>} />
                  <Route path="/mushaf" element={<PageTransition><QuranReader /></PageTransition>} />
                  <Route path="/games" element={<PageTransition><KidsGames /></PageTransition>} />
                  <Route path="/shop" element={<PageTransition><KidsShop /></PageTransition>} />
                  <Route path="/settings" element={<PageTransition><SettingsPage /></PageTransition>} />
                  <Route path="/parent" element={<PageTransition><ParentDashboard /></PageTransition>} />
                  <Route path="/profiles" element={<PageTransition><ProfilePicker /></PageTransition>} />
                  <Route path="/manage-audio" element={<PageTransition><CustomAudioManager /></PageTransition>} />
                  <Route path="/custom-audio" element={<PageTransition><CustomAudioManager /></PageTransition>} />
                  <Route path="/upload" element={<PageTransition><AudioUploadPage /></PageTransition>} />
                  <Route path="/upload-desk" element={<PageTransition><UploadDeskPage /></PageTransition>} />

                  <Route path="/widget" element={<PageTransition><WidgetPage /></PageTransition>} />
                  <Route path="/download" element={<PageTransition><LegendaryDownloadHub /></PageTransition>} />
                  <Route path="/releases" element={<PageTransition><LegendaryDownloadHub /></PageTransition>} />
                  <Route path="/error" element={<PageTransition><ErrorPage /></PageTransition>} />
                  <Route path="/admin/releases" element={<PageTransition><AdminReleasesPanel /></PageTransition>} />
                  {TEACHER_TOOLS_ENABLED && (<>
                  <Route path="/teacher-tools" element={<PageTransition><TeacherTools /></PageTransition>} />
                  <Route path="/student" element={<PageTransition><QuranStudent /></PageTransition>} />
                  <Route path="/quiz" element={<PageTransition><QuizPage /></PageTransition>} />
                  <Route path="/exam" element={<PageTransition><QuizPage /></PageTransition>} />
                  <Route path="/ayah-calibrate" element={<PageTransition><AyahCalibration /></PageTransition>} />
                  <Route path="/calibrate" element={<PageTransition><LinkAudioPage /></PageTransition>} />
                  <Route path="/timings" element={<PageTransition><TimingsRecorder /></PageTransition>} />
                  <Route path="/shading" element={<PageTransition><ShadingPage /></PageTransition>} />
                  <Route path="/shading-tools" element={<PageTransition><ShadingToolsPage /></PageTransition>} />
                  <Route path="/tadleel" element={<PageTransition><ShadingToolsPage /></PageTransition>} />
                  <Route path="/link" element={<PageTransition><LinkAudioPage /></PageTransition>} />
                  <Route path="/recitation-methods" element={<PageTransition><RecitationMethods /></PageTransition>} />
                  <Route path="/audio-splitter" element={<PageTransition><AudioSplitterPage /></PageTransition>} />
                  <Route path="/image-manager" element={<PageTransition><ImageManager /></PageTransition>} />
                  <Route path="/mushaf-upload" element={<PageTransition><MushafUploadPage /></PageTransition>} />
                  <Route path="/sort" element={<PageTransition><SortPagesPage /></PageTransition>} />
                  <Route path="/recitation" element={<PageTransition><RecitationPage /></PageTransition>} />
                  <Route path="/surah-shading" element={<PageTransition><SurahShadingPage /></PageTransition>} />
                  <Route path="/shading-settings" element={<PageTransition><ShadingSettingsPage /></PageTransition>} />
                  <Route path="/new-shading" element={<PageTransition><SurahShadingPage /></PageTransition>} />
                  <Route path="/shading-box" element={<PageTransition><SurahShadingPage /></PageTransition>} />
                  <Route path="/sync-audio" element={<PageTransition><AudioShadingSyncPage /></PageTransition>} />
                  <Route path="/audio-shading-sync" element={<PageTransition><AudioShadingSyncPage /></PageTransition>} />
                  </>)}
                  {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                  <Route path="*" element={<PageTransition><NotFound /></PageTransition>} />
                </Routes>
              </Suspense>
            </KidsModeGuard>
            <Suspense fallback={null}>
              <SiteLinksOverlay open={showSiteLinks} onClose={() => setShowSiteLinks(false)} />
              {cloudPrompt && <CloudLoginPrompt kind={cloudPrompt} onClose={() => setCloudPrompt(null)} />}
            </Suspense>
            <AppGuideHost />
            {showWidgetPrompt && <WidgetPrompt isOpen={showWidgetPrompt} onClose={() => setShowWidgetPrompt(false)} />}
            {showExitGate && (
              <ParentalGateModal
                title="إغلاق التطبيق (حماية وضع الأطفال)"
                strictMode={false}
                onSuccess={() => {
                  setShowExitGate(false);
                  setKidsLocked(false);
                  closeTauriApp();
                }}
                onCancel={() => {
                  setShowExitGate(false);
                }}
              />
            )}
            <Suspense fallback={null}>
              <GlobalPlayerWrapper />
            </Suspense>
          </HashRouter>
        </TooltipProvider>
      </QueryClientProvider>
      </>
      )}
      </AudioContextProvider>
  );
};

export default App;
