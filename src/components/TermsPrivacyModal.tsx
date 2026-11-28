import React from "react";
import { ShieldCheck, Lock, Camera, Server, WifiOff, BookOpen, Baby, X, Check } from "lucide-react";
import ModalLayer from "./ui/ModalLayer";

interface TermsPrivacyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAccept?: () => void;
  showAcceptButton?: boolean;
}

const TERMS_SECTIONS = [
  {
    icon: Server,
    colorClass: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
    title: "عدم مشاركة حسابك لأي جهة ثالثة",
    points: [
      "نلتزم بعدم بيع أو تأجير أو مشاركة حسابك أو بياناتك الشخصية مع أي جهة ثالثة أو شبكات إعلانية إطلاقاً.",
      "تُحفظ بيانات التقدّم والإعدادات محلياً على جهازك، ولا تُرسل إلا إلى سيرفر التطبيق الخاص بحساب المستخدم لمزامنة بياناته وحفظها عند الحاجة.",
      "تحليلات الاستخدام الاختيارية تقتصر على إحصاءات عامة مجهولة الهوية لتحسين جودة التطبيق، ويمكنك إيقافها أو تشغيلها في أي وقت من صفحة الإعدادات.",
    ],
  },
  {
    icon: Camera,
    colorClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
    title: "حماية صور الأطفال — لا تُرفع إلى السيرفر",
    points: [
      "عند اختيار أو رفع صورة للطفل داخل ركن الأطفال أو متجر الأبطال، تبقى الصورة محفوظة محلياً على هذا الجهاز فقط.",
      "لا يتم رفع صور الأطفال الشخصية إلى أي سيرفر أو تخزين سحابي خارجي بأي حال، حمايةً لخصوصية الطفل وأمان الأسرة.",
      "الرفع إلى السيرفر يقتصر فقط على صفحات المصحف الشريف وأدوات المعلم التعليمية عند قيام المشرف بتحديث محتوى المصحف.",
    ],
  },
  {
    icon: Baby,
    colorClass: "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30",
    title: "أمان الأطفال والقيود العمرية وولي الأمر",
    points: [
      "الألعاب التعليمية مخصصة للأطفال بعمر 6 سنوات فأكثر، ويُمنع الدخول إلى الألعاب في عمر 5 سنوات فأقل مع عرض لوحة تنبيه لحفظ تركيز الطفل الصغير.",
      "يوفر التطبيق قفل ولي الأمر (PIN) وسؤال الأمان وإمكانية الاسترجاع بكلمة مرور الحساب عند تفعيل وضع الأطفال أو قفل الأهل.",
      "يتحمّل ولي الأمر مسؤولية ضبط أهداف الورد القرآني وسقف وقت اللعب بما يناسب طفله.",
    ],
  },
  {
    icon: WifiOff,
    colorClass: "bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30",
    title: "التخزين المحلي والتشغيل دون إنترنت",
    points: [
      "التلاوات المحمّلة للاستماع دون اتصال وصفحات المصحف والتظليل المحفوظة تُخزَّن على جهازك لتعمل بسلاسة دون الحاجة لاتصال دائم بالإنترنت.",
      "يمكنك إدارة السور المحمّلة أو مسح البيانات المحلية وإعادة ضبط التطبيق في أي وقت من الإعدادات.",
    ],
  },
  {
    icon: BookOpen,
    colorClass: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30",
    title: "شروط الاستخدام العادل وحقوق المحتوى",
    points: [
      "المصحف المرتل برواية ورش عن نافع بصوت الشيخ حاج أيوب أمين والألعاب التربوية مخصصة للتعليم والتلاوة والانتفاع الأسري الشخصي.",
      "يُحظر استغلال التطبيق أو موارده الصوتية والبرمجية لأغراض تجارية غير مصرح بها أو محاولة تعطيل خدماته أو الوصول غير المشروع لقواعد البيانات.",
      "باستخدامك للتطبيق فإنك توافق على هذه البنود وسياسة الخصوصية، ويمكنك مراجعتها دائماً من قائمة الإعدادات أو التواصل مع الدعم الفني لأي استفسار.",
    ],
  },
];

export default function TermsPrivacyModal({
  isOpen,
  onClose,
  onAccept,
  showAcceptButton = false,
}: TermsPrivacyModalProps) {
  if (!isOpen) return null;

  return (
    <ModalLayer>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="terms-privacy-title"
        dir="rtl"
        className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 backdrop-blur-md p-3 sm:p-4 animate-fade-in"
        onClick={onClose}
      >
        <div
          className="relative w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-3xl border border-amber-500/35 bg-card text-card-foreground shadow-2xl overflow-hidden animate-scale-up"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-border/70 bg-gradient-to-l from-amber-500/10 via-emerald-500/10 to-transparent shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <h2 id="terms-privacy-title" className="text-base sm:text-lg font-black text-foreground truncate">
                  بنود الموافقة وسياسة الخصوصية والاستخدام
                </h2>
                <p className="text-[11px] text-muted-foreground font-bold">
                  المصحف المرتل الشريف • حماية الحساب وخصوصية الطفل
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-9 h-9 rounded-xl bg-secondary/80 hover:bg-secondary text-muted-foreground hover:text-foreground flex items-center justify-center shrink-0 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scrollable Terms Content */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 custom-scrollbar">
            <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 flex items-start gap-2.5 text-xs">
              <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <p className="font-bold text-emerald-900 dark:text-emerald-200 leading-relaxed">
                ملخص الالتزام: لا نشارك حسابك مع أي جهة ثالثة إطلاقاً باستثناء سيرفر التطبيق الخاص بمزامنة بيانات المستخدم، وجميع صور الأطفال تبقى على جهازك ولا تُرفع إلى أي سيرفر.
              </p>
            </div>

            {TERMS_SECTIONS.map((sec) => {
              const Icon = sec.icon;
              return (
                <section
                  key={sec.title}
                  className="rounded-2xl border border-border/70 bg-secondary/30 p-3.5 sm:p-4 space-y-2"
                >
                  <div className="flex items-center gap-2.5">
                    <span className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${sec.colorClass}`}>
                      <Icon className="w-4 h-4" />
                    </span>
                    <h3 className="font-black text-xs sm:text-sm text-foreground">{sec.title}</h3>
                  </div>
                  <ul className="space-y-1.5 pr-3 text-xs text-muted-foreground leading-relaxed list-disc">
                    {sec.points.map((pt, idx) => (
                      <li key={idx}>{pt}</li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>

          {/* Footer */}
          <div className="px-5 py-3.5 border-t border-border/70 bg-card/95 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
            {showAcceptButton && onAccept ? (
              <button
                type="button"
                onClick={() => {
                  onAccept();
                  onClose();
                }}
                className="flex-1 sm:flex-initial px-5 py-2.5 rounded-xl bg-gradient-to-l from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-all"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>أوافق على البنود والخصوصية</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-secondary hover:bg-secondary/80 text-secondary-foreground font-bold text-xs sm:text-sm transition-colors"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </ModalLayer>
  );
}
