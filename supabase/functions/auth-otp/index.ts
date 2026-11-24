/**
 * رمز الدخول بالبريد (OTP) — يعمل على الخادم داخل Supabase، فلا علاقة له بجهاز المستخدم.
 *
 * الإعداد (مرّة واحدة من صاحب المشروع):
 *   supabase secrets set RESEND_API_KEY=re_xxx
 *   supabase secrets set RESEND_FROM="Mushaf <no-reply@yourdomain.com>"   # اختياري
 *   supabase functions deploy auth-otp
 *
 * بدون نطاق (إرسال إلى أي بريد): استخدم Brevo بمُرسِل واحد مُوثَّق (بريدك نفسه):
 *   supabase secrets set BREVO_API_KEY=xkeysib-xxx
 *   supabase secrets set MAIL_FROM="Mushaf <you@gmail.com>"
 * عند وجود BREVO_API_KEY يُستعمل Brevo تلقائياً بدل Resend.
 *
 * الرمز يُولَّد ويُرسل ويُتحقَّق منه هنا فقط؛ الواجهة لا ترى المفتاح ولا تحتفظ بالرمز.
 * يُخزَّن في جدول store بصيغة hash مع صلاحية ١٠ دقائق ومحاولات محدودة.
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const OTP_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 45 * 1000;
const MAX_ATTEMPTS = 5;

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const storeKey = (email: string) => `mushaf:authOtp:v1:${email}`;

const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

async function hashCode(email: string, code: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${email}:${code}:mushaf-otp`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function restBase(): { url: string; headers: Record<string, string> } {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !key) throw new Error("missing supabase service env");
  return {
    url: `${url}/rest/v1/store`,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
  };
}

async function readOtp(email: string): Promise<Record<string, unknown> | null> {
  const { url, headers } = restBase();
  const res = await fetch(`${url}?key=eq.${encodeURIComponent(storeKey(email))}&select=value`, { headers });
  if (!res.ok) return null;
  const rows = await res.json() as Array<{ value?: Record<string, unknown> }>;
  return rows?.[0]?.value ?? null;
}

async function writeOtp(email: string, value: Record<string, unknown>): Promise<void> {
  const { url, headers } = restBase();
  const res = await fetch(`${url}?on_conflict=key`, {
    method: "POST",
    headers: { ...headers, Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key: storeKey(email), value }),
  });
  if (!res.ok) throw new Error(`store write failed: ${res.status}`);
}

async function deleteOtp(email: string): Promise<void> {
  const { url, headers } = restBase();
  await fetch(`${url}?key=eq.${encodeURIComponent(storeKey(email))}`, { method: "DELETE", headers });
}

function emailHtml(code: string, purpose: string): string {
  const title = purpose === "signup" ? "تأكيد إنشاء حسابك" : "رمز تسجيل الدخول";
  return `<!doctype html><html dir="rtl" lang="ar"><body style="margin:0;background:#f6f3ec;font-family:Tahoma,Arial,sans-serif;padding:28px">
  <div style="max-width:480px;margin:0 auto;background:#fffdf8;border:1px solid #e6ddc9;border-radius:18px;padding:26px;text-align:center">
    <h1 style="margin:0 0 8px;font-size:20px;color:#2c2416">${title}</h1>
    <p style="margin:0 0 18px;color:#6b6252;font-size:13px;line-height:1.7">استخدم الرمز التالي لإكمال العملية في تطبيق المصحف. ينتهي بعد ١٠ دقائق.</p>
    <div style="font-size:34px;letter-spacing:10px;font-weight:bold;color:#8a6d2f;direction:ltr;padding:14px 0">${code}</div>
    <p style="margin:16px 0 0;color:#8b8272;font-size:11px;line-height:1.7">إن لم تكن أنت من طلب الرمز فتجاهل هذه الرسالة.</p>
  </div></body></html>`;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method Not Allowed" }, 405);

  try {
    const body = await req.json() as { action?: string; email?: string; code?: string; purpose?: string };
    const email = String(body.email || "").trim().toLowerCase();
    if (!isEmail(email)) return json({ error: "بريد إلكتروني غير صالح." }, 400);

    if (body.action === "send") {
      const purpose = body.purpose === "signup" ? "signup" : "signin";
      const previous = await readOtp(email);
      const createdAt = Number(previous?.createdAt || 0);
      if (createdAt && Date.now() - createdAt < RESEND_COOLDOWN_MS) {
        return json({ error: "أُرسل رمز قبل لحظات — انتظر قليلاً ثم أعد المحاولة." }, 429);
      }

      const resendKey = Deno.env.get("RESEND_API_KEY");
      const brevoKey = Deno.env.get("BREVO_API_KEY");
      if (!resendKey && !brevoKey) return json({ error: "خدمة البريد غير مُعدّة على الخادم." }, 503);

      const code = String(Math.floor(100000 + Math.random() * 900000));
      const html = emailHtml(code, purpose);
      const subject = `رمز الدخول: ${code}`;
      const fromRaw = Deno.env.get("MAIL_FROM") || Deno.env.get("RESEND_FROM") || "Quran App <onboarding@resend.dev>";
      const fromMatch = fromRaw.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
      const fromName = (fromMatch?.[1] || "Quran App").replace(/"/g, "");
      const fromEmail = (fromMatch?.[2] || fromRaw).trim();

      const sent = brevoKey
        ? await fetch("https://api.brevo.com/v3/smtp/email", {
            method: "POST",
            headers: { "api-key": brevoKey, "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({
              sender: { name: fromName, email: fromEmail },
              to: [{ email }],
              subject,
              htmlContent: html,
            }),
          })
        : await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({ from: fromRaw, to: [email], subject, html }),
          });
      if (!sent.ok) {
        console.error("mail provider error", sent.status, await sent.text());
        return json({ error: "تعذّر إرسال البريد — أعد المحاولة لاحقاً." }, 502);
      }

      await writeOtp(email, {
        email,
        purpose,
        hash: await hashCode(email, code),
        createdAt: Date.now(),
        expiresAt: Date.now() + OTP_TTL_MS,
        attempts: 0,
      });
      return json({ success: true });
    }

    if (body.action === "verify") {
      const code = String(body.code || "").replace(/\D/g, "");
      if (code.length !== 6) return json({ error: "الرمز ٦ أرقام." }, 400);

      const record = await readOtp(email);
      if (!record) return json({ error: "لا يوجد رمز لهذا البريد — اطلب رمزاً جديداً." }, 404);
      if (Number(record.expiresAt || 0) < Date.now()) {
        await deleteOtp(email);
        return json({ error: "انتهت صلاحية الرمز — اطلب رمزاً جديداً." }, 410);
      }
      const attempts = Number(record.attempts || 0);
      if (attempts >= MAX_ATTEMPTS) {
        await deleteOtp(email);
        return json({ error: "محاولات كثيرة — اطلب رمزاً جديداً." }, 429);
      }

      const expected = String(record.hash || "");
      if ((await hashCode(email, code)) !== expected) {
        await writeOtp(email, { ...record, attempts: attempts + 1 });
        return json({ error: "الرمز غير صحيح." }, 401);
      }

      // الرمز صالح ولمرة واحدة فقط.
      await deleteOtp(email);
      return json({ success: true });
    }

    return json({ error: "action غير معروف." }, 400);
  } catch (error) {
    console.error("auth-otp error", error);
    return json({ error: "تعذّر تنفيذ الطلب." }, 500);
  }
});
