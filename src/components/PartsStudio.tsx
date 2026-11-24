import { useMemo } from "react";
import {
  Scissors, Wand2, RefreshCw, Plus, Minus, Play, Trash2, GraduationCap, Baby,
  MapPin, Square, RotateCcw, AlertTriangle, Check,
} from "lucide-react";
import type { AyahPart } from "@/data/ayahCoordinates";
import "./parts-studio.css";

/**
 * PartsStudio — «استوديو الأجزاء»: بديل كامل لقسم «أجزاء الآية الطويلة» القديم.
 *
 * الفكرة: بدل صف أزرار + وصف طويل + قائمة حقول، يعرض الاستوديو:
 *  1) ملخصاً محسوباً من البيانات نفسها (مدة المعلم/الطفل، متوسط الجزء، أطول جزء،
 *     الفراغات بين الأجزاء، الأجزاء التي لا توقيت طفل لها).
 *  2) شريطاً زمنياً واحداً يجمع أجزاء المعلم (كهرماني) وأجزاء الطفل (سماوي)
 *     مع موجة الطاقة ومؤشر التشغيل — النقر على أي كتلة ينقل المؤشر إليها.
 *  3) بطاقة صغيرة لكل جزء: مدّته، ومدى المعلم، ومدى الطفل، وأزرار «من هنا /
 *     إلى هنا» لوسم الحدود من موضع المؤشر مباشرة.
 */

const ok = (start?: number, end?: number): boolean =>
  start !== undefined && end !== undefined && isFinite(start) && isFinite(end) && end > start + 0.05;

const fmt = (sec?: number): string => {
  if (sec === undefined || !isFinite(sec) || sec < 0) return "--:--.--";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const cs = Math.floor((sec % 1) * 100);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
};

const nz = (v?: number): number | string => (v !== undefined && isFinite(v) ? v : "");

interface RangeRowProps {
  tone: "teacher" | "kids";
  label: string;
  icon: boolean;
  start?: number;
  end?: number;
  onNum: (field: "start" | "end", value: number) => void;
  onStamp: (field: "start" | "end") => void;
  onPlay: () => void;
}

const RangeRow = ({ tone, label, icon, start, end, onNum, onStamp, onPlay }: RangeRowProps) => {
  const dur = ok(start, end) ? (end as number) - (start as number) : 0;
  return (
    <div className={`ps-range ps-range--${tone}`}>
      <div className="ps-range-top">
        <span className="ps-range-label">
          {icon ? <GraduationCap size={12} /> : <Baby size={12} />}
          {label}
          <em>{dur > 0 ? `${dur.toFixed(1)}s` : "—"}</em>
        </span>
        <button className="ps-play" onClick={onPlay} disabled={dur <= 0} title={`استمع لـ${label} في هذا الجزء`}>
          <Play size={11} />
        </button>
      </div>
      <div className="ps-inputs">
        <input
          className="ps-num"
          type="number"
          step="0.05"
          min="0"
          value={nz(start)}
          placeholder="بدء"
          onChange={(e) => onNum("start", Number(e.target.value))}
          title={`بداية ${label} بالثواني`}
        />
        <span className="ps-sep">→</span>
        <input
          className="ps-num"
          type="number"
          step="0.05"
          min="0"
          value={nz(end)}
          placeholder="نهاية"
          onChange={(e) => onNum("end", Number(e.target.value))}
          title={`نهاية ${label} بالثواني`}
        />
      </div>
      <div className="ps-stamps">
        <button onClick={() => onStamp("start")} title="اجعل البداية عند موضع المؤشر الحالي">
          <MapPin size={10} /> من هنا
        </button>
        <button onClick={() => onStamp("end")} title="اجعل النهاية عند موضع المؤشر الحالي">
          <Square size={10} /> إلى هنا
        </button>
      </div>
    </div>
  );
};

