import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { User, Plus, Settings, Sparkles, ShieldAlert, ArrowRight } from "lucide-react";
import { getProfiles, getAppMode, setAppMode, setActiveProfile, kidsRouteBlocked, getProgress, getActiveId, setKidsHidden, setPureMode, isPureMode, type KidsProfile } from "../data/kidsProfile";
import { hasKidsPin, setKidsLocked } from "../data/kidsLock";
import PinModal from "./PinModal";
import Avatar from "./Avatar";
import { captureEvent, identifyActiveProfile } from "../utils/posthog";
import { markPicked } from "../utils/onboarding";
import { offerCloudLogin } from "../data/cloudPrompt";

/**
 * شاشة "من يتعلّم الآن؟" على غرار يوتيوب على التلفاز.
 * تُستخدم كطبقة عند فتح التطبيق (gate) أو كصفحة لتبديل الطفل (/profiles).
 */
export default function ProfilePicker({ onPicked }: { onPicked?: () => void }) {
  const navigate = useNavigate();
  const profiles: KidsProfile[] = getProfiles();
  const appMode = getAppMode();
  const activeIdFallback = getActiveId();
  // الرمز هو الحدّ الفاصل بين عالم الطفل وعالم وليّ الأمر:
  // إن وُجد رمز فلا يُفتح وضع وليّ الأمر إلّا به، وإن لم يوجد نوضّح ذلك بدل الصمت.
  const [pinIntent, setPinIntent] = useState<null | "parent" | "manage" | "set">(null);
  const pinSet = hasKidsPin();
  // إذا أخفى المالك ركن الأطفال: هذه الصفحة (لا كطبقة فتح) تُحوَّل للسماع
  useEffect(() => { if (kidsRouteBlocked() && !onPicked) navigate("/audio", { replace: true }); }, [navigate, onPicked]);

  const close = () => { markPicked(); onPicked?.(); };
  const pickChild = (id: string) => {
    setActiveProfile(id);
    setAppMode("kids");
    setKidsHidden(false);
    setPureMode(false); // تعطيل الوضع العادي عند اختيار طفل
    // إن لم يكن هناك رمز يرفض setKidsLocked التفعيل — والتنبيه ظاهر أعلى الشاشة
    setKidsLocked(true);
    identifyActiveProfile();
    captureEvent("profile_selected", { role: "child" });
    close();
    // عند اختيار الطفل: يُعرض تسجيل الدخول مرة واحدة ليُحفظ تقدّمه في حساب
    void offerCloudLogin("child");

    const profile = profiles.find(p => p.id === id);
    const progress = getProgress();
    
    // إذا كان هناك وقت دراسة مطلوب ولم يُنجز بعد، وجّه الطفل للقرآن، وإلا للألعاب
    if (profile && profile.goalMinutes > 0 && !progress.unlocked) {
      navigate("/audio");
    } else {
      navigate("/games");
    }
  };
  const enterParent = () => {
    setAppMode("parent");
    // في وضع التنقل المرن: نعيد تعيين إخفاء الأطفال لكي يظهر ركن الأطفال والألعاب للمالك
    // لا نغير وضع pureMode - نترك كما هو (flexible أو pure حسب اختيار المستخدم السابق)
    if (!isPureMode()) setKidsHidden(false);
    setKidsLocked(false);
    identifyActiveProfile();
    captureEvent("profile_selected", { role: "parent" });
    close();
    // أول دخول لوضع وليّ الأمر: يُعرض تسجيل الدخول مرة واحدة
    void offerCloudLogin("parent");
    navigate("/audio");
  };
  const asParent = () => {
    // عند وجود رمز: لا يُنتقل إلى وضع وليّ الأمر إلّا بعد إدخاله،
    // وإلّا صار الخروج من ركن الأطفال بنقرة واحدة وبلا رمز.
    if (pinSet) { setPinIntent("parent"); return; }
    enterParent();
  };
  const goParent = () => { close(); navigate("/parent"); };
  // إدارة الملفّات (لوحة وليّ الأمر) — بنافذة رمز أنيقة إن وُجد رمز، وإلّا دخول مباشر
  const manage = () => { if (pinSet) setPinIntent("manage"); else goParent(); };
  const goSettings = () => { close(); navigate("/settings"); };

  return (
    <div className="fixed inset-0 z-[95] page-nour text-foreground overflow-y-auto" dir="rtl">
      {/* وهج ذهبي زخرفيّ خلفيّ */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[520px] h-[520px] rounded-full bg-accent/15 blur-3xl animate-breathe" />
        <div className="absolute bottom-[-10rem] right-[-6rem] w-[420px] h-[420px] rounded-full bg-primary/10 blur-3xl" />
      </div>

      <div className="relative mx-auto max-w-3xl px-5 py-12 min-h-full flex flex-col items-center justify-center">
        {/* شارة علوية رقيقة */}
        <div className="animate-fade-up mb-5 inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-4 py-1.5 text-xs font-bold text-accent shadow-soft">
          <Sparkles className="w-3.5 h-3.5" /> نور
        </div>

        <h1 className="animate-fade-up text-3xl sm:text-4xl font-extrabold text-gradient-gold text-center mb-2 tracking-tight">من يتعلّم الآن؟</h1>
        <p className="animate-fade-up text-muted-foreground text-sm sm:text-base text-center mb-8">اختر ملفّك للمتابعة في رحلة النور</p>

        {/* منطق الوضع: الرمز هو ما يفصل عالم الطفل عن عالم وليّ الأمر.
            بدون رمز لا يوجد قفل حقيقي، فنقولها صراحةً ونعطي طريقاً لحظياً لتعيينه
            بدل أن يُدخل «لي نفسي» أو وضع الأطفال بلا أي حماية. */}
        {!pinSet && profiles.length > 0 && (
          <div className="animate-fade-up mb-8 w-full max-w-md rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-center shadow-soft">
            <p className="flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold text-amber-800 dark:text-amber-200">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              لا يوجد رمز وليّ أمر بعد — وضع الأطفال غير مقفل ويمكن الخروج منه بلا رمز.
            </p>
            <button
              onClick={() => setPinIntent("set")}
              className="mt-2.5 rounded-full bg-amber-500 px-4 py-1.5 text-xs font-black text-white shadow-sm hover:bg-amber-600 active:scale-95 transition-all"
            >
              تعيين رمز الآن
            </button>
          </div>
        )}

        <div className="animate-fade-up flex flex-wrap items-start justify-center gap-6 sm:gap-8">
          {/* خيار: لي نفسي (المعلم/الوالد) */}
          <button onClick={asParent} className="group flex flex-col items-center gap-3 w-24 sm:w-28 active:scale-95 transition-transform">
            <span className="w-24 h-24 sm:w-28 sm:h-28 rounded-3xl bg-secondary border border-border flex items-center justify-center ring-2 ring-transparent ring-offset-2 ring-offset-background group-hover:ring-accent shadow-soft transition-all duration-300 group-hover:-translate-y-1 group-hover:shadow-xl"><User className="w-12 h-12 text-accent" /></span>
            <span className="font-bold text-center text-foreground group-hover:text-accent transition-colors">لي نفسي</span>
          </button>

          {/* خيارات: كل الأطفال المسجّلون (وليس الأول فقط) */}
          {profiles.length > 0 ? (
            profiles.map((p, idx) => (
              <button key={p.id} onClick={() => pickChild(p.id)} className="group flex flex-col items-center gap-3 w-24 sm:w-28 active:scale-95 transition-transform">
                <span className="relative w-24 h-24 sm:w-28 sm:h-28 flex items-center justify-center ring-2 ring-transparent ring-offset-2 ring-offset-background group-hover:ring-accent rounded-full transition-all duration-300 group-hover:-translate-y-1 group-hover:shadow-xl">
                  <Avatar name={p.avatar} frame={p.frame} className="w-24 h-24 sm:w-28 sm:h-28 drop-shadow-md" />
                  {p.id === activeIdFallback && (
                    <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 bg-accent text-accent-foreground text-[9px] font-bold px-2 py-0.5 rounded-full shadow">الآن</span>
                  )}
                </span>
                <span className="font-bold text-center w-full text-sm sm:text-base leading-snug break-words text-foreground group-hover:text-accent transition-colors">
                  {p.name || (profiles.length === 1 ? "لي طفلي" : `الطفل ${idx + 1}`)}
                </span>
              </button>
            ))
          ) : (
            <button onClick={() => { manage(); }} className="group flex flex-col items-center gap-3 w-24 sm:w-28 active:scale-95 transition-transform">
              <span className="w-24 h-24 sm:w-28 sm:h-28 rounded-3xl bg-muted border border-dashed border-border flex items-center justify-center ring-2 ring-transparent ring-offset-2 ring-offset-background group-hover:ring-accent/60 shadow-soft transition-all duration-300 group-hover:-translate-y-1"><Plus className="w-12 h-12 text-muted-foreground group-hover:text-accent transition-colors" /></span>
              <span className="font-bold text-center text-muted-foreground group-hover:text-accent transition-colors">لي طفلي</span>
            </button>
          )}
        </div>

        <div className="animate-fade-up mt-12 flex flex-wrap items-center justify-center gap-3">
          {!onPicked && (
            <button onClick={() => navigate("/audio")} className="inline-flex items-center gap-2 rounded-full bg-accent text-accent-foreground px-5 py-2.5 text-sm font-black hover:brightness-105 shadow-soft active:scale-95 transition-all">
              <ArrowRight className="w-4 h-4" /> العودة للتطبيق
            </button>
          )}
          <button onClick={goSettings} className="inline-flex items-center gap-2 rounded-full bg-secondary border border-border px-5 py-2.5 text-sm font-bold text-secondary-foreground hover:brightness-95 shadow-soft active:scale-95 transition-all">
            <Settings className="w-4 h-4 text-accent" /> الإعدادات
          </button>
        </div>
      </div>

      {pinIntent && (
        <PinModal
          mode={pinIntent === "set" ? "set" : "verify"}
          title={pinIntent === "set" ? "اختر رمز وليّ الأمر" : "رمز وليّ الأمر"}
          onSuccess={() => {
            const intent = pinIntent;
            setPinIntent(null);
            if (intent === "set") return;            // يبقى في شاشة الاختيار وقد صار الوضع محمياً
            if (intent === "manage") goParent();
            else enterParent();
          }}
          onCancel={() => setPinIntent(null)}
        />
      )}
    </div>
  );
}
