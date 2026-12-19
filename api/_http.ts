/**
 * أدوات استجابة موحّدة لمسارات /api:
 * تضمن أن كل استجابة — نجاح أو خطأ أو استثناء غير متوقع — تكون JSON صالحة
 * بنوع محتوى application/json، فلا ينهار العميل بخطأ «Unexpected end of JSON input».
 */

export function sendJson(res: any, status: number, body: unknown) {
  const payload = body === undefined ? {} : body;
  try {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
  } catch {
    /* ignore */
  }
  try {
    if (typeof res.status === "function") {
      res.status(status);
      if (typeof res.json === "function") {
        res.json(payload);
        return;
      }
    }
  } catch {
    /* ignore */
  }
  try {
    res.statusCode = status;
    if (!res.writableEnded) res.end(JSON.stringify(payload));
  } catch {
    /* ignore */
  }
}

/** يلتف حول معالج الـ API ليحوّل أي استثناء إلى استجابة JSON واضحة. */
export function withJsonErrors(handler: (req: any, res: any) => Promise<any> | any) {
  return async function wrapped(req: any, res: any) {
    try {
      await handler(req, res);
    } catch (err: any) {
      const message = err?.message || "Server error";
      const isDbConfig = String(message).includes("DATABASE_URL");
      if (!res.writableEnded) {
        sendJson(res, isDbConfig ? 503 : 500, {
          ok: false,
          error: isDbConfig ? "خدمة الحساب غير مهيأة: DATABASE_URL غير موجود في .env.local" : message,
        });
      }
    }
  };
}
