/**
 * quranSegmentsLoader.ts — قارئ ومُحلل (Loader) لملفات مقاطع الصوت المُصدّرة
 * (teacher_<n>.json / child_<n>.json) وربطها بنظام التظليل (Shading Sync).
 *
 * لا يعدل أي بيانات قرآنية محمية؛ يعمل على الذاكرة فقط.
 */

export type SegmentRole = "teacher" | "child" | "kids";

export interface QuranSegment {
  index: number;
  pair_index: number | null;
  name: string;
  start_sec: number;
  end_sec: number;
  duration_sec: number;
  pitch_hz: number | null;
  text: string;
  adjusted: boolean;
  needs_review: boolean;
  unmatched: boolean;
}

export interface QuranRoleSegmentsFile {
  schema_version: string;
  role: SegmentRole;
  surah_file: string;
  source_mode: "local_dir" | "internet" | string;
  audio_url: string;
  threshold_hz: number | null;
  total_segments: number;
  generated_at: string;
  segments: QuranSegment[];
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  file?: QuranRoleSegmentsFile;
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function normalizeSegment(raw: any, i: number): QuranSegment | null {
  if (!raw || typeof raw !== "object") return null;
  const start = Number(raw.start_sec);
  const end = Number(raw.end_sec);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  const dur = Number(raw.duration_sec);
  const duration = Number.isFinite(dur) && dur > 0 ? dur : end - start;
  const pi = raw.pair_index;
  return {
    index: Number.isFinite(Number(raw.index)) ? Number(raw.index) : i + 1,
    pair_index: pi === null || pi === undefined ? null : (Number.isFinite(Number(pi)) ? Number(pi) : null),
    name: String(raw.name ?? ""),
    start_sec: start,
    end_sec: end,
    duration_sec: duration,
    pitch_hz: raw.pitch_hz === null || raw.pitch_hz === undefined ? null : (Number.isFinite(Number(raw.pitch_hz)) ? Number(raw.pitch_hz) : null),
    text: String(raw.text ?? ""),
    adjusted: Boolean(raw.adjusted),
    needs_review: Boolean(raw.needs_review),
    unmatched: Boolean(raw.unmatched),
  };
}

export function validateSegmentsFile(raw: unknown): ValidationResult {
  const errors: string[] = [];
  if (!raw || typeof raw !== "object") {
    return { ok: false, errors: ["الملف ليس كائن JSON"] };
  }
  const r = raw as any;
  if (!r.schema_version) errors.push("schema_version مفقود");
  if (r.role !== "teacher" && r.role !== "child" && r.role !== "kids") errors.push("role يجب أن يكون teacher أو child");
  if (!Array.isArray(r.segments)) errors.push("segments يجب أن يكون مصفوفة");
  if (!r.surah_file) errors.push("surah_file مفقود");

  const segments: QuranSegment[] = [];
  if (Array.isArray(r.segments)) {
    r.segments.forEach((s: any, i: number) => {
      const ns = normalizeSegment(s, i);
      if (ns) segments.push(ns);
      else errors.push(`مقطع ${i + 1} غير صالح (start_sec/end_sec)`);
    });
  }

  // sort by start_sec
  segments.sort((a, b) => a.start_sec - b.start_sec);

  if (segments.length === 0 && Array.isArray(r.segments) && r.segments.length > 0) {
    errors.push("لا توجد مقاطع صالحة");
  }

  const file: QuranRoleSegmentsFile = {
    schema_version: String(r.schema_version ?? "1.0"),
    role: (r.role === "child" ? "child" : r.role === "kids" ? "kids" : "teacher") as SegmentRole,
    surah_file: String(r.surah_file ?? ""),
    source_mode: String(r.source_mode ?? ""),
    audio_url: String(r.audio_url ?? ""),
    threshold_hz: r.threshold_hz === null || r.threshold_hz === undefined ? null : (Number.isFinite(Number(r.threshold_hz)) ? Number(r.threshold_hz) : null),
    total_segments: Number.isFinite(Number(r.total_segments)) ? Number(r.total_segments) : segments.length,
    generated_at: String(r.generated_at ?? ""),
    segments,
  };

  return { ok: errors.length === 0, errors, file };
}

export function parseSegmentsJson(text: string): ValidationResult {
  try {
    const raw = JSON.parse(text);
    return validateSegmentsFile(raw);
  } catch (e) {
    return { ok: false, errors: ["JSON غير صالح: " + (e instanceof Error ? e.message : String(e))] };
  }
}

/**
 * ربط المعلم بالطفل عبر pair_index (عند توفر الملفين).
 */
export interface PairedSegments {
  teacher: QuranSegment[];
  child: QuranSegment[];
  pairs: { pair_index: number; teacher?: QuranSegment; child?: QuranSegment }[];
}

export function pairSegments(teacherFile?: QuranRoleSegmentsFile | null, childFile?: QuranRoleSegmentsFile | null): PairedSegments {
  const teacher = teacherFile?.segments ?? [];
  const child = childFile?.segments ?? [];
  const pairMap = new Map<number, { teacher?: QuranSegment; child?: QuranSegment }>();
  teacher.forEach((s) => {
    const key = s.pair_index ?? s.index;
    if (key === null) return;
    const cur = pairMap.get(key) ?? {};
    cur.teacher = s;
    pairMap.set(key, cur);
  });
  child.forEach((s) => {
    const key = s.pair_index ?? s.index;
    if (key === null) return;
    const cur = pairMap.get(key) ?? {};
    cur.child = s;
    pairMap.set(key, cur);
  });
  const pairs = [...pairMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([k, v]) => ({ pair_index: k, ...v }));
  return { teacher, child, pairs };
}

/**
 * قاعدة الصوت: local_dir / /local-audio/ فقط في dev مع VITE_LOCAL_AUDIO_DIR؛
 * وإلا استخدام رابط السحابة (fallbackUrl) للسورة.
 */
export function resolveSegmentAudioUrl(file: QuranRoleSegmentsFile, fallbackUrl: string): string {
  const isLocal = file.source_mode === "local_dir" || (file.audio_url || "").startsWith("/local-audio/");
  const hasLocalDir = !!(import.meta as any).env?.VITE_LOCAL_AUDIO_DIR;
  if (isLocal && import.meta.env.DEV && hasLocalDir) {
    return file.audio_url;
  }
  // production or no local dir: use cloud url
  return fallbackUrl || file.audio_url;
}

/**
 * المقطع النشط حسب currentTime.
 */
export function findActiveSegment(segments: QuranSegment[], currentTime: number): QuranSegment | null {
  for (const s of segments) {
    if (currentTime >= s.start_sec && currentTime < s.end_sec) return s;
  }
  return null;
}

/**
 * ترتيب segment.index -> ayah number (مرن، قابل للتعديل يدوياً).
 * يطابق بالنص إن وُجد، وإلا بالترتيب (index -> ayah position).
 */
export function mapSegmentsToAyahs(segments: QuranSegment[], ayahNumbers: number[], textToAyah?: Map<string, number>): Map<number, QuranSegment> {
  const out = new Map<number, QuranSegment>();
  segments.forEach((seg, i) => {
    let ayah: number | null = null;
    if (textToAyah && seg.text) {
      const key = seg.text.trim();
      if (textToAyah.has(key)) ayah = textToAyah.get(key)!;
    }
    if (ayah === null && i < ayahNumbers.length) {
      ayah = ayahNumbers[i];
    }
    if (ayah !== null) out.set(ayah, seg);
  });
  return out;
}
