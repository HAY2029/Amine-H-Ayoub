import { KidsProfile, getProfile } from "../data/kidsProfile";
import { SURAHS } from "../data/quranData";
import { saveImageDataUrl } from "./tauriUtils";

function drawCanvasStar(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const size = i % 2 === 0 ? radius : radius * 0.42;
    const px = x + Math.cos(angle) * size;
    const py = y + Math.sin(angle) * size;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// صور تُحمَّل مرة واحدة فقط ثم تُستخدم فوراً في كل الشهادات التالية
const canvasImageCache = new Map<string, HTMLImageElement>();

export function loadCanvasImage(src: string): Promise<HTMLImageElement | null> {
  const cached = canvasImageCache.get(src);
  if (cached) return Promise.resolve(cached);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    let settled = false;
    const finish = (value: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      if (value) canvasImageCache.set(src, value);
      resolve(value);
    };
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = encodeURI(src);
    // لا نُعطّل الشهادة أكثر من 0.9 ثانية لو تعذّرت الصورة
    setTimeout(() => finish(null), 900);
  });
}

/** نجمة ثمانية الرؤوس — زخرفة إسلامية هندسية */
function drawEightPointStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, stroke?: string, lw = 2) {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 8;
    const size = i % 2 === 0 ? r : r * 0.5;
    const px = x + Math.cos(angle) * size;
    const py = y + Math.sin(angle) * size;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
  ctx.restore();
}

/** معيّن زخرفي (ماسة) */
function drawDiamond(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, fill: string) {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-s, -s, s * 2, s * 2);
  ctx.restore();
}

/**
 * يرسم صورة الطفل (الأفاتار) متوّجة بالإطار النجمي الملكي المختار على قماش الشهادة (Canvas)
 * بما يحويه من ألوان متدرجة، هالة إضاءة، نجوم محيطية مشعة، وتيجان وأهلة إسلامية
 */
