/**
 * ملفّات الأطفال (متعدّدة، كما في يوتيوب على التلفاز) + وضع التطبيق + تتبّع القراءة لكل طفل.
 * يُحفظ محلياً + على السيرفر (Supabase store) ويُزامَن بين الأجهزة.
 *
 * كل الدوال القديمة (getProfile/saveProfile/getProgress/addReadingMinutes...) تعمل على
 * "الملف النشِط" حالياً، فلا حاجة لتغيير صفحات الألعاب/لوحة وليّ الأمر/القارئ.
 */
import { hasValidSupabaseKey } from "../lib/supabaseEnv";
import { isMushafDevEnabled } from "../utils/tauriUtils";
import { logActivity } from "./activityLog";
import { isAppGuideActive } from "../utils/onboarding";

/** وضع التطبيق: لوليّ الأمر فقط أو للأطفال فقط. */
export type AppMode = "parent" | "kids";

export interface KidsProfile {
  id: string;
  name: string;
  age: number;
  birthDate?: string;    // تاريخ الميلاد "YYYY-MM-DD" — إذا وُجد يُحسب العمر تلقائياً منه كل عام
  avatar: string;        // رمز تعبيري للوجه (من KID_AVATARS أو متجر المكافآت)
  color: string;         // تدرّج لون البطاقة (من KID_COLORS أو المتجر)
  frame?: string;        // إطار الصورة الشخصية المرصع بالنجوم (من SHOP_FRAMES)
  honoraryTitle?: string; // اللقب التشجيعي اليومي (من عجلة البركة أو الألعاب)
  goalMinutes: number;   // دقائق القراءة المطلوبة لفتح الألعاب
  playMinutes: number;   // دقائق اللعب المسموحة بعد الفتح (٠ = بلا حد)
  reward: string;        // نص المكافأة عند الإنجاز
  lessonTime: string;    // وقت تذكير الدرس "HH:MM" (فارغ = بلا تذكير)
  coins: number;         // النقاط (النجوم) المكتسبة من الألعاب
  inventory: string[];   // معرّفات عناصر المتجر المملوكة
  currentSurah?: number; // السورة الحالية التي يحفظها الطفل (تُستخدم لتحديد نطاق الألعاب)
  gender?: "boy" | "girl"; // جنس الطفل (ولد أو بنت)
  characterId?: string;
  autoOpenGames?: boolean; // فتح الألعاب تلقائياً بعد إتمام الورد (يمكن لولي الأمر إيقافه)

  verified?: boolean;   // توثيق المستخدم (يُدار من admin.html — مطلوب لاستبدال أكواد النقاط)
  blocked?: boolean;    // حظر المستخدم (يمنعه من منطقة الألعاب)
}

export interface ShopItem {
  id: string;
  type: "avatar" | "color" | "frame";
  label: string;
  value: string;
  cost: number;
  badge?: string;
  description?: string;
  tier?: "starter" | "bronze" | "silver" | "gold" | "diamond" | "legendary";
  starsCount?: number;
}

export interface DayLog { date: string; minutes: number; played: number; }

export interface KidsProgress {
  date: string;          // يوم التتبّع (يُعاد ضبطه يومياً)
  minutes: number;       // دقائق قُرئت اليوم
  unlocked: boolean;     // هل فُتحت الألعاب اليوم
  played: number;        // دقائق لُعبت اليوم
  playExpired: boolean;  // هل انتهى وقت اللعب
}

/** الشخصية الأساسية المجانية الوحيدة المتاحة للجميع */
export const KID_AVATARS_BOY = ["img-boy-scholar"];
export const KID_AVATARS_GIRL = ["img-girl-scholar"];
export const KID_AVATARS = [...KID_AVATARS_BOY, ...KID_AVATARS_GIRL];
export const KID_COLORS = [
  "from-amber-400 to-orange-500",
  "from-sky-400 to-blue-500",
  "from-cyan-400 to-teal-500",
  "from-lime-400 to-emerald-500",
];

const PROFILES_KEY = "mushaf:profiles:v1";
const ACTIVE_KEY = "mushaf:activeProfile:v1";
const APPMODE_KEY = "mushaf:appMode:v1";
const PROGRESS_BASE = "mushaf:kidsProgress:v1";   // + ":<id>"
const HISTORY_BASE = "mushaf:kidsHistory:v1";     // + ":<id>"

// مفاتيح النسخة القديمة (ملف واحد) — للترقية مرّة واحدة
const LEGACY_PROFILE_KEY = "mushaf:kidsProfile:v1";
const LEGACY_PROGRESS_KEY = "mushaf:kidsProgress:v1";
const LEGACY_HISTORY_KEY = "mushaf:kidsHistory:v1";

const progKey = (id: string) => `${PROGRESS_BASE}:${id}`;
const histKey = (id: string) => `${HISTORY_BASE}:${id}`;

const DEFAULT_FIELDS = { 
  goalMinutes: 5, 
  playMinutes: 0, 
  reward: "أحسنت، لقد فتحت الألعاب", 
  lessonTime: "", 
  coins: 0, 
  inventory: [
    "frm-starter-stars", "frame-starter-stars",
    "frm-stars-bronze", "frame-stars-bronze",
    "frm-stars-silver", "frame-stars-silver",
    "av-img-boy-1", "img-boy-1",
    "av-img-boy-2", "img-boy-2",
    "av-img-boy-3", "img-boy-3",
    "av-img-girl-1", "img-girl-1",
    "av-img-girl-2", "img-girl-2",
    "av-img-girl-3", "img-girl-3",
  ] as string[], 
  currentSurah: 0, 
  gender: "boy" as const, 
  autoOpenGames: true,
  frame: "frame-starter-stars"
};
const DEFAULT_PROFILE: KidsProfile = { id: "default", name: "", age: 6, avatar: KID_AVATARS_BOY[0], color: KID_COLORS[0], ...DEFAULT_FIELDS };

