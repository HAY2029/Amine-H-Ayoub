import { getDb, ensureTables } from "./_db";
import { withJsonErrors } from "./_http";

async function handler(req: any, res: any) {
  try {
    const db = getDb();
    await ensureTables(db);

    if (req.method === "GET") {
      const key = String(req.query?.key || "default");
      const result = await db.execute("SELECT payload, created_at FROM certificates WHERE `key` = ?", [key]);
      const row = result?.rows?.[0] || null;
      return res.status(200).json({ ok: true, data: row?.payload ?? null, createdAt: row?.created_at ?? null });
    }

    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
      const key = String(body.key || "default");
      const payload = body.payload ?? null;
      await db.execute(
        "INSERT INTO certificates (`key`, payload) VALUES (?, ?) ON DUPLICATE KEY UPDATE payload = VALUES(payload)",
        [key, JSON.stringify(payload)]
      );
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ ok: false, error: "Method not allowed" });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || "Server error" });
  }
}

export default withJsonErrors(handler);
