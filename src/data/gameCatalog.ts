/**
 * فهرس الألعاب المدمجة (Native)
 */
import { supabase, hasValidSupabaseKey } from "../lib/supabase";

export type GameEngine = "order" | "memory" | "memory_meaning" | "which" | "quiz" | "server_quiz" | "count" | "nextayah" | "prevayah" | "whichsurah" | "missingword" | "surahaudio" | "ayahsurah" | "ayahorder" | "ayahlonger" | "surahorder" | "surahnum" | "remote" | "detective" | "wordbuilder" | "ayahmath" | "listenkids" | "makkimadani" | "oddword" | "orchard" | "values" | "heartvalues" | "surahopen" | "ayahfinal";

export interface GameDef {
  id: string;
  title: string;
  engine: GameEngine;
  ageMin: number;
  ageMax?: number;
  cost: number;
  tint: string;
  icon: string;
  params?: { pairs?: number; timeLimit?: number; minSurah?: number; maxSurah?: number; minAyah?: number; maxAyah?: number };
  custom?: boolean;
  desc?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  remote?: any;
}

const CATALOG_KEY = "mushaf:gameCatalog:v1";
const PRICE_OVERRIDE_KEY = "mushaf:gamePriceOverrides:v1";

const T = [
  "bg-gradient-to-br from-sky-400 to-cyan-500 text-white shadow-cyan-500/30",
  "bg-gradient-to-br from-pink-500 to-rose-400 text-white shadow-pink-500/30",
  "bg-gradient-to-br from-violet-400 to-purple-500 text-white shadow-purple-500/30",
  "bg-gradient-to-br from-teal-400 to-emerald-500 text-white shadow-emerald-500/30",
  "bg-gradient-to-br from-orange-400 to-red-500 text-white shadow-orange-500/30",
  "bg-gradient-to-br from-amber-400 to-yellow-500 text-white shadow-amber-500/30",
  "bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-indigo-500/30",
  "bg-gradient-to-br from-fuchsia-400 to-pink-500 text-white shadow-fuchsia-500/30",
];
const t = (i: number) => T[i % T.length];

const SHORT = { minSurah: 38 };
const MID = { minSurah: 114, maxSurah: 20 };
const FULL = { minSurah: 114 };

// ألعاب مكررة أو ضعيفة أُزيلت من الفهرس (تُمنع نسخها المخزّنة أو المرفوعة من العودة)
const REMOVED_DUPLICATE_IDS = new Set([
  "quiz",        // اختبار السور — يكرر «عدّ الآيات» و«رقم السورة»
  "count",       // عدّ الآيات — مكرر مع اختبار السور
  "which",       // السورة الأطول — مكرر مع «أي آية أطول»
  "surahnum",    // رقم السورة — مكرر مع «عدّ الآيات»
  "quran-book",  // كنز الآيات — بلا سؤال واضح
]);

// قائمة الألعاب غير القرآنية والمكررة المحظورة نهائياً
const BANNED_NON_QURAN_IDS = new Set([
  "odd-square", "catch-star", "falling-stars", "count-stars",
  "odd_square", "catch_star", "falling_stars", "count_stars",
  "order-surahs", "complete-ayah", "which-surah", "longer-surah", "memory-quran",
  // «word-letters» نسخة قديمة مرفوعة من لعبة «رتّب كلمات القرآن» المدمجة
  "word-letters",
  // ألعاب المواقف والآداب العامة والمكررات غير المختصة بالسور والآيات القرآنية
  "kind-heart", "prayer-time", "kindness-gift", "clean-water", "mosque-path",
  "parents-love", "honest-star", "help-friend", "night-moon", "garden-good",
  "qibla-compass", "charity-box", "rainbow-mercy", "lamp-learning", "good-deeds-crown",
]);

/**
 * 🔒 أُزيلت لعبة «صائد النجوم» الترفيهية (بلا قيمة تربوية) من الكتالوج والملفات،
 * ويُمنع أي نسخة بعيدة/مخزّنة تحمل مُعرّفها أو محرّكها من الظهور مجدداً.
 */
export const OUT_OF_SCOPE_GAME_IDS = new Set(["catchstar"]);