export interface PartsStudioProps {
  parts: AyahPart[];
  currentTime: number;
  rms?: number[] | null;
  suggested: number | null;
  hasSavedParts: boolean;
  isAnalyzing: boolean;
  onSmartSplit: () => void;
  onSetCount: (count: number) => void;
  onAppend: () => void;
  onReset: () => void;
  onPatch: (id: string, patch: Partial<AyahPart>) => void;
  onStamp: (id: string, field: "tStart" | "tEnd" | "kStart" | "kEnd") => void;
  onDelete: (id: string) => void;
  onSeek: (t: number) => void;
  onPlayRange: (start: number, end: number) => void;
}

export default function PartsStudio({
  parts,
  currentTime,
  rms,
  suggested,
  hasSavedParts,
  isAnalyzing,
  onSmartSplit,
  onSetCount,
  onAppend,
  onReset,
  onPatch,
  onStamp,
  onDelete,
  onSeek,
  onPlayRange,
}: PartsStudioProps) {
  const stats = useMemo(() => {
    const withTeacher = parts.filter((p) => ok(p.tStart, p.tEnd));
    const withKids = parts.filter((p) => ok(p.kStart, p.kEnd));
    const teacherTotal = withTeacher.reduce((sum, p) => sum + (p.tEnd - p.tStart), 0);
    const kidsTotal = withKids.reduce((sum, p) => sum + ((p.kEnd as number) - (p.kStart as number)), 0);
    let longestIndex = -1;
    let longestSec = 0;
    parts.forEach((p, i) => {
      if (!ok(p.tStart, p.tEnd)) return;
      const d = p.tEnd - p.tStart;
      if (d > longestSec) {
        longestSec = d;
        longestIndex = i;
      }
    });
    let gaps = 0;
    let maxGap = 0;
    let gapAfter = -1;
    for (let i = 1; i < parts.length; i++) {
      const prev = parts[i - 1];
      const cur = parts[i];
      if (!ok(prev.tStart, prev.tEnd) || !ok(cur.tStart, cur.tEnd)) continue;
      const gap = cur.tStart - prev.tEnd;
      if (gap > 0.06) {
        gaps += 1;
        if (gap > maxGap) {
          maxGap = gap;
          gapAfter = i;
        }
      }
    }
    return {
      count: parts.length,
      teacherTotal,
      kidsTotal,
      avg: withTeacher.length ? teacherTotal / withTeacher.length : 0,
      longestIndex,
      longestSec,
      gaps,
      maxGap,
      gapAfter,
      missingKids: parts.length - withKids.length,
      hasTiming: withTeacher.length > 0,
    };
  }, [parts]);

  const track = useMemo(() => {
    const segs: { speaker: "teacher" | "kids"; start: number; end: number; index: number }[] = [];
    parts.forEach((p, i) => {
      if (ok(p.tStart, p.tEnd)) segs.push({ speaker: "teacher", start: p.tStart, end: p.tEnd, index: i });
      if (ok(p.kStart, p.kEnd)) segs.push({ speaker: "kids", start: p.kStart as number, end: p.kEnd as number, index: i });
    });
    if (segs.length === 0) return null;
    const starts = segs.map((s) => s.start);
    const ends = segs.map((s) => s.end);
    const from = Math.min(...starts);
    const to = Math.max(...ends);
    return { segs, from, to, span: Math.max(to - from, 0.01) };
  }, [parts]);

  const bars = useMemo(() => {
    if (!rms || rms.length === 0 || !track) return [] as number[];
    const frameSec = 0.02;
    const f0 = Math.max(0, Math.round(track.from / frameSec));
    const f1 = Math.min(rms.length - 1, Math.round(track.to / frameSec));
    if (f1 <= f0) return [] as number[];
    const N = 64;
    const out: number[] = [];
    for (let b = 0; b < N; b++) {
      const s = f0 + Math.floor(((f1 - f0) * b) / N);
      const e = f0 + Math.floor(((f1 - f0) * (b + 1)) / N);
      let peak = 0;
      for (let f = s; f <= e; f++) peak = Math.max(peak, rms[f] ?? 0);
      out.push(peak);
    }
    const max = Math.max(...out, 1e-6);
    return out.map((v) => v / max);
  }, [rms, track]);

  const pos = (t: number) => (track ? ((t - track.from) / track.span) * 100 : 0);
  const showHead = !!track && currentTime >= track.from - 0.4 && currentTime <= track.to + 0.4;

  return (
    <section className="ps" dir="rtl">
      <header className="ps-head">
        <div className="ps-title-wrap">
          <span className="ps-icon"><Scissors size={15} /></span>
          <div>
            <h3 className="ps-title">
              استوديو الأجزاء
              <span className="ps-pill">{stats.count} جزء</span>
            </h3>
            <p className="ps-sub">المعلم يقرأ الجزء ثم يعيده الطفل. عدّل الحدود من البطاقات أو من الشريط الزمني.</p>
          </div>
        </div>

        <div className="ps-actions">
          <button
            className="ps-btn ps-btn--primary"
            onClick={onSmartSplit}
            disabled={isAnalyzing || !stats.hasTiming}
            title="يقسم الآية عند أهدأ النقاط (الوقفات الطبيعية) ويحلّل الصوت تلقائياً عند الحاجة"
          >
            {isAnalyzing ? <RefreshCw size={13} className="ps-spin" /> : <Wand2 size={13} />}
            {isAnalyzing ? "يحلّل الصوت…" : `تقسيم ذكي${suggested && suggested !== stats.count ? ` ← ${suggested}` : ""}`}
          </button>

          <div className="ps-stepper" title="تقسيم متساوٍ على عدد أجزاء محدّد">
            <button onClick={() => onSetCount(stats.count + 1)} disabled={!stats.hasTiming || stats.count >= 12} title="جزء إضافي">
              <Plus size={13} />
            </button>
            <span>{stats.count}</span>
            <button onClick={() => onSetCount(stats.count - 1)} disabled={!stats.hasTiming || stats.count <= 1} title="جزء أقل">
              <Minus size={13} />
            </button>
          </div>

          <button className="ps-btn" onClick={onAppend} disabled={!stats.hasTiming} title="أضف جزءاً يبدأ من نهاية آخر جزء">
            <Plus size={13} /> من المؤشر
          </button>

          {hasSavedParts && (
            <button className="ps-btn ps-btn--ghost" onClick={onReset} title="إرجاع الآية إلى جزء واحد بكامل مداها">
              <RotateCcw size={13} /> جزء واحد
            </button>
          )}
        </div>
      </header>

      {stats.count > 0 && (
        <ul className="ps-summary">
          <li><GraduationCap size={12} /> المعلم <b>{stats.teacherTotal.toFixed(1)}s</b></li>
          {stats.kidsTotal > 0 && <li><Baby size={12} /> الطفل <b>{stats.kidsTotal.toFixed(1)}s</b></li>}
          <li>متوسط الجزء <b>{stats.avg.toFixed(1)}s</b></li>
          {stats.longestIndex >= 0 && (
            <li>الأطول: الجزء {stats.longestIndex + 1} <b>{stats.longestSec.toFixed(1)}s</b></li>
          )}
          {stats.count > 1 && (stats.gaps === 0 ? (
            <li className="ps-ok"><Check size={12} /> متصل بلا فواصل</li>
          ) : (
            <li className="ps-warn">
              <AlertTriangle size={12} /> {stats.gaps} فراغ · أكبرها {stats.maxGap.toFixed(2)}s بعد الجزء {stats.gapAfter}
            </li>
          ))}
          {stats.missingKids > 0 && (
            <li className="ps-warn"><AlertTriangle size={12} /> {stats.missingKids} جزء بلا توقيت طفل</li>
          )}
        </ul>
      )}

      {stats.count === 0 ? (
        <div className="ps-empty">
          لا يوجد توقيت لهذه الآية بعد. وسّم بداية ونهاية تلاوة المعلم من الأزرار أعلاه، ثم اضغط «تقسيم ذكي».
        </div>
      ) : (
        <>
          {track && (
            <div className="ps-track" dir="ltr">
              <div className="ps-wave" aria-hidden>
                {bars.map((v, i) => (
                  <span key={i} style={{ height: `${Math.max(8, v * 100)}%` }} />
                ))}
              </div>
              <div className="ps-lane">
                {track.segs.filter((s) => s.speaker === "teacher").map((s, i) => (
                  <button
                    key={`t-${s.index}-${i}`}
                    className="ps-seg ps-seg--teacher"
                    style={{ left: `${pos(s.start)}%`, width: `calc(${pos(s.end)}% - ${pos(s.start)}%)` }}
                    onClick={() => onSeek(s.start)}
                    title={`المعلم ${i + 1}: ${fmt(s.start)} → ${fmt(s.end)}`}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
              <div className="ps-lane">
                {track.segs.filter((s) => s.speaker === "kids").map((s, i) => (
                  <button
                    key={`k-${s.index}-${i}`}
                    className="ps-seg ps-seg--kids"
                    style={{ left: `${pos(s.start)}%`, width: `calc(${pos(s.end)}% - ${pos(s.start)}%)` }}
                    onClick={() => onSeek(s.start)}
                    title={`الطفل ${i + 1}: ${fmt(s.start)} → ${fmt(s.end)}`}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
              {showHead && <span className="ps-head-line" style={{ left: `${pos(currentTime)}%` }} />}
              <div className="ps-track-foot">
                <span>{fmt(track.from)}</span>
                <span>{(track.to - track.from).toFixed(1)}s</span>
                <span>{fmt(track.to)}</span>
              </div>
            </div>
          )}

          <div className="ps-grid">
            {parts.map((part, i) => {
              const tDur = ok(part.tStart, part.tEnd) ? part.tEnd - part.tStart : 0;
              const kDur = ok(part.kStart, part.kEnd) ? (part.kEnd as number) - (part.kStart as number) : 0;
              const spanEnd = Math.max(part.tEnd, part.kEnd ?? 0);
              return (
                <article className="ps-card" key={part.id}>
                  <div className="ps-card-head">
                    <span className="ps-index">{i + 1}</span>
                    <span className="ps-dur">{tDur > 0 ? `${tDur.toFixed(1)}s` : "—"}</span>
                    <button className="ps-x" onClick={() => onDelete(part.id)} title="حذف هذا الجزء">
                      <Trash2 size={12} />
                    </button>
                  </div>

                  <RangeRow
                    tone="teacher"
                    label="المعلم"
                    icon
                    start={part.tStart}
                    end={part.tEnd}
                    onNum={(field, value) => onPatch(part.id, field === "start" ? { tStart: value } : { tEnd: value })}
                    onStamp={(field) => onStamp(part.id, field === "start" ? "tStart" : "tEnd")}
                    onPlay={() => ok(part.tStart, part.tEnd) && onPlayRange(part.tStart, part.tEnd)}
                  />

                  <RangeRow
                    tone="kids"
                    label="الطفل"
                    icon={false}
                    start={part.kStart}
                    end={part.kEnd}
                    onNum={(field, value) => onPatch(part.id, field === "start" ? { kStart: value } : { kEnd: value })}
                    onStamp={(field) => onStamp(part.id, field === "start" ? "kStart" : "kEnd")}
                    onPlay={() => ok(part.kStart, part.kEnd) && onPlayRange(part.kStart as number, part.kEnd as number)}
                  />

                  <button
                    className="ps-card-play"
                    onClick={() => onPlayRange(part.tStart, spanEnd)}
                    disabled={!ok(part.tStart, spanEnd)}
                    title={`اسمع الجزء ${i + 1} كاملاً (${fmt(part.tStart)} → ${fmt(spanEnd)})${kDur > 0 ? " بما فيه تلاوة الطفل" : ""}`}
                  >
                    <Play size={11} /> اسمع الجزء كاملاً
                  </button>
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
