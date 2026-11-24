/**
 * متى نعرض تسجيل الدخول للحساب السحابي؟
 * مرّتان فقط على هذا الجهاز: عند أول دخول لوضع وليّ الأمر، وعند أول اختيار لملف طفل —
 * وبشرط ألّا يكون المستخدم مسجّلاً أصلاً. العرض نفسه تلتقطه App.tsx وتُظهر النافذة.
 */
import { cloudAvailable, getCloudUser } from "./cloudBackup";
import { isPureMode } from "./kidsProfile";

export type CloudPromptKind = "parent" | "child";

export const CLOUD_PROMPT_EVENT = "mushaf:cloudloginprompt";

const seenKey = (kind: CloudPromptKind) => `mushaf:cloudPromptSeen:v1:${kind}`;

const wasSeen = (kind: CloudPromptKind): boolean => {
  try {
    return localStorage.getItem(seenKey(kind)) === "1";
  } catch {
    return true;
  }
};

const markSeen = (kind: CloudPromptKind): void => {
  try {
    localStorage.setItem(seenKey(kind), "1");
  } catch {
    /* ignore */
  }
};

/** يعرض نافذة الدخول مرة واحدة لكل حالة، إن كانت السحابة مهيّأة ولا حساب مسجّلاً. */
export async function offerCloudLogin(kind: CloudPromptKind): Promise<void> {
  // وضع «تلاوات فقط»: لا دخول لركن الأطفال ولا تسجيل دخول للحساب السحابي
  if (isPureMode()) return;
  if (!cloudAvailable() || wasSeen(kind)) return;
  const user = await getCloudUser();
  markSeen(kind);
  if (user) return;
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<CloudPromptKind>(CLOUD_PROMPT_EVENT, { detail: kind }));
}
