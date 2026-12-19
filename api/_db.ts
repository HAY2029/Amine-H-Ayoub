import { connect } from "@tidbcloud/serverless";

/** تنظيف رابط قاعدة البيانات من علامات التنصيص أو المسافات أو معامل ssl الفارغ. */
export function normalizeDatabaseUrl(raw: string | undefined): string {
  let url = String(raw || "").trim().replace(/^["']+|["']+$/g, "").trim();
  url = url.replace(/[?&]ssl=$/, "").trim();
  return url;
}

export function getDb() {
  const url = normalizeDatabaseUrl(process.env.DATABASE_URL);
  if (!url) throw new Error("DATABASE_URL is not set");
  return connect({ url });
}

export async function ensureTables(db: any) {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS progress (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      \`key\` VARCHAR(255) NOT NULL,
      payload JSON,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uk_progress_key (\`key\`)
    )
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS certificates (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      \`key\` VARCHAR(255) NOT NULL,
      payload JSON,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uk_certificates_key (\`key\`)
    )
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS sync_parts (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      \`key\` VARCHAR(255) NOT NULL,
      payload JSON,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uk_sync_parts_key (\`key\`)
    )
  `);
}

export function send(res: any, status: number, body: any) {
  res.status(status).json(body);
}

/**
 * يستخرج أول صف من نتيجة db.execute.
 * مشغّل TiDB Serverless يُرجع مصفوفة صفوف مباشرة، وبعض المشغّلات تُرجع { rows }.
 */
export function firstRow(result: any): any {
  if (Array.isArray(result)) return result[0] ?? null;
  if (result && Array.isArray(result.rows)) return result.rows[0] ?? null;
  return null;
}
