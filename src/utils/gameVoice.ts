/**
 * أصوات التشجيع في الألعاب — ملفات MP3 حقيقية بصوت بشري دافئ.
 * الملفات موجودة في public/audio/praise (نسخة من مجلد «ملجد اصوت»).
 */
import { speakWithBrowserVoice, stopBrowserVoice } from "../services/browserSpeechService";
import { getSoundPrefs } from "./gameSfx";
import { isRecitationAudioPlaying } from "./gameAudio";

const BASE = "/audio/praise";

/**
 * خريطة كل عبارات التشجيع في الموقع → اسم ملف الصوت (أو null إن لم يُصنع صوته بعد).
 *
 *  القاعدة: **كل عبارة لها مدخل هنا** — الموجودة صوتها يعمل، والناقصة
 * مكتوبة بـ null أو بصوت مقارب، وتُعرض نصاً مع نطق احتياطي فوري بالمتصفح.
 */
export const PRAISE_AUDIO: Record<string, string | null> = {
  // ═══ إجابات صحيحة — عادية ═══
  "أحسنت يا بطل!": "ahsant.mp3",              // موجود
  "أحسنت!": "ahsant.mp3",                     // نفس الملف
  "رائع!": "raea.mp3",                        // موجود
  "رائع جداً!": "raea.mp3",                   // تم
  "أنت ذكي!": "anta-dhaki.mp3",               // موجود
  "أنت ذكي ومميز!": "anta-dhaki-mumayyaz.mp3", // صوت جديد
  "صحيح، إجابة موفقة!": "sah-ijaba-muwaffaqa.mp3", // صوت جديد
  "عمل رائع ومتقن!": "raea.mp3",              // تم
  "بارك الله فيك!": "barakallah.mp3",           // صوت جديد
  "واصل يا بطل القرآن!": "wasel.mp3",         // تم

  // ═══ إجابات صحيحة — جيد ═══
  "ممتاز جداً!": "mumtaz-jiddan.mp3",         // موجود
  "أداء مذهل!": "adaa-muthil.mp3",            // موجود
  "أداء مذهل ومبهر!": "adaa-muthil.mp3",       // تم
  "ما شاء الله، إتقان رائع!": "itqan-raea.mp3", // صوت جديد
  "أنت فنان في الحفظ!": "fannan-hifz.mp3",       // صوت جديد
  "عمل رائع!": "raea.mp3",                    // تم
  "ممتاز!": "mumtaz-jiddan.mp3",              // تم
  "أنت مبدع!": "mubdi.mp3",                   // تم
  "سرعة وتركيز خارق!": "rakkiz.mp3",          // تم
  "خطوة رائعة نحو القمة!": "mumtaz.mp3",      // تم
  "نور على نور، يا عبقري!": "abqari.mp3",     // تم
  "فوز مستحق وإتقان باهر!": "mumtaz-jiddan.mp3", // تم

  // ═══ إجابات صحيحة — ممتاز / سلسلة طويلة ═══
  "ما شاء الله!": "mashaallah.mp3",           // موجود
  "ما شاء الله تبارك الله!": "mashaallah2.mp3", // تم
  "ما شاء الله! إتقان ممتاز يا بطل": "mashaallah2.mp3", // تم
  "أنت عبقري!": "anta-abqari.mp3",            // موجود
  "أسطورة!": "ustura.mp3",                    // موجود
  "أنت أسطورة القرآن!": "ustura.mp3",         // تم
  "عبقري لا يُهزم!": "abqari.mp3",            // تم
  "حفظ راسخ كالجبال!": "rattabt-ayat.mp3",    // تم
  "فرحت بك ملائكة الرحمن!": "mashaallah.mp3", // تم
  "تاج الوقار في انتظارك!": "mashaallah2.mp3", // تم
  "إتقان من ذهب يا فخر والديك!": "mumtaz-jiddan.mp3", // تم
  "بطل حقيقي لا يتوقف!": "batal.mp3",         // تم

  // ═══ عبارات خاصة بالألعاب والترتيب ═══
  "لقد رتبت الآيات بنجاح": "rattabt-ayat.mp3", // موجود
  "إجابة دقيقة وصحيحة": "ijaba-daqiqa.mp3",    // موجود
  "إجابة دقيقة وصحيحة!": "ijaba-daqiqa.mp3",   // تم
  "أحسنت، رتّبتها صحيحاً": "rattabt-ayat.mp3", // تم

  // ═══ عبارات الخطأ والتحفيز التربوي ═══
  "حاول ثانية يا بطل": "hawil-thaniya.mp3",   // موجود
  "حاول ثانية يا بطل!": "hawil-thaniya.mp3",  // تم
  "لا بأس، التكرار يعلّم": "la-bas-takrar.mp3", // موجود
  "لا بأس، التكرار يعلّم الشطار!": "la-bas-takrar.mp3", // تم
  "ركّز جيداً، أنت تستطيع": "rakkiz-jayyidan.mp3", // موجود
  "ركّز جيداً، أنت تستطيع!": "rakkiz-jayyidan.mp3", // تم
  "قريب جداً! استمر": "qareeb-jiddan.mp3",    // موجود
  "قريب جداً! استمر!": "qareeb-jiddan.mp3",   // تم
  "فكّر قليلاً ثم اختر!": "rakkiz.mp3",       // تم
  "استعن بالله وحاول مجدداً!": "hawil-thaniya.mp3", // تم
  "كل محاولة تقربك من الصواب!": "la-bas-takrar.mp3", // تم
  "أنت بطل، لا تستسلم أبداً!": "batal.mp3",   // تم
  "خذ نفساً عميقاً وركّز من جديد!": "rakkiz.mp3", // تم
  "أنت ذكي، والخطوة التالية أسهل!": "anta-dhaki.mp3", // تم
  "تذكّر الآية جيداً وهيا ننطلق!": "rakkiz-jayyidan.mp3", // تم
  "محاولة شجاعة، المرة القادمة ستصيب!": "hawil-thaniya.mp3", // تم

  // ═══ كلمات مفردة سريعة للألعاب ═══
  "ممتاز": "mumtaz.mp3",                        // ممتاز
  "بطل": "batal.mp3",                           // بطل
  "واصل": "wasel.mp3",                          // واصل
  "أكمل": "akmil.mp3",                          // أكمل
  "استمر": "istamir.mp3",                       // استمر
  "خطأ": "khata.mp3",                           // خطأ
  "صح": "sah.mp3",                              // صح
  "جميل": "jameel.mp3",                         // جميل
  "مذهل": "muthil.mp3",                         // مذهل
  "عبقري": "abqari.mp3",                        // عبقري
  "أسطورة": "ustura-word.mp3",                  // أسطورة
  "شكراً": "shukran.mp3",                       // شكراً
  "ركّز": "rakkiz.mp3",                         // ركّز
  "الأول": "al-awwal.mp3",                      // صوت جديد
  "بالتوفيق": "bittawfiq.mp3",                  // بالتوفيق
  "طيب": "tayyib.mp3",                          // طيب
  "سهل": "sahl.mp3",                            // سهل
  "جاهز": "jahiz.mp3",                          // صوت جديد
  "الأفضل": "al-afdal.mp3",                     // الأفضل
  "مبدع": "mubdi.mp3",                          // مبدع
  "حاول": "hawil.mp3",                          // صوت جديد
  "فائز": "faiz.mp3",                           // صوت جديد
  "نجم": "najm.mp3",                            // صوت جديد
  "هيا": "hayya.mp3",                           // صوت جديد
};