export function drawAvatarWithStarFrame(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  avatarImg: CanvasImageSource | null,
  frameId?: string,
  fallbackBg: string = "#FFFFFF"
): void {
  const activeFrame = frameId || (typeof window !== "undefined" ? getProfile().frame : "frame-starter-stars") || "frame-starter-stars";

  let auraColor1 = "rgba(245, 158, 11, 0.45)";
  let rimColor1 = "#D4AF37";
  let rimColor2 = "#9A7314";
  let starColor1 = "#FDE047";
  let starColor2 = "#B45309";
  let starsCount = 8;
  let hasCrown = false;
  let hasCrescent = false;
  let hasSunburst = false;

  switch (activeFrame) {
    case "frame-starter-stars":
      starsCount = 3;
      auraColor1 = "rgba(245, 158, 11, 0.35)";
      rimColor1 = "#F59E0B";
      rimColor2 = "#D97706";
      break;
    case "frame-stars-bronze":
      starsCount = 4;
      auraColor1 = "rgba(205, 127, 50, 0.4)";
      rimColor1 = "#CD7F32";
      rimColor2 = "#8C5A2B";
      starColor1 = "#F59E0B";
      starColor2 = "#78350F";
      break;
    case "frame-stars-silver":
      starsCount = 6;
      auraColor1 = "rgba(203, 213, 225, 0.5)";
      rimColor1 = "#FFFFFF";
      rimColor2 = "#94A3B8";
      starColor1 = "#FFFFFF";
      starColor2 = "#64748B";
      break;
    case "frame-stars-gold":
      starsCount = 8;
      auraColor1 = "rgba(234, 179, 8, 0.55)";
      rimColor1 = "#FDE047";
      rimColor2 = "#B45309";
      starColor1 = "#FDE047";
      starColor2 = "#92400E";
      break;
    case "frame-stars-emerald":
      starsCount = 8;
      auraColor1 = "rgba(16, 185, 129, 0.5)";
      rimColor1 = "#34D399";
      rimColor2 = "#065F46";
      starColor1 = "#A7F3D0";
      starColor2 = "#065F46";
      break;
    case "frame-stars-ruby":
      starsCount = 8;
      auraColor1 = "rgba(225, 29, 72, 0.5)";
      rimColor1 = "#FDA4AF";
      rimColor2 = "#9F1239";
      starColor1 = "#FECDD3";
      starColor2 = "#881337";
      break;
    case "frame-stars-sapphire":
      starsCount = 10;
      auraColor1 = "rgba(37, 99, 235, 0.5)";
      rimColor1 = "#93C5FD";
      rimColor2 = "#1E3A8A";
      starColor1 = "#BFDBFE";
      starColor2 = "#1E3A8A";
      break;
    case "frame-stars-amethyst":
      starsCount = 10;
      auraColor1 = "rgba(147, 51, 234, 0.5)";
      rimColor1 = "#D8B4FE";
      rimColor2 = "#581C87";
      starColor1 = "#F3E8FF";
      starColor2 = "#581C87";
      break;
    case "frame-stars-galaxy":
      starsCount = 12;
      auraColor1 = "rgba(168, 85, 247, 0.55)";
      rimColor1 = "#38BDF8";
      rimColor2 = "#EC4899";
      starColor1 = "#FDE047";
      starColor2 = "#4C1D95";
      break;
    case "frame-stars-diamond":
      starsCount = 12;
      auraColor1 = "rgba(56, 189, 248, 0.55)";
      rimColor1 = "#E0F2FE";
      rimColor2 = "#0369A1";
      starColor1 = "#E0F2FE";
      starColor2 = "#0284C7";
      break;
    case "frame-stars-crescent":
      starsCount = 10;
      hasCrescent = true;
      auraColor1 = "rgba(245, 158, 11, 0.6)";
      rimColor1 = "#FEF08A";
      rimColor2 = "#B45309";
      break;
    case "frame-stars-crown":
      starsCount = 12;
      hasCrown = true;
      auraColor1 = "rgba(234, 179, 8, 0.65)";
      rimColor1 = "#FDE047";
      rimColor2 = "#B45309";
      break;
    case "frame-stars-andalus":
      starsCount = 16;
      auraColor1 = "rgba(217, 119, 6, 0.6)";
      rimColor1 = "#FDE047";
      rimColor2 = "#047857";
      break;
    case "frame-stars-supernova":
      starsCount = 16;
      hasSunburst = true;
      auraColor1 = "rgba(239, 68, 68, 0.6)";
      rimColor1 = "#FDE047";
      rimColor2 = "#B91C1C";
      break;
    case "frame-stars-sultan":
      starsCount = 20;
      hasCrown = true;
      auraColor1 = "rgba(245, 158, 11, 0.75)";
      rimColor1 = "#FFFBEB";
      rimColor2 = "#78350F";
      break;
    case "frame-stars-wings":
      starsCount = 18;
      hasCrown = true;
      auraColor1 = "rgba(253, 224, 71, 0.75)";
      rimColor1 = "#FFFBEB";
      rimColor2 = "#92400E";
      starColor1 = "#FDE047";
      starColor2 = "#D97706";
      break;
    case "frame-stars-mihrab":
      starsCount = 16;
      hasCrescent = true;
      auraColor1 = "rgba(16, 185, 129, 0.7)";
      rimColor1 = "#A7F3D0";
      rimColor2 = "#065F46";
      starColor1 = "#6EE7B7";
      starColor2 = "#FDE047";
      break;
    case "frame-stars-aurora":
      starsCount = 20;
      auraColor1 = "rgba(34, 211, 238, 0.75)";
      rimColor1 = "#CFFAFE";
      rimColor2 = "#7C3AED";
      starColor1 = "#E0F2FE";
      starColor2 = "#F3E8FF";
      break;
    case "frame-stars-mushaf":
      starsCount = 24;
      auraColor1 = "rgba(245, 158, 11, 0.8)";
      rimColor1 = "#FEF08A";
      rimColor2 = "#78350F";
      starColor1 = "#FFFBEB";
      starColor2 = "#F59E0B";
      break;
    case "frame-stars-fajr":
      starsCount = 28;
      hasCrown = true;
      hasSunburst = true;
      auraColor1 = "rgba(253, 224, 71, 0.85)";
      rimColor1 = "#FFFFFF";
      rimColor2 = "#78350F";
      starColor1 = "#FFFFFF";
      starColor2 = "#FDE047";
      break;
  }

  // 1. رسم أشعة السوبرنوفا
  if (hasSunburst) {
    ctx.save();
    ctx.strokeStyle = "rgba(245, 158, 11, 0.65)";
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const x1 = cx + Math.cos(a) * (radius + 2);
      const y1 = cy + Math.sin(a) * (radius + 2);
      const x2 = cx + Math.cos(a) * (radius + 20);
      const y2 = cy + Math.sin(a) * (radius + 20);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. هالة الإضاءة
  const aura = ctx.createRadialGradient(cx, cy, radius - 8, cx, cy, radius + 36);
  aura.addColorStop(0, auraColor1);
  aura.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 36, 0, Math.PI * 2);
  ctx.fill();

  // 3. قص ورسم صورة الأفاتار
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = fallbackBg;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

  if (avatarImg) {
    ctx.drawImage(avatarImg, cx - radius, cy - radius, radius * 2, radius * 2);
  } else {
    drawCanvasStar(ctx, cx, cy, radius * 0.55, rimColor1);
  }
  ctx.restore();

  // 4. إطار محيطي مزدوج متدرج بتمدد عرضي أفقي فخم
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1.08, 1.0);
  ctx.translate(-cx, -cy);

  const ringGrad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
  ringGrad.addColorStop(0, rimColor1);
  ringGrad.addColorStop(1, rimColor2);

  ctx.strokeStyle = ringGrad;
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 3, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 5. التاج الملكي أو الهلال في القمة
  if (hasCrown) {
    ctx.save();
    ctx.translate(cx, cy - radius - 11);
    ctx.scale(1.12, 1.0);
    ctx.fillStyle = ringGrad;
    ctx.strokeStyle = rimColor2;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-22, 6);
    ctx.lineTo(-16, -10);
    ctx.lineTo(-7, -2);
    ctx.lineTo(0, -14);
    ctx.lineTo(7, -2);
    ctx.lineTo(16, -10);
    ctx.lineTo(22, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#EF4444";
    ctx.beginPath();
    ctx.arc(-16, -10, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#38BDF8";
    ctx.beginPath();
    ctx.arc(0, -14, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#10B981";
    ctx.beginPath();
    ctx.arc(16, -10, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (hasCrescent) {
    ctx.save();
    ctx.translate(cx, cy - radius - 9);
    ctx.fillStyle = ringGrad;
    ctx.strokeStyle = rimColor2;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(4, -4, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 6. توزيع النجوم المحيطية (أكبر قليلاً من جهة العرض لتواكب التمدد العريض)
  const starRadius = Math.max(5.5, Math.min(10.5, radius * 0.115));
  const orbitRadiusY = radius + starRadius + 4;
  const orbitRadiusX = orbitRadiusY * 1.10;
  for (let i = 0; i < starsCount; i++) {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / starsCount;
    if ((hasCrown || hasCrescent) && Math.abs(angle - -Math.PI / 2) < 0.42) {
      continue;
    }
    const sx = cx + Math.cos(angle) * orbitRadiusX;
    const sy = cy + Math.sin(angle) * orbitRadiusY;
    const c = (i % 2 === 0) ? starColor1 : starColor2;
    drawCanvasStar(ctx, sx, sy, starRadius, c);
  }
}

/** قوس محراب إسلامي (نصف دائرة فوق مستطيل) */
function drawMihrabArch(ctx: CanvasRenderingContext2D, cx: number, top: number, width: number, height: number) {
  const left = cx - width / 2;
  const bottom = top + height;
  const radius = width / 2;
  ctx.beginPath();
  ctx.moveTo(left, bottom);
  ctx.lineTo(left, top + radius);
  ctx.arc(cx, top + radius, radius, Math.PI, 0);
  ctx.lineTo(cx + width / 2, bottom);
  ctx.stroke();
}

/** ختم ملكي إسلامي شرفي ذهبي للتصديق على الشهادات */
function drawRoyalIslamicSeal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius = 60,
  goldColor = "#D4AF37",
  darkColor = "#8C6514",
  bottomText = "رِيَاضُ القُرْآن"
) {
  ctx.save();
  // هالة ذهبية ناعمة
  const aura = ctx.createRadialGradient(cx, cy, radius * 0.5, cx, cy, radius * 1.25);
  aura.addColorStop(0, "rgba(212, 175, 55, 0.35)");
  aura.addColorStop(1, "rgba(212, 175, 55, 0)");
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.25, 0, Math.PI * 2);
  ctx.fill();

  // الحلقة المسننة الخارجية (أسنان الختم الملكي)
  ctx.fillStyle = goldColor;
  ctx.beginPath();
  const teeth = 36;
  for (let i = 0; i < teeth; i++) {
    const angle = (i * Math.PI * 2) / teeth;
    const r = i % 2 === 0 ? radius : radius * 0.91;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  // الدائرة الذهبية الداخلية
  const grad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
  grad.addColorStop(0, "#FFF3C4");
  grad.addColorStop(0.5, "#F5C542");
  grad.addColorStop(1, "#A97C17");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.84, 0, Math.PI * 2);
  ctx.fill();

  // إطار دائري رفيع
  ctx.strokeStyle = darkColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.76, 0, Math.PI * 2);
  ctx.stroke();

  // نجمة إسلامية مركزية
  drawEightPointStar(ctx, cx, cy, radius * 0.38, "#A97C17", "#FFF3C4", 1.5);
  drawCanvasStar(ctx, cx, cy, radius * 0.16, "#FFFBEB");

  // نص الختم الملكي
  ctx.fillStyle = darkColor;
  ctx.font = `bold ${Math.round(radius * 0.2)}px 'Cairo', 'Tahoma', 'Arial'`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("مُعْتَمَد", cx, cy - radius * 0.52);
  ctx.font = `bold ${Math.round(radius * 0.19)}px 'Cairo', 'Tahoma', 'Arial'`;
  ctx.fillText(bottomText, cx, cy + radius * 0.56);
  ctx.textBaseline = "alphabetic";

  ctx.restore();
}

export async function downloadStreakCertificate({
  studentName,
  avatarName,
  frameName,
  currentStreak = 0,
  longestStreak = 0,
  minutes = 0,
  coins = 0,
}: {
  studentName: string;
  avatarName?: string;
  frameName?: string;
  currentStreak?: number;
  longestStreak?: number;
  minutes?: number;
  coins?: number;
}): Promise<void> {
  await downloadUnifiedCertificate(
    {
      kind: "enthusiasm",
      studentName,
      avatarName,
      frameName,
      stats: [
        { label: "أيام الحماس", value: `${currentStreak || 0} يوم` },
        { label: "أطول سلسلة", value: `${longestStreak || 0} يوم` },
        { label: "دقائق التلاوة", value: `${minutes || 0} د` },
        { label: "النجوم", value: `${coins.toLocaleString("en-US")}` },
      ],
    },
    "شهادة-حماس"
  );
  return;
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try { await document.fonts.ready; } catch { /* ignore */ }
  }

  const canvas = document.createElement("canvas");
  const canvasW = 1080;
  const canvasH = 980;
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // 1. تدرج الخلفية النارية الفاخرة (ثيم الحماس)
  const bg = ctx.createLinearGradient(0, 0, canvasW, canvasH);
  bg.addColorStop(0, "#2C1204"); // بني محروق/أسود
  bg.addColorStop(0.5, "#4A1B02");
  bg.addColorStop(1, "#1A0A02");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvasW, canvasH);

  // تأثير إضاءة برتقالية نارية في المنتصف
  const glow = ctx.createRadialGradient(canvasW / 2, canvasH / 2, 100, canvasW / 2, canvasH / 2, 600);
  glow.addColorStop(0, "rgba(234, 88, 12, 0.25)");
  glow.addColorStop(1, "rgba(234, 88, 12, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, canvasW, canvasH);

  // شبكة زخرفية
  ctx.strokeStyle = "rgba(251, 146, 60, 0.05)";
  ctx.lineWidth = 1.5;
  for (let x = 40; x < canvasW; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvasH);
    ctx.stroke();
  }
  for (let y = 40; y < canvasH; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvasW, y);
    ctx.stroke();
  }

  // 2. إطار ذهبي-برتقالي
  ctx.strokeStyle = "#F59E0B";
  ctx.lineWidth = 8;
  ctx.strokeRect(36, 36, canvasW - 72, canvasH - 72);

  ctx.strokeStyle = "#EA580C";
  ctx.lineWidth = 2.5;
  ctx.strokeRect(48, 48, canvasW - 96, canvasH - 96);

  const drawCorner = (cx: number, cy: number, flipX: number, flipY: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(flipX, flipY);
    ctx.strokeStyle = "#F59E0B";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(8, 48);
    ctx.quadraticCurveTo(8, 8, 48, 8);
    ctx.stroke();
    drawCanvasStar(ctx, 28, 28, 9, "#FCD34D");
    ctx.restore();
  };
  drawCorner(48, 48, 1, 1);
  drawCorner(canvasW - 48, 48, -1, 1);
  drawCorner(48, canvasH - 48, 1, -1);
  drawCorner(canvasW - 48, canvasH - 48, -1, -1);

  // 3. البسملة الشريفة
  ctx.fillStyle = "#FDE68A";
  ctx.font = "bold 30px 'Traditional Arabic', 'Amiri', 'Cairo', 'Tahoma', serif";
  ctx.textAlign = "center";
  ctx.fillText("بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ", canvasW / 2, 98);

  // 4. شريط العنوان (ثيم ناري)
  const ribbonW = 740;
  const ribbonH = 76;
  const ribbonX = (canvasW - ribbonW) / 2;
  const ribbonY = 120;
  const ribbon = ctx.createLinearGradient(ribbonX, ribbonY, ribbonX + ribbonW, ribbonY + ribbonH);
  ribbon.addColorStop(0, "#7C2D12");
  ribbon.addColorStop(0.5, "#9A3412");
  ribbon.addColorStop(1, "#7C2D12");
  ctx.fillStyle = ribbon;
  ctx.beginPath();
  ctx.roundRect(ribbonX, ribbonY, ribbonW, ribbonH, 26);
  ctx.fill();

  ctx.strokeStyle = "#FCD34D";
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = "#FEF3C7";
  ctx.font = "bold 38px 'Traditional Arabic', 'Amiri', 'Cairo', 'Tahoma', serif";
  ctx.fillText("شَهَادَةُ حَمَاسٍ وَهِمَّةٍ قُرْآنِيَّة", canvasW / 2, ribbonY + 52);

  // عبارة التكريم
  ctx.fillStyle = "#D1D5DB";
  ctx.font = "bold 25px 'Cairo', 'Tahoma', 'Arial'";
  ctx.fillText("تُمنح هذه الشهادة المتميزة تقديراً للالتزام اليومي الاستثنائي والمثابرة", canvasW / 2, 238);

  // 5. شخصية الطفل مع الإطار النجمي الملكي
  const avatarCenterY = 345;
  const avatarRadius = 82;
  const displayName = (!studentName || studentName === "طفلي" || studentName === "الطفل 1") ? "بطل القرآن الكريم" : studentName;

  let avatarImg: HTMLImageElement | null = null;
  try {
    avatarImg =
      (await loadCanvasImage(`/avatars/${avatarName || "img-boy-1"}.jpg`)) ||
      (await loadCanvasImage(`/avatars/${avatarName || "boy1"}.png`));
  } catch {
    /* ignore */
  }

  drawAvatarWithStarFrame(ctx, canvasW / 2, avatarCenterY, avatarRadius, avatarImg, frameName);

  // 6. صفة واسم الطالب
  ctx.fillStyle = "#FCD34D";
  ctx.font = "bold 28px 'Traditional Arabic', 'Amiri', 'Cairo', serif";
  ctx.fillText("بَطَلُ التَّحَدِّي وَالْمُثَابَرَةِ", canvasW / 2, 458);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 52px 'Traditional Arabic', 'Amiri', 'Cairo', 'Tahoma', serif";
  ctx.fillText(displayName, canvasW / 2, 510);

  ctx.fillStyle = "#9CA3AF";
  ctx.font = "bold 21px 'Cairo', 'Tahoma', 'Arial'";
  ctx.fillText("لمواظبته المستمرة على التلاوة وإثبات همته القرآنية العالية", canvasW / 2, 548);

  // 7. شبكة بطاقات الإحصائيات (2 × 2)
  const statCards = [
    { title: "أيام الحماس المتتالية", value: `${currentStreak || 0} يوم`, color: "#EA580C" },
    { title: "أطول سلسلة التزام", value: `${longestStreak || 0} يوم`, color: "#D97706" },
    { title: "مجموع دقائق التلاوة", value: `${minutes || 0} دقيقة`, color: "#059669" },
    { title: "النجوم المكتسبة", value: `${coins.toLocaleString("en-US")} نجمة`, color: "#CA8A04" },
  ];

  const cardW = 430;
  const cardH = 92;
  const cardPositions = [
    { x: 95, y: 588, w: cardW, h: cardH },
    { x: 555, y: 588, w: cardW, h: cardH },
    { x: 95, y: 696, w: cardW, h: cardH },
    { x: 555, y: 696, w: cardW, h: cardH },
  ];

  statCards.forEach((st, idx) => {
    const pos = cardPositions[idx];
    ctx.fillStyle = "#1F2937";
    ctx.beginPath();
    ctx.roundRect(pos.x, pos.y, pos.w, pos.h, 20);
    ctx.fill();

    ctx.strokeStyle = "#374151";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = st.color;
    ctx.beginPath();
    ctx.arc(pos.x + pos.w - 46, pos.y + 46, 26, 0, Math.PI * 2); // نقلنا الأيقونة لليمين
    ctx.fill();

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "24px 'Tahoma', 'Segoe UI Emoji', sans-serif";
    ctx.textAlign = "center";
    // استخراج الأيقونة من النص
    const icon = st.value.slice(-2);
    const textVal = st.value.slice(0, -2).trim();
    ctx.fillText(icon.trim(), pos.x + pos.w - 46, pos.y + 55);

    ctx.textAlign = "right";
    ctx.fillStyle = "#9CA3AF";
    ctx.font = "bold 16px 'Cairo', 'Tahoma', 'Arial'";
    ctx.fillText(st.title, pos.x + pos.w - 85, pos.y + 36);

    ctx.fillStyle = "#F3F4F6";
    ctx.font = "bold 26px 'Cairo', 'Tahoma', 'Arial'";
    ctx.fillText(textVal, pos.x + pos.w - 85, pos.y + 72);
  });

  // 8. لوحة الحديث الشريف المحفز
  const hadithY = 812;
  const hadithW = 780;
  const hadithH = 78;
  const hadithX = (canvasW - hadithW) / 2;

  ctx.fillStyle = "rgba(17, 24, 39, 0.8)";
  ctx.beginPath();
  ctx.roundRect(hadithX, hadithY, hadithW, hadithH, 22);
  ctx.fill();
  ctx.strokeStyle = "#F59E0B";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  drawCanvasStar(ctx, hadithX + 32, hadithY + hadithH / 2, 11, "#FCD34D");
  drawCanvasStar(ctx, hadithX + hadithW - 32, hadithY + hadithH / 2, 11, "#FCD34D");

  ctx.textAlign = "center";
  ctx.fillStyle = "#FDE68A";
  ctx.font = "bold 29px 'Traditional Arabic', 'Amiri', 'Cairo', 'Tahoma', serif";
  ctx.fillText("« أَحَبُّ الأَعْمَالِ إِلَى اللَّهِ تَعَالَى أَدْوَمُهَا وَإِنْ قَلَّ »", canvasW / 2, hadithY + 41);

  ctx.fillStyle = "#9CA3AF";
  ctx.font = "bold 16px 'Cairo', 'Tahoma', 'Arial'";
  ctx.fillText("— قال رسول الله ﷺ —", canvasW / 2, hadithY + 66);

  // ختم الاعتماد الملكي
  drawRoyalIslamicSeal(ctx, 135, hadithY + 39, 44, "#F59E0B", "#7C2D12");

  // تحميل الشهادة
  const today = new Date();
  const safeName = displayName.replace(/\s+/g, "-");
  const filename = `شهادة-حماس-${safeName}-${today.toISOString().split("T")[0]}.png`;
  const dataUrl = canvas.toDataURL("image/png");

  await saveImageDataUrl(dataUrl, filename);
}

