import { useCallback, useEffect, useRef, useState } from "react";
import {
  X,
  WifiOff,
  RefreshCw,
  Volume2,
  Trash2,
  HardDrive,
  Feather,
  Clock,
  Gamepad2,
  BookOpen,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
} from "lucide-react";
import CompanionAvatar from "./CompanionAvatar";
import "./companions.css";
import { playCompanionVoice } from "../../utils/gameAudio";
import { getLiteMode, setLiteMode, subscribeLiteMode } from "../../utils/gameFeel";
import {
  emitCompanionEvent,
  installCompanionDetectors,
  safeGetHashPath,
  subscribeCompanionEvents,
  type CompanionEvent,
  type CompanionId,
  type CompanionState,
} from "../../services/companionBus";
import {
  getPendingCount,
  getSyncStatus,
  resumeSyncAfterReconnect,
  subscribeSyncStatus,
  syncPendingMutations,
  type SyncStatus,
} from "../../services/offlineSyncQueue";
import {
  addToWishlist,
  getLastOpenedSurahNumber,
  getWishlist,
  removeFromWishlist,
  scanOfflineInventory,
  subscribeWishlist,
  type OfflineInventory,
  type WishlistItem,
} from "../../services/offlineInventory";
import {
  clearBrokenCache,
  describeFailure,
  enableLiteModeForOldDevices,
  getStorageEstimate,
  repairAudioPipeline,
  type FailureInfo,
} from "../../services/localRepair";

const NAMES: Record<CompanionId, string> = {
  siraj: "سِراج",
  wiam: "وِئام",
  hakim: "حَكيم",
};

const ROLES: Record<CompanionId, string> = {
  siraj: "حارس التشغيل المحلي",
  wiam: "منسّق المزامنة",
  hakim: "مشخّص الأعطال",
};

interface CardState {
  id: CompanionId;
  state: CompanionState;
  context: "offline" | "shop" | "online" | "failure";
  openedAt: number;
  message?: string;
  failure?: FailureInfo;
}

/**
 * مضيف الشخصيات الثلاث: بطاقة مساعدة هادئة قابلة للإغلاق أو أيقونة صغيرة في الزاوية.
 * لا يظهر أبداً فوق المصحف أثناء التلاوة (يبقى أيقونة صغيرة فقط).
 */
export const COMPANIONS_ENABLED = false;

export default function CompanionHost() {
  if (!COMPANIONS_ENABLED) return null;
  return <CompanionHostInner />;
}