/** متجر المكافآت — شخصيات إسلامية فخمة ثلاثية الأبعاد تُفتح بالنجوم بأسعار عالية متدرجة */
export const SHOP_AVATARS_BOY: ShopItem[] = [
  { id: "av-img-boy-1", type: "avatar", label: "براعم الإيمان", value: "img-boy-1", cost: 0, tier: "starter", badge: "مجاني", description: "شخصية مجانية متاحة لجميع أبطال القرآن الكريم." },
  { id: "av-img-boy-2", type: "avatar", label: "طالب مبتدئ", value: "img-boy-2", cost: 0, tier: "starter", badge: "مجاني", description: "شخصية مجانية ترمز لبداية رحلة التلاوة والترتيل." },
  { id: "av-img-boy-3", type: "avatar", label: "طالب مجتهد", value: "img-boy-3", cost: 0, tier: "starter", badge: "مجاني", description: "شخصية مجانية تكافئ اجتهاد وحرص الحافظ الصغير." },
  { id: "av-img-boy-4", type: "avatar", label: "قارئ ندي", value: "img-boy-4", cost: 75000, tier: "silver" },
  { id: "av-img-boy-5", type: "avatar", label: "حافظ الأجزاء", value: "img-boy-5", cost: 100000, tier: "gold" },
  { id: "av-img-boy-6", type: "avatar", label: "مرتّل متألق", value: "img-boy-6", cost: 150000, tier: "gold" },
  { id: "av-img-boy-7", type: "avatar", label: "ربيع القلوب", value: "img-boy-7", cost: 200000, tier: "gold" },
  { id: "av-img-boy-8", type: "avatar", label: "فارس التلاوة", value: "img-boy-8", cost: 250000, tier: "gold" },
  { id: "av-img-boy-9", type: "avatar", label: "صاحب القرآن", value: "img-boy-9", cost: 350000, tier: "diamond" },
  { id: "av-img-boy-10", type: "avatar", label: "حافظ متقن", value: "img-boy-10", cost: 400000, tier: "diamond" },
  { id: "av-img-boy-11", type: "avatar", label: "سفير القرآن", value: "img-boy-11", cost: 500000, tier: "diamond" },
  { id: "av-img-boy-12", type: "avatar", label: "تاج الوقار", value: "img-boy-12", cost: 600000, tier: "legendary" },
  { id: "av-img-boy-13", type: "avatar", label: "الماهر بالقرآن", value: "img-boy-13", cost: 750000, tier: "legendary" },
  { id: "av-img-boy-14", type: "avatar", label: "عريس القرآن", value: "img-boy-14", cost: 900000, tier: "legendary" },
  { id: "av-img-boy-15", type: "avatar", label: "شيخ القراء", value: "img-boy-15", cost: 1000000, tier: "legendary" },
];

export const SHOP_AVATARS_GIRL: ShopItem[] = [
  { id: "av-img-girl-1", type: "avatar", label: "زهرة الإيمان", value: "img-girl-1", cost: 0, tier: "starter", badge: "مجاني", description: "شخصية مجانية متاحة لجميع بطلات القرآن الكريم." },
  { id: "av-img-girl-2", type: "avatar", label: "طالبة مبتدئة", value: "img-girl-2", cost: 0, tier: "starter", badge: "مجاني", description: "شخصية مجانية لبداية مسيرة الحفظ المباركة." },
  { id: "av-img-girl-3", type: "avatar", label: "طالبة مجتهدة", value: "img-girl-3", cost: 0, tier: "starter", badge: "مجاني", description: "شخصية مجانية تكافئ إتقان واجتهاد الحافظة الصغيرة." },
  { id: "av-img-girl-4", type: "avatar", label: "قارئة ندية", value: "img-girl-4", cost: 75000, tier: "silver" },
  { id: "av-img-girl-5", type: "avatar", label: "حافظة الأجزاء", value: "img-girl-5", cost: 100000, tier: "gold" },
  { id: "av-img-girl-6", type: "avatar", label: "ربيع القلوب", value: "img-girl-6", cost: 150000, tier: "gold" },
  { id: "av-img-girl-7", type: "avatar", label: "صاحبة القرآن", value: "img-girl-7", cost: 200000, tier: "gold" },
  { id: "av-img-girl-8", type: "avatar", label: "حافظة متقنة", value: "img-girl-8", cost: 350000, tier: "diamond" },
  { id: "av-img-girl-9", type: "avatar", label: "سفيرة القرآن", value: "img-girl-9", cost: 400000, tier: "diamond" },
  { id: "av-img-girl-10", type: "avatar", label: "تاج الوقار", value: "img-girl-10", cost: 500000, tier: "diamond" },
  { id: "av-img-girl-11", type: "avatar", label: "الماهرة بالقرآن", value: "img-girl-11", cost: 600000, tier: "legendary" },
  { id: "av-img-girl-12", type: "avatar", label: "عروس القرآن", value: "img-girl-12", cost: 850000, tier: "legendary" },
  { id: "av-img-girl-13", type: "avatar", label: "درة القراء", value: "img-girl-13", cost: 1000000, tier: "legendary" },
];

export const SHOP_AVATARS: ShopItem[] = [...SHOP_AVATARS_BOY, ...SHOP_AVATARS_GIRL];

export const SHOP_COLORS: ShopItem[] = [
  { id: "col-sunset", type: "color", label: "شفق الغروب", value: "from-pink-500 to-orange-400", cost: 150 },
  { id: "col-ocean", type: "color", label: "محيط النقاء", value: "from-cyan-400 to-indigo-500", cost: 200 },
  { id: "col-candy", type: "color", label: "بهجة الحلوى", value: "from-fuchsia-500 to-rose-400", cost: 250 },
  { id: "col-forest", type: "color", label: "واحة الجنان", value: "from-lime-400 to-emerald-600", cost: 300 },
  { id: "col-turquoise", type: "color", label: "الفيروز الملكي", value: "from-teal-400 to-cyan-600", cost: 400 },
  { id: "col-ruby", type: "color", label: "الياقوت الفاخر", value: "from-rose-500 to-red-700", cost: 500 },
  { id: "col-gold", type: "color", label: "الذهب الخالص", value: "from-yellow-300 to-amber-500", cost: 600 },
  { id: "col-lapis", type: "color", label: "اللازورد الأندلسي", value: "from-blue-600 to-violet-800", cost: 750 },
  { id: "col-galaxy", type: "color", label: "مجرّة النجوم", value: "from-indigo-500 to-purple-700", cost: 1000 },
  { id: "col-emerald-gold", type: "color", label: "الزمرد المذهب", value: "from-emerald-500 via-teal-600 to-amber-500", cost: 1500 },
];