/** ينظّف اسم الطفل: إن كان فارغاً أو رموزاً فقط (- . -) يستخدم لقباً افتراضياً جميلاً */
export function sanitizeChildName(raw?: string | null): string {
  const s = (raw || "").trim();
  const lettersOnly = s.replace(/[\s\-_.،,؛;:!؟?*•~'"()\[\]]+/g, "");
  if (!s || !lettersOnly || lettersOnly === "طفلي" || lettersOnly === "الطفل1") {
    return "حافظ القرآن الصغير";
  }
  return s.replace(/\s+/g, " ");
}

/** يرسم رقماً ثم وحدته بالترتيب العربي الصحيح داخل Canvas: الرقم يميناً والوحدة يساره */
function drawValueWithUnit(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baselineY: number,
  value: string,
  unit: string,
  valueFont: string,
  unitFont: string,
  valueColor: string,
  unitColor: string
): void {
  ctx.save();
  const gap = 6;
  ctx.textAlign = "right";
  ctx.font = valueFont;
  const vw = ctx.measureText(value).width;
  ctx.font = unitFont;
  const uw = ctx.measureText(unit).width;
  const total = vw + gap + uw;
  const rightEdge = cx + total / 2;

  ctx.font = valueFont;
  ctx.fillStyle = valueColor;
  ctx.fillText(value, rightEdge, baselineY);

  ctx.font = unitFont;
  ctx.fillStyle = unitColor;
  ctx.fillText(unit, rightEdge - vw - gap, baselineY);
  ctx.restore();
}

/** أيقونات متجهية بسيطة لبطاقات الإنجاز */
function drawStatIcon(
  ctx: CanvasRenderingContext2D,
  kind: "book" | "layers" | "star" | "flame",
  cx: number,
  cy: number,
  color: string
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (kind === "star") {
    drawCanvasStar(ctx, cx, cy, 12, color);
  } else if (kind === "book") {
    // كتاب مفتوح
    ctx.beginPath();
    ctx.moveTo(cx, cy - 9);
    ctx.quadraticCurveTo(cx - 7, cy - 13, cx - 13, cy - 10);
    ctx.lineTo(cx - 13, cy + 9);
    ctx.quadraticCurveTo(cx - 7, cy + 6, cx, cy + 10);
    ctx.quadraticCurveTo(cx + 7, cy + 6, cx + 13, cy + 9);
    ctx.lineTo(cx + 13, cy - 10);
    ctx.quadraticCurveTo(cx + 7, cy - 13, cx, cy - 9);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - 9);
    ctx.lineTo(cx, cy + 10);
    ctx.stroke();
  } else if (kind === "layers") {
    // سور متقنة: طبقات متراكبة
    for (let i = 0; i < 3; i++) {
      const y = cy - 7 + i * 7;
      ctx.beginPath();
      ctx.moveTo(cx, y - 5);
      ctx.lineTo(cx + 13, y);
      ctx.lineTo(cx, y + 5);
      ctx.lineTo(cx - 13, y);
      ctx.closePath();
      if (i === 0) ctx.fill();
      else ctx.stroke();
    }
  } else if (kind === "flame") {
    // شعلة الالتزام
    ctx.beginPath();
    ctx.moveTo(cx, cy - 14);
    ctx.bezierCurveTo(cx + 11, cy - 4, cx + 10, cy + 6, cx + 4, cy + 10);
    ctx.bezierCurveTo(cx + 1, cy + 12, cx - 1, cy + 12, cx - 4, cy + 10);
    ctx.bezierCurveTo(cx - 10, cy + 6, cx - 11, cy - 4, cx, cy - 14);
    ctx.fill();
    ctx.fillStyle = "#FFF7DC";
    ctx.beginPath();
    ctx.moveTo(cx, cy - 2);
    ctx.bezierCurveTo(cx + 4, cy + 3, cx + 3, cy + 7, cx, cy + 8);
    ctx.bezierCurveTo(cx - 3, cy + 7, cx - 4, cy + 3, cx, cy - 2);
    ctx.fill();
  }
  ctx.restore();
}

export async function buildLegendaryCertificate({
  studentName,
  avatarName,
  frameName,
  totalAyahs = 0,
  surahsCompleted = 0,
  coins = 0,
  streakDays = 0,
}: {
  studentName: string;
  avatarName?: string;
  frameName?: string;
  totalAyahs?: number;
  surahsCompleted?: number;
  coins?: number;
  streakDays?: number;
}): Promise<string> {
  const unified = await buildUnifiedCertificateCanvas({
    kind: "legendary",
    studentName,
    avatarName,
    frameName,
    stats: [
      { label: "الآيات المنجزة", value: `${totalAyahs}` },
      { label: "السور المتقنة", value: `${surahsCompleted}` },
      { label: "النجوم", value: `${coins.toLocaleString("en-US")}` },
      { label: "أيام الالتزام", value: `${streakDays} يوم` },
    ],
  });
  return unified ? unified.toDataURL("image/png") : "";
}

async function _unusedLegacyLegendaryCertificate({
  studentName,
  avatarName,
  frameName,
  totalAyahs = 0,
  surahsCompleted = 0,
  coins = 0,
  streakDays = 0,
}: {
  studentName: string;
  avatarName?: string;
  frameName?: string;
  totalAyahs?: number;
  surahsCompleted?: number;
  coins?: number;
  streakDays?: number;
}): Promise<string> {
  // انتظار تحميل الخطوط العربية فعلياً قبل الرسم حتى لا تتكسر الحروف والتشكيل
  if (typeof document !== "undefined" && document.fonts) {
    try {
      await document.fonts.ready;
      await Promise.all([
        document.fonts.load("bold 54px 'Amiri'", "شهادة"),
        document.fonts.load("bold 30px 'Amiri'", "شهادة"),
        document.fonts.load("bold 24px 'Cairo'", "شهادة"),
      ]);
    } catch { /* ignore */ }
  }

  const W = 1080;
  const H = 1400;
  const SCALE = 2; // تصدير بدقة مضاعفة (2160×2800)
  const canvas = document.createElement("canvas");
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.scale(SCALE, SCALE);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  try {
    // منع أي تباعد حروف يكسر اتصال العربية والتشكيل
    (ctx as unknown as { letterSpacing: string }).letterSpacing = "0px";
  } catch { /* ignore */ }

  // لوحة ألوان: كريمي دافئ + ذهبي ملكي + فيروزي/زمردي + حبر بنّي
  const GOLD = "#C9A227";
  const GOLD_DARK = "#8A6A12";
  const GOLD_LIGHT = "#F2D57E";
  const TEAL = "#0E7C72";
  const TEAL_DARK = "#0A4F4A";
  const INK = "#33240A";
  const BROWN = "#6B4A08";
  const STONE = "#6A5C4A";

  const AMIRI = "'Amiri', 'Cairo', serif";
  const CAIRO = "'Cairo', 'Amiri', Tahoma, sans-serif";

  const displayName = sanitizeChildName(studentName);

  /* 1. الخلفية الكريمية الدافئة */
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#FFFCF3");
  bg.addColorStop(0.45, "#FBF3E0");
  bg.addColorStop(1, "#F3E4C4");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // هالة ذهبية ناعمة في الوسط
  const glow = ctx.createRadialGradient(W / 2, 400, 60, W / 2, 400, 680);
  glow.addColorStop(0, "rgba(242, 213, 126, 0.42)");
  glow.addColorStop(0.55, "rgba(14, 124, 114, 0.06)");
  glow.addColorStop(1, "rgba(242, 213, 126, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // نقش هندسي إسلامي خفيف جداً (نجوم ثمانية متكررة)
  ctx.save();
  ctx.globalAlpha = 0.06;
  const cell = 90;
  for (let gy = -cell; gy < H + cell; gy += cell) {
    for (let gx = -cell; gx < W + cell; gx += cell) {
      const offset = ((gy / cell) % 2 === 0) ? 0 : cell / 2;
      drawEightPointStar(ctx, gx + offset, gy, 15, "transparent", GOLD_DARK, 1.1);
    }
  }
  ctx.restore();

  /* 2. إطار إسلامي فاخر ذهبي وفيروزي */
  // خط ذهبي خارجي عريض
  const frameGrad = ctx.createLinearGradient(0, 0, W, H);
  frameGrad.addColorStop(0, "#E7C25C");
  frameGrad.addColorStop(0.5, GOLD);
  frameGrad.addColorStop(1, "#B8891B");
  ctx.strokeStyle = frameGrad;
  ctx.lineWidth = 14;
  ctx.strokeRect(28, 28, W - 56, H - 56);

  // خط فيروزي متوسط
  ctx.strokeStyle = TEAL;
  ctx.lineWidth = 3.5;
  ctx.strokeRect(50, 50, W - 100, H - 100);

  // خط ذهبي رفيع داخلي
  ctx.strokeStyle = "rgba(201, 162, 39, 0.55)";
  ctx.lineWidth = 1.4;
  ctx.strokeRect(62, 62, W - 124, H - 124);

  // زخارف الزوايا: نجمة ثمانية + أقواس إسلامية
  const corners: [number, number, number, number][] = [
    [50, 50, 1, 1],
    [W - 50, 50, -1, 1],
    [50, H - 50, 1, -1],
    [W - 50, H - 50, -1, -1],
  ];
  corners.forEach(([cx, cy, fx, fy]) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(fx, fy);
    // قوس زخرفي داخلي
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(14, 74);
    ctx.quadraticCurveTo(14, 14, 74, 14);
    ctx.stroke();
    ctx.strokeStyle = "rgba(14, 124, 114, 0.55)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(26, 62);
    ctx.quadraticCurveTo(26, 26, 62, 26);
    ctx.stroke();
    ctx.restore();
    // نجمة ثمانية في الزاوية
    drawEightPointStar(ctx, cx, cy, 24, "#FFFDF7", GOLD, 3);
    drawEightPointStar(ctx, cx, cy, 11, TEAL, "#0A4F4A", 1);
    drawCanvasStar(ctx, cx, cy, 4.5, "#FFF3C4");
  });

  /* 3. البسملة + فاصل */
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = BROWN;
  ctx.font = `bold 34px ${AMIRI}`;
  ctx.fillText("بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ", W / 2, 104);

  ctx.strokeStyle = "rgba(201, 162, 39, 0.65)";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 190, 128);
  ctx.lineTo(W / 2 - 18, 128);
  ctx.moveTo(W / 2 + 18, 128);
  ctx.lineTo(W / 2 + 190, 128);
  ctx.stroke();
  drawDiamond(ctx, W / 2, 128, 6, GOLD);

  /* 4. شارة/تاج ذهبي + شريط العنوان */
  const ribbonW = 780;
  const ribbonH = 66;
  const ribbonX = (W - ribbonW) / 2;
  const ribbonY = 178;
  // أطراف الشريط
  ctx.fillStyle = GOLD_DARK;
  ctx.beginPath();
  ctx.moveTo(ribbonX, ribbonY);
  ctx.lineTo(ribbonX - 38, ribbonY + ribbonH / 2);
  ctx.lineTo(ribbonX, ribbonY + ribbonH);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(ribbonX + ribbonW, ribbonY);
  ctx.lineTo(ribbonX + ribbonW + 38, ribbonY + ribbonH / 2);
  ctx.lineTo(ribbonX + ribbonW, ribbonY + ribbonH);
  ctx.closePath();
  ctx.fill();

  const ribbon = ctx.createLinearGradient(ribbonX, 0, ribbonX + ribbonW, 0);
  ribbon.addColorStop(0, GOLD_DARK);
  ribbon.addColorStop(0.5, "#EBCB6B");
  ribbon.addColorStop(1, GOLD_DARK);
  ctx.fillStyle = ribbon;
  ctx.beginPath();
  ctx.roundRect(ribbonX, ribbonY, ribbonW, ribbonH, 33);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 246, 214, 0.65)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(ribbonX + 7, ribbonY + 7, ribbonW - 14, ribbonH - 14, 27);
  ctx.stroke();

  // شارة دائرية ذهبية بالتاج أعلى الشريط
  const badgeY = ribbonY - 2;
  const badgeGrad = ctx.createLinearGradient(W / 2 - 40, badgeY - 40, W / 2 + 40, badgeY + 40);
  badgeGrad.addColorStop(0, "#FFF3C4");
  badgeGrad.addColorStop(0.5, "#EBCB6B");
  badgeGrad.addColorStop(1, "#A97C17");
  ctx.fillStyle = "#FBF3E0";
  ctx.beginPath();
  ctx.arc(W / 2, badgeY, 43, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = badgeGrad;
  ctx.beginPath();
  ctx.arc(W / 2, badgeY, 37, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = GOLD_DARK;
  ctx.lineWidth = 2;
  ctx.stroke();
  // التاج
  ctx.save();
  ctx.translate(W / 2, badgeY);
  ctx.fillStyle = TEAL_DARK;
  ctx.beginPath();
  ctx.moveTo(-20, 12);
  ctx.lineTo(-24, -10);
  ctx.lineTo(-10, -1);
  ctx.lineTo(0, -17);
  ctx.lineTo(10, -1);
  ctx.lineTo(24, -10);
  ctx.lineTo(20, 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = GOLD;
  ctx.fillRect(-22, 14, 44, 5);
  ctx.fillStyle = "#FFF3C4";
  ctx.beginPath();
  ctx.arc(-24, -10, 3, 0, Math.PI * 2);
  ctx.arc(0, -17, 3.4, 0, Math.PI * 2);
  ctx.arc(24, -10, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = INK;
  ctx.font = `bold 42px ${AMIRI}`;
  ctx.fillText("شَهَادَةُ فَخْرٍ وَإِتْقَانٍ قُرْآنِيّ", W / 2, ribbonY + 46);

  /* 5. ديباجة التكريم */
  ctx.fillStyle = STONE;
  ctx.font = `bold 20px ${CAIRO}`;
  ctx.fillText("تَشْهَدُ إِدَارَةُ رِعَايَةِ القُرْآنِ الكَرِيمِ لِلطِّفْلِ بِأَنَّ البَطَلَ المُبَارَكَ:", W / 2, 288);

  /* 6. ميدالية الأفاتار */
  const avatarY = 388;
  const avatarR = 78;
  const base = avatarName || "img-boy-1";
  const direct = /^(data:|https?:|\/)/.test(base) ? base : null;
  const [jpg, png] = direct
    ? [await loadCanvasImage(direct), null]
    : await Promise.all([
        loadCanvasImage(`/avatars/${base}.jpg`),
        loadCanvasImage(`/avatars/${base}.png`),
      ]);
  drawAvatarWithStarFrame(ctx, W / 2, avatarY, avatarR, jpg || png, frameName);

  /* 7. اسم الطفل داخل شريط أنيق */
  ctx.font = `bold 54px ${AMIRI}`;
  const nameWidth = ctx.measureText(displayName).width;
  const plateW = Math.min(920, Math.max(580, nameWidth + 150));
  const plateH = 86;
  const plateX = (W - plateW) / 2;
  const plateY = 492;

  const plateGrad = ctx.createLinearGradient(plateX, plateY, plateX + plateW, plateY + plateH);
  plateGrad.addColorStop(0, "#FFF9E6");
  plateGrad.addColorStop(0.5, "#F9E9BC");
  plateGrad.addColorStop(1, "#FFF9E6");
  ctx.fillStyle = plateGrad;
  ctx.beginPath();
  ctx.roundRect(plateX, plateY, plateW, plateH, 30);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.strokeStyle = "rgba(14, 124, 114, 0.35)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(plateX + 8, plateY + 8, plateW - 16, plateH - 16, 24);
  ctx.stroke();
  // نجمتان على طرفي الشريط
  drawEightPointStar(ctx, plateX + 34, plateY + plateH / 2, 13, TEAL, "#0A4F4A", 1.2);
  drawCanvasStar(ctx, plateX + 34, plateY + plateH / 2, 5, "#FFF3C4");
  drawEightPointStar(ctx, plateX + plateW - 34, plateY + plateH / 2, 13, TEAL, "#0A4F4A", 1.2);
  drawCanvasStar(ctx, plateX + plateW - 34, plateY + plateH / 2, 5, "#FFF3C4");

  ctx.fillStyle = INK;
  ctx.font = `bold 54px ${AMIRI}`;
  ctx.textAlign = "center";
  ctx.fillText(displayName, W / 2, plateY + 60);

  /* 8. نص التكريم */
  ctx.fillStyle = STONE;
  ctx.font = `bold 20px ${CAIRO}`;
  ctx.fillText("قَدْ تَمَيَّزَ بِحُسْنِ الاسْتِمَاعِ وَالمُوَاظَبَةِ عَلَى تِلَاوَةِ كِتَابِ اللَّهِ عَزَّ وَجَلَّ،", W / 2, 622);
  ctx.fillText("وَأَنْجَزَ وِرْدَهُ اليَوْمِيَّ بِجِدٍّ وَنَشَاطٍ، فَنَالَ هَذِهِ الشَّهَادَةَ تَكْرِيمَاً لَهُ وَتَشْجِيعَاً.", W / 2, 654);

  /* 9. بطاقات الإنجاز الأربع */
  const statCards: {
    title: string;
    value: string;
    unit: string;
    tint: string;
    icon: "book" | "layers" | "star" | "flame";
  }[] = [
    { title: "الآيات المنجزة", value: `${totalAyahs || 0}`, unit: "آية", tint: TEAL, icon: "book" },
    { title: "السور المتقنة", value: `${surahsCompleted || 0}`, unit: "سورة", tint: "#B45309", icon: "layers" },
    { title: "النجوم المكتسبة", value: `${(coins || 0).toLocaleString("en-US")}`, unit: "نجمة", tint: "#7C3AED", icon: "star" },
    { title: "الالتزام المتواصل", value: `${streakDays || 0}`, unit: "أيام", tint: "#B91C1C", icon: "flame" },
  ];
  const cardW = 232;
  const cardH = 138;
  const cardGap = 16;
  const cardY = 686;
  const startX = (W - (cardW * 4 + cardGap * 3)) / 2;

  statCards.forEach((st, idx) => {
    const x = startX + idx * (cardW + cardGap);
    // ظل خفيف
    ctx.save();
    ctx.shadowColor = "rgba(120, 90, 20, 0.16)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 5;
    const cardBg = ctx.createLinearGradient(x, cardY, x, cardY + cardH);
    cardBg.addColorStop(0, "#FFFFFF");
    cardBg.addColorStop(1, "#FFF8EA");
    ctx.fillStyle = cardBg;
    ctx.beginPath();
    ctx.roundRect(x, cardY, cardW, cardH, 22);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = "rgba(201, 162, 39, 0.45)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(x, cardY, cardW, cardH, 22);
    ctx.stroke();

    // شريط لوني علوي
    ctx.fillStyle = st.tint;
    ctx.beginPath();
    ctx.roundRect(x + 26, cardY + 14, cardW - 52, 4, 2);
    ctx.fill();

    // دائرة الأيقونة
    ctx.fillStyle = `${st.tint}1F`;
    ctx.beginPath();
    ctx.arc(x + cardW / 2, cardY + 42, 19, 0, Math.PI * 2);
    ctx.fill();
    drawStatIcon(ctx, st.icon, x + cardW / 2, cardY + 42, st.tint);

    // العنوان
    ctx.textAlign = "center";
    ctx.fillStyle = STONE;
    ctx.font = `bold 15px ${CAIRO}`;
    ctx.fillText(st.title, x + cardW / 2, cardY + 82);

    // القيمة + الوحدة بالترتيب العربي الصحيح
    drawValueWithUnit(
      ctx,
      x + cardW / 2,
      cardY + 116,
      st.value,
      st.unit,
      `bold 30px ${CAIRO}`,
      `bold 16px ${CAIRO}`,
      st.tint,
      INK
    );
  });

  /* 10. فاصل + التاريخ + الاعتماد + الختم الكبير */
  ctx.strokeStyle = "rgba(201, 162, 39, 0.5)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(100, 856);
  ctx.lineTo(W - 100, 856);
  ctx.stroke();
  drawDiamond(ctx, W / 2, 856, 6, GOLD);

  // التاريخ (يمين)
  ctx.textAlign = "right";
  ctx.fillStyle = STONE;
  ctx.font = `bold 15px ${CAIRO}`;
  ctx.fillText("تاريخ المنح والتكريم", W - 110, 906);
  {
    const now = new Date();
    const parts = [
      now.toLocaleDateString("ar-EG", { day: "numeric" }),
      now.toLocaleDateString("ar-EG", { month: "long" }),
      now.toLocaleDateString("ar-EG", { year: "numeric" }),
    ];
    ctx.fillStyle = INK;
    ctx.font = `bold 21px ${CAIRO}`;
    let cursor = W - 110;
    parts.forEach((part) => {
      ctx.textAlign = "right";
      ctx.fillText(part, cursor, 940);
      cursor -= ctx.measureText(part).width + 8;
    });
  }

  // اعتماد وليّ الأمر (يسار)
  ctx.textAlign = "left";
  ctx.fillStyle = STONE;
  ctx.font = `bold 15px ${CAIRO}`;
  ctx.fillText("اعتماد وليّ الأمر", 110, 906);
  ctx.fillStyle = TEAL;
  ctx.font = `bold 22px ${CAIRO}`;
  ctx.fillText("معتمد وموثَّق", 110, 940);

  // الختم الذهبي الكبير في المنتصف
  drawRoyalIslamicSeal(ctx, W / 2, 950, 68, GOLD, GOLD_DARK, "أبطال القرآن");

  /* 11. شريط الحديث الشريف السفلي */
  const hadithW = 880;
  const hadithH = 132;
  const hadithX = (W - hadithW) / 2;
  const hadithY = 1058;

  const hadithBg = ctx.createLinearGradient(hadithX, hadithY, hadithX, hadithY + hadithH);
  hadithBg.addColorStop(0, "#0F6B63");
  hadithBg.addColorStop(1, "#0A4A44");
  ctx.fillStyle = hadithBg;
  ctx.beginPath();
  ctx.roundRect(hadithX, hadithY, hadithW, hadithH, 26);
  ctx.fill();
  ctx.strokeStyle = GOLD_LIGHT;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(hadithX + 9, hadithY + 9, hadithW - 18, hadithH - 18, 20);
  ctx.stroke();

  drawEightPointStar(ctx, hadithX + 44, hadithY + hadithH / 2, 17, GOLD_LIGHT, "#FFF3C4", 1);
  drawEightPointStar(ctx, hadithX + hadithW - 44, hadithY + hadithH / 2, 17, GOLD_LIGHT, "#FFF3C4", 1);

  ctx.textAlign = "center";
  ctx.fillStyle = "#FFF6DC";
  ctx.font = `bold 36px ${AMIRI}`;
  ctx.fillText("« خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ »", W / 2, hadithY + 62);
  ctx.fillStyle = "rgba(255, 246, 220, 0.8)";
  ctx.font = `bold 16px ${CAIRO}`;
  ctx.fillText("— قال رسول الله ﷺ —", W / 2, hadithY + 100);

  /* 12. تذييل */
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(107, 74, 8, 0.75)";
  ctx.font = `bold 15px ${CAIRO}`;
  ctx.fillText("تطبيق حاج أيوب أمين • مصحف التبيان", W / 2, 1244);
  ctx.strokeStyle = "rgba(201, 162, 39, 0.45)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 160, 1268);
  ctx.lineTo(W / 2 - 12, 1268);
  ctx.moveTo(W / 2 + 12, 1268);
  ctx.lineTo(W / 2 + 160, 1268);
  ctx.stroke();
  drawDiamond(ctx, W / 2, 1268, 5, GOLD);

  return canvas.toDataURL("image/png");
}

/** تحميل الشهادة الأسطورية كصورة PNG عالية الدقة */
export async function downloadLegendaryCertificate(params: {
  studentName: string;
  avatarName?: string;
  frameName?: string;
  totalAyahs?: number;
  surahsCompleted?: number;
  coins?: number;
  streakDays?: number;
}): Promise<void> {
  const dataUrl = await buildLegendaryCertificate(params);
  const displayName = sanitizeChildName(params.studentName);
  const safeName = displayName.replace(/\s+/g, "-");
  const filename = `الشهادة-الأسطورية-${safeName}-${new Date().toISOString().split("T")[0]}.png`;
  await saveImageDataUrl(dataUrl, filename);
}

/**
 * شهادة الارتقاء والألقاب القرآنية (بوابة التحدي وسور القرآن)
 * تُولَّد كصورة عالية الدقة PNG فائقة الفخامة
 */
export async function downloadLevelCertificate({
  studentName,
  level,
  title,
  surahsCount,
  headerText = "شهادة الارتقاء القرآني",
}: {
  studentName: string;
  level: number;
  title: string;
  surahsCount: number;
  headerText?: string;
}): Promise<void> {
  await downloadUnifiedCertificate(
    {
      kind: "level",
      studentName,
      title: headerText,
      subtitle: `المستوى ${level} — ${title}`,
      stats: [
        { label: "المستوى", value: `${level}` },
        { label: "السور المنجزة", value: `${surahsCount}` },
      ],
    },
    `شهادة-ارتقاء-مستوى${level}`
  );
}

async function _unusedLegacyLevelCertificate({
  studentName,
  level,
  title,
  surahsCount,
  headerText = "شَهَادَةُ ارْتِقَاءٍ وَتَمَيُّزٍ قُرْآنِيّ",
}: {
  studentName: string;
  level: number;
  title: string;
  surahsCount: number;
  headerText?: string;
}): Promise<void> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try { await document.fonts.ready; } catch { /* ignore */ }
  }

  const canvas = document.createElement("canvas");
  const canvasW = 1080;
  const canvasH = 1350;
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // 1. خلفية ملكية عاجية مع لمسات زمردية وذهبية
  const bg = ctx.createLinearGradient(0, 0, 0, canvasH);
  bg.addColorStop(0, "#FCFAF2");
  bg.addColorStop(0.5, "#F7F2E4");
  bg.addColorStop(1, "#EFE6CE");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvasW, canvasH);

  // هالة إضاءة روحانية مركزية
  const glow = ctx.createRadialGradient(canvasW / 2, canvasH * 0.45, 100, canvasW / 2, canvasH * 0.45, 750);
  glow.addColorStop(0, "rgba(212, 175, 55, 0.2)");
  glow.addColorStop(0.6, "rgba(16, 185, 129, 0.06)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, canvasW, canvasH);

  // زخرفة هندسية رقيقة بالخلفية
  ctx.strokeStyle = "rgba(180, 140, 40, 0.05)";
  ctx.lineWidth = 1;
  for (let x = 40; x < canvasW; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvasH);
    ctx.stroke();
  }
  for (let y = 40; y < canvasH; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvasW, y);
    ctx.stroke();
  }

  // 2. إطارات ذهبية وزوايا أندلسية
  const GOLD = "#D4AF37";
  const GOLD_DARK = "#9A7314";
  const EMERALD = "#065F46";

  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 10;
  ctx.strokeRect(36, 36, canvasW - 72, canvasH - 72);

  ctx.strokeStyle = EMERALD;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(52, 52, canvasW - 104, canvasH - 104);

  ctx.strokeStyle = "rgba(212, 175, 55, 0.4)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(64, 64, canvasW - 128, canvasH - 128);

  // نجوم ثمانية في الزوايا الأربع
  const corners: [number, number][] = [
    [52, 52],
    [canvasW - 52, 52],
    [52, canvasH - 52],
    [canvasW - 52, canvasH - 52],
  ];
  corners.forEach(([cx, cy]) => {
    drawEightPointStar(ctx, cx, cy, 26, GOLD, GOLD_DARK, 2);
    drawCanvasStar(ctx, cx, cy, 8, "#FFFBEB");
  });

  // 3. البسملة الشريفة
  ctx.textAlign = "center";
  ctx.fillStyle = "#8C6514";
  ctx.font = "bold 34px 'Traditional Arabic', 'Amiri', 'Cairo', serif";
  ctx.fillText("بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ", canvasW / 2, 115);

  // 4. شريط العنوان الملكي الأخضر والذهبي
  const ribbonW = 820;
  const ribbonH = 84;
  const ribbonX = (canvasW - ribbonW) / 2;
  const ribbonY = 145;
  const ribbonGrad = ctx.createLinearGradient(ribbonX, ribbonY, ribbonX + ribbonW, ribbonY + ribbonH);
  ribbonGrad.addColorStop(0, "#064E3B");
  ribbonGrad.addColorStop(0.5, "#047857");
  ribbonGrad.addColorStop(1, "#064E3B");
  ctx.fillStyle = ribbonGrad;
  ctx.beginPath();
  ctx.roundRect(ribbonX, ribbonY, ribbonW, ribbonH, 28);
  ctx.fill();

  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.fillStyle = "#FEF3C7";
  ctx.font = "bold 40px 'Traditional Arabic', 'Amiri', 'Cairo', serif";
  ctx.fillText(headerText, canvasW / 2, ribbonY + 56);

  // 5. ديباجة التكريم
  ctx.fillStyle = "#4B5563";
  ctx.font = "bold 24px 'Cairo', 'Tahoma', 'Arial'";
  ctx.fillText("تَشْهَدُ إِدَارَةُ رِيَاضِ القُرْآنِ الكَرِيمِ بِأَنَّ القَارِئَ الحَافِظَ المُبَارَكَ", canvasW / 2, 285);

  // 6. اسم الطالب بخط بارز فخم وهالة ذهبية
  const displayName = !studentName || studentName === "طفلي" || studentName === "الطفل 1" ? "بطل القرآن الكريم" : studentName;

  ctx.fillStyle = "#064E3B";
  ctx.font = "bold 58px 'Traditional Arabic', 'Amiri', 'Cairo', 'Tahoma', serif";
  ctx.fillText(displayName, canvasW / 2, 365);

  // خط زخرفي تحت الاسم
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(canvasW / 2 - 240, 395);
  ctx.lineTo(canvasW / 2 + 240, 395);
  ctx.stroke();
  drawEightPointStar(ctx, canvasW / 2, 395, 12, GOLD, GOLD_DARK, 1);

  // 7. اللقب القرآني الممنوح
  ctx.fillStyle = "#374151";
  ctx.font = "bold 25px 'Cairo', 'Tahoma', 'Arial'";
  ctx.fillText("قَدْ أَتَمَّ بِنَجَاحٍ مُتَطَلَّبَاتِ الحِفْظِ وَالتَّرْتِيلِ وَاسْتَحَقَّ بِجَدَارَةٍ", canvasW / 2, 445);

  // بطاقة اللقب المذهب
  const badgeW = 680;
  const badgeH = 92;
  const badgeX = (canvasW - badgeW) / 2;
  const badgeY = 475;
  const badgeGrad = ctx.createLinearGradient(badgeX, badgeY, badgeX + badgeW, badgeY + badgeH);
  badgeGrad.addColorStop(0, "#78350F");
  badgeGrad.addColorStop(0.5, "#B45309");
  badgeGrad.addColorStop(1, "#78350F");
  ctx.fillStyle = badgeGrad;
  ctx.beginPath();
  ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 26);
  ctx.fill();

  ctx.strokeStyle = "#FDE68A";
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = "#FFFBEB";
  ctx.font = "bold 42px 'Traditional Arabic', 'Amiri', 'Cairo', serif";
  ctx.fillText(title, canvasW / 2, badgeY + 60);

  // 8. شبكة بطاقات الإنجاز (3 بطاقات أنيقة)
  const stats = [
    { label: "السور والأجزاء المنجزة", val: `${surahsCount} سورة / جزءاً`, icon: "BookOpen", col: "#047857" },
    { label: "المستوى القرآني", val: `المستوى ${level}`, icon: "Crown", col: "#B45309" },
    { label: "تاريخ المنح والاعتماد", val: new Date().toLocaleDateString("ar-EG", { year: "numeric", month: "long", day: "numeric" }), icon: "", col: "#1D4ED8" },
  ];

  const colW = 280;
  const colH = 110;
  const startX = (canvasW - (colW * 3 + 40)) / 2;
  const startY = 605;

  stats.forEach((st, i) => {
    const cx = startX + i * (colW + 20);
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.roundRect(cx, startY, colW, colH, 20);
    ctx.fill();

    ctx.strokeStyle = "#E5D9BC";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = st.col;
    ctx.font = "bold 17px 'Cairo', 'Tahoma', 'Arial'";
    ctx.fillText(`${st.icon} ${st.label}`, cx + colW / 2, startY + 42);

    ctx.fillStyle = "#111827";
    ctx.font = "bold 23px 'Cairo', 'Tahoma', 'Arial'";
    ctx.fillText(st.val, cx + colW / 2, startY + 84);
  });

  // 9. لوحة الحديث النبوي الشريف
  const hadithY = 760;
  const hadithW = 840;
  const hadithH = 120;
  const hadithX = (canvasW - hadithW) / 2;

  ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
  ctx.beginPath();
  ctx.roundRect(hadithX, hadithY, hadithW, hadithH, 24);
  ctx.fill();

  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  drawCanvasStar(ctx, hadithX + 35, hadithY + hadithH / 2, 12, GOLD);
  drawCanvasStar(ctx, hadithX + hadithW - 35, hadithY + hadithH / 2, 12, GOLD);

  ctx.fillStyle = "#78350F";
  ctx.font = "bold 27px 'Traditional Arabic', 'Amiri', 'Cairo', serif";
  ctx.fillText("« يُقَالُ لِصَاحِبِ الْقُرْآنِ: اقْرَأْ وَارْتَقِ وَرَتِّلْ كَمَا كُنْتَ تُرَتِّلُ فِي الدُّنْيَا »", canvasW / 2, hadithY + 52);
  ctx.fillText("« فَإِنَّ مَنْزِلَتَكَ عِنْدَ آخِرِ آيَةٍ تَقْرَأُ بِهَا »", canvasW / 2, hadithY + 92);

  // 10. الختم الملكي وتفاصيل الاعتماد في الأسفل
  drawRoyalIslamicSeal(ctx, 220, 1020, 68);

  ctx.textAlign = "right";
  ctx.fillStyle = "#1F2937";
  ctx.font = "bold 22px 'Cairo', 'Tahoma', 'Arial'";
  ctx.fillText("تَوْقِيعُ وَاعْتِمَادُ الإِدَارَة", canvasW - 140, 975);

  ctx.fillStyle = "#047857";
  ctx.font = "bold 26px 'Traditional Arabic', 'Amiri', serif";
  ctx.fillText("إِدَارَةُ مَنْظُومَةِ رِيَاضِ القُرْآنِ الكَرِيم", canvasW - 140, 1018);

  ctx.fillStyle = "#6B7280";
  ctx.font = "bold 16px 'Cairo', 'Tahoma', 'Arial'";
  const certId = `CERT-${String(level).padStart(3, "0")}-${new Date().getFullYear()}`;
  ctx.fillText(`رَقْمُ القَيْدِ التَّوْثِيقِيّ: ${certId}`, canvasW - 140, 1055);
  ctx.fillText("صَدَرَتْ عَبْرَ تَطْبِيقِ المُصْحَفِ المُرَتَّلِ بِرِوَايَةِ وَرْش", canvasW - 140, 1085);

  // 11. حفظ الصورة الفاخرة بجودة فائقة
  const safeName = displayName.replace(/\s+/g, "-");
  const filename = `شهادة-ارتقاء-${safeName}-مستوى${level}.png`;
  const dataUrl = canvas.toDataURL("image/png");
  await saveImageDataUrl(dataUrl, filename);
}

