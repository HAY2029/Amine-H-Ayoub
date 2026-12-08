import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, Download, Upload, Link2, CheckCircle2, Loader2,
  SquareDashed, AudioLines, Clock3, ShieldCheck, Copy,
  Github, Eye, EyeOff, CloudUpload, CloudDownload, RotateCcw, AlertCircle,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import {
  applyShadingBackup,
  buildShadingBackup,
  getLocalSnapshot,
  latestShadingKeys,
  loadGithubConfig,
  loadShadingFromGithub,
  saveGithubConfig,
  saveLocalSnapshot,
  saveShadingToGithub,
  shadingStats,
  type GithubBackupConfig,
  type LocalSnapshot,
  type ShadingBackup,
} from "@/data/shadingGithubBackup";

/** نقاط الربط مع الأدوات (كلها روابط داخلية تعمل بعد النشر) */
const TOOLS = [
  {
    to: "/shading",
    icon: SquareDashed,
    title: "تظليل الآيات",
    desc: "ارسم مربّع كل آية على صورة الصفحة وحدّد توقيتها (بداية/نهاية) للمعلم والطفل.",
    color: "text-amber-600 dark:text-amber-300",
    border: "border-amber-500/30",
  },
  {
    to: "/sync-audio",
    icon: AudioLines,
    title: "ربط الصوت بالتظليل",
    desc: "ارفع ملف التلاوة واربطه بالسورة، وحدّد مقاطع المعلم والطفل بدقّة ثانية بثانية.",
    color: "text-sky-600 dark:text-sky-300",
    border: "border-sky-500/30",
  },
  {
    to: "/timings",
    icon: Clock3,
    title: "توقيتات الآيات",
    desc: "ضبط سريع لبدايات آيات السورة كاملة أثناء الاستماع، مع الحفظ الفوري.",
    color: "text-emerald-600 dark:text-emerald-300",
    border: "border-emerald-500/30",
  },
];

const LAST_GITHUB_KEY = "mushaf:githubBackup:lastSavedAt";

const field =
  "w-full rounded-xl border border-border/70 bg-background px-3 py-2 text-xs font-bold text-foreground outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30";