/** متجر إطارات الملف الشخصي المرصعة بالنجوم — إطاراتي الفاخرة لتزيين صورة البطل */
export const SHOP_FRAMES: ShopItem[] = [
  {
    id: "frm-starter-stars",
    type: "frame",
    label: "إطار براعم النجوم الأولى",
    value: "frame-starter-stars",
    cost: 0,
    tier: "starter",
    badge: "مجاني • 3 نجوم",
    starsCount: 3,
    description: "إطار مجاني وجميل مرصع بثلاث نجوم ذهبية لتتويج بداية مسيرة حفظ القرآن الكريم.",
  },
  {
    id: "frm-stars-bronze",
    type: "frame",
    label: "إطار النجوم البرونزية اللامعة",
    value: "frame-stars-bronze",
    cost: 0,
    tier: "starter",
    badge: "مجاني • 4 نجوم",
    starsCount: 4,
    description: "أربع نجوم برونزية محيطية وهاجة مجانية تشع حماساً وإصراراً على المداومة.",
  },
  {
    id: "frm-stars-silver",
    type: "frame",
    label: "إطار النجوم الفضية الوهاجة",
    value: "frame-stars-silver",
    cost: 0,
    tier: "starter",
    badge: "مجاني • 6 نجوم",
    starsCount: 6,
    description: "ست نجوم فضية ناصعة البريق مجانية تكافئ همة الطالب في التلاوة.",
  },
  {
    id: "frm-stars-gold",
    type: "frame",
    label: "إطار النجوم الذهبية الملكية",
    value: "frame-stars-gold",
    cost: 1500,
    tier: "gold",
    badge: "8 نجوم ذهبية",
    starsCount: 8,
    description: "ثماني نجوم ذهبية عيار 24 مع إطار مزدوج يعكس فخر الحفظ والتلاوة.",
  },
  {
    id: "frm-stars-emerald",
    type: "frame",
    label: "إطار كوكبة النجوم الزمردية",
    value: "frame-stars-emerald",
    cost: 3500,
    tier: "gold",
    badge: "8 نجوم زمردية",
    starsCount: 8,
    description: "ثماني نجوم زمردية براقة ترمز لرياض الجنان وتألق المرتل الصغير.",
  },
  {
    id: "frm-stars-ruby",
    type: "frame",
    label: "إطار نجوم الياقوت القرمزي",
    value: "frame-stars-ruby",
    cost: 7500,
    tier: "gold",
    badge: "8 نجوم ياقوتية",
    starsCount: 8,
    description: "ثماني نجوم ياقوتية ملكية تشع بالنور والهيبة لأصحاب الهمة الرفيعة.",
  },
  {
    id: "frm-stars-sapphire",
    type: "frame",
    label: "إطار النجوم اللازوردية البحرية",
    value: "frame-stars-sapphire",
    cost: 15000,
    tier: "diamond",
    badge: "10 نجوم لازوردية",
    starsCount: 10,
    description: "عشر نجوم لازوردية زرقاء كصفاء السماء وسعة المحيط لفرسان القرآن.",
  },
  {
    id: "frm-stars-amethyst",
    type: "frame",
    label: "إطار شفق النجوم البنفسجي",
    value: "frame-stars-amethyst",
    cost: 25000,
    tier: "diamond",
    badge: "10 نجوم بنفسجية",
    starsCount: 10,
    description: "عشر نجوم بنفسجية ساحرة بألوان الشفق والجمشت النادر.",
  },
  {
    id: "frm-stars-galaxy",
    type: "frame",
    label: "إطار مجرة النجوم الكونية",
    value: "frame-stars-galaxy",
    cost: 50000,
    tier: "diamond",
    badge: "12 نجمة كونية",
    starsCount: 12,
    description: "كوكبة مجرية ساحرة من 12 نجمة كونية متلألئة تدور في فلك التميز.",
  },
  {
    id: "frm-stars-diamond",
    type: "frame",
    label: "إطار النجوم الماسية الملكية",
    value: "frame-stars-diamond",
    cost: 100000,
    tier: "diamond",
    badge: "12 نجمة ماسية",
    starsCount: 12,
    description: "12 نجمة ماسية مشعة فائقة النقاء تليق بحفظة كتاب الله الأبرار.",
  },
  {
    id: "frm-stars-crescent",
    type: "frame",
    label: "إطار هلال النور ونجوم التهجد",
    value: "frame-stars-crescent",
    cost: 200000,
    tier: "legendary",
    badge: "هلال مع 10 نجوم",
    starsCount: 10,
    description: "هلال قرآني ذهبي شامخ في القمة تحفه 10 نجوم مضيئة كالدرر.",
  },
  {
    id: "frm-stars-crown",
    type: "frame",
    label: "إطار تاج النجوم وحفظة القرآن",
    value: "frame-stars-crown",
    cost: 350000,
    tier: "legendary",
    badge: "تاج ملكي مع 12 نجمة",
    starsCount: 12,
    description: "تاج ملكي ذهبي مرصع بالجواهر يتوسطه 12 كوكباً من النجوم الساطعة.",
  },
  {
    id: "frm-stars-andalus",
    type: "frame",
    label: "إطار النجوم الأندلسية الثمانية",
    value: "frame-stars-andalus",
    cost: 500000,
    tier: "legendary",
    badge: "16 نجمة أندلسية",
    starsCount: 16,
    description: "تحفة زخرفية أندلسية إسلامية مرصعة بـ 16 نجمة هندسية باهرة.",
  },
  {
    id: "frm-stars-supernova",
    type: "frame",
    label: "إطار شمس النجوم المتوهجة",
    value: "frame-stars-supernova",
    cost: 750000,
    tier: "legendary",
    badge: "16 نجمة مشعة",
    starsCount: 16,
    description: "إشعاع شمسي ونجمي عارم يحمل 16 نجمة مشعة توهجاً ووقاراً.",
  },
  {
    id: "frm-stars-sultan",
    type: "frame",
    label: "إطار سلطان النجوم والوقار الأعظم",
    value: "frame-stars-sultan",
    cost: 1000000,
    tier: "legendary",
    badge: "20 نجمة أسطورية",
    starsCount: 20,
    description: "الإطار الأسطوري الأرفع في ركن أبطال القرآن، 20 نجمة ملكية ثلاثية الأبعاد وتاج الوقار المهيب!",
  },
  {
    id: "frm-stars-wings",
    type: "frame",
    label: "إطار أجنحة النور والوقار",
    value: "frame-stars-wings",
    cost: 850000,
    tier: "legendary",
    badge: "أجنحة النور مع 18 نجمة",
    starsCount: 18,
    description: "جناحان ذهبيان ملكيان ممتدان على الجانبين كأجنحة ملائكة الرحمة، مع 18 كوكباً وهاجاً.",
  },
  {
    id: "frm-stars-mihrab",
    type: "frame",
    label: "إطار محراب القبة النبوية والمآذن",
    value: "frame-stars-mihrab",
    cost: 950000,
    tier: "legendary",
    badge: "محراب وقبة مع 16 نجمة",
    starsCount: 16,
    description: "قوس محراب إسلامي تعلوه قبة خضراء ومئذنتان مذهبتان على الجانبين مع 16 نجمة زمردية.",
  },
  {
    id: "frm-stars-aurora",
    type: "frame",
    label: "إطار شفق الأورورا الكوني",
    value: "frame-stars-aurora",
    cost: 1200000,
    tier: "legendary",
    badge: "شفق كوني مع 20 نجمة",
    starsCount: 20,
    description: "أمواج الشفق القطبي الساحرة بين الزمرد والفيروز والأرجوان تحيط بوجه البطل مع 20 ماسة ساطعة.",
  },
  {
    id: "frm-stars-mushaf",
    type: "frame",
    label: "إطار مصحف الفتح ونور الآيات",
    value: "frame-stars-mushaf",
    cost: 1500000,
    tier: "legendary",
    badge: "مصحف الفتح مع 24 نجمة",
    starsCount: 24,
    description: "مصحف مذهب مفتوح يستقر أسفل الإطار وتشع منه أنوار التلاوة محاطاً بـ 24 نجمة ملكية.",
  },
  {
    id: "frm-stars-fajr",
    type: "frame",
    label: "إطار شمس الفرقان الأعظم",
    value: "frame-stars-fajr",
    cost: 2000000,
    tier: "legendary",
    badge: "شمس الفرقان مع 28 نجمة",
    starsCount: 28,
    description: "الإطار الأسطوري الأعلى في تاريخ التطبيق: 28 نجمة من الذهب والماس مع هالة إشعاع شمسية خيالية!",
  },
  {
    id: "frm-stars-kaaba",
    type: "frame",
    label: "إطار النور المكي الذهبي",
    value: "frame-stars-kaaba",
    cost: 45000,
    tier: "diamond",
    badge: "14 نجمة مكيّة",
    starsCount: 14,
    description: "طوق أسود وذهبي ملكي مستوحى من كسوة الكعبة المشرفة مع 14 نجمة ذهبية وزمردية.",
  },
  {
    id: "frm-stars-aqua",
    type: "frame",
    label: "إطار بحر اللؤلؤ والمرجان",
    value: "frame-stars-aqua",
    cost: 80000,
    tier: "diamond",
    badge: "16 نجمة لؤلؤية",
    starsCount: 16,
    description: "أمواج الفيروز ولآلئ البحر الصافية في طوق بحري متلألئ بـ 16 نجمة مشرقة.",
  },
  {
    id: "frm-stars-andalus-rose",
    type: "frame",
    label: "إطار الياقوت الأندلسي الملكي",
    value: "frame-stars-andalus-rose",
    cost: 150000,
    tier: "legendary",
    badge: "18 نجمة ياقوتية",
    starsCount: 18,
    description: "هندسة أندلسية فاخرة بالياقوت الأحمر والذهب الخالص تحفها 18 نجمة متألقة.",
  },
  {
    id: "frm-stars-phoenix",
    type: "frame",
    label: "إطار لهيب الهمة والعنقاء",
    value: "frame-stars-phoenix",
    cost: 300000,
    tier: "legendary",
    badge: "22 نجمة متوهجة",
    starsCount: 22,
    description: "هالة نارية ذهبية وهلالان مضيئان يحيطان بالبطل مع 22 نجمة متوهجة بالهمة.",
  },
];

