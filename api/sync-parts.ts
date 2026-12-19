import { getDb, ensureTables } from "./_db";
import { withJsonErrors } from "./_http";

async function handler(req: any, res: any) {
  try {
    const db = getDb();
    await ensureTables(db);

    if (req.method === "GET") {
      const key = String(req.query?.key || "default");
      const result = await db.execute("SELECT payload, updated_at FROM sync_parts WHERE `key` = ?", [key]);
      const row = result?.rows?.[0] || null;
      return res.status(200).json({ ok: true, data: row?.payload ?? null, updatedAt: row?.updated_at ?? null });
    }

    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
      const key = String(body.key || "default");
      const payload = body.payload ?? null;
      await db.execute(
        "INSERT INTO sync_parts (`key`, payload) VALUES (?, ?) ON DUPLICATE KEY UPDATE payload = VALUES(payload), updated_at = CURRENT_TIMESTAMP",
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