export default function ShadingToolsPage() {
  const [busy, setBusy] = useState<"export" | "import" | null>(null);
  const [stats, setStats] = useState<{ pages: number; boxes: number; surahs: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [config, setConfig] = useState<GithubBackupConfig>(() => loadGithubConfig());
  const [showToken, setShowToken] = useState(false);
  const [githubOpen, setGithubOpen] = useState(false);
  const [githubBusy, setGithubBusy] = useState<"save" | "load" | "local" | null>(null);
  const [githubMsg, setGithubMsg] = useState<{ kind: "ok" | "err"; text: string; url?: string } | null>(null);
  const [lastGithub, setLastGithub] = useState<string | null>(() => {
    try { return localStorage.getItem(LAST_GITHUB_KEY); } catch { return null; }
  });
  const [snapshot, setSnapshot] = useState<LocalSnapshot | null>(() => getLocalSnapshot());

  const refreshStats = () => {
    if (typeof window === "undefined") return;
    setStats(shadingStats());
  };

  useEffect(() => {
    refreshStats();
    const onSync = () => refreshStats();
    window.addEventListener("mushaf:sync_complete", onSync);
    return () => window.removeEventListener("mushaf:sync_complete", onSync);
  }, []);

  /** تنزيل نسخة كاملة إلى جهاز المستخدم كملف JSON */
  const handleExport = () => {
    setBusy("export");
    try {
      const backup: ShadingBackup = buildShadingBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `shading-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setSnapshot(saveLocalSnapshot());
      toast({ title: "تم تنزيل النسخة", description: "حُفظت نسخة كاملة من التظليل وربط الصوت على جهازك" });
    } catch (e) {
      toast({ title: "تعذّر التصدير", description: String(e), variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  /** استيراد نسخة من جهاز المستخدم إلى الذاكرة المحلية + محاولة رفعها للسيرفر */
  const handleImportFile = async (file: File) => {
    setBusy("import");
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      const count = applyShadingBackup(parsed);
      if (count === 0) throw new Error("no data");

      // رفع للسيرفر عندما تكون نقاط الحفظ متاحة (السيرفر المحلي) — بلا فشل قاتل
      const { coordsKey, timingsKey } = latestShadingKeys();
      const boxes = localStorage.getItem(coordsKey);
      const timings = localStorage.getItem(timingsKey);
      await Promise.all([
        boxes
          ? fetch("/api/save-boxes", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: boxes,
            }).catch(() => null)
          : Promise.resolve(null),
        timings
          ? fetch("/api/save-timings", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: timings,
            }).catch(() => null)
          : Promise.resolve(null),
      ]);

      refreshStats();
      toast({ title: "تم الاستيراد", description: `استُعيد ${count} مجموعة بيانات، وأُرسلت للسيرفر عند توفّره` });
    } catch {
      toast({ title: "ملف غير صالح", description: "تأكد أنك اخترت ملف النسخة الاحتياطية JSON", variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const updateConfig = (patch: Partial<GithubBackupConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      saveGithubConfig(next);
      return next;
    });
  };

  /** نسخة محلية آمنة على الجهاز + حفظها في GitHub */
  const handleGithubSave = async () => {
    setGithubBusy("save");
    setGithubMsg(null);
    const local = saveLocalSnapshot();
    setSnapshot(local);
    const result = await saveShadingToGithub(config, local.backup);
    setGithubBusy(null);
    if ("error" in result) {
      saveGithubConfig(config);
      setGithubMsg({ kind: "err", text: result.error });
      return;
    }
    const stamp = new Date().toISOString();
    try { localStorage.setItem(LAST_GITHUB_KEY, stamp); } catch { /* ignore */ }
    setLastGithub(stamp);
    setConfig((prev) => { saveGithubConfig(prev); return prev; });
    setGithubMsg({ kind: "ok", text: "حُفظت النسخة في GitHub وحُفظت نسخة محلية على الجهاز.", url: result.value.commitUrl });
    toast({ title: "تم الحفظ في GitHub", description: "ونسخة محلية على جهازك أيضاً" });
  };

  /** استعادة آخر نسخة من GitHub إلى هذا الجهاز */
  const handleGithubLoad = async () => {
    setGithubBusy("load");
    setGithubMsg(null);
    const result = await loadShadingFromGithub(config);
    if ("error" in result) {
      setGithubBusy(null);
      setGithubMsg({ kind: "err", text: result.error });
      return;
    }
    const count = applyShadingBackup(result.value);
    setGithubBusy(null);
    refreshStats();
    setGithubMsg({ kind: "ok", text: `استُعيدت النسخة من GitHub (${count} مجموعة بيانات) — راجع الأدوات للتأكد.` });
    toast({ title: "تمت الاستعادة من GitHub", description: `${count} مجموعة بيانات` });
  };

  /** استعادة آخر نسخة محلية على الجهاز (تعمل بلا إنترنت) */
  const handleLocalRestore = () => {
    const snap = getLocalSnapshot();
    if (!snap) {
      setGithubMsg({ kind: "err", text: "لا توجد نسخة محلية محفوظة بعد — احفظ واحدة أولاً." });
      return;
    }
    const count = applyShadingBackup(snap.backup);
    refreshStats();
    setGithubMsg({ kind: "ok", text: `استُعيدت النسخة المحلية المحفوظة في ${new Date(snap.savedAt).toLocaleString("ar-EG")} (${count} مجموعة).` });
    toast({ title: "تمت استعادة النسخة المحلية", description: `${count} مجموعة بيانات` });
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast({ title: "تم نسخ الرابط", description: window.location.href });
    } catch {
      toast({ title: "انسخ الرابط يدوياً", description: window.location.href });
    }
  };

  return (
    <div dir="rtl" className="min-h-screen bg-background text-foreground pb-24">
      <div className="max-w-3xl mx-auto px-4 pt-6 space-y-5">
        <div className="flex items-center gap-2">
          <Link
            to="/settings"
            className="w-9 h-9 rounded-xl bg-foreground/5 hover:bg-foreground/10 flex items-center justify-center"
            aria-label="رجوع"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="font-amiri text-2xl font-bold">أدوات التظليل وربط الصوت</h1>
            <p className="text-xs text-muted-foreground">حفظ تلقائي على الجهاز والسيرفر + نسخة احتياطية في GitHub</p>
          </div>
        </div>

        {/* حالة البيانات */}
        <div className="rounded-2xl border border-border/60 bg-card p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-500" />
            <div className="text-sm">
              <div className="font-bold">البيانات المحفوظة الآن</div>
              <div className="text-xs text-muted-foreground">
                {stats
                  ? `${stats.pages} صفحة • ${stats.boxes} مربّع آية • ${stats.surahs} سورة بتوقيتات`
                  : "…جارٍ القراءة"}
              </div>
            </div>
          </div>
          <button
            onClick={copyLink}
            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-foreground/5 hover:bg-foreground/10 flex items-center gap-1 shrink-0"
            title="نسخ رابط هذه الصفحة"
          >
            <Copy className="w-3.5 h-3.5" />
            نسخ الرابط
          </button>
        </div>

        {/* الأدوات */}
        <div className="space-y-3">
          {TOOLS.map((t) => (
            <Link
              key={t.to}
              to={t.to}
              className={`block rounded-2xl border ${t.border} bg-card p-4 hover:bg-accent/5 transition-colors`}
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-foreground/5 flex items-center justify-center shrink-0">
                  <t.icon className={`w-5 h-5 ${t.color}`} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm">{t.title}</div>
                  <div className="text-xs text-muted-foreground leading-relaxed">{t.desc}</div>
                  <div className="mt-1 text-[11px] font-mono text-muted-foreground/70" dir="ltr">
                    {t.to}
                  </div>
                </div>
                <Link2 className="w-4 h-4 text-muted-foreground shrink-0" />
              </div>
            </Link>
          ))}
        </div>

        {/* نسخة على GitHub + نسخة محلية آمنة */}
        <div className="rounded-2xl border border-emerald-600/25 bg-gradient-to-b from-emerald-50/80 to-card dark:from-emerald-500/5 p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-stone-900 text-white">
                <Github className="h-5 w-5" />
              </span>
              <div>
                <div className="font-bold text-sm">نسخة احتياطية في GitHub</div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  يحفظ التظليل وربط الصوت في مستودعك، مع نسخة محلية آمنة على هذا الجهاز.
                </p>
              </div>
            </div>
            <button
              onClick={() => setGithubOpen((v) => !v)}
              className="shrink-0 rounded-xl bg-white/70 dark:bg-stone-800 px-2.5 py-1.5 text-[11px] font-bold text-stone-600 dark:text-stone-300"
            >
              {githubOpen ? "إخفاء الإعدادات" : "الإعدادات"}
            </button>
          </div>

          {lastGithub && (
            <div className="flex items-center gap-1.5 rounded-xl bg-emerald-600/10 px-3 py-2 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              آخر حفظ في GitHub: {new Date(lastGithub).toLocaleString("ar-EG")}
            </div>
          )}

          {githubOpen && (
            <div className="space-y-2.5 rounded-2xl border border-border/60 bg-card p-3">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="block px-0.5 text-[10px] font-bold text-muted-foreground">المستخدم / الجهة</span>
                  <input
                    value={config.owner}
                    onChange={(e) => updateConfig({ owner: e.target.value })}
                    dir="ltr"
                    placeholder="HAY2029"
                    className={field}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block px-0.5 text-[10px] font-bold text-muted-foreground">اسم المستودع</span>
                  <input
                    value={config.repo}
                    onChange={(e) => updateConfig({ repo: e.target.value })}
                    dir="ltr"
                    placeholder="Amine-H-Ayoub"
                    className={field}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block px-0.5 text-[10px] font-bold text-muted-foreground">الفرع</span>
                  <input
                    value={config.branch}
                    onChange={(e) => updateConfig({ branch: e.target.value })}
                    dir="ltr"
                    placeholder="main"
                    className={field}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block px-0.5 text-[10px] font-bold text-muted-foreground">مسار الملف</span>
                  <input
                    value={config.path}
                    onChange={(e) => updateConfig({ path: e.target.value })}
                    dir="ltr"
                    placeholder="backups/shading-backup.json"
                    className={field}
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="block px-0.5 text-[10px] font-bold text-muted-foreground">
                  GitHub Token (Contents: Read and write)
                </span>
                <span className="flex items-center gap-2 rounded-xl border border-border/70 bg-background px-3 py-2 focus-within:border-emerald-500/60">
                  <input
                    type={showToken ? "text" : "password"}
                    value={config.token}
                    onChange={(e) => updateConfig({ token: e.target.value })}
                    dir="ltr"
                    autoComplete="off"
                    placeholder="ghp_… أو github_pat_…"
                    className="w-full bg-transparent text-xs font-bold text-foreground outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    aria-label={showToken ? "إخفاء التوكن" : "إظهار التوكن"}
                    className="shrink-0 text-muted-foreground hover:text-foreground"
                  >
                    {showToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </span>
              </label>

              <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-muted-foreground">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                التوكن يُحفظ على جهازك فقط ويُرسَل إلى api.github.com وحده — لا يُكتب في الكود ولا في المستودع.
                أنشئ توكنًا بصلاحية Contents فقط على مستودع واحد.
              </p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleGithubSave}
              disabled={githubBusy !== null}
              className="flex items-center gap-1.5 rounded-xl bg-gradient-to-l from-emerald-700 to-teal-600 px-3 py-2 text-xs font-black text-white shadow-sm disabled:opacity-60"
            >
              {githubBusy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudUpload className="h-4 w-4" />}
              حفظ في GitHub
            </button>
            <button
              onClick={handleGithubLoad}
              disabled={githubBusy !== null}
              className="flex items-center gap-1.5 rounded-xl bg-foreground/5 px-3 py-2 text-xs font-bold hover:bg-foreground/10 disabled:opacity-60"
            >
              {githubBusy === "load" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudDownload className="h-4 w-4" />}
              استعادة من GitHub
            </button>
            <button
              onClick={handleLocalRestore}
              disabled={githubBusy !== null || !snapshot}
              className="flex items-center gap-1.5 rounded-xl bg-foreground/5 px-3 py-2 text-xs font-bold hover:bg-foreground/10 disabled:opacity-60"
              title={snapshot ? `نسخة محلية محفوظة ${new Date(snapshot.savedAt).toLocaleString("ar-EG")}` : "لا توجد نسخة محلية بعد"}
            >
              <RotateCcw className="h-4 w-4" />
              استعادة النسخة المحلية
            </button>
          </div>

          {snapshot && (
            <p className="text-[10px] font-bold text-muted-foreground">
              نسخة محلية على الجهاز: {new Date(snapshot.savedAt).toLocaleString("ar-EG")}
            </p>
          )}

          {githubMsg && (
            <div
              className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] font-bold leading-relaxed ${
                githubMsg.kind === "ok"
                  ? "border-emerald-600/30 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300"
                  : "border-red-400/40 bg-red-500/10 text-red-700 dark:text-red-300"
              }`}
            >
              {githubMsg.kind === "ok"
                ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                : <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
              <span>
                {githubMsg.text}
                {githubMsg.url && (
                  <>
                    {" "}
                    <a href={githubMsg.url} target="_blank" rel="noreferrer" className="underline">عرض الحفظ</a>
                  </>
                )}
              </span>
            </div>
          )}
        </div>

        {/* نسخ احتياطية */}
        <div className="rounded-2xl border border-border/60 bg-card p-4 space-y-3">
          <div>
            <div className="font-bold text-sm">نسخة على حاسوبك (JSON)</div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              نزّل نسخة كاملة من التظليل وربط الصوت، واستوردها لاحقاً أو على جهاز آخر.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleExport}
              disabled={busy !== null}
              className="px-3 py-2 rounded-xl text-xs font-bold bg-amber-500 text-black hover:bg-amber-400 disabled:opacity-60 flex items-center gap-1.5"
            >
              {busy === "export" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              تنزيل نسخة إلى حاسوبي
            </button>
            <button
              onClick={() => fileRef.current?.click()}
              disabled={busy !== null}
              className="px-3 py-2 rounded-xl text-xs font-bold bg-foreground/5 hover:bg-foreground/10 disabled:opacity-60 flex items-center gap-1.5"
            >
              {busy === "import" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              استيراد نسخة من حاسوبي
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportFile(f);
                e.target.value = "";
              }}
            />
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            الحفظ التلقائي: الذاكرة المحلية + السيرفر المحلي (/api) + Supabase
          </div>
        </div>
      </div>
    </div>
  );
}