/* ============================================================================
 *  بطاقة تهنئة الأسبوع المثالي — نسخة أسبوعية مصوّرة تُحمَّل وتُشارك
 * ========================================================================== */

export interface WeeklyCertificateDay {
  /** اسم اليوم (الأحد، الإثنين...) */
  label: string;
  /** هل استمع الطفل فيه؟ */
  active: boolean;
  /** دقائق التلاوة في ذلك اليوم */
  minutes: number;
}

export interface WeeklyCertificateData {
  studentName?: string;
  avatarName?: string;
  frameName?: string;
  days: WeeklyCertificateDay[];
  activeDays: number;
  minutes: number;
  ayahs: number;
  coins: number;
  memorizedSurahs: number;
}

const WEEK_GOLD = "#F4C542";
const WEEK_GOLD_DARK = "#B8891B";
const WEEK_GOLD_LIGHT = "#FFE9A3";
const WEEK_INK = "#F8FAF7";
const WEEK_MUTED = "#BFD8CF";

/** يرسم بطاقة الأسبوع المثالي على Canvas ويعيدها (بلا تحميل). */
async function buildWeeklyCertificate(data: WeeklyCertificateData): Promise<HTMLCanvasElement | null> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try { await document.fonts.ready; } catch { /* ignore */ }
  }

  const canvas = document.createElement("canvas");
  const W = 1080;
  const H = 1350;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  // 1. خلفية ليلية زمردية بهالة ذهبية
  const bg = ctx.createLinearGradient(0, 0, W * 0.3, H);
  bg.addColorStop(0, "#062B27");
  bg.addColorStop(0.5, "#0A453C");
  bg.addColorStop(1, "#041F1B");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W / 2, 470, 80, W / 2, 470, 760);
  glow.addColorStop(0, "rgba(244, 197, 66, 0.22)");
  glow.addColorStop(1, "rgba(244, 197, 66, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // نجوم متلألئة ثابتة المواضع
  for (let i = 0; i < 46; i++) {
    const x = (i * 197 + 61) % W;
    const y = (i * 331 + 97) % H;
    const r = 1.4 + ((i * 7) % 5) * 0.6;
    ctx.globalAlpha = 0.25 + ((i * 13) % 40) / 100;
    drawCanvasStar(ctx, x, y, r, i % 3 === 0 ? WEEK_GOLD_LIGHT : "#CFEFE4");
  }
  ctx.globalAlpha = 1;

  // 2. الإطارات الذهبية
  ctx.strokeStyle = WEEK_GOLD;
  ctx.lineWidth = 10;
  ctx.strokeRect(34, 34, W - 68, H - 68);
  ctx.strokeStyle = WEEK_GOLD_DARK;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(56, 56, W - 112, H - 112);
  ctx.strokeStyle = "rgba(244, 197, 66, 0.28)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(70, 70, W - 140, H - 140);

  const corners: [number, number][] = [
    [56, 56],
    [W - 56, 56],
    [56, H - 56],
    [W - 56, H - 56],
  ];
  corners.forEach(([cx, cy]) => {
    drawEightPointStar(ctx, cx, cy, 27, WEEK_GOLD, WEEK_GOLD_DARK, 2);
    drawCanvasStar(ctx, cx, cy, 8, WEEK_GOLD_LIGHT);
  });

  // 3. البسملة والتاج
  ctx.fillStyle = WEEK_GOLD_LIGHT;
  ctx.font = "bold 30px 'Traditional Arabic', 'Amiri', 'Cairo', 'Tahoma', serif";
  ctx.fillText("بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ", W / 2, 120);

  ctx.font = "44px 'Segoe UI Emoji', 'Tahoma', sans-serif";
  // star omitted

  // 4. شريط العنوان
  const ribbonW = 860;
  const ribbonH = 84;
  const ribbonX = (W - ribbonW) / 2;
  const ribbonY = 208;
  const ribbon = ctx.createLinearGradient(ribbonX, 0, ribbonX + ribbonW, 0);
  ribbon.addColorStop(0, WEEK_GOLD_DARK);
  ribbon.addColorStop(0.5, WEEK_GOLD);
  ribbon.addColorStop(1, WEEK_GOLD_DARK);
  ctx.fillStyle = ribbon;
  ctx.beginPath();
  ctx.roundRect(ribbonX, ribbonY, ribbonW, ribbonH, 42);
  ctx.fill();
  ctx.strokeStyle = WEEK_GOLD_LIGHT;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#231A00";
  ctx.font = "bold 38px 'Traditional Arabic', 'Amiri', 'Cairo', serif";
  ctx.fillText("بِطَاقَةُ تَهْنِئَةٍ لِلْأُسْبُوعِ الْمِثَالِيّ", W / 2, ribbonY + 56);

  drawCanvasStar(ctx, ribbonX - 26, ribbonY + ribbonH / 2, 9, WEEK_GOLD_LIGHT);
  drawCanvasStar(ctx, ribbonX + ribbonW + 26, ribbonY + ribbonH / 2, 9, WEEK_GOLD_LIGHT);

  // 5. عبارة التهنئة
  ctx.fillStyle = WEEK_MUTED;
  ctx.font = "bold 24px 'Cairo', 'Tahoma', 'Arial'";
  ctx.fillText("أسبوعٌ كاملٌ من الورد القرآني دون انقطاع — ما شاء الله!", W / 2, 345);

  // 6. ميدالية الأفاتار
  const avatarX = W / 2;
  const avatarY = 455;
  const avatarR = 82;

  const displayName =
    !data.studentName || data.studentName === "طفلي" || data.studentName === "الطفل 1"
      ? "بطل القرآن الكريم"
      : data.studentName;

  let avatarImg: HTMLImageElement | null = null;
  try {
    avatarImg =
      (await loadCanvasImage(`/avatars/${data.avatarName || "img-boy-1"}.jpg`)) ||
      (await loadCanvasImage(`/avatars/${data.avatarName || "boy1"}.png`));
  } catch {
    /* تجاهل */
  }

  drawAvatarWithStarFrame(ctx, avatarX, avatarY, avatarR, avatarImg, data.frameName);

  // 7. الاسم وخط زخرفي
  ctx.fillStyle = WEEK_GOLD_LIGHT;
  ctx.font = "bold 54px 'Traditional Arabic', 'Amiri', 'Cairo', serif";
  ctx.fillText(displayName, W / 2, 610);

  const nameW = ctx.measureText(displayName).width;
  ctx.strokeStyle = WEEK_GOLD;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(W / 2 - nameW / 2 - 46, 630);
  ctx.lineTo(W / 2 + nameW / 2 + 46, 630);
  ctx.stroke();
  drawDiamond(ctx, W / 2, 630, 7, WEEK_GOLD_DARK);

  // 8. شريط أيام الأسبوع السبعة
  const days = data.days.slice(-7);
  const chipW = 118;
  const chipGap = 14;
  const chipsWidth = days.length * chipW + (days.length - 1) * chipGap;
  const chipX = (W - chipsWidth) / 2;
  const chipY = 672;
  const chipH = 132;

  days.forEach((day, idx) => {
    const x = chipX + idx * (chipW + chipGap);
    ctx.fillStyle = day.active ? "rgba(244, 197, 66, 0.18)" : "rgba(255, 255, 255, 0.06)";
    ctx.beginPath();
    ctx.roundRect(x, chipY, chipW, chipH, 22);
    ctx.fill();
    ctx.strokeStyle = day.active ? WEEK_GOLD : "rgba(191, 216, 207, 0.28)";
    ctx.lineWidth = day.active ? 2.5 : 1.5;
    ctx.stroke();

    ctx.fillStyle = day.active ? WEEK_GOLD_LIGHT : WEEK_MUTED;
    ctx.font = "bold 17px 'Cairo', 'Tahoma', 'Arial'";
    ctx.fillText((day.label || "").replace("ال", ""), x + chipW / 2, chipY + 34);

    ctx.font = day.active ? "34px 'Segoe UI Emoji', 'Tahoma', sans-serif" : "bold 22px 'Cairo', 'Tahoma'";
    ctx.fillStyle = day.active ? WEEK_GOLD : "rgba(191, 216, 207, 0.45)";
    ctx.fillText(day.active ? "•" : "○", x + chipW / 2, chipY + 82);

    ctx.fillStyle = day.active ? WEEK_MUTED : "rgba(191, 216, 207, 0.45)";
    ctx.font = "bold 15px 'Cairo', 'Tahoma', 'Arial'";
    ctx.fillText(day.active ? `${Math.round(day.minutes)} د` : "—", x + chipW / 2, chipY + 114);
  });

  // 9. بطاقات الإنجاز
  const statCards = [
    { title: "أيام الالتزام", value: `${data.activeDays} / 7` },
    { title: "دقائق التلاوة", value: `${Math.round(data.minutes)} دقيقة` },
    { title: "الآيات المسموعة", value: `${Math.round(data.ayahs)} آية` },
    { title: "النجوم المكتسبة", value: `${(data.coins || 0).toLocaleString("en-US")} نجمة` },
  ];
  const cardW = 430;
  const cardH = 92;
  const cardPositions = [
    { x: 88, y: 838 },
    { x: 562, y: 838 },
    { x: 88, y: 944 },
    { x: 562, y: 944 },
  ];

  statCards.forEach((st, idx) => {
    const pos = cardPositions[idx];
    ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
    ctx.beginPath();
    ctx.roundRect(pos.x, pos.y, cardW, cardH, 20);
    ctx.fill();
    ctx.strokeStyle = "rgba(244, 197, 66, 0.42)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = "right";
    ctx.fillStyle = WEEK_MUTED;
    ctx.font = "bold 17px 'Cairo', 'Tahoma', 'Arial'";
    ctx.fillText(st.title, pos.x + cardW - 28, pos.y + 36);

    ctx.fillStyle = WEEK_GOLD_LIGHT;
    ctx.font = "black 28px 'Cairo', 'Tahoma', 'Arial'";
    ctx.fillText(st.value, pos.x + cardW - 28, pos.y + 72);
  });
  ctx.textAlign = "center";

  // 10. السور المحفوظة
  const sfatY = 1062;
  const sfatW = 800;
  const sfatX = (W - sfatW) / 2;
  ctx.fillStyle = "rgba(244, 197, 66, 0.12)";
  ctx.beginPath();
  ctx.roundRect(sfatX, sfatY, sfatW, 74, 22);
  ctx.fill();
  ctx.strokeStyle = "rgba(244, 197, 66, 0.5)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = WEEK_GOLD_LIGHT;
  ctx.font = "bold 26px 'Cairo', 'Tahoma', 'Arial'";
  ctx.fillText(
    `السور المحفوظة كاملةً: ${data.memorizedSurahs} سورة`,
    W / 2,
    sfatY + 47,
  );

  // 11. لوحة الحديث
  const hadithY = 1162;
  const hadithW = 820;
  const hadithH = 86;
  const hadithX = (W - hadithW) / 2;
  ctx.fillStyle = "rgba(4, 31, 27, 0.65)";
  ctx.beginPath();
  ctx.roundRect(hadithX, hadithY, hadithW, hadithH, 24);
  ctx.fill();
  ctx.strokeStyle = WEEK_GOLD;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  drawCanvasStar(ctx, hadithX + 32, hadithY + hadithH / 2, 10, WEEK_GOLD_LIGHT);
  drawCanvasStar(ctx, hadithX + hadithW - 32, hadithY + hadithH / 2, 10, WEEK_GOLD_LIGHT);

  ctx.fillStyle = WEEK_GOLD_LIGHT;
  ctx.font = "bold 27px 'Traditional Arabic', 'Amiri', 'Cairo', 'Tahoma', serif";
  ctx.fillText("« أَحَبُّ الأَعْمَالِ إِلَى اللَّهِ تَعَالَى أَدْوَمُهَا وَإِنْ قَلَّ »", W / 2, hadithY + 42);
  ctx.fillStyle = WEEK_MUTED;
  ctx.font = "bold 15px 'Cairo', 'Tahoma', 'Arial'";
  ctx.fillText("— قال رسول الله ﷺ —", W / 2, hadithY + 68);

  // 12. التذييل: التاريخ + اعتماد وليّ الأمر
  const today = new Date();
  const dateText = today.toLocaleDateString("ar-EG", { year: "numeric", month: "long", day: "numeric" });

  ctx.textAlign = "right";
  ctx.fillStyle = WEEK_MUTED;
  ctx.font = "bold 17px 'Cairo', 'Tahoma', 'Arial'";
  ctx.fillText(`تاريخ المنح: ${dateText}`, W - 110, 1300);

  ctx.textAlign = "left";
  ctx.fillText("اعتماد وليّ الأمر: معتمد", 110, 1300);

  // ختم الاعتماد الملكي للأسبوع المثالي
  drawRoyalIslamicSeal(ctx, 160, 1260, 44, WEEK_GOLD, WEEK_GOLD_DARK);

  return canvas;
}