export const SHOP_ITEMS: ShopItem[] = [...SHOP_AVATARS, ...SHOP_COLORS, ...SHOP_FRAMES];

/** تنقية وتصحيح قيمة النقاط لضمان عدم تلفها أو تحولها لأرقام غير منتهية */
export const sanitizeCoins = (val: unknown): number => {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n) || isNaN(n) || n < 0) return 0;
  return Math.min(100_000_000, Math.floor(n));
};

/** أصغر سنّ يُسمح فيه بدخول الألعاب — ٥ سنوات فأقل ممنوع، وتفتح من ٦ سنوات. */
export const MIN_GAMES_AGE = 6;

/** يحسب العمر بالسنوات من تاريخ الميلاد (YYYY-MM-DD)، أو null إن كان التاريخ غير صالح. */
export const ageFromBirthDate = (birthDate?: string): number | null => {
  if (!birthDate) return null;
  const d = new Date(birthDate);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const monthDiff = now.getMonth() - d.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < d.getDate())) age--;
  return age >= 0 ? age : null;
};

/** عمر الملف الفعلي: يُحسب من تاريخ الميلاد إن وُجد، وإلّا العمر المخزَّن. */
export const profileAge = (p?: KidsProfile | null): number => {
  const target = p || getProfile();
  return ageFromBirthDate(target.birthDate) ?? target.age;
};

/** هل بلغ الطفل سنّ فتح الألعاب؟ (٦ سنوات فأكثر — ٥ سنوات فأقل ممنوع) */
export const gamesAgeAllowed = (p?: KidsProfile | null): boolean => isAppGuideActive() || profileAge(p) >= MIN_GAMES_AGE;

/** عدّ الأيام المتبقية حتى بلوغ سنّ فتح الألعاب — لعرضها للطفل الصغير. */
export const fifthBirthdayCountdown = (birthDate?: string): number | null => {
  if (!birthDate) return null;
  const d = new Date(birthDate);
  if (Number.isNaN(d.getTime())) return null;
  const fifth = new Date(d.getFullYear() + MIN_GAMES_AGE, d.getMonth(), d.getDate());
  return Math.max(0, Math.ceil((fifth.getTime() - Date.now()) / 86_400_000));
};

/** تنسيق عدد النجوم بطريقة جمالية واضحة */
export const formatCoins = (c: number | string): string => {
  return sanitizeCoins(c).toLocaleString("en-US");
};

/** كل مفاتيح الوجوه الصالحة (للتحقّق وترقية القيم القديمة/الإيموجي). */
export const ALL_AVATAR_KEYS = [...KID_AVATARS, ...SHOP_AVATARS.map(a => a.value)];

const today = () => new Date().toDateString();
const newId = (): string => {
  try { if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID(); } catch { /* ignore */ }
  return "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
};

const upsert = (key: string, value: unknown) => {
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  if (!hasValidSupabaseKey()) return;
  // حزمة Supabase تُحمَّل هنا فقط (بعد الإقلاع) ولا تدخل في التحميل الأول للتطبيق
  void import("../lib/supabase")
    .then(({ supabase }) => supabase.from("store").upsert({ key, value }))
    .then(() => {}, () => {});
};