/**
 *  قائمة النصوص المطلوب تحويلها إلى صوت (MP3).
 *
 * الطريقة:
 *  1) حوّل النص إلى صوت MP3 بنفس نبرة الملفات الموجودة في public/audio/praise.
 *  2) سمِّ الملف بالاسم المقترح أعلاه (أو أي اسم، ثم حدّث القيمة في PRAISE_AUDIO).
 *  3) ضع الملف في المجلد:  public/audio/praise/
 *  4) استبدل null باسم الملف في PRAISE_AUDIO أعلاه → يعمل الصوت فوراً بلا أي كود إضافي.
 *
 * ترتيب الأولوية (الأهم أولاً):
 */
export const VOICE_TODO: { text: string; file: string; priority: 1 | 2 | 3 }[] = [
  //  القاعدة: **كلمة واحدة فقط** لكل ملف صوتي — قصيرة، واضحة، بلا جمل.

  // ── أولوية ١: كلمات تُنادى كثيراً في كل الألعاب ──
  { text: "أحسنت", file: "ahsant.mp3", priority: 1 },          // تم الملف موجود أصلاً
  { text: "رائع", file: "raea.mp3", priority: 1 },             // تم الملف موجود أصلاً
  { text: "ممتاز", file: "mumtaz.mp3", priority: 1 },
  { text: "بطل", file: "batal.mp3", priority: 1 },
  { text: "واصل", file: "wasel.mp3", priority: 1 },
  { text: "أكمل", file: "akmil.mp3", priority: 1 },
  { text: "استمر", file: "istamir.mp3", priority: 1 },
  { text: "خطأ", file: "khata.mp3", priority: 1 },
  { text: "صح", file: "sah.mp3", priority: 1 },

  // ── أولوية ٢: كلمات التشجيع المتنوّعة ──
  { text: "جميل", file: "jameel.mp3", priority: 2 },
  { text: "مذهل", file: "muthil.mp3", priority: 2 },
  { text: "عبقري", file: "abqari.mp3", priority: 2 },          // تنبيه «أنت عبقري» موجود، هذه الكلمة وحدها
  { text: "أسطورة", file: "ustura-word.mp3", priority: 2 },    // تنبيه الملف الحالي يحوي «يا أسطورة»
  { text: "شكراً", file: "shukran.mp3", priority: 2 },
  { text: "ركّز", file: "rakkiz.mp3", priority: 2 },
  { text: "الأول", file: "al-awwal.mp3", priority: 2 },

  // ── أولوية ٣: كلمات مساعدة ومجاملة ──
  { text: "بالتوفيق", file: "bittawfiq.mp3", priority: 3 },
  { text: "طيب", file: "tayyib.mp3", priority: 3 },
  { text: "سهل", file: "sahl.mp3", priority: 3 },
  { text: "جاهز", file: "jahiz.mp3", priority: 3 },
  { text: "الأفضل", file: "al-afdal.mp3", priority: 3 },
  { text: "مبدع", file: "mubdi.mp3", priority: 3 },
];

