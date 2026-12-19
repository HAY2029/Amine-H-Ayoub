import { getDb, firstRow } from "./_db";
import { withJsonErrors } from "./_http";

async function ensureTable(db: any) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS store (
      \`key\` VARCHAR(255) PRIMARY KEY,
      value JSON,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
}

async function handler(req: any, res: any) {
  try {
    const db = getDb();
    await ensureTable(db);

    if (req.method === "GET") {
      const key = String(req.query?.key || "");
      if (!key) return res.status(400).json({ ok: false, error: "key required" });
      const rows = await db.execute("SELECT value, updated_at FROM store WHERE `key` = ?", [key]);
      const row = firstRow(rows);
      return res.status(200).json({ ok: true, data: row?.value ?? null, updatedAt: row?.updated_at ?? null });
    }

    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
      const key = String(body.key || "");
      if (!key) return res.status(400).json({ ok: false, error: "key required" });
      const value = body.value ?? null;
      await db.execute(
        "INSERT INTO store (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = CURRENT_TIMESTAMP",
        [key, JSON.stringify(value)],
      );
      return res.status(200).json({ ok: true });
    }

    if (req.method === "DELETE") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
      const key = String(body.key || req.query?.key || "");
      if (!key) return res.status(400).json({ ok: false, error: "key required" });
      await db.execute("DELETE FROM store WHERE `key` = ?", [key]);
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ ok: false, error: "Method not allowed" });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || "Server error" });
  }
}

export default withJsonErrors(handler);