const normalize = (p: Partial<KidsProfile>, i = 0): KidsProfile => {
  const pid = p.id || newId();
  let avatarVal = p.avatar;
  if (typeof window !== "undefined" && (!avatarVal || !avatarVal.startsWith("data:"))) {
    try {
      const savedLocal = localStorage.getItem(`mushaf:localChildPhoto:${pid}`);
      if (savedLocal && savedLocal.startsWith("data:image/")) {
        avatarVal = savedLocal;
      }
    } catch { /* ignore */ }
  }
  const isAllowedAvatar =
    typeof avatarVal === "string" &&
    (avatarVal.startsWith("data:image/") || ALL_AVATAR_KEYS.includes(avatarVal));

  return {
    ...DEFAULT_PROFILE,
    ...p,
    id: pid,
    gender: p.gender || "boy",
    frame: p.frame || "frame-starter-stars",
    // الحفاظ على الصور المرفوعة محلياً (data:image/) أو مفاتيح الشخصيات الصالحة
    avatar: isAllowedAvatar
      ? avatarVal!
      : (p.gender === "girl" ? KID_AVATARS_GIRL[0] : KID_AVATARS_BOY[0]),
    color: p.color || KID_COLORS[i % KID_COLORS.length],
    coins: sanitizeCoins(p.coins),
    inventory: Array.isArray(p.inventory) ? p.inventory : [],
    currentSurah: typeof p.currentSurah === "number" ? p.currentSurah : 0,
    // تاريخ الميلاد هو المصدر: العمر يُحدَّث تلقائياً كل عام في يوم الميلاد
    birthDate: ageFromBirthDate(p.birthDate) !== null ? p.birthDate : undefined,
    age: ageFromBirthDate(p.birthDate) ?? (typeof p.age === "number" ? p.age : DEFAULT_PROFILE.age),
  };
};

/* ---------------- الترقية من النسخة القديمة (ملف واحد) ---------------- */
let migrated = false;
const ensureMigrated = () => {
  if (migrated || typeof window === "undefined") return;
  migrated = true;
  try {
    if (localStorage.getItem(PROFILES_KEY)) return;       // بالفعل بالنسخة الجديدة
    const legacy = localStorage.getItem(LEGACY_PROFILE_KEY);
    if (!legacy) return;                                  // مستخدم جديد — يُنشئ عبر الترحيب
    const old = JSON.parse(legacy);
    const id = "p1";
    const prof = normalize({ ...old, id });
    localStorage.setItem(PROFILES_KEY, JSON.stringify([prof]));
    localStorage.setItem(ACTIVE_KEY, id);
    const lp = localStorage.getItem(LEGACY_PROGRESS_KEY);
    if (lp) localStorage.setItem(progKey(id), lp);
    const lh = localStorage.getItem(LEGACY_HISTORY_KEY);
    if (lh) localStorage.setItem(histKey(id), lh);
    if (!localStorage.getItem(APPMODE_KEY)) localStorage.setItem(APPMODE_KEY, kidsHidden() ? "parent" : "kids");
    upsert(PROFILES_KEY, [prof]);
    upsert(ACTIVE_KEY, id);
  } catch { /* ignore */ }
};

/* ---------------- وضع التطبيق ---------------- */
export const getAppMode = (): AppMode => {
  if (typeof window === "undefined") return "kids";
  ensureMigrated();
  try {
    const m = localStorage.getItem(APPMODE_KEY);
    if (m === "parent" || m === "kids") return m;
    return kidsHidden() ? "parent" : "kids";
  } catch { return "kids"; }
};
export const setAppMode = (m: AppMode) => {
  if (typeof window === "undefined") return;
  try { localStorage.setItem(APPMODE_KEY, m); } catch { /* ignore */ }
  upsert(APPMODE_KEY, m);
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:appmode"));
};
/** إخفاء كامل لركن الأطفال والألعاب (زرّ المالك) — يُخفي كل ما يخصّ الأطفال في كل التطبيق. */
const HIDEKIDS_KEY = "mushaf:hideKids";
export const kidsHidden = (): boolean => {
  if (typeof window === "undefined") return false;
  try { return localStorage.getItem(HIDEKIDS_KEY) === "1"; } catch { return false; }
};
export const setKidsHidden = (on: boolean) => {
  if (typeof window === "undefined") return;
  if (!on && isPureModePermanent()) return; // قرار نهائي: لا إعادة لإظهار ركن الأطفال
  try { localStorage.setItem(HIDEKIDS_KEY, on ? "1" : "0"); } catch { /* ignore */ }
  window.dispatchEvent(new Event("mushaf:appmode"));   // يحدّث القارئ وصفحة السماع فوراً
};

/** علامة الوضع العادي الصارم - يمنع أي وصول للأطفال تماماً (حتى في وضع المطور) */
const PURE_MODE_KEY = "mushaf:pureMode";
/** قرار نهائي: بعد تأكيد «تلاوات فقط» في التهيئة الأولى لا يُسمح بالرجوع عنه أبداً. */
const PURE_LOCK_KEY = "mushaf:pureModePermanent";
export const isPureModePermanent = (): boolean => {
  if (typeof window === "undefined") return false;
  try { return localStorage.getItem(PURE_LOCK_KEY) === "1"; } catch { return false; }
};
export const lockPureModePermanently = (): void => {
  if (typeof window === "undefined") return;
  try { localStorage.setItem(PURE_LOCK_KEY, "1"); } catch { /* ignore */ }
  window.dispatchEvent(new Event("mushaf:appmode"));
};
export const isPureMode = (): boolean => {
  if (typeof window === "undefined") return false;
  try { return localStorage.getItem(PURE_MODE_KEY) === "1" || isPureModePermanent(); } catch { return isPureModePermanent(); }
};
export const setPureMode = (on: boolean) => {
  if (typeof window === "undefined") return;
  try {
    if (!on && isPureModePermanent()) return; // قرار نهائي: لا رجوع عن وضع التلاوات فقط
    localStorage.setItem(PURE_MODE_KEY, on ? "1" : "0");
    // عند تفعيل الوضع العادي، نفعّل أيضاً إخفاء الأطفال
    if (on) setKidsHidden(true);
  } catch { /* ignore */ }
  window.dispatchEvent(new Event("mushaf:appmode"));
};

/** هل ركن الأطفال مُفعَّل؟ يختلف حسب وضع التطبيق:
 * - الوضع العادي الصارم (pure): مغلق دائماً بغض النظر عن الوضع
 * - وضع الأطفال (kids): مفتوح دائماً
 * - وضع ولي الأمر (parent): مفتوح في وضع التنقل المرن، مغلق في الوضع العادي الصارم
 * - وضع التنقل المرن (flexible) أو غير المحدد: مفتوح إذا لم يخفيه المالك
 */
export const kidsEnabled = (): boolean => {
  if (isPureMode()) return false; // الوضع العادي الصارم: لا أطفال أبداً
  if (!kidsHidden()) return true; // الأطفال غير مخفيين: مفتوح (في جميع الأوضاع بما فيها parent والتنقل المرن والأطفال)
  return false; // الأطفال مخفيين: مغلق
};