function weeklyFileName(displayName: string): string {
  const safeName = (displayName || "بطل-القرآن").replace(/\s+/g, "-");
  return `بطاقة-الأسبوع-المثالي-${safeName}-${new Date().toISOString().split("T")[0]}.png`;
}

/* ==========================================================================
 *  القالب الموحّد الأنيق والصغير لجميع الشهادات (800×520)
 * ========================================================================== */

export type UnifiedCertificateKind = "enthusiasm" | "diligence" | "legendary" | "level" | "weekly";

export interface UnifiedCertificateOptions {
  kind: UnifiedCertificateKind;
  studentName: string;
  avatarName?: string;
  frameName?: string;
  title?: string;
  subtitle?: string;
  message?: string;
  stats?: { label: string; value: string }[];
  dateText?: string;
}

const UNIFIED_PRESETS: Record<
  UnifiedCertificateKind,
  {
    badge: string;
    title: string;
    message: string;
    primary: string;
    secondary: string;
    bgTop: string;
    bgBottom: string;
  }
> = {
  enthusiasm: {
    badge: "الحماس",
    title: "شهادة الحماس والمثابرة",
    message: "تُمنح تقديراً للمواظبة اليومية والهمة العالية في تعلم كتاب الله.",
    primary: "#D97706",
    secondary: "#EA580C",
    bgTop: "#FFFBEB",
    bgBottom: "#FFF7ED",
  },
  diligence: {
    badge: "الاجتهاد",
    title: "شهادة الاجتهاد والتميّز",
    message: "تُمنح تقديراً لحسن الاستماع والاجتهاد المستمر في حفظ وتلاوة القرآن الكريم.",
    primary: "#059669",
    secondary: "#0F766E",
    bgTop: "#ECFDF5",
    bgBottom: "#F0FDFA",
  },
  legendary: {
    badge: "الإتقان",
    title: "شهادة الإتقان والتفوّق",
    message: "تُمنح اعترافاً بإتمام الورد القرآني والتفوّق المبارك في التلاوة والحفظ.",
    primary: "#B45309",
    secondary: "#047857",
    bgTop: "#FFFBEB",
    bgBottom: "#ECFDF5",
  },
  level: {
    badge: "الارتقاء",
    title: "شهادة الارتقاء القرآني",
    message: "تُمنح احتفاءً بالارتقاء إلى مستوى قرآني جديد بفضل الجد والمثابرة.",
    primary: "#0D9488",
    secondary: "#047857",
    bgTop: "#F0FDFA",
    bgBottom: "#ECFDF5",
  },
  weekly: {
    badge: "الأسبوعية",
    title: "شهادة الإنجاز الأسبوعي",
    message: "تُمنح تقديراً للالتزام المثمر طوال الأسبوع في الاستماع والمراجعة.",
    primary: "#B45309",
    secondary: "#92400E",
    bgTop: "#FAFAF9",
    bgBottom: "#FFFBEB",
  },
};

