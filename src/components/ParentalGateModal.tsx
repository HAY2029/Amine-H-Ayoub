import { useState } from "react";
import ModalLayer from "./ui/ModalLayer";
import { Lock, KeyRound, AlertCircle, X, ShieldCheck, HelpCircle, Check, Eye, EyeOff, Mail, Loader2 } from "lucide-react";
import {
  verifyKidsPin,
  hasCustomKidsPin,
  setKidsPin,
  getSecurityQuestion,
  hasSecurityQuestion,
  setSecurityQuestion,
  verifySecurityAnswer,
  DEFAULT_SECURITY_QUESTIONS,
} from "@/data/kidsLock";
import { cloudAvailable, getCloudUser, signInCloud } from "@/data/cloudBackup";

interface Props {
  title?: string;
  /** عند true: لا يمكن إغلاق النافذة بدون كلمة المرور — بدون زر ❌ */
  strictMode?: boolean;
  onSuccess: () => void;
  onCancel: () => void;
}

export default function ParentalGateModal({
  title = "منطقة الوالدين (حماية وضع الأطفال)",
  strictMode = false,
  onSuccess,
  onCancel,
}: Props) {
  const hasCustom = hasCustomKidsPin();
  const [mode, setMode] = useState<"pin" | "recovery" | "account_recovery" | "setup_pin">(
    hasCustom ? "pin" : "setup_pin"
  );
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [setupStep, setSetupStep] = useState<"enter" | "confirm" | "security">("enter");
  const [selectedQuestion, setSelectedQuestion] = useState(DEFAULT_SECURITY_QUESTIONS[0]);
  const [customQuestion, setCustomQuestion] = useState("");
  const [securityAnswer, setSecurityAnswer] = useState("");
  const [recoveryAnswerInput, setRecoveryAnswerInput] = useState("");
  const [cloudEmail, setCloudEmail] = useState<string | null>(null);
  const [loadingCloudUser, setLoadingCloudUser] = useState(false);
  const [accountEmailInput, setAccountEmailInput] = useState("");
  const [accountPassword, setAccountPassword] = useState("");
  const [showAccountPassword, setShowAccountPassword] = useState(false);
  const [verifyingAccount, setVerifyingAccount] = useState(false);
  const [error, setError] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleKeyClick = (val: string) => {
    setError(false);
    setErrorMsg("");

    if (mode === "setup_pin") {
      if (setupStep === "enter") {
        if (val === "back") {
          setPin((p) => p.slice(0, -1));
          return;
        }
        if (pin.length < 4) {
          const next = pin + val;
          setPin(next);
          if (next.length === 4) {
            setTimeout(() => {
              setSetupStep("confirm");
            }, 150);
          }
        }
      } else if (setupStep === "confirm") {
        if (val === "back") {
          setConfirmPin((p) => p.slice(0, -1));
          return;
        }
        if (confirmPin.length < 4) {
          const next = confirmPin + val;
          setConfirmPin(next);
          if (next.length === 4) {
            if (next === pin) {
              setTimeout(() => {
                setSetupStep("security");
              }, 150);
            } else {
              setError(true);
              setErrorMsg("الرمزان غير متطابقين، حاول مجدداً");
              setConfirmPin("");
              setSetupStep("enter");
              setPin("");
            }
          }
        }
      }
      return;
    }

    // Verify mode
    if (val === "back") {
      setPin((p) => p.slice(0, -1));
      return;
    }
    if (pin.length < 4) {
      const next = pin + val;
      setPin(next);
      if (next.length === 4) {
        if (verifyKidsPin(next)) {
          onSuccess();
        } else {
          setError(true);
          setErrorMsg("كلمة المرور غير صحيحة، حاول مرة أخرى");
          setTimeout(() => {
            setPin("");
          }, 350);
        }
      }
    }
  };

  const handleManualSubmit = () => {
    if (verifyKidsPin(pin)) {
      onSuccess();
    } else {
      setError(true);
      setErrorMsg("كلمة المرور غير صحيحة، حاول مرة أخرى");
      setPin("");
    }
  };

  const handleSaveSetup = () => {
    const finalQuestion = customQuestion.trim() || selectedQuestion;
    const finalAnswer = securityAnswer.trim();
    if (!finalAnswer) {
      setError(true);
      setErrorMsg("يرجى إدخال إجابة سرية لسؤال الأمان الاحتياطي");
      return;
    }
    setKidsPin(pin);
    setSecurityQuestion(finalQuestion, finalAnswer);
    onSuccess();
  };

  const handleRecoverySubmit = () => {
    if (!recoveryAnswerInput.trim()) {
      setError(true);
      setErrorMsg("يرجى إدخال الإجابة");
      return;
    }
    if (verifySecurityAnswer(recoveryAnswerInput)) {
      onSuccess();
    } else {
      setError(true);
      setErrorMsg("إجابة سؤال الأمان غير صحيحة، حاول مجدداً أو استعد بالحساب");
    }
  };

  const openAccountRecovery = async () => {
    setError(false);
    setErrorMsg("");
    setAccountPassword("");
    setMode("account_recovery");
    setLoadingCloudUser(true);
    try {
      const user = await getCloudUser();
      setCloudEmail(user?.email ?? null);
      if (user?.email) setAccountEmailInput(user.email);
    } catch {
      setCloudEmail(null);
    } finally {
      setLoadingCloudUser(false);
    }
  };

  const openForgotPasswordFlow = () => {
    setError(false);
    setErrorMsg("");
    setRecoveryAnswerInput("");
    if (hasSecurityQuestion()) {
      setMode("recovery");
    } else {
      void openAccountRecovery();
    }
  };

  const handleAccountRecoverySubmit = async () => {
    const email = (cloudEmail || accountEmailInput).trim();
    if (!email) {
      setError(true);
      setErrorMsg("أدخل البريد الإلكتروني الخاص بحسابك");
      return;
    }
    if (!accountPassword) {
      setError(true);
      setErrorMsg("أدخل كلمة مرور الحساب");
      return;
    }
    setVerifyingAccount(true);
    setError(false);
    setErrorMsg("");
    try {
      const res = await signInCloud(email, accountPassword);
      if (res.ok) {
        onSuccess();
      } else {
        setError(true);
        const msg = "error" in res ? res.error : undefined;
        setErrorMsg(msg || "كلمة مرور الحساب غير صحيحة");
      }
    } catch {
      setError(true);
      setErrorMsg("تعذّر التحقق من الحساب — تأكد من الاتصال بالإنترنت");
    } finally {
      setVerifyingAccount(false);
    }
  };

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"];

  // Portal إلى body حتى لا يُحصر position:fixed داخل أي إطار مُحوَّل (transform)
  return (
    <ModalLayer>
    <div
      className="fixed inset-0 z-[400] flex items-center justify-center overflow-x-hidden bg-black/85 backdrop-blur-md p-3 sm:p-4 animate-in fade-in duration-200"
      dir="rtl"
    >
      <div className="relative w-[min(24rem,calc(100vw-1.5rem))] max-w-full max-h-[92dvh] overflow-y-auto overflow-x-hidden rounded-[28px] bg-card border border-accent/25 shadow-[0_24px_70px_-20px_rgba(0,0,0,0.6)] p-5 sm:p-6 pb-safe text-center space-y-4 animate-in zoom-in-95 duration-200">
        {/* هالة زخرفية علوية خفيفة تعطي الشاشة عمقاً بصرياً */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-10 -top-16 h-32 rounded-full bg-accent/25 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-l from-transparent via-accent/60 to-transparent"
        />
        {/* زر الإغلاق مخفي في الوضع الصارم — لا مخرج بدون كلمة المرور أو سؤال الأمان */}
        {!strictMode && (
          <button
            onClick={onCancel}
            className="absolute top-4 left-4 p-2 rounded-full text-muted-foreground hover:bg-muted transition-colors"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        )}

        <div className="relative mx-auto w-16 h-16 rounded-2xl bg-gradient-to-br from-accent/25 to-accent/5 text-accent flex items-center justify-center ring-1 ring-accent/40 shadow-lg shadow-accent/10">
          {mode === "setup_pin" ? (
            <ShieldCheck className="w-7 h-7" />
          ) : mode === "pin" ? (
            <Lock className="w-7 h-7" />
          ) : mode === "account_recovery" ? (
            <Mail className="w-7 h-7" />
          ) : (
            <HelpCircle className="w-7 h-7" />
          )}
        </div>

        <div>
          <h3 className="font-extrabold text-lg text-foreground">
            {mode === "setup_pin"
              ? setupStep === "security"
                ? "سؤال الأمان الاحتياطي"
                : "إعداد رمز حماية وضع الأطفال"
              : mode === "pin"
              ? title
              : mode === "account_recovery"
              ? "استعادة الدخول بكلمة مرور الحساب"
              : "استعادة الوصول عبر سؤال الأمان"}
          </h3>
          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
            {mode === "setup_pin"
              ? setupStep === "enter"
                ? "اختر رمز مرور مخصصاً من 4 أرقام لحماية وضع الأطفال"
                : setupStep === "confirm"
                ? "أعد إدخال الرمز للتأكيد"
                : "حدد سؤال أمان وإجابة سرية لاسترداد الرمز عند نسيانه"
              : mode === "pin"
              ? strictMode
                ? "أدخل رمز الوالدين للخروج من التطبيق"
                : "أدخل رمز الوالدين للخروج من ركن الأطفال أو الدخول للإعدادات"
              : mode === "account_recovery"
              ? "إذا نسيت الرمز وإجابة السؤال، يمكنك تأكيد هويتك بكلمة مرور حسابك إن وُجد"
              : "أجب عن سؤال الأمان الذي حددته مسبقاً للتحقق من أنك ولي الأمر"}
          </p>
        </div>

        {/* ===== نمط إعداد الرمز وسؤال الأمان لأول مرة ===== */}
        {mode === "setup_pin" && setupStep !== "security" && (
          <div className="space-y-4">
            <div key={`setup-${error ? errorMsg : "ok"}-${setupStep}-${pin}-${confirmPin}`} className={`flex justify-center items-center gap-3 py-2 ${error ? "animate-shake" : ""}`} dir="ltr">
              {[0, 1, 2, 3].map((i) => {
                const currentVal = setupStep === "enter" ? pin : confirmPin;
                return (
                  <div
                    key={i}
                    className={`w-4 h-4 rounded-full transition-all duration-200 ${
                      currentVal.length > i
                        ? "bg-accent scale-110 shadow-md shadow-accent/40"
                        : "bg-muted border border-border"
                    }`}
                  />
                );
              })}
            </div>

            {error && (
              <div className="flex items-center justify-center gap-1.5 text-xs text-destructive font-bold animate-bounce">
                <AlertCircle className="w-4 h-4" />
                <span>{errorMsg || "رمز المرور غير مطابق"}</span>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 pt-1">
              {keys.map((k, i) =>
                k === "" ? (
                  <span key={i} />
                ) : (
                  <button
                    key={i}
                    onClick={() => handleKeyClick(k)}
                    className="h-14 rounded-2xl bg-secondary/80 hover:bg-secondary text-foreground text-xl font-extrabold flex items-center justify-center ring-1 ring-border/50 active:scale-95 active:bg-accent/15 transition-all select-none shadow-sm"
                  >
                    {k === "back" ? "حذف" : k}
                  </button>
                )
              )}
            </div>
          </div>
        )}

        {/* ===== خطوة تحديد سؤال الأمان الاحتياطي في الإعداد ===== */}
        {mode === "setup_pin" && setupStep === "security" && (
          <div className="space-y-3 text-right animate-fade-up">
            <div className="space-y-1">
              <label className="text-xs font-bold text-foreground block">اختر سؤال الأمان:</label>
              <select
                value={selectedQuestion}
                onChange={(e) => setSelectedQuestion(e.target.value)}
                className="w-full text-xs p-2.5 rounded-xl bg-muted border border-border text-foreground focus:border-accent outline-none"
              >
                {DEFAULT_SECURITY_QUESTIONS.map((q, i) => (
                  <option key={i} value={q}>
                    {q}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-foreground block">الإجابة السرية الاحتياطية:</label>
              <input
                type="text"
                value={securityAnswer}
                onChange={(e) => {
                  setSecurityAnswer(e.target.value);
                  setError(false);
                }}
                placeholder="اكتب إجابتك السرية هنا..."
                className="w-full text-sm p-3 rounded-xl bg-muted border border-border text-foreground placeholder-muted-foreground focus:border-accent outline-none"
              />
            </div>

            {error && (
              <div className="flex items-center gap-1.5 text-xs text-destructive font-bold">
                <AlertCircle className="w-4 h-4" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              onClick={handleSaveSetup}
              className="btn-gold w-full p-3 rounded-xl font-bold flex items-center justify-center gap-2 mt-2 shadow-md active:scale-95"
            >
              <Check className="w-5 h-5" /> حفظ وتفعيل الحماية
            </button>
          </div>
        )}

        {/* ===== نمط التحقق برمز الـ PIN ===== */}
        {mode === "pin" && (
          <div className="space-y-4">
            <div key={`mask-${error ? errorMsg : "ok"}-${pin}`} className={`flex justify-center items-center gap-3 py-2 ${error ? "animate-shake" : ""}`} dir="ltr">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className={`w-4 h-4 rounded-full transition-all duration-200 ${
                    pin.length > i
                      ? "bg-accent scale-110 shadow-md shadow-accent/40"
                      : "bg-muted border border-border"
                  }`}
                />
              ))}
            </div>

            {error && (
              <div className="flex items-center justify-center gap-1.5 text-xs text-destructive font-bold animate-bounce">
                <AlertCircle className="w-4 h-4" />
                <span>{errorMsg || "رمز المرور غير صحيح، حاول مرة أخرى"}</span>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 pt-1">
              {keys.map((k, i) =>
                k === "" ? (
                  <span key={i} />
                ) : (
                  <button
                    key={i}
                    onClick={() => handleKeyClick(k)}
                    className="h-14 rounded-2xl bg-secondary/80 hover:bg-secondary text-foreground text-xl font-extrabold flex items-center justify-center ring-1 ring-border/50 active:scale-95 active:bg-accent/15 transition-all select-none shadow-sm"
                  >
                    {k === "back" ? "حذف" : k}
                  </button>
                )
              )}
            </div>

            <div className="pt-2 flex items-center justify-between text-xs text-muted-foreground">
              <button
                type="button"
                onClick={openForgotPasswordFlow}
                className="text-accent hover:underline flex items-center gap-1 font-bold"
              >
                <HelpCircle className="w-4 h-4" />
                <span>نسيت كلمة المرور؟</span>
              </button>

              <button
                onClick={handleManualSubmit}
                disabled={pin.length < 4}
                className="text-accent font-bold disabled:opacity-40"
              >
                تأكيد
              </button>
            </div>
          </div>
        )}

        {/* ===== نمط الاسترداد عبر سؤال الأمان الاحتياطي ===== */}
        {mode === "recovery" && (
          <div className="space-y-4 text-right animate-fade-up">
            <div className="p-3.5 rounded-2xl bg-muted/60 border border-border space-y-1">
              <span className="text-[11px] font-bold text-accent block">سؤال الأمان الاحتياطي:</span>
              <p className="text-sm font-bold text-foreground leading-relaxed">
                {getSecurityQuestion()}
              </p>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-foreground block">أدخل الإجابة السرية:</label>
              <input
                type="text"
                value={recoveryAnswerInput}
                onChange={(e) => {
                  setRecoveryAnswerInput(e.target.value);
                  setError(false);
                }}
                placeholder="اكتب إجابتك هنا..."
                className="w-full text-sm p-3 rounded-xl bg-muted border border-border text-foreground placeholder-muted-foreground focus:border-accent outline-none"
              />
            </div>

            {error && (
              <div className="flex items-center gap-1.5 text-xs text-destructive font-bold animate-bounce">
                <AlertCircle className="w-4 h-4" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => void openAccountRecovery()}
              className="w-full py-2 px-3 rounded-xl bg-accent/10 hover:bg-accent/15 border border-accent/25 text-accent text-xs font-extrabold transition-colors text-center"
            >
              لا أعرف إجابة السؤال — استرجاع بكلمة مرور الحساب
            </button>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setError(false);
                  setErrorMsg("");
                  setPin("");
                  setMode("pin");
                }}
                className="flex-1 py-2.5 rounded-xl bg-secondary text-secondary-foreground text-xs font-bold flex items-center justify-center gap-1"
              >
                <KeyRound className="w-4 h-4" />
                <span>العودة للرمز</span>
              </button>
              <button
                type="button"
                onClick={handleRecoverySubmit}
                className="btn-gold flex-1 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1"
              >
                <Check className="w-4 h-4" />
                <span>تأكيد الإجابة</span>
              </button>
            </div>
          </div>
        )}

        {/* ===== نمط الاسترداد بكلمة مرور الحساب السحابي إن وُجد ===== */}
        {mode === "account_recovery" && (
          <div className="space-y-4 text-right animate-fade-up">
            {loadingCloudUser ? (
              <div className="flex items-center justify-center gap-2 py-6 text-xs font-bold text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin text-accent" />
                <span>جاري التحقق من وجود حساب مرتبط...</span>
              </div>
            ) : !cloudEmail && !cloudAvailable() ? (
              <div className="p-4 rounded-2xl bg-muted/60 border border-border text-center space-y-2">
                <p className="text-xs font-bold text-foreground">
                  لا يوجد حساب مسجّل على هذا الجهاز حالياً
                </p>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  يمكنك استخدام سؤال الأمان الاحتياطي أو رمز ولي الأمر للفتح.
                </p>
              </div>
            ) : (
              <>
                {cloudEmail ? (
                  <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 space-y-1">
                    <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 block">
                      الحساب المسجّل على الجهاز:
                    </span>
                    <p className="text-xs font-extrabold text-foreground" dir="ltr">
                      {cloudEmail}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                      لا يوجد حساب مسجّل دخول حالياً — إن كان لديك حساب، أدخل بريده وكلمة مروره:
                    </div>
                    <label className="text-xs font-bold text-foreground block pt-1">البريد الإلكتروني للحساب:</label>
                    <input
                      type="email"
                      dir="ltr"
                      value={accountEmailInput}
                      onChange={(e) => {
                        setAccountEmailInput(e.target.value);
                        setError(false);
                      }}
                      placeholder="name@example.com"
                      className="w-full text-sm p-3 rounded-xl bg-muted border border-border text-foreground placeholder-muted-foreground focus:border-accent outline-none text-left"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-xs font-bold text-foreground block">كلمة مرور الحساب:</label>
                  <div className="relative">
                    <input
                      type={showAccountPassword ? "text" : "password"}
                      dir="ltr"
                      value={accountPassword}
                      onChange={(e) => {
                        setAccountPassword(e.target.value);
                        setError(false);
                      }}
                      placeholder="••••••••"
                      className="w-full text-sm p-3 pl-10 rounded-xl bg-muted border border-border text-foreground placeholder-muted-foreground focus:border-accent outline-none text-left"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAccountPassword((s) => !s)}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
                      aria-label={showAccountPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                    >
                      {showAccountPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </>
            )}

            {error && (
              <div className="flex items-center gap-1.5 text-xs text-destructive font-bold animate-bounce">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setError(false);
                  setErrorMsg("");
                  setMode(hasSecurityQuestion() ? "recovery" : "pin");
                }}
                className="flex-1 py-2.5 rounded-xl bg-secondary text-secondary-foreground text-xs font-bold flex items-center justify-center gap-1"
              >
                <KeyRound className="w-4 h-4" />
                <span>{hasSecurityQuestion() ? "سؤال الأمان" : "العودة للرمز"}</span>
              </button>
              {(cloudEmail || cloudAvailable()) && !loadingCloudUser && (
                <button
                  type="button"
                  disabled={verifyingAccount}
                  onClick={() => void handleAccountRecoverySubmit()}
                  className="btn-gold flex-1 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50"
                >
                  {verifyingAccount ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  <span>{verifyingAccount ? "جاري التحقق..." : "تأكيد كلمة المرور"}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
    </ModalLayer>
  );
}
