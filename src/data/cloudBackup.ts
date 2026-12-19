/**
 * حساب المستخدم + النسخة الاحتياطية على الإنترنت (TiDB Cloud).
 */
import {
  buildKidsBackup,
  parseKidsBackup,
  summarizeBackupEntries,
  type KidsBackupFile,
  type KidsBackupSummary,
} from "./kidsBackup";
import { getToken, getCurrentUser, signIn as tidbSignIn, signUp as tidbSignUp, signOut as tidbSignOut, type TiDBUser } from "../services/tidbAuth";

const keyFor = (uid: string) => `mushaf:cloudBackup:v1:${uid}`;

export interface CloudUser {
  id: string;
  email: string;
}

export type CloudResult<T = null> = { ok: true; value: T } | { ok: false; error: string };

export const cloudAvailable = (): boolean => true;

function toCloudUser(u: TiDBUser | null): CloudUser | null {
  return u ? { id: u.id, email: u.email } : null;
}

function arabicAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid credentials")) return "البريد أو كلمة السر غير صحيحة.";
  if (m.includes("already registered") || m.includes("already been")) return "هذا البريد مسجّل بالفعل — استخدم «دخول».";
  if (m.includes("password too short") || m.includes("too short")) return "كلمة السر قصيرة — ٦ أحرف على الأقل.";
  if (m.includes("failed to fetch") || m.includes("network")) return "تعذّر الاتصال بالإنترنت.";
  return message;
}

export async function getCloudUser(): Promise<CloudUser | null> {
  const u = await getCurrentUser();
  return toCloudUser(u);
}

export async function signInCloud(email: string, password: string): Promise<CloudResult> {
  const r = await tidbSignIn(email.trim(), password);
  if (!r.ok) return { ok: false, error: arabicAuthError((r as { error?: string }).error || "") };
  return { ok: true, value: null };
}

export async function signUpCloud(
  email: string,
  password: string,
): Promise<CloudResult<{ needsConfirm: boolean }>> {
  const r = await tidbSignUp(email.trim(), password);
  if (!r.ok) return { ok: false, error: arabicAuthError((r as { error?: string }).error || "") };
  return { ok: true, value: { needsConfirm: false } };
}

export async function signOutCloud(): Promise<void> {
  await tidbSignOut();
}

export interface CloudBackupMeta {
  savedAt: string;
  email: string;
  summary: KidsBackupSummary;
}

async function storeGet(key: string): Promise<any> {
  const res = await fetch(`/api/store?key=${encodeURIComponent(key)}`);
  const data = await res.json();
  if (!res.ok || !data?.ok) throw new Error(data?.error || "store get failed");
  return data.data;
}

async function storeSet(key: string, value: any): Promise<void> {
  const res = await fetch("/api/store", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, value }),
  });
  const data = await res.json();
  if (!res.ok || !data?.ok) throw new Error(data?.error || "store set failed");
}

export async function saveCloudBackup(): Promise<CloudResult<{ savedAt: string }>> {
  const user = await getCloudUser();
  if (!user) return { ok: false, error: "سجّل الدخول بحسابك أولاً." };

  try {
    const file = buildKidsBackup();
    const savedAt = new Date().toISOString();
    const meta: CloudBackupMeta = {
      savedAt,
      email: user.email,
      summary: summarizeBackupEntries(file.entries),
    };
    await storeSet(keyFor(user.id), { file, meta });
    return { ok: true, value: { savedAt } };
  } catch (error) {
    return { ok: false, error: arabicAuthError(error instanceof Error ? error.message : String(error)) };
  }
}

export async function getCloudBackupMeta(): Promise<CloudBackupMeta | null> {
  const user = await getCloudUser();
  if (!user) return null;
  try {
    const data = await storeGet(keyFor(user.id));
    const meta = (data as { meta?: CloudBackupMeta } | null)?.meta;
    return meta && typeof meta.savedAt === "string" ? meta : null;
  } catch {
    return null;
  }
}

export async function loadCloudBackup(): Promise<CloudResult<{ file: KidsBackupFile; meta: CloudBackupMeta | null }>> {
  const user = await getCloudUser();
  if (!user) return { ok: false, error: "سجّل الدخول بحسابك أولاً." };

  try {
    const data = await storeGet(keyFor(user.id));
    const raw = (data as { file?: unknown; meta?: CloudBackupMeta } | null)?.file;
    if (!raw) return { ok: false, error: "لا توجد نسخة محفوظة في هذا الحساب بعد." };

    const parsed = parseKidsBackup(JSON.stringify(raw));
    if (!parsed.ok) return { ok: false, error: "error" in parsed ? parsed.error : "ملف غير صالح." };
    return { ok: true, value: { file: parsed.file, meta: (data as { meta?: CloudBackupMeta })?.meta ?? null } };
  } catch (error) {
    return { ok: false, error: arabicAuthError(error instanceof Error ? error.message : String(error)) };
  }
}