/** يُمنع الوصول لصفحات الأطفال (ألعاب/متجر/لوحة/اختيار) للمستخدمين عند إخفائها.
 *  في الوضع العادي (pure): يمنع الوصول تماماً حتى في وضع المطور.
 *  في وضع التنقل المرن: يُسمح للمالك بدخولها للتجربة والاختبار. */
export const kidsRouteBlocked = (): boolean => {
  if (isAppGuideActive()) return false; // أثناء جولة شرح التطبيق: تُفتح الأقسام للعرض فقط
  // في الوضع العادي: منع كامل حتى في وضع المطور
  if (isPureMode()) return true;
  // في وضع التنقل المرن أو وضع الأطفال: يُسمح للمالك بالدخول للتجربة
  const mode = getAppMode();
  if (mode === "parent" || mode === "kids") return false;
  // وإلا نستخدم المنطق الأصلي: إذا كان الأطفال مخفيين وليس في وضع المطور
  return kidsHidden() && !isMushafDevEnabled();
};

/* ---------------- إدارة الملفّات ---------------- */
const LOCAL_PHOTO_PREFIX = "mushaf:localChildPhoto:";
const localPhotoKey = (id: string) => `${LOCAL_PHOTO_PREFIX}${id}`;

/** إزالة صور الأطفال المرفوعة (data:) قبل المزامنة مع السيرفر لحماية خصوصية الطفل. */
const stripLocalPhotosForCloud = (arr: KidsProfile[]): KidsProfile[] =>
  arr.map((p) => {
    if (typeof p.avatar === "string" && p.avatar.startsWith("data:")) {
      return {
        ...p,
        avatar: p.gender === "girl" ? KID_AVATARS_GIRL[0] : KID_AVATARS_BOY[0],
      };
    }
    return p;
  });

const persistProfiles = (arr: KidsProfile[]) => {
  try {
    arr.forEach((p) => {
      if (p.id && typeof p.avatar === "string" && p.avatar.startsWith("data:")) {
        localStorage.setItem(localPhotoKey(p.id), p.avatar);
      }
    });
  } catch { /* ignore */ }
  localStorage.setItem(PROFILES_KEY, JSON.stringify(arr));
  upsert(PROFILES_KEY, stripLocalPhotosForCloud(arr));
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:activeprofile"));
};

export const getProfiles = (): KidsProfile[] => {
  if (typeof window === "undefined") return [];
  ensureMigrated();
  try { const r = localStorage.getItem(PROFILES_KEY); const v = r ? JSON.parse(r) : []; return Array.isArray(v) ? v.map((p, i) => normalize(p, i)) : []; } catch { return []; }
};

export const getActiveId = (): string => {
  if (typeof window === "undefined") return "";
  ensureMigrated();
  try {
    const id = localStorage.getItem(ACTIVE_KEY) || "";
    const profs = getProfiles();
    if (id && profs.some(p => p.id === id)) return id;
    return profs[0]?.id || "";
  } catch { return ""; }
};

export const setActiveProfile = (id: string) => {
  if (typeof window === "undefined") return;
  try { localStorage.setItem(ACTIVE_KEY, id); } catch { /* ignore */ }
  upsert(ACTIVE_KEY, id);
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:activeprofile"));
};

/** الملف النشِط (أو افتراضي إن لم يوجد أي ملف بعد). */
export const getProfile = (): KidsProfile => {
  const profs = getProfiles();
  const id = getActiveId();
  return profs.find(p => p.id === id) || profs[0] || DEFAULT_PROFILE;
};

/** يُنشئ ملف الطفل الافتراضي إن لم تكن هناك ملفات بعد.
 *  يُستدعى مرّة واحدة عند فتح شاشة اختيار الملفات لأول مرة. */
export const ensureDefaultProfiles = (): boolean => {
  if (typeof window === "undefined") return false;
  ensureMigrated();
  const existing = getProfiles();
  if (existing.length > 0) return false;
  const child = normalize({
    id: "default-child",
    name: "طفلي",
    gender: "boy",
    avatar: KID_AVATARS_BOY[0],
    goalMinutes: 5,
    coins: 0,
    age: 7,
  }, 0);









  persistProfiles([child]);
  setActiveProfile(child.id);
  return true;
};

/** يُنشئ ملف طفل جديداً ويُرجعه (ويجعله نشِطاً إن لم يكن هناك ملف نشِط). */
export const addProfile = (partial: Partial<KidsProfile> = {}): KidsProfile => {
  const profs = getProfiles();
  const prof = normalize({ ...partial, id: partial.id || newId() }, profs.length);
  const next = [...profs, prof];
  persistProfiles(next);
  if (!getActiveId()) setActiveProfile(prof.id);
  return prof;
};

/** يحدّث ملفاً بالمعرّف. */
export const updateProfile = (id: string, patch: Partial<KidsProfile>) => {
  const next = getProfiles().map(p => (p.id === id ? { ...p, ...patch, id } : p));
  persistProfiles(next);
};

/** حفظ ملف كامل (يطابق بالمعرّف، أو يحدّث النشِط إن لم يحمل معرّفاً). */
export const saveProfile = (p: KidsProfile) => {
  if (typeof window === "undefined") return;
  const id = p.id || getActiveId();
  const profs = getProfiles();
  let next: KidsProfile[];
  if (profs.some(x => x.id === id)) next = profs.map(x => (x.id === id ? { ...p, id } : x));
  else next = [...profs, normalize({ ...p, id: id || newId() }, profs.length)];
  persistProfiles(next);
};

/** يحذف ملفاً (مع تقدّمه وتاريخه)، ويصلح النشِط إن لزم. */
export const removeProfile = (id: string) => {
  const next = getProfiles().filter(p => p.id !== id);
  persistProfiles(next);
  try {
    localStorage.removeItem(progKey(id));
    localStorage.removeItem(histKey(id));
    localStorage.removeItem(localPhotoKey(id));
  } catch { /* ignore */ }
  if (getActiveId() === id) setActiveProfile(next[0]?.id || "");
};

/* ---------------- التقدّم اليومي (لكل ملف) ---------------- */
const freshProgress = (): KidsProgress => ({ date: today(), minutes: 0, unlocked: false, played: 0, playExpired: false });

export const getHistory = (): DayLog[] => {
  if (typeof window === "undefined") return [];
  const id = getActiveId(); if (!id) return [];
  try { const r = localStorage.getItem(histKey(id)); const v = r ? JSON.parse(r) : []; return Array.isArray(v) ? v : []; } catch { return []; }
};