function drawRoundRectCompat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  if (typeof (ctx as any).roundRect === "function") {
    ctx.beginPath();
    (ctx as any).roundRect(x, y, w, h, r);
    return;
  }
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export async function buildUnifiedCertificateCanvas(
  opts: UnifiedCertificateOptions
): Promise<HTMLCanvasElement | null> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try { await document.fonts.ready; } catch { /* ignore */ }
  }
  const canvas = document.createElement("canvas");
  const W = 800;
  const H = 520;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const preset = UNIFIED_PRESETS[opts.kind];
  const displayName = sanitizeChildName(opts.studentName);
  const dateLabel =
    opts.dateText ||
    new Date().toLocaleDateString("ar-DZ", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });

  // خلفية متناسقة ناعمة
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, preset.bgTop);
  bg.addColorStop(1, preset.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // إطار مزدوج موحّد
  ctx.strokeStyle = preset.primary;
  ctx.lineWidth = 4;
  drawRoundRectCompat(ctx, 18, 18, W - 36, H - 36, 22);
  ctx.stroke();

  ctx.strokeStyle = `${preset.primary}66`;
  ctx.lineWidth = 1.5;
  drawRoundRectCompat(ctx, 28, 28, W - 56, H - 56, 16);
  ctx.stroke();

  // رأس الشهادة: بسملة + شارة النوع
  ctx.textAlign = "center";
  ctx.fillStyle = preset.secondary;
  ctx.font = "bold 20px 'Amiri', 'Traditional Arabic', 'Cairo', serif";
  ctx.fillText("بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ", W / 2, 68);

  // شارة النوع
  ctx.fillStyle = preset.primary;
  drawRoundRectCompat(ctx, W / 2 - 58, 82, 116, 28, 14);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 14px 'Cairo', 'Tahoma', Arial, sans-serif";
  ctx.fillText(preset.badge, W / 2, 101);

  // العنوان الرئيسي
  ctx.fillStyle = "#1C1917";
  ctx.font = "bold 28px 'Amiri', 'Traditional Arabic', 'Cairo', serif";
  ctx.fillText(opts.title || preset.title, W / 2, 148);

  // صورة الطفل إن توفرت (دائرة صغيرة أنيقة)
  let nameY = 232;
  if (opts.avatarName) {
    try {
      const img =
        (await loadCanvasImage(`/avatars/${opts.avatarName}.jpg`)) ||
        (await loadCanvasImage(`/avatars/${opts.avatarName}.png`));
      if (img) {
        drawAvatarWithStarFrame(ctx, W / 2, 198, 34, img, opts.frameName, "#FFFFFF");
        nameY = 274;
      }
    } catch { /* ignore */ }
  }

  // عبارة المنح واسم الطفل
  ctx.fillStyle = "#78716C";
  ctx.font = "bold 14px 'Cairo', 'Tahoma', Arial, sans-serif";
  ctx.fillText("تُمنح بكل فخر وتقدير إلى", W / 2, nameY - 30);

  let nameFontSize = 36;
  ctx.font = `bold ${nameFontSize}px 'Amiri', 'Traditional Arabic', 'Cairo', serif`;
  while (ctx.measureText(displayName).width > W - 140 && nameFontSize > 22) {
    nameFontSize -= 2;
    ctx.font = `bold ${nameFontSize}px 'Amiri', 'Traditional Arabic', 'Cairo', serif`;
  }
  ctx.fillStyle = preset.secondary;
  ctx.fillText(displayName, W / 2, nameY + 4);

  if (opts.subtitle) {
    ctx.fillStyle = preset.primary;
    ctx.font = "bold 14px 'Cairo', 'Tahoma', Arial, sans-serif";
    ctx.fillText(opts.subtitle, W / 2, nameY + 28);
  }

  // نص التهنئة
  ctx.fillStyle = "#44403C";
  ctx.font = "bold 14px 'Cairo', 'Tahoma', Arial, sans-serif";
  ctx.fillText(opts.message || preset.message, W / 2, nameY + (opts.subtitle ? 56 : 38));

  // بطاقات الإحصائيات المختصرة (سطر واحد أنيق حتى 4 عناصر)
  const items = (opts.stats || []).slice(0, 4);
  if (items.length > 0) {
    const gap = 12;
    const totalW = W - 120;
    const cardW = (totalW - gap * (items.length - 1)) / items.length;
    const cardY = 352;
    const cardH = 66;
    items.forEach((st, idx) => {
      const x = W - 60 - cardW - idx * (cardW + gap);
      ctx.fillStyle = "#FFFFFF";
      drawRoundRectCompat(ctx, x, cardY, cardW, cardH, 12);
      ctx.fill();
      ctx.strokeStyle = `${preset.primary}44`;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = "#78716C";
      ctx.font = "bold 12px 'Cairo', 'Tahoma', Arial, sans-serif";
      ctx.fillText(st.label, x + cardW / 2, cardY + 24);
      ctx.fillStyle = "#1C1917";
      ctx.font = "bold 17px 'Cairo', 'Tahoma', Arial, sans-serif";
      ctx.fillText(st.value, x + cardW / 2, cardY + 50);
    });
  }

  // خط فاصل وتذييل موحّد
  ctx.strokeStyle = `${preset.primary}44`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(60, 444);
  ctx.lineTo(W - 60, 444);
  ctx.stroke();

  ctx.textAlign = "right";
  ctx.fillStyle = "#57534E";
  ctx.font = "bold 13px 'Cairo', 'Tahoma', Arial, sans-serif";
  ctx.fillText(`التاريخ: ${dateLabel}`, W - 62, 472);

  ctx.textAlign = "center";
  ctx.fillStyle = "#78716C";
  ctx.font = "bold 12px 'Cairo', 'Tahoma', Arial, sans-serif";
  ctx.fillText("تطبيق تعليم القرآن للأطفال", W / 2, 472);

  ctx.textAlign = "left";
  ctx.fillStyle = preset.secondary;
  ctx.font = "bold 13px 'Cairo', 'Tahoma', Arial, sans-serif";
  ctx.fillText("معتمدة ✓", 62, 472);

  return canvas;
}

