/**
 * تهيئة مشروع Supabase كاملة عبر Management API (بديل عن Supabase CLI التي تنهار على هذا الجهاز):
 *   ١) إنشاء المخطط من supabase/full_schema.sql
 *   ٢) ضبط سرّ RESEND_API_KEY (إن وُجد المفتاح)
 *   ٢ب) ضبط BREVO_API_KEY و MAIL_FROM (إن وُجد .brevo-key — للإرسال بلا نطاق)
 *   ٣) نشر دالة auth-otp
 *
 * الاستخدام — ضع الملفَّين (سطر واحد في كل ملف، وليسا في git):
 *   .supabase-token  →  Personal Access Token من supabase.com/dashboard/account/tokens
 *   .resend-key      →  مفتاح Resend (re_...)
 * ثم:
 *   node tools/deploy-auth-otp.mjs
 */
import { readFileSync, existsSync } from "node:fs";

const PROJECT_REF = "mqpsclexqeietzsursjj";
const API = "https://api.supabase.com/v1";

const readIfPresent = (path) => (existsSync(path) ? readFileSync(path, "utf8").trim() : "");

const token = process.env.SUPABASE_ACCESS_TOKEN?.trim() || readIfPresent(".supabase-token");
if (!token) {
  console.error("✖ ضع Personal Access Token في الملف .supabase-token (أو في SUPABASE_ACCESS_TOKEN).");
  process.exit(1);
}
const auth = { Authorization: `Bearer ${token}` };

// ٠) التحقق من صلاحية التوكن والوصول للمشروع
const projectRes = await fetch(`${API}/projects/${PROJECT_REF}`, { headers: auth });
if (!projectRes.ok) {
  console.error(`✖ التوكن لا يصل إلى المشروع ${PROJECT_REF} (${projectRes.status}).`);
  process.exit(1);
}
const project = await projectRes.json();
console.log(`✔ المشروع: ${project.name} (${project.region}) — ${project.status}`);

// ١) المخطط
const schema = readFileSync("supabase/full_schema.sql", "utf8");
const schemaRes = await fetch(`${API}/projects/${PROJECT_REF}/database/query`, {
  method: "POST",
  headers: { ...auth, "Content-Type": "application/json" },
  body: JSON.stringify({ query: schema, read_only: false }),
});
if (!schemaRes.ok) {
  console.error(`✖ إنشاء المخطط فشل (${schemaRes.status}): ${(await schemaRes.text()).slice(0, 600)}`);
  process.exit(1);
}
console.log("✔ المخطط: full_schema.sql");

// ٢) سرّ Resend (المفتاح لا يُطبع أبداً)
const resendKey = process.env.RESEND_API_KEY?.trim() || readIfPresent(".resend-key");
if (!resendKey) {
  console.warn("⚠ لا يوجد .resend-key — سأكمل النشر بلا مفتاح؛ الإرسال سيردّ «خدمة البريد غير مُعدّة».");
} else {
  const secretRes = await fetch(`${API}/projects/${PROJECT_REF}/secrets`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify([{ name: "RESEND_API_KEY", value: resendKey }]),
  });
  if (!secretRes.ok) {
    console.error(`✖ ضبط السرّ فشل (${secretRes.status}): ${(await secretRes.text()).slice(0, 400)}`);
    process.exit(1);
  }
  console.log("✔ ضبط السرّ RESEND_API_KEY");
}

// ٢ب) Brevo بمُرسِل واحد مُوثَّق — إرسال إلى أي بريد بلا نطاق
const brevoKey = process.env.BREVO_API_KEY?.trim() || readIfPresent(".brevo-key");
if (brevoKey) {
  const from = process.env.MAIL_FROM?.trim() || readIfPresent(".mail-from");
  if (!from) {
    console.error("✖ يوجد .brevo-key لكن لا يوجد .mail-from (مثال: Mushaf <you@gmail.com>).");
    process.exit(1);
  }
  const secrets = [
    { name: "BREVO_API_KEY", value: brevoKey },
    { name: "MAIL_FROM", value: from },
  ];
  const brevoRes = await fetch(`${API}/projects/${PROJECT_REF}/secrets`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify(secrets),
  });
  if (!brevoRes.ok) {
    console.error(`✖ ضبط أسرار Brevo فشل (${brevoRes.status}): ${(await brevoRes.text()).slice(0, 400)}`);
    process.exit(1);
  }
  console.log("✔ ضبط السرّين BREVO_API_KEY و MAIL_FROM (Brevo سيكون المُرسِل)");
}

// ٣) نشر الدالة (نقطة النشر الرسمية: multipart مع metadata + file)
const content = readFileSync("supabase/functions/auth-otp/index.ts", "utf8");
const form = new FormData();
form.append(
  "metadata",
  JSON.stringify({ entrypoint_path: "index.ts", name: "auth-otp", verify_jwt: false }),
);
form.append("file", new Blob([content], { type: "application/typescript" }), "index.ts");

const deployRes = await fetch(`${API}/projects/${PROJECT_REF}/functions/deploy?slug=auth-otp`, {
  method: "POST",
  headers: auth,
  body: form,
});
if (!deployRes.ok) {
  console.error(`✖ النشر فشل (${deployRes.status}): ${(await deployRes.text()).slice(0, 600)}`);
  process.exit(1);
}
const deployed = await deployRes.json();
console.log(`✔ نُشرت الدالة auth-otp (version ${deployed?.version ?? "?"}, verify_jwt ${deployed?.verify_jwt})`);
