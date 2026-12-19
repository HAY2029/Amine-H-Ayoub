import { getDb } from "../_db";
import { withJsonErrors } from "../_http";

async function handler(req: any, res: any) {
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Method not allowed" });
  try {
    const db = getDb();
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const token = String(body.token || "");
    if (token) {
      await db.execute("DELETE FROM sessions WHERE token = ?", [token]);
    }
    return res.status(200).json({ ok: true });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || "Server error" });
  }
}

export default withJsonErrors(handler);