export async function downloadUnifiedCertificate(
  opts: UnifiedCertificateOptions,
  filenamePrefix?: string
): Promise<boolean> {
  const canvas = await buildUnifiedCertificateCanvas(opts);
  if (!canvas) return false;
  const safeName = sanitizeChildName(opts.studentName).replace(/\s+/g, "-");
  const prefix = filenamePrefix || `شهادة-${UNIFIED_PRESETS[opts.kind].badge}`;
  const filename = `${prefix}-${safeName}-${new Date().toISOString().split("T")[0]}.png`;
  return Boolean(await saveImageDataUrl(canvas.toDataURL("image/png"), filename));
}

/** ينزّل بطاقة تهنئة الأسبوع المثالي باستخدام القالب الموحّد. */
export async function downloadWeeklyCertificate(data: WeeklyCertificateData): Promise<void> {
  await downloadUnifiedCertificate(
    {
      kind: "weekly",
      studentName: data.studentName || "بطل القرآن الكريم",
      avatarName: data.avatarName,
      frameName: data.frameName,
      stats: [
        { label: "أيام الالتزام", value: `${data.activeDays}/7` },
        { label: "دقائق التلاوة", value: `${Math.round(data.minutes)} د` },
        { label: "آيات", value: `${data.ayahs}` },
        { label: "نجوم", value: `${data.coins}` },
      ],
    },
    "شهادة-الأسبوع"
  );
}

