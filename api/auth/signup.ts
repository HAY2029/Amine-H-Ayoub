import { getDb, firstRow } from "../_db";
import crypto from "crypto";
import { withJsonErrors } from "../_http";

async function ensureTables(db: any) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      email VARCHAR(255) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      salt VARCHAR(64) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS sessions (
      token VARCHAR(128) PRIMARY KEY,
      user_id BIGINT NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

async function handler(req: any, res: any) {
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Method not allowed" });
  try {
    const db = getDb();
    await ensureTables(db);
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!email || !password) return res.status(400).json({ ok: false, error: "Email and password required" });
    if (password.length < 6) return res.status(400).json({ ok: false, error: "Password too short" });

    const salt = crypto.randomBytes(16).toString("hex");
    const passwordHash = hashPassword(password, salt);

    try {
      await db.execute("INSERT INTO users (email, password_hash, salt) VALUES (?, ?, ?)", [email, passwordHash, salt]);
    } catch (e: any) {
      if (String(e?.message || "").toLowerCase().includes("duplicate")) {
        return res.status(409).json({ ok: false, error: "Email already registered" });
      }
      throw e;
    }

    const rows = await db.execute("SELECT id, email FROM users WHERE email = ?", [email]);
    const user = firstRow(rows);
    if (!user || user.id === undefined || user.id === null) {
      return res.status(500).json({ ok: false, error: "تعذّر قراءة بيانات الحساب بعد الإنشاء" });
    }
    const token = crypto.randomBytes(32).toString("hex");
    const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await db.execute("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)", [token, user.id, expires]);

    return res.status(200).json({ ok: true, token, user: { id: String(user.id), email: String(user.email || email) } });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || "Server error" });
  }
}

export default withJsonErrors(handler);
