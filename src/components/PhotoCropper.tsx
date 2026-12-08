import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Check, X, RotateCw, Undo2, Move, ZoomIn } from "lucide-react";

/**
 * ضبط الصورة قبل اعتمادها كشخصية للطفل:
 * قصّ دائري + تكبير + تحريك بالإصبع/الماوس + تدوير 90°، ثم إخراج مربّع 384×384.
 */
const BOX = 240; // مقاس منطقة القصّ بالبكسل (CSS)
const OUT = 384; // مقاس الصورة الناتجة

export default function PhotoCropper({
  file,
  onCancel,
  onConfirm,
  title = "اضبط الصورة",
  hint = "اسحب الصورة بإصبعك لتحريكها، وكبّرها حتى تملأ الدائرة.",
}: {
  file: File;
  onCancel: () => void;
  onConfirm: (dataUrl: string) => void;
  title?: string;
  hint?: string;
}) {
  const [url, setUrl] = useState("");
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [scale, setScale] = useState(1);
  const [rot, setRot] = useState(0);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const dragRef = useRef<{ id: number; sx: number; sy: number; x0: number; y0: number } | null>(null);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    const image = new Image();
    image.onload = () => setImg(image);
    image.src = objectUrl;
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  // مقاس الصورة عند التكبير 1 بحيث تغطّي المربّع بالكامل
  const cover = img ? Math.max(BOX / img.width, BOX / img.height) : 1;
  const baseW = img ? img.width * cover : BOX;
  const baseH = img ? img.height * cover : BOX;

  const clamp = (value: number, max: number) => Math.min(max, Math.max(-max, value));

  const clampPos = (x: number, y: number, s: number) => ({
    x: clamp(x, Math.max(0, (baseW * s - BOX) / 2)),
    y: clamp(y, Math.max(0, (baseH * s - BOX) / 2)),
  });

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x0: pos.x, y0: pos.y };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const next = clampPos(d.x0 + (e.clientX - d.sx), d.y0 + (e.clientY - d.sy), scale);
    setPos(next);
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const reset = () => {
    setScale(1);
    setRot(0);
    setPos({ x: 0, y: 0 });
  };

  const rotate = () => {
    setRot((r) => (r + 90) % 360);
    setPos({ x: 0, y: 0 });
  };

  const changeScale = (next: number) => {
    setScale(next);
    setPos((p) => clampPos(p.x, p.y, next));
  };

  const confirm = () => {
    if (!img) return;
    setSaving(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = OUT;
      canvas.height = OUT;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas");
      const ratio = OUT / BOX;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, OUT, OUT);
      ctx.translate(OUT / 2 + pos.x * ratio, OUT / 2 + pos.y * ratio);
      ctx.rotate((rot * Math.PI) / 180);
      ctx.scale(scale, scale);
      ctx.drawImage(img, (-baseW * ratio) / 2, (-baseH * ratio) / 2, baseW * ratio, baseH * ratio);
      onConfirm(canvas.toDataURL("image/jpeg", 0.9));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fade-in"
      dir="rtl"
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="w-full max-w-sm space-y-4 rounded-3xl border border-border bg-card p-4 shadow-2xl animate-scale-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-base font-extrabold text-foreground">
            <ZoomIn className="h-5 w-5 text-indigo-500" />
            {title}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-secondary text-secondary-foreground"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div
          className="relative mx-auto touch-none select-none overflow-hidden rounded-full bg-stone-900 shadow-inner ring-4 ring-indigo-500/30"
          style={{ width: BOX, height: BOX, cursor: "grab" }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          {url && (
            <img
              src={url}
              alt="معاينة الصورة"
              draggable={false}
              className="absolute left-1/2 top-1/2 max-w-none"
              style={{
                width: baseW,
                height: baseH,
                transform: `translate(-50%, -50%) translate(${pos.x}px, ${pos.y}px) rotate(${rot}deg) scale(${scale})`,
              }}
            />
          )}
          <span className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-white/40" aria-hidden />
        </div>

        <p className="flex items-center justify-center gap-1.5 text-center text-[11px] font-bold text-muted-foreground">
          <Move className="h-3.5 w-3.5" />
          {hint}
        </p>

        <div className="space-y-2 rounded-2xl bg-secondary/60 p-3">
          <div className="flex items-center gap-2">
            <ZoomIn className="h-4 w-4 shrink-0 text-indigo-500" />
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={scale}
              onChange={(e) => changeScale(Number(e.target.value))}
              className="h-1.5 w-full cursor-pointer accent-indigo-600"
              aria-label="تكبير الصورة"
            />
            <span className="w-10 shrink-0 text-[10px] font-black text-muted-foreground">
              {Math.round(scale * 100)}%
            </span>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={rotate}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-2 py-2 text-[11px] font-extrabold text-foreground transition-all hover:bg-secondary active:scale-95"
            >
              <RotateCw className="h-3.5 w-3.5 text-indigo-500" /> تدوير 90°
            </button>
            <button
              type="button"
              onClick={reset}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-2 py-2 text-[11px] font-extrabold text-foreground transition-all hover:bg-secondary active:scale-95"
            >
              <Undo2 className="h-3.5 w-3.5 text-indigo-500" /> إعادة الضبط
            </button>
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-2xl border border-border bg-card px-3 py-2.5 text-xs font-black text-muted-foreground transition-all hover:bg-secondary active:scale-95"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={!img || saving}
            className="flex flex-[1.4] items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-indigo-500 to-violet-600 px-3 py-2.5 text-xs font-black text-white shadow-md transition-all hover:from-indigo-600 hover:to-violet-700 active:scale-95 disabled:opacity-60"
          >
            <Check className="h-4 w-4" /> اعتماد الصورة
          </button>
        </div>
      </div>
    </div>
  );
}
