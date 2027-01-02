/**
 * سياق صوتي واحد مشترك للألعاب.
 * يُنشأ عند أول تفاعل من المستخدم فقط، ويُستأنف إن كان معلّقاً (سياسة المتصفح).
 */
let sharedAudioContext: AudioContext | null = null;

export function getSharedAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!sharedAudioContext) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      sharedAudioContext = new Ctor();
    } catch {
      return null;
    }
  }
  return sharedAudioContext;
}

/** استئناف السياق الصوتي المشترك بعد أول لمسة/ضغطة/مفتاح. */
export async function unlockSharedAudioContext(): Promise<void> {
  const ctx = getSharedAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      /* ignore */
    }
  }
}

/** تحرير السياق (يُستخدم عند الحاجة فقط). */
export function closeSharedAudioContext(): void {
  if (!sharedAudioContext) return;
  try {
    void sharedAudioContext.close();
  } catch {
    /* ignore */
  }
  sharedAudioContext = null;
}