const isBlockedGame = (id: string): boolean =>
  BANNED_NON_QURAN_IDS.has(id) || OUT_OF_SCOPE_GAME_IDS.has(id) || REMOVED_DUPLICATE_IDS.has(id);

// تنظيف التخزين المؤقت فورياً من أي لعبة غير قرآنية
if (typeof window !== "undefined") {
  try {
    const rawRemote = localStorage.getItem("mushaf:remoteGames:v1");
    if (rawRemote && (rawRemote.includes("odd-square") || rawRemote.includes("catch-star") || rawRemote.includes("falling-stars") || rawRemote.includes("count-stars") || rawRemote.includes("order-surahs"))) {
      const parsed = JSON.parse(rawRemote);
      if (Array.isArray(parsed)) {
        const cleaned = parsed.filter((g: any) => g && !BANNED_NON_QURAN_IDS.has(g.id));
        localStorage.setItem("mushaf:remoteGames:v1", JSON.stringify(cleaned));
      }
    }
    const rawCatalog = localStorage.getItem(CATALOG_KEY);
    if (rawCatalog && (rawCatalog.includes("odd-square") || rawCatalog.includes("catch-star") || rawCatalog.includes("falling-stars") || rawCatalog.includes("count-stars") || rawCatalog.includes("order-surahs"))) {
      const parsed = JSON.parse(rawCatalog);
      if (Array.isArray(parsed)) {
        const cleaned = parsed.filter((g: any) => g && !BANNED_NON_QURAN_IDS.has(g.id));
        localStorage.setItem(CATALOG_KEY, JSON.stringify(cleaned));
      }
    }
  } catch { /* ignore */ }
}

const HIDDEN_REMOTE_KEY = "mushaf:remoteGamesHidden";