const archive = (id: string, p: KidsProgress) => {
  if ((p.minutes || 0) <= 0 && (p.played || 0) <= 0) return;
  let h: DayLog[] = [];
  try { const r = localStorage.getItem(histKey(id)); const v = r ? JSON.parse(r) : []; h = Array.isArray(v) ? v : []; } catch { /* ignore */ }
  h = h.filter(d => d.date !== p.date);
  h.unshift({ date: p.date, minutes: p.minutes || 0, played: p.played || 0 });
  const trimmed = h.slice(0, 30);
  localStorage.setItem(histKey(id), JSON.stringify(trimmed));
  upsert(histKey(id), trimmed);
};

export const getProgress = (): KidsProgress => {
  if (typeof window === "undefined") return freshProgress();
  const id = getActiveId(); if (!id) return freshProgress();
  try {
    const r = localStorage.getItem(progKey(id)); const p = r ? JSON.parse(r) : null;
    if (p && p.date === today()) {
      const limit = getProfile().playMinutes;
      const playExpired = limit > 0 && p.played >= limit;
      return { ...freshProgress(), ...p, playExpired };
    }
    if (p && p.date && p.date !== today()) archive(id, { ...freshProgress(), ...p }); // أرشف يوم أمس
  } catch { /* ignore */ }
  return freshProgress();
};

const saveProgress = (p: KidsProgress) => {
  if (typeof window === "undefined") return;
  const id = getActiveId(); if (!id) return;
  localStorage.setItem(progKey(id), JSON.stringify(p));
  upsert(progKey(id), p);
};

/** يضيف دقائق قراءة؛ يُرجع التقدّم المحدَّث وهل فُتحت الألعاب الآن. */
export const addReadingMinutes = (mins: number): { progress: KidsProgress; justUnlocked: boolean } => {
  const cur = getProgress();
  const goal = getProfile().goalMinutes;
  const minutes = Math.round((cur.minutes + mins) * 10) / 10;
  const unlocked = cur.unlocked || minutes >= goal;
  const justUnlocked = unlocked && !cur.unlocked;
  const progress: KidsProgress = { ...cur, minutes, unlocked };
  saveProgress(progress);
  // تغذية التقرير الأسبوعي: دقائق تلاوة مؤرّخة لملف الطفل النشِط
  if (mins > 0) logActivity("minutes", mins, getActiveId());
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("mushaf:reading_progress", { detail: progress }));
    if (justUnlocked) window.dispatchEvent(new Event("mushaf:games_unlocked"));
  }
  return { progress, justUnlocked };
};

/** يضيف دقائق لعب؛ عند بلوغ الحدّ يُقفل اللعب حتى يأذن ولي الأمر. */
export const addPlayMinutes = (mins: number): { progress: KidsProgress; justExpired: boolean } => {
  const cur = getProgress();
  const limit = getProfile().playMinutes;
  const played = Math.round((cur.played + mins) * 10) / 10;
  const playExpired = limit > 0 && played >= limit;
  const justExpired = playExpired && !cur.playExpired;
  const progress: KidsProgress = { ...cur, played, playExpired };
  saveProgress(progress);
  // تغذية التقرير الأسبوعي: دقائق اللعب مؤرّخة لملف الطفل النشِط
  if (mins > 0) logActivity("games", mins, getActiveId());
  if (justExpired && typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:play_expired"));
  return { progress, justExpired };
};

/** يأذن ولي الأمر بمزيد من اللعب (يُصفّر عدّاد اللعب). */
export const grantMorePlay = () => {
  const cur = getProgress();
  saveProgress({ ...cur, played: 0, playExpired: false });
};

/** يفتح ولي الأمر الألعاب اليوم فوراً (تجاوز هدف القراءة) ويصفّر عدّاد اللعب. */
export const unlockToday = () => {
  const cur = getProgress();
  saveProgress({ ...cur, unlocked: true, played: 0, playExpired: false });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("mushaf:games_unlocked"));
    window.dispatchEvent(new Event("mushaf:reading_progress"));
  }
};

/**
 * هل الألعاب مقفلة أمام الطفل؟
 * تُقفل إذا لم يكمل دقائق القراءة المقررة (الدرس/الورد اليومي) ولم يأذن ولي الأمر بفتحها،
 * أو إذا انتهى وقت اللعب المسموح به لهذا اليوم.
 */
export const isGamesLocked = (): boolean => {
  if (typeof window === "undefined") return false;
  if (isAppGuideActive()) return false; // أثناء جولة الشرح تُعرض الألعاب بشكلها الكامل
  try {
    const prof = getProfile();
    const prog = getProgress();
    const goal = typeof prof.goalMinutes === "number" && prof.goalMinutes > 0 ? prof.goalMinutes : 5;
    const read = prog.minutes || 0;
    // إذا انتهى وقت اللعب المسموح
    if (prog.playExpired) return true;
    // إذا فُتحت الألعاب بإذن مسبق اليوم أو باكتمال الهدف ولم ينتهِ الوقت
    if (prog.unlocked) return false;
    // القفل مفعل طالما أن دقائق القراءة أقل من الهدف المحدد
    return read < goal;
  } catch {
    return false;
  }
};

/** الدقائق المتبقية على فتح الألعاب */
export const getRemainingStudyMinutes = (): number => {
  try {
    const prof = getProfile();
    const prog = getProgress();
    const goal = typeof prof.goalMinutes === "number" && prof.goalMinutes > 0 ? prof.goalMinutes : 5;
    const read = prog.minutes || 0;
    return Math.max(0, Math.round((goal - read) * 10) / 10);
  } catch {
    return 0;
  }
};

/** يعيد ضبط تقدم اليوم للطفل المفعّل (يقرأ واللعب) — بالإضافة إلى مسح الساعة. */
export const resetProgress = () => {
  if (typeof window !== "undefined") {
    const id = getActiveId();
    if (id) localStorage.removeItem(progKey(id));
    window.dispatchEvent(new Event("mushaf:reading_progress"));
  }
};

/* ---------------- النقاط (النجوم) والمتجر ---------------- */
export const getCoins = (): number => sanitizeCoins(getProfile().coins);

/** يضيف نقاطاً للملف النشِط (تُكتسب من الألعاب). */
export const addCoins = (n: number) => {
  const id = getActiveId(); if (!id || !n) return;
  const current = sanitizeCoins(getProfile().coins);
  const next = sanitizeCoins(current + n);
  updateProfile(id, { coins: next });
  // تغذية التقرير الأسبوعي: النجوم المكتسبة فقط (الإضافة الموجبة)
  if (n > 0) logActivity("stars", n, id);
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:coins"));
};