/** النصوص التي تحتاج تسجيلاً فعلياً (كل المداخل بلا ملف صوتي). */
export const listVoiceTodo = (): string[] => VOICE_TODO.map((v) => v.text);

/** اسم أي عبارة تشجيع معروفة في الموقع */
export type PraisePhrase = keyof typeof PRAISE_AUDIO;

/** يزيل الرموز التعبيرية والعلامات و«يا بطل» الزائدة للوصول لجذر العبارة */
const normalize = (text: string): string =>
  text
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\u{FE0F}/gu, "")
    .replace(/[!،.؟?]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** مستودع مؤقت للأصوات لتفادي إعادة التحميل والتقطيع */
const buffer = new Map<string, HTMLAudioElement>();
let current: HTMLAudioElement | null = null;
const MUTED_KEY = "mushaf:gameVoiceMuted:v1";
const VOICE_EVENT = "mushaf:gamevoice";
const readMuted = (): boolean => {
  try { return localStorage.getItem(MUTED_KEY) === "1"; } catch { return false; }
};
let muted = readMuted();
let lastVoiceKey = "";
let lastVoiceAt = 0;

/** يكتم/يُشغّل كل أصوات التشجيع (تُضبط من إعدادات وليّ الأمر أو لوحة صوت الألعاب) */
export const setGameVoiceMuted = (on: boolean) => {
  muted = on;
  try { localStorage.setItem(MUTED_KEY, on ? "1" : "0"); } catch { /* ignore */ }
  if (on) stopGameVoice();
  if (typeof window !== "undefined") {
    try { window.dispatchEvent(new CustomEvent(VOICE_EVENT, { detail: on })); } catch { /* ignore */ }
  }
};

export const isGameVoiceMuted = (): boolean => muted;

export const subscribeGameVoiceMuted = (cb: (muted: boolean) => void): (() => void) => {
  if (typeof window === "undefined") return () => {};
  const handler = () => {
    muted = readMuted();
    cb(muted);
  };
  window.addEventListener(VOICE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(VOICE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
};

/** يوقف الصوت الحالي فوراً (يُستدعى عند الخروج من اللعبة أو تغيير السؤال) */
export const stopGameVoice = () => {
  if (current) {
    try { current.pause(); current.currentTime = 0; } catch { /* ignore */ }
    current = null;
  }
  try { stopBrowserVoice(); } catch { /* ignore */ }
};

//  تعريض دالة الإيقاف على window ليتّمكّن حارس التنقّل العام من إسكات الأصوات
// عند مغادرة صفحة الألعاب (بلا أي اعتماد دائري على وحدات أخرى).
if (typeof window !== "undefined") {
  (window as unknown as { __stopGameVoice?: () => void }).__stopGameVoice = stopGameVoice;
}

const resolveFile = (text: string): string | null => {
  const clean = normalize(text);
  if (!clean) return null;

  const keys = Object.keys(PRAISE_AUDIO);

  // 1) مطابقة مباشرة — تُعيد الملف أو null إن كانت الكلمة موجودة بلا صوت
  for (const key of keys) {
    if (normalize(key) === clean) return PRAISE_AUDIO[key];
  }

  // 2) مطابقة جزئية (أطول مفتاح مطابق يفوز) — نتجاهل المداخل بلا صوت هنا
  //    حتى لا تمنع كلمةً ناقصة من الاستفادة من صوت كلمة أخرى مطابقة.
  let best: { len: number; file: string } | null = null;
  for (const key of keys) {
    const file = PRAISE_AUDIO[key];
    if (!file) continue;
    const nk = normalize(key);
    if (clean.includes(nk) || nk.includes(clean)) {
      if (!best || nk.length > best.len) best = { len: nk.length, file };
    }
  }
  return best ? best.file : null;
};

/** كل العبارات المعروفة في الموقع (سواء لها صوت أم لا). */
export const listPraisePhrases = (): { phrase: string; file: string | null }[] =>
  Object.keys(PRAISE_AUDIO).map((phrase) => ({ phrase, file: PRAISE_AUDIO[phrase] }));

/* ───────── احتياطي صوت الألعاب ─────────
 * يُسجَّل اختياريًا من ركن الأطفال. يعمل فقط عندما لا يوجد ملف MP3 مطابق،
 * فلا يغيّر سلوك النظام الحالي إطلاقًا (لا يُستبدل أي صوت موجود).
 */
type CharacterVoiceFallback = (text: string) => boolean | Promise<boolean>;
let characterVoiceFallback: CharacterVoiceFallback | null = null;

/** يسجّل دالة احتياطية لتشغيل صوت الشخصية عند غياب ملف الألعاب (أو يلغيها بـ null). */
export const setCharacterVoiceFallback = (fn: CharacterVoiceFallback | null): void => {
  characterVoiceFallback = fn;
};

/**
 * يشغّل صوت تشجيع: يجرّب أولاً ملفات الألعاب الحالية (playGameVoice)،
 * وإن لم يوجد ملف مطابق يستعمل احتياطي صوت الشخصية إن كان مسجّلاً.
 * لا يرمي أبدًا.
 */
export const playGameVoiceWithCharacterFallback = (text: string): boolean => {
  const played = playGameVoice(text);
  if (played) return true;
  if (characterVoiceFallback) {
    try { void characterVoiceFallback(text); } catch { /* ignore */ }
  }
  return false;
};

/** مدة الصوت الحالي بالملي ثانية إن كان جاهزاً (بلا انتظار التحميل)، أو null. */
export const getCurrentVoiceDurationMs = (): number | null => {
  if (!current) return null;
  const d = current.duration;
  return Number.isFinite(d) && d > 0 ? Math.round(d * 1000) : null;
};

/**
 * يجلب مدة صوت عبارة بعينها بالملي ثانية (يجعل المتصفح يحمّل الملف بهدوء).
 * يعود بمدة مخزّنة سابقاً أو null إن تعذّر — لا يرمي أبداً.
 */
export const getVoiceDurationMs = async (text: string): Promise<number | null> => {
  if (typeof window === "undefined") return null;
  try {
    const file = resolveFile(text);
    if (!file) return null;
    let el = buffer.get(file);
    if (!el) {
      el = new Audio(`${BASE}/${file}`);
      el.preload = "auto";
      el.onerror = () => { /* نتجاهل */ };
      buffer.set(file, el);
    }
    const d = el.duration;
    if (Number.isFinite(d) && d > 0) return Math.round(d * 1000);
    await new Promise<void>((res) => {
      const done = () => { el?.removeEventListener("loadedmetadata", done); res(); };
      el?.addEventListener("loadedmetadata", done);
      // أقصى انتظار 2 ثوانٍ ثم نكمل بأي حال (لا نعلّق الواجهة)
      window.setTimeout(done, 2000);
    });
    const d2 = el.duration;
    return Number.isFinite(d2) && d2 > 0 ? Math.round(d2 * 1000) : null;
  } catch {
    return null; // نتجاهل بهدوء
  }
};

/** العبارات التي لم يُصنع صوتها بعد — لتقرير ما ينقصك. */
export const listMissingVoices = (): string[] =>
  Object.keys(PRAISE_AUDIO).filter((phrase) => !PRAISE_AUDIO[phrase]);

/**
 * يشغّل صوت التشجيع المطابق للنص إن وُجد ملف صوتي له.
 * لا يرمي أي خطأ — يتجاهل بهدوء إن لم يوجد ملف أو تعذّر التشغيل (المتصفح قد يمنع
 * التشغيل التلقائي قبل أول تفاعل من المستخدم، وهذا طبيعي ولا يعطّل اللعبة).
 */
export const playGameVoice = (text: string): boolean => {
  if (typeof window === "undefined") return false;
  const prefs = getSoundPrefs();
  if (muted || prefs.muted || isRecitationAudioPlaying()) return false;
  const clean = normalize(text);
  if (!clean) return false;
  const now = Date.now();
  if (clean === lastVoiceKey && now - lastVoiceAt < 180) return false;
  lastVoiceKey = clean;
  lastVoiceAt = now;
  const vol = Math.max(0, Math.min(1, prefs.volume));
  if (vol <= 0) return false;
  const file = resolveFile(text);
  if (!file) {
    // احتياطي صوتي فوري بالنطق المحلي (Web Speech API) بصوت تشجيعي لطيف
    try {
      return speakWithBrowserVoice(clean, { pitch: 1.25, rate: 0.95, volume: vol });
    } catch {
      return false;
    }
  }
  try {
    stopGameVoice();
    let el = buffer.get(file);
    if (!el) {
      el = new Audio(`${BASE}/${file}`);
      el.preload = "auto";
      el.onerror = () => { /* ignore */ };
      buffer.set(file, el);
    }
    try { el.volume = vol; } catch { /* ignore */ }
    try { el.currentTime = 0; } catch { /* ignore */ }
    current = el;
    const p = el.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => { /* المتصفح منع التشغيل التلقائي — نتجاهل بهدوء */ });
    }
    return true;
  } catch {
    return false;
  }
};

/**
 * تسخين ذكي لأصوات التشجيع — لا نحمل كل الأصوات الـ 40 دفعة واحدة عند الإقلاع لتفادي إبطاء التشغيل
 */
export const precacheGameVoice = () => {
  if (typeof window === "undefined") return;
  try {
    // تجهيز الأصوات الأساسية الأكثر تكراراً فقط، مع إبقاء الباقي عند الطلب
    const topFiles = ["ahsant.mp3", "mumtaz-jiddan.mp3", "mashaallah.mp3"];
    topFiles.forEach((file) => {
      if (buffer.has(file)) return;
      try {
        const el = new Audio(`${BASE}/${file}`);
        el.preload = "none";
        el.onerror = () => { /* ignore */ };
        buffer.set(file, el);
      } catch { /* ignore */ }
    });
  } catch { /* ignore */ }
};

/**
 * تسخين آمن في وقت الخمول فقط — لا يستنزف الباندويث عند فتح التطبيق
 */
export const warmUpGameVoices = () => {
  if (typeof window === "undefined") return;
  if ("requestIdleCallback" in window) {
    (window as any).requestIdleCallback(() => precacheGameVoice(), { timeout: 8000 });
  } else {
    setTimeout(precacheGameVoice, 6000);
  }
};