/**
 * يشارك بطاقة الأسبوع المثالي الموحّدة عبر مشاركة النظام،
 * ويحفظها على الجهاز تلقائياً إن لم تتوفر المشاركة.
 */
export async function shareWeeklyCertificate(
  data: WeeklyCertificateData,
): Promise<"shared" | "downloaded"> {
  const canvas = await buildUnifiedCertificateCanvas({
    kind: "weekly",
    studentName: data.studentName || "بطل القرآن الكريم",
    avatarName: data.avatarName,
    frameName: data.frameName,
    stats: [
      { label: "أيام الالتزام", value: `${data.activeDays}/7` },
      { label: "دقائق التلاوة", value: `${Math.round(data.minutes)} د` },
      { label: "آيات", value: `${data.ayahs}` },
      { label: "نجوم", value: `${data.coins}` },
    ],
  });
  if (!canvas) throw new Error("تعذّر إنشاء البطاقة");

  const displayName = sanitizeChildName(data.studentName);
  const filename = weeklyFileName(displayName);
  const shareText = `أتمّ ${displayName} أسبوعاً كاملاً من الورد القرآني دون انقطاع — ${data.activeDays}/7 أيام، ${Math.round(data.minutes)} دقيقة تلاوة. بارك الله في همته!`;

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));

  if (blob && typeof navigator !== "undefined" && navigator.canShare) {
    const file = new File([blob], filename, { type: "image/png" });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ title: "شهادة الإنجاز الأسبوعي", text: shareText, files: [file] });
        return "shared";
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return "shared";
      }
    }
  }

  await saveImageDataUrl(canvas.toDataURL("image/png"), filename);
  return "downloaded";
}