function CompanionHostInner() {
  const [online, setOnline] = useState<boolean>(() => (typeof navigator !== "undefined" ? navigator.onLine !== false : true));
  const [card, setCard] = useState<CardState | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() => getSyncStatus());
  const [inventory, setInventory] = useState<OfflineInventory | null>(null);
  const [wishlist, setWishlist] = useState<WishlistItem[]>(() => getWishlist());
  const [repairBusy, setRepairBusy] = useState<string>("");
  const [repairNote, setRepairNote] = useState<string>("");
  const [storageNote, setStorageNote] = useState<string>("");
  const [showTech, setShowTech] = useState<boolean>(false);
  const [liteMode, setLiteState] = useState<boolean>(() => getLiteMode());
  const [reciting, setReciting] = useState<boolean>(false);
  const [hasNotableState, setHasNotableState] = useState<boolean>(() => {
    const off = typeof navigator !== "undefined" ? navigator.onLine === false : false;
    return off || getPendingCount() > 0;
  });

  const lastOpenRef = useRef<Record<string, number>>({});
  const wentOfflineRef = useRef<boolean>(typeof navigator !== "undefined" ? navigator.onLine === false : false);
  const bootRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);

  const openCard = useCallback(
    (next: Omit<CardState, "openedAt">, options: { force?: boolean; sound?: boolean } = {}) => {
      const now = Date.now();
      const key = `${next.id}:${next.context}`;
      const last = lastOpenRef.current[key] || 0;
      if (!options.force && now - last < 45000) return;
      lastOpenRef.current[key] = now;
      setCard({ ...next, openedAt: now });
      setHasNotableState(true);
      setRepairNote("");
      setStorageNote("");
      setShowTech(false);
      if (options.sound !== false) {
        try { playCompanionVoice(next.id); } catch { /* ignore */ }
      }
    },
    [],
  );

  const handleFailureEvent = useCallback(
    (ev: CompanionEvent) => {
      const raw = ev.detail && typeof ev.detail.raw === "string" ? ev.detail.raw : ev.message || "";
      const source = ev.detail && typeof ev.detail.source === "string" ? ev.detail.source : "";
      if (!raw) return;
      if (/failed to fetch|networkerror|load failed|network request failed/i.test(raw)) return;
      const info = describeFailure(raw);
      if (info.kind === "unknown" && source !== "media") return;
      openCard({ id: "hakim", state: "warning", context: "failure", failure: info });
    },
    [openCard],
  );

  // 1) تثبيت كاشفات الأعطال والاشتراكات الدائمة
  useEffect(() => {
    mountedRef.current = true;
    const uninstall = installCompanionDetectors();
    const unsubStatus = subscribeSyncStatus((s) => {
      setSyncStatus(s);
      if (s.pending > 0 || !s.online) setHasNotableState(true);
    });
    const unsubWishlist = subscribeWishlist(setWishlist);
    const unsubLite = subscribeLiteMode(setLiteState);
    return () => {
      mountedRef.current = false;
      uninstall();
      unsubStatus();
      unsubWishlist();
      unsubLite();
    };
  }, []);

  // 2) أحداث الشبكة: سِراج عند الانقطاع، وِئام عند العودة
  useEffect(() => {
    const handleOffline = () => {
      setOnline(false);
      wentOfflineRef.current = true;
      setHasNotableState(true);
      emitCompanionEvent({ type: "offline", id: "siraj" });
      openCard({ id: "siraj", state: "warning", context: "offline" }, { force: true });
    };
    const handleOnline = () => {
      setOnline(true);
      const wasOffline = wentOfflineRef.current;
      wentOfflineRef.current = false;
      if (!wasOffline) return;
      resumeSyncAfterReconnect();
      const pending = getPendingCount();
      openCard(
        {
          id: "wiam",
          state: pending > 0 ? "thinking" : "happy",
          context: "online",
          message:
            pending > 0
              ? `عاد الإنترنت! لديّ ${pending} تعديلاً محفوظاً على الجهاز وسأزامنها بهدوء.`
              : "عاد الإنترنت! كل شيء محفوظ ومتزامن.",
        },
        { force: true },
      );
      void syncPendingMutations({ manual: true }).catch(() => { /* ignore */ });
    };
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [openCard]);

  // 3) أحداث المزامنة والأعطال من الطابور والكاشفات
  useEffect(() => {
    const unsub = subscribeCompanionEvents((ev) => {
      if (ev.type === "failure") {
        handleFailureEvent(ev);
      } else if (ev.type === "sync-success") {
        setCard((prev) => (prev && prev.id === "wiam" ? { ...prev, state: "happy", message: "تمّت مزامنة كل تعديلاتك بنجاح." } : prev));
        if (getPendingCount() === 0) setHasNotableState(false);
      } else if (ev.type === "sync-error") {
        if (getPendingCount() > 0) {
          openCard({
            id: "wiam",
            state: "warning",
            context: "online",
            message: ev.message || "تعذّرت المزامنة الآن. تعديلاتك محفوظة على الجهاز وسأعيد المحاولة تلقائياً.",
          });
        }
      } else if (ev.type === "sync-conflict") {
        openCard({
          id: "wiam",
          state: "helping",
          context: "online",
          message: ev.message || "وجدت تعارضاً بسيطاً وحفظت التقدّم الأعلى دون حذف شيء.",
        });
      }
    });
    return unsub;
  }, [handleFailureEvent, openCard]);

  // 4) مراقبة المسار: دخول المتجر بدون إنترنت يستدعي سِراج
  useEffect(() => {
    const onHash = () => {
      const path = safeGetHashPath();
      const off = typeof navigator !== "undefined" ? navigator.onLine === false : false;
      if (off && path === "/shop") {
        openCard({ id: "siraj", state: "helping", context: "shop" }, { force: true });
      }
    };
    window.addEventListener("hashchange", onHash);
    onHash();
    return () => window.removeEventListener("hashchange", onHash);
  }, [openCard]);

  // 5) مراقبة تشغيل أي صوت: لا بطاقة فوق المصحف أثناء التلاوة
  useEffect(() => {
    const refresh = () => {
      let playing = false;
      try {
        const els = document.querySelectorAll("audio");
        for (let i = 0; i < els.length; i++) {
          const el = els[i];
          if (!el.paused && !el.ended && el.currentTime > 0.05) { playing = true; break; }
        }
      } catch { /* ignore */ }
      setReciting(playing);
    };
    document.addEventListener("play", refresh, true);
    document.addEventListener("pause", refresh, true);
    document.addEventListener("ended", refresh, true);
    const id = window.setInterval(refresh, 3000);
    refresh();
    return () => {
      document.removeEventListener("play", refresh, true);
      document.removeEventListener("pause", refresh, true);
      document.removeEventListener("ended", refresh, true);
      window.clearInterval(id);
    };
  }, []);

  // 6) عند أول تحميل
  useEffect(() => {
    if (bootRef.current) return;
    bootRef.current = true;
    const off = typeof navigator !== "undefined" ? navigator.onLine === false : false;
    if (off) {
      openCard({ id: "siraj", state: "warning", context: "offline" }, { force: true });
    } else if (getPendingCount() > 0) {
      void syncPendingMutations().catch(() => { /* ignore */ });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cardId = card ? card.id : null;
  const cardOpenedAt = card ? card.openedAt : 0;

  // 7) فحص فعلي لما هو محفوظ محلياً عند فتح بطاقة سِراج
  useEffect(() => {
    if (cardId !== "siraj") return;
    let cancelled = false;
    void scanOfflineInventory()
      .then((inv) => { if (!cancelled && mountedRef.current) setInventory(inv); })
      .catch(() => { /* ignore */ });
    return () => { cancelled = true; };
  }, [cardId, cardOpenedAt]);

  const dismiss = useCallback(() => setCard(null), []);

  const goTo = useCallback((hash: string) => {
    try { window.location.hash = hash; } catch { /* ignore */ }
    setCard(null);
  }, []);

  const manualCheck = useCallback(async () => {
    try {
      await fetch("/", { method: "HEAD", cache: "no-store" });
      if ((typeof navigator !== "undefined" && navigator.onLine === false)) {
        window.dispatchEvent(new Event("online"));
      }
    } catch { /* ما زال بلا اتصال */ }
  }, []);

  const addLastSurahToWishlist = useCallback(() => {
    const n = getLastOpenedSurahNumber();
    const id = n ? `surah:${n}` : "shop-pending";
    const label = n ? `سورة رقم ${n} (تنزيل عند عودة الإنترنت)` : "متابعة الشراء عند عودة الإنترنت";
    addToWishlist({ id, label, surahNumber: n || undefined });
    setWishlist(getWishlist());
    emitCompanionEvent({ type: "download-request", id: "siraj", message: label });
  }, []);

  const removeWish = useCallback((id: string) => {
    removeFromWishlist(id);
    setWishlist(getWishlist());
  }, []);

  const syncNow = useCallback(() => {
    openCard(
      { id: "wiam", state: "thinking", context: "online", message: "أزامن تعديلاتك الآن بهدوء..." },
      { force: true, sound: false },
    );
    void syncPendingMutations({ manual: true })
      .then((s) => { if (mountedRef.current && s.pending === 0) setHasNotableState(false); })
      .catch(() => { /* ignore */ });
  }, [openCard]);

  const runRepair = useCallback(
    async (kind: "audio" | "cache" | "storage" | "lite") => {
      if (repairBusy) return;
      setRepairBusy(kind);
      try {
        if (kind === "audio") {
          const note = await repairAudioPipeline();
          if (mountedRef.current) {
            setRepairNote(note);
            setCard((p) => (p && p.id === "hakim" ? { ...p, state: "happy" } : p));
          }
        } else if (kind === "cache") {
          const res = await clearBrokenCache();
          if (mountedRef.current) {
            setRepairNote(res.text);
            setCard((p) => (p && p.id === "hakim" ? { ...p, state: "happy" } : p));
          }
        } else if (kind === "storage") {
          const res = await getStorageEstimate();
          if (mountedRef.current) setStorageNote(res.text);
        } else {
          const note = enableLiteModeForOldDevices();
          if (mountedRef.current) {
            setRepairNote(note);
            setLiteState(true);
          }
        }
      } catch {
        if (mountedRef.current) setRepairNote("تعذّر تنفيذ الإصلاح الآن. بيانات الطفل محفوظة.");
      } finally {
        if (mountedRef.current) setRepairBusy("");
      }
    },
    [repairBusy],
  );

  const toggleLite = useCallback(() => {
    const next = !getLiteMode();
    setLiteMode(next);
    setLiteState(next);
  }, []);

  const pending = syncStatus.pending;
  const path = typeof window !== "undefined" ? safeGetHashPath() : "/";
  const onMushaf = path === "/mushaf";
  const compactOnly = onMushaf || reciting;
  const showCorner = hasNotableState || !!card || pending > 0;

  if (!showCorner) return null;

  const cornerId: CompanionId = card ? card.id : !online ? "siraj" : pending > 0 ? "wiam" : "siraj";
  const cornerState: CompanionState = card ? card.state : "idle";

  const cornerButton = (
    <button
      type="button"
      onClick={() => {
        if (card) {
          setCard(null);
        } else if (!online) {
          openCard({ id: "siraj", state: "warning", context: "offline" }, { force: true });
        } else if (pending > 0) {
          openCard({ id: "wiam", state: "thinking", context: "online" }, { force: true });
        } else {
          openCard({ id: "siraj", state: "idle", context: "offline" }, { force: true });
        }
      }}
      aria-label={card ? "إغلاق بطاقة المساعد" : "مساعد التشغيل المحلي"}
      className="cp-icon-btn fixed bottom-3 right-3 z-[72] flex items-center gap-1.5 rounded-full border border-border bg-card px-2 py-2 text-xs font-black text-foreground"
    >
      <CompanionAvatar id={cornerId} state={cornerState} size={34} />
      {pending > 0 && online && (
        <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-600">{pending}</span>
      )}
    </button>
  );

  if (compactOnly) return cornerButton;

  const cachedSurahs = inventory ? inventory.cachedSurahs : [];
  const cachedSummary =
    inventory == null
      ? "أفحص الآن ما هو محفوظ على جهازك..."
      : cachedSurahs.length > 0
        ? `محفوظ محلياً: ${cachedSurahs.length} سورة (${cachedSurahs.slice(0, 4).join("، ")}${cachedSurahs.length > 4 ? "..." : ""}).`
        : "لم أجد تلاوات محفوظة بعد، لكن كل الألعاب المحلية تعمل أوفلاين.";

  return (
    <>
      {cornerButton}
      {card && (
        <section
          dir="rtl"
          role="status"
          aria-live="polite"
          className="cp-card fixed bottom-16 right-3 left-3 z-[75] rounded-2xl border border-border bg-card p-3 text-card-foreground sm:left-auto sm:w-[340px]"
        >
          <header className="flex items-start gap-2.5">
            <CompanionAvatar id={card.id} state={card.state} size={52} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-black text-foreground">{NAMES[card.id]}</h3>
                <span className="text-[10px] font-bold text-muted-foreground">{ROLES[card.id]}</span>
              </div>

              {card.id === "siraj" && (
                <p className="mt-0.5 text-xs font-semibold leading-relaxed text-foreground">
                  {card.context === "shop"
                    ? "المتجر يحتاج اتصالاً لإتمام الشراء، لكن تقدّمك ومشترياتك المحفوظة آمنة. الألعاب والسور المحفوظة تعمل الآن بدون إنترنت."
                    : !online
                      ? "لا بأس، التطبيق يعمل معك بدون إنترنت. الألعاب المحلية والسور المحفوظة جاهزة الآن."
                      : "الاتصال عاد. يمكنك متابعة التنزيل أو التصفّح."}
                </p>
              )}

              {card.id === "wiam" && (
                <p className="mt-0.5 text-xs font-semibold leading-relaxed text-foreground">
                  {card.message ||
                    (pending > 0
                      ? `لديّ ${pending} تعديلاً محفوظاً على هذا الجهاز وسأزامنها تلقائياً مع السحابة.`
                      : "كل تعديلاتك محفوظة ومتزامنة مع السحابة.")}
                </p>
              )}

              {card.id === "hakim" && card.failure && (
                <div className="mt-0.5">
                  <p className="text-xs font-black text-foreground">{card.failure.title}</p>
                  <p className="mt-0.5 text-xs font-semibold leading-relaxed text-foreground">{card.failure.message}</p>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={dismiss}
              aria-label="إغلاق"
              className="cp-press rounded-lg p-1 text-muted-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          <div className="mt-2.5 space-y-2">
            {card.id === "siraj" && (
              <>
                <p className="rounded-xl bg-secondary/40 p-2 text-[11px] font-bold text-muted-foreground">{cachedSummary}</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => goTo("#/games")}
                    className="cp-press flex items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary/40 px-2 py-2 text-[11px] font-black text-foreground"
                  >
                    <Gamepad2 className="h-3.5 w-3.5" /> الألعاب المتاحة
                  </button>
                  <button
                    type="button"
                    onClick={() => goTo("#/audio")}
                    className="cp-press flex items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary/40 px-2 py-2 text-[11px] font-black text-foreground"
                  >
                    <BookOpen className="h-3.5 w-3.5" /> السور المحفوظة
                  </button>
                </div>
                <button
                  type="button"
                  onClick={addLastSurahToWishlist}
                  className="cp-press flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-2 py-2 text-[11px] font-black text-white"
                >
                  <Clock className="h-3.5 w-3.5" /> إضافة لقائمة التنزيل عند عودة الإنترنت
                </button>
                {!online && (
                  <button
                    type="button"
                    onClick={manualCheck}
                    className="cp-press flex w-full items-center justify-center gap-1.5 rounded-xl border border-border px-2 py-1.5 text-[11px] font-bold text-muted-foreground"
                  >
                    <WifiOff className="h-3.5 w-3.5" /> فحص الاتصال
                  </button>
                )}
              </>
            )}

            {card.id === "wiam" && (
              <>
                <div className="flex items-center justify-between gap-2 rounded-xl bg-secondary/40 px-2.5 py-2 text-[11px] font-bold text-muted-foreground">
                  <span>{online ? (pending > 0 ? `بانتظار المزامنة: ${pending}` : "لا يوجد شيء معلّق") : "بانتظار عودة الإنترنت"}</span>
                  {pending === 0 && <CheckCircle2 className="h-4 w-4 text-emerald-500" />}
                </div>
                <button
                  type="button"
                  onClick={syncNow}
                  disabled={syncStatus.syncing || !online}
                  className="cp-press flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-2 py-2 text-xs font-black text-white disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncStatus.syncing ? "animate-spin" : ""}`} /> مزامنة الآن
                </button>
                {syncStatus.lastError && pending > 0 && (
                  <p className="text-[10px] font-bold text-amber-600">{syncStatus.lastError}</p>
                )}
              </>
            )}

            {card.id === "hakim" && card.failure && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void runRepair("audio")}
                    disabled={!!repairBusy}
                    className="cp-press flex items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary/40 px-2 py-2 text-[11px] font-black text-foreground disabled:opacity-50"
                  >
                    <Volume2 className="h-3.5 w-3.5" /> {repairBusy === "audio" ? "جارٍ الإصلاح..." : "إعادة تهيئة الصوت"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void runRepair("cache")}
                    disabled={!!repairBusy}
                    className="cp-press flex items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary/40 px-2 py-2 text-[11px] font-black text-foreground disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> {repairBusy === "cache" ? "جارٍ الفحص..." : "مسح الكاش التالف فقط"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void runRepair("storage")}
                    disabled={!!repairBusy}
                    className="cp-press flex items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary/40 px-2 py-2 text-[11px] font-black text-foreground disabled:opacity-50"
                  >
                    <HardDrive className="h-3.5 w-3.5" /> فحص مساحة التخزين
                  </button>
                  <button
                    type="button"
                    onClick={() => void runRepair("lite")}
                    disabled={!!repairBusy || liteMode}
                    className="cp-press flex items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary/40 px-2 py-2 text-[11px] font-black text-foreground disabled:opacity-50"
                  >
                    <Feather className="h-3.5 w-3.5" /> {liteMode ? "الوضع الخفيف مفعّل" : "تفعيل الوضع الخفيف"}
                  </button>
                </div>
                {repairNote && (
                  <p className="rounded-xl bg-emerald-500/10 p-2 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">{repairNote}</p>
                )}
                {storageNote && (
                  <p className="rounded-xl bg-secondary/40 p-2 text-[11px] font-bold text-muted-foreground">{storageNote}</p>
                )}
                <button
                  type="button"
                  onClick={() => setShowTech((v) => !v)}
                  className="cp-press flex items-center gap-1 text-[10px] font-bold text-muted-foreground"
                >
                  {showTech ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />} تفاصيل تقنية للمطوّر
                </button>
                {showTech && (
                  <pre dir="ltr" className="max-h-24 overflow-auto rounded-lg bg-secondary/50 p-2 text-left text-[10px] text-muted-foreground">
                    {card.failure.technical || "(بدون تفاصيل)"}
                  </pre>
                )}
              </>
            )}

            {wishlist.length > 0 && (card.id === "siraj" || card.id === "wiam") && (
              <div className="rounded-xl border border-border/60 p-2">
                <p className="mb-1 text-[10px] font-black text-muted-foreground">قائمة الانتظار عند عودة الإنترنت</p>
                <ul className="space-y-1">
                  {wishlist.slice(0, 3).map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-2 text-[11px] font-bold text-foreground">
                      <span className="truncate">{item.label}</span>
                      <button type="button" onClick={() => removeWish(item.id)} aria-label="إزالة" className="cp-press text-muted-foreground">
                        <X className="h-3 w-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-muted-foreground">
                {online ? <CheckCircle2 className="h-3 w-3 text-emerald-500" /> : <WifiOff className="h-3 w-3 text-amber-600" />}
                {online ? "متصل" : "بدون إنترنت — يعمل محلياً"}
              </span>
              {card.id !== "hakim" && (
                <button
                  type="button"
                  onClick={toggleLite}
                  className="cp-press inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[10px] font-bold text-muted-foreground"
                >
                  <Feather className="h-3 w-3" /> {liteMode ? "الوضع الخفيف مفعّل" : "وضع خفيف"}
                </button>
              )}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