/** يحدد رصيد النقاط للملف النشِط مباشرة (لولي الأمر). */
export const setCoins = (n: number) => {
  const id = getActiveId(); if (!id) return;
  const next = sanitizeCoins(n);
  updateProfile(id, { coins: next });
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:coins"));
};

/** يخصم نقاطاً إن توفّرت؛ يُرجع نجاح العملية. */
export const spendCoins = (n: number): boolean => {
  const id = getActiveId(); const cur = sanitizeCoins(getProfile().coins);
  if (!id || cur < n) return false;
  updateProfile(id, { coins: cur - n });
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:coins"));
  return true;
};

export const FREE_STAR_FRAMES = [
  "frm-starter-stars", "frame-starter-stars", "frame-none",
  "frm-stars-bronze", "frame-stars-bronze",
  "frm-stars-silver", "frame-stars-silver",
];

export const FREE_AVATAR_VALUES = [
  "img-boy-scholar", "img-girl-scholar",
  "img-boy-1", "img-boy-2", "img-boy-3",
  "img-girl-1", "img-girl-2", "img-girl-3",
];

export const FREE_ITEM_IDS = [
  ...FREE_STAR_FRAMES,
  ...FREE_AVATAR_VALUES,
  "free-boy-scholar", "free-girl-scholar",
  "av-img-boy-1", "av-img-boy-2", "av-img-boy-3",
  "av-img-girl-1", "av-img-girl-2", "av-img-girl-3",
];

export const getInventory = (): string[] => getProfile().inventory || [];
export const ownItem = (itemId: string): boolean => {
  if (FREE_ITEM_IDS.includes(itemId)) return true;
  return getInventory().includes(itemId);
};

/** يتحقق إن كان إطار الصورة الشخصية مملوكاً للملف */
export const isFrameOwnedByProfile = (frameVal: string, p?: KidsProfile | null): boolean => {
  if (FREE_STAR_FRAMES.includes(frameVal) || FREE_STAR_FRAMES.includes("frm-" + frameVal)) return true;
  const target = p || getProfile();
  if (!target) return false;
  if (target.frame === frameVal) return true;
  const inv = target.inventory || [];
  const mappedId = frameVal.replace(/^frame-/, "frm-");
  return inv.includes(frameVal) || inv.includes("frm-" + frameVal) || inv.includes(mappedId);
};

/** يتحقق إن كانت الشخصية الرمزية مملوكة للملف (مجانية أساسية، أو حالية، أو مشتراة في الحقيبة، أو صورة مرفوعة خاصة) */
export const isAvatarOwnedByProfile = (avatarVal: string, p?: KidsProfile | null): boolean => {
  if (!avatarVal) return false;
  // الصور المرفوعة الخاصة والصور المباشرة مملوكة دائماً لصاحبها
  if (
    avatarVal.startsWith("data:") ||
    avatarVal.startsWith("blob:") ||
    avatarVal.startsWith("http://") ||
    avatarVal.startsWith("https://") ||
    avatarVal.startsWith("/uploads/")
  ) {
    return true;
  }
  if (KID_AVATARS.includes(avatarVal) || FREE_AVATAR_VALUES.includes(avatarVal)) return true;
  const target = p || getProfile();
  if (!target) return false;
  if (target.avatar === avatarVal) return true;
  const inv = target.inventory || [];
  return inv.includes(avatarVal) || inv.includes("av-" + avatarVal);
};

/** يفتح عنصراً بالمعرّف (زينة أو لعبة) إن لم يكن مملوكاً وتوفّرت نقاط كافية. */
export const unlockItem = (itemId: string, cost: number): boolean => {
  const id = getActiveId(); if (!id) return false;
  if (ownItem(itemId)) return true;
  if (cost > 0 && !spendCoins(cost)) return false;
  updateProfile(id, { inventory: [...getInventory(), itemId] });
  if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:coins"));
  return true;
};

/** يشتري عنصر متجر (زينة). */
export const buyItem = (item: ShopItem): boolean => unlockItem(item.id, item.cost);

export const equipAvatar = (avatar: string) => { const id = getActiveId(); if (id) { updateProfile(id, { avatar }); if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:activeprofile")); } };
export const equipColor = (color: string) => { const id = getActiveId(); if (id) { updateProfile(id, { color }); if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:activeprofile")); } };
export const equipFrame = (frame: string) => { const id = getActiveId(); if (id) { updateProfile(id, { frame }); if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:activeprofile")); } };

export const setCurrentSurah = (surahNumber: number) => {
  const id = getActiveId();
  if (id) {
    updateProfile(id, { currentSurah: surahNumber });
    if (typeof window !== "undefined") window.dispatchEvent(new Event("mushaf:activeprofile"));
  }
};

/* ---------------- المزامنة من السيرفر ---------------- */
export const syncKidsProfileFromServer = async () => {
  if (typeof window === "undefined" || !hasValidSupabaseKey()) return;
  try {
    const { supabase } = await import("../lib/supabase");
    const { data } = await supabase.from("store").select("key,value").in("key", [PROFILES_KEY, APPMODE_KEY, ACTIVE_KEY]);
    (data || []).forEach((row: { key: string; value: unknown }) => {
      if (row.value == null) return;
      if (row.key === APPMODE_KEY || row.key === ACTIVE_KEY) {
        localStorage.setItem(row.key, String(row.value));
      } else if (row.key === PROFILES_KEY && Array.isArray(row.value)) {
        // الحفاظ على صور الأطفال المحلية وعدم استبدالها أثناء المزامنة من السيرفر
        const restored = (row.value as Partial<KidsProfile>[]).map((rp) => {
          const pid = typeof rp.id === "string" ? rp.id : "";
          const localPhoto = pid ? localStorage.getItem(localPhotoKey(pid)) : null;
          if (localPhoto && localPhoto.startsWith("data:")) {
            return { ...rp, avatar: localPhoto };
          }
          return rp;
        });
        localStorage.setItem(row.key, JSON.stringify(restored));
      } else {
        localStorage.setItem(row.key, JSON.stringify(row.value));
      }
    });
    // تقدّم/تاريخ كل ملف
    const profs = getProfiles();
    for (const p of profs) {
      const { data: d2 } = await supabase.from("store").select("key,value").in("key", [progKey(p.id), histKey(p.id)]);
      (d2 || []).forEach((row: { key: string; value: unknown }) => { if (row.value != null) localStorage.setItem(row.key, JSON.stringify(row.value)); });
    }
  } catch (e) { console.debug("sync kids info:", e); }
};