const hiddenIds = (): string[] => {
  if (typeof window === "undefined") return [];
  try { const v = JSON.parse(localStorage.getItem(HIDDEN_REMOTE_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
};
export const hideRemoteGame = (id: string) => {
  try { const h = hiddenIds(); if (!h.includes(id)) localStorage.setItem(HIDDEN_REMOTE_KEY, JSON.stringify([...h, id])); } catch { /* ignore */ }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:gamecatalog"));
};
export const showRemoteGame = (id: string) => {
  try { localStorage.setItem(HIDDEN_REMOTE_KEY, JSON.stringify(hiddenIds().filter(x => x !== id))); } catch { /* ignore */ }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:gamecatalog"));
};
export const getHiddenRemoteIds = hiddenIds;

let remoteServerGames: GameDef[] = [];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const setRemoteGamesList = (list: any[]) => {
  if (!Array.isArray(list)) return;
  const hidden = hiddenIds();
  remoteServerGames = list
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .filter((g: any) => g && typeof g.id === "string" && !hidden.includes(g.id) && !isBlockedGame(g.id))
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((g: any, i: number) => ({
      id: g.id,
      title: g.title || "لعبة قرآنية",
      engine: "remote" as GameEngine,
      ageMin: g.ageMin || 6,
      ageMax: 16,
      cost: typeof g.cost === "number" ? g.cost : 25,
      tint: t(i + 2),
      icon: g.icon || "Gamepad2",
      desc: g.desc,
      remote: g,
      params: {},
    }));
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:gamecatalog"));
};

let serverGames: GameDef[] = [];

const isValid = (g: unknown): g is GameDef => {
  const d = g as GameDef;
  if (!d || typeof d.id !== "string" || typeof d.title !== "string" || typeof d.cost !== "number") return false;
  if (isBlockedGame(d.id)) return false;
  const engines: string[] = ["order", "memory", "memory_meaning", "which", "quiz", "server_quiz", "count", "nextayah", "prevayah", "whichsurah", "missingword", "surahaudio", "ayahsurah", "ayahorder", "ayahlonger", "surahorder", "surahnum", "remote", "detective", "wordbuilder", "ayahmath", "listenkids", "makkimadani", "oddword", "orchard", "values", "heartvalues", "surahopen", "ayahfinal"];
  if (!engines.includes(d.engine)) return false;
  return true;
};

const readServerLocal = (): GameDef[] => {
  if (typeof window === "undefined") return [];
  try { const r = localStorage.getItem(CATALOG_KEY); const v = r ? JSON.parse(r) : []; return Array.isArray(v) ? v.filter(isValid).map(g => ({ ...g, custom: true })) : []; } catch { return []; }
};

/** بصمة قصيرة لمحتوى HTML — تكشف النسخ المرفوعة المتطابقة تحت معرّفات مختلفة. */
const strHash = (s: string): string => {
  let h = 5381;
  for (let i = 0; i < s.length; i += 1) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};

/**
 * توحيد نصّ للعنوان: حذف التشكيل والتطويل، وتوحيد الهمزات والألف والياء
 * والتاء المربوطة، وإسقاط الرموز والإيموجي والمسافات الزائدة — كي لا يفلت
 * التكرار بسبب اختلاف كتابة الاسم (تشكيل/همزة/إيموجي/مسافة).
 */
const normalizeTitle = (s: string): string =>
  String(s || "")
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
    .replace(/\u0640/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLowerCase();

/**
 * توحيد رابط اللعبة: http/https، وwww، والشرطة الأخيرة، ومعاملات ?query
 * و#hash، وصيغة الترميز — كلها صور لنفس الرابط وليست ألعاباً مختلفة.
 */
const canonicalUrl = (raw: string): string => {
  let s = String(raw || "").trim().toLowerCase();
  try { s = decodeURIComponent(s); } catch { /* رابط غير قابل للفك — نكمل كما هو */ }
  return s
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("#")[0]
    .split("?")[0]
    .replace(/\/{2,}/g, "/")
    .replace(/\/+$/, "");
};

/**
 * كود اللعبة (هويتها الفعلية) — لا يعتمد على الاسم المعروض ولا على صيغة الرابط:
 * - لعبة مرفوعة: رابط موحّد أو بصمة محتواها بعد توحيد المسافات (أو كودها إن لم يوجد رابط).
 * - لعبة مدمجة: المحرّك + إعداداته، فمحرّك واحد بإعدادات واحدة = لعبة واحدة
 *   مهما تعدّدت عناوينها (مثال: ألعاب محرّك «values» التي تُظهر نفس المحتوى).
 */
const gameCode = (g: GameDef): string => {
  const r = g.remote as Record<string, unknown> | undefined;
  if (r) {
    const kind = String(r.kind ?? "url");
    const payload = kind === "html" ? String(r.html ?? "") : String(r.url ?? "");
    const src = payload.trim();
    if (src) {
      if (kind === "html") return `remote:html:${strHash(src.replace(/\s+/g, " ").trim())}`;
      return `remote:url:${canonicalUrl(src)}`;
    }
    const declared = r.code ?? r.slug ?? g.id;
    return `remote:source:${normalizeTitle(String(declared)) || String(g.id).trim().toLowerCase()}`;
  }
  // ترتيب مفاتيح الإعدادات لا يغيّر هوية اللعبة
  const p = (g.params ?? {}) as Record<string, unknown>;
  const sorted = Object.keys(p).sort().reduce<Record<string, unknown>>((acc, k) => { acc[k] = p[k]; return acc; }, {});
  return `${g.engine}|${JSON.stringify(sorted)}`;
};

export const getGameCatalog = (): GameDef[] => {
  const server = serverGames.length ? serverGames : readServerLocal();
  const map = new Map<string, GameDef>();
  for (const g of BUILTIN_GAMES) {
    if (!isBlockedGame(g.id)) map.set(g.id, g);
  }
  // الألعاب المدمجة تحتفظ بعنوانها الجديد: لا يغلبه عنوان قديم محفوظ في الجهاز أو السيرفر
  const builtinIds = new Set(BUILTIN_GAMES.map((g) => g.id));
  for (const g of remoteServerGames) {
    if (!isBlockedGame(g.id) && !builtinIds.has(g.id)) map.set(g.id, g);
  }
  for (const g of server) {
    if (!isBlockedGame(g.id) && !builtinIds.has(g.id)) map.set(g.id, { tint: "bg-slate-500/20 text-slate-200", icon: "Gamepad2", ageMin: 6, ...g, custom: true });
  }
  // جميع الألعاب مجانية تماماً ومفتوحة (cost: 0)
  //
  // 🧹 إزالة التكرار بكود اللعبة وبعنوانها الموحّد:
  // الكود = هوية اللعبة الحقيقية (المحرّك + إعداداته للمدمجة، والرابط الموحّد
  // أو بصمة المحتوى للمرفوعة)، فيكشف النسخ التي تختلف صيغة رابطها فقط
  // (http/https، www، شرطة أخيرة، ?query، HTML مقابل رابط).
  // والعنوان الموحّد يكشف النسخ التي رُفعت باسمها نفسه تحت معرّف آخر.
  // نحتفظ بأول ظهور (المدمجة أولاً) ونُسقط الباقي.
  const seenCodes = new Set<string>();
  const seenTitles = new Set<string>();
  const unique: GameDef[] = [];
  for (const g of map.values()) {
    if (isBlockedGame(g.id)) continue;
    const code = gameCode(g);
    const titleKey = normalizeTitle(g.title);
    if (seenCodes.has(code)) continue;
    // العناوين القصيرة جداً («لعبة 1» مثلاً) لا تُستخدم للحكم — قد تكون ألعاباً مختلفة
    if (titleKey.length >= 5 && seenTitles.has(titleKey)) continue;
    seenCodes.add(code);
    if (titleKey.length >= 5) seenTitles.add(titleKey);
    unique.push({ ...g, cost: 0 });
  }

  return unique;
};

const getPriceOverrides = (): Record<string, number> => {
  if (typeof window === "undefined") return {};
  try {
    const r = localStorage.getItem(PRICE_OVERRIDE_KEY);
    const v = r ? JSON.parse(r) : {};
    return typeof v === "object" && v !== null ? v as Record<string, number> : {};
  } catch { return {}; }
};

export const setGameCost = (gameId: string, cost: number) => {
  const overrides = getPriceOverrides();
  overrides[gameId] = cost;
  try { localStorage.setItem(PRICE_OVERRIDE_KEY, JSON.stringify(overrides)); } catch { /* ignore */ }
  // مزامنة مركزية: السعر يصل لكل الأجهزة عبر جدول store
  if (hasValidSupabaseKey()) supabase.from("store").upsert({ key: PRICE_OVERRIDE_KEY, value: overrides }).then(() => {}, () => {});
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:gamecatalog"));
};

export const getCustomGames = (): GameDef[] => getGameCatalog().filter(g => g.custom);

/**
 * الألعاب المرئية فعلياً للطفل = الفهرس الكامل ناقص الألعاب التي أخفاها وليّ الأمر.
 * تُستخدم في ركن الأطفال حتى يختفي أي شيء يخفيه الوالد فوراً.
 */
export const getVisibleGames = (): GameDef[] => {
  const hidden = hiddenIds();
  if (!hidden.length) return getGameCatalog();
  return getGameCatalog().filter((g) => !hidden.includes(g.id));
};

export const resetGamePrices = () => {
  try { localStorage.removeItem(PRICE_OVERRIDE_KEY); } catch { /* ignore */ }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:gamecatalog"));
};

const persistServer = (list: GameDef[]) => {
  serverGames = list;
  try { localStorage.setItem(CATALOG_KEY, JSON.stringify(list)); } catch { /* ignore */ }
  if (hasValidSupabaseKey()) supabase.from("store").upsert({ key: CATALOG_KEY, value: list }).then(() => {}, () => {});
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:gamecatalog"));
};

export const addGameDef = (def: GameDef) => {
  const list = getCustomGames().filter(g => g.id !== def.id);
  persistServer([...list, { ...def, custom: true }]);
};

export const removeGameDef = (id: string) => { persistServer(getCustomGames().filter(g => g.id !== id)); };

export const syncGameCatalogFromServer = async () => {
  if (typeof window === "undefined" || !hasValidSupabaseKey()) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  try {
    const { data } = await supabase.from("store").select("value").eq("key", CATALOG_KEY).maybeSingle();
    if (data && Array.isArray(data.value)) {
      const list = (data.value as GameDef[]).filter(isValid).map(g => ({ ...g, custom: true }));
      serverGames = list;
      localStorage.setItem(CATALOG_KEY, JSON.stringify(list));
      window.dispatchEvent(new Event("mushaf:gamecatalog"));
    }
    // جلب تجاوزات الأسعار المركزية (من لوحة admin.html)
    const { data: pData } = await supabase.from("store").select("value").eq("key", PRICE_OVERRIDE_KEY).maybeSingle();
    if (pData && pData.value && typeof pData.value === "object") {
      localStorage.setItem(PRICE_OVERRIDE_KEY, JSON.stringify(pData.value));
      window.dispatchEvent(new Event("mushaf:gamecatalog"));
    }
  } catch (e) { console.debug("sync game catalog:", e); }
};

const G = (id: string, title: string, engine: GameEngine, ageMin: number, ageMax: number, cost: number, icon: string, params: GameDef["params"], ti = 0): GameDef =>
  ({ id, title, engine, ageMin, ageMax, cost, icon, params: params || {}, tint: t(ti) });

// ═══════════════════════════════════════════════════════════════════════════════
// قائمة الألعاب القرآنية الفريدة - بدون أي ألعاب خارجة عن القرآن أو مكررات
// كل لعبة مخصصة لسور وآيات ومعاني القرآن الكريم (مفتوحة من عمر 6 سنوات)
// ═══════════════════════════════════════════════════════════════════════════════
export const BUILTIN_GAMES: GameDef[] = [
  // ── ألعاب الاستماع ──
  G("surahaudio", "أصداء السورة", "surahaudio", 6, 16, 0, "Headphones", null, 0),
  G("listenkids", "همس الآية", "listenkids", 6, 16, 0, "Headphones", FULL, 4),

  // ── ألعاب الذاكرة والاكتشاف ──
  G("memory", "مصابيح السور", "memory", 6, 16, 0, "LayoutGrid", { pairs: 6 }, 1),
  G("memory-legend", "تاج السور", "memory", 6, 16, 0, "Crown", { pairs: 10 }, 7),
  G("whichsurah", "سرّ السورة", "whichsurah", 6, 16, 0, "Sparkles", FULL, 2),

  // ── ألعاب الترتيب والعد ──
  G("order", "عِقد الآيات", "order", 6, 16, 0, "ListOrdered", FULL, 3),
  G("order-long", "لآلئ الآيات الطوال", "order", 6, 16, 0, "ListOrdered", { minAyah: 5 }, 5),
  G("surahorder", "سُلّم السور", "surahorder", 6, 16, 0, "ListOrdered", FULL, 4),

  // ── ألعاب الكلمات والإكمال ──
  G("missingword", "درّة الكلمة", "missingword", 6, 16, 0, "Puzzle", FULL, 0),
  G("nextayah", "خيط الآية", "nextayah", 6, 16, 0, "BookOpen", FULL, 4),
  G("prevayah", "أثر الآية", "prevayah", 6, 16, 0, "BookOpen", FULL, 5),
  G("wordbuilder", "فسيفساء الآيات", "wordbuilder", 6, 16, 0, "Puzzle", FULL, 1),
  G("surah-open", "مفتاح الكنز", "surahopen", 6, 16, 0, "KeyRound", FULL, 6),
  G("ayah-final", "خاتمة المعنى", "ayahfinal", 6, 16, 0, "Feather", FULL, 7),

  // ── ألعاب الاختبار والتحدي القرآني ──
  G("server_quiz", "مشكاة الحكمة", "server_quiz", 6, 16, 0, "Brain", FULL, 2),
  G("ayahlonger", "ميزان الآيات", "ayahlonger", 6, 16, 0, "Scale", FULL, 3),
  G("ayahsurah", "دليل السورة", "ayahsurah", 6, 16, 0, "BookOpen", FULL, 6),
  G("detective", "فارس البيان", "detective", 6, 16, 0, "Sparkles", FULL, 0),
  G("ayahmath", "نجوم الأعداد", "ayahmath", 6, 16, 0, "Hash", FULL, 3),
  G("makkimadani", "سفينة الهجرة: مكية أم مدنية؟", "makkimadani", 6, 16, 0, "Landmark", FULL, 4),
  G("oddword", "اللؤلؤة الشاردة", "oddword", 6, 16, 0, "Sparkles", FULL, 5),
  G("orchard", "بستان المعاني", "orchard", 6, 16, 0, "Trees", FULL, 3),
];
