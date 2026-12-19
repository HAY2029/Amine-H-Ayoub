import { getDb, firstRow } from "../_db";
import { withJsonErrors } from "../_http";

async function handler(req: any, res: any) {
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "Method not allowed" });
  try {
    const db = getDb();
    const token = String(req.query?.token || "");
    if (!token) return res.status(401).json({ ok: false, error: "No token" });

    const rows = await db.execute(
      "SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > NOW()",
      [token],
    );
    const user = firstRow(rows);
    if (!user || user.id === undefined || user.id === null) return res.status(401).json({ ok: false, error: "Invalid session" });
    return res.status(200).json({ ok: true, user: { id: String(user.id), email: String(user.email || "") } });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || "Server error" });
  }
}

export default withJsonErrors(handler);
