import { chromium } from "playwright";

const shots = [
  { page: "602", surah: 111, ayah: 5, tag: "602-masad", name: "المسد" },
  { page: "603", surah: 114, ayah: 3, tag: "603-nas", name: "الناس" },
  { page: "600", surah: 104, ayah: 4, tag: "600-humaza", name: "الهمزة" },
  { page: "581", surah: 78, ayah: 6, tag: "581-naba", name: "النبأ" },
];

const browser = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: 1 });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem("mushaf:onboarded:v1", "1");
    localStorage.setItem("mushaf:termsAccepted:v1", "1");
    sessionStorage.setItem("mushaf:pickedSession", "1");
    Object.keys(localStorage).filter((k) => k.startsWith("mushaf:ayahCoordinates")).forEach((k) => localStorage.removeItem(k));
    localStorage.removeItem("mushaf:hideShading");
  } catch { /* ignore */ }
});
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));

const out = [];
const loadPage = async (surah, src) => {
  await page.goto(`http://127.0.0.1:5173/#/mushaf?surah=${surah}`, { waitUntil: "load" });
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector(`img[data-page-src="${src}"]`, { timeout: 20000 });
  await page.waitForFunction(
    (s) => { const i = document.querySelector(`img[data-page-src="${s}"]`); return i && i.complete && i.naturalWidth > 0; },
    src, { timeout: 20000 },
  );
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
};

const geomOf = (src) => page.evaluate((s) => {
  const img = document.querySelector(`img[data-page-src="${s}"]`);
  const ir = img.getBoundingClientRect(), wr = img.parentElement.getBoundingClientRect();
  const svg = img.parentElement.querySelector("svg");
  const rects = svg ? [...svg.querySelectorAll("rect")].filter((r) => r.getAttribute("rx")) : [];
  return {
    natural: [img.naturalWidth, img.naturalHeight],
    img: [+ir.width.toFixed(2), +ir.height.toFixed(2), +ir.left.toFixed(2), +ir.top.toFixed(2)],
    wrap: [+wr.width.toFixed(2), +wr.height.toFixed(2), +wr.left.toFixed(2), +wr.top.toFixed(2)],
    viewBox: svg && svg.getAttribute("viewBox"),
    rects: rects.map((r) => [Math.round(+r.getAttribute("x")), Math.round(+r.getAttribute("y")), Math.round(+r.getAttribute("width")), Math.round(+r.getAttribute("height"))]),
  };
}, src);

for (const mode of [{ n: "spread", w: 1500, h: 950 }, { n: "single", w: 430, h: 900 }]) {
  await page.setViewportSize({ width: mode.w, height: mode.h });
  for (const s of shots) {
    await loadPage(s.surah, `/pages/${s.page}.jpg`);
    const tap = page.locator(`button[aria-label=""]`).first();
    const labels = await page.evaluate(() => [...document.querySelectorAll('button[aria-label*="آية"]')].length);
    const clicked = await page.evaluate(({ ayah, name }) => {
      const want = `${name} - آية ${ayah}`;
      const btn = [...document.querySelectorAll('button[aria-label*="آية"]')].find((b) => b.getAttribute("aria-label") === want && b.offsetParent !== null);
      if (!btn) return false;
      btn.click();
      return true;
    }, { ayah: s.ayah, name: s.name });
    await page.waitForTimeout(350);
    // تشغيل الآية من نافذة الإجراء حتى يبقى تظليل الآية واضحاً وتُغلق النافذة
    await page.evaluate(() => {
      const play = [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("تشغيل الآية"));
      if (play) play.click();
    });
    await page.waitForTimeout(600);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const file = `tools/shot-${s.tag}-${mode.n}.png`;
    await page.screenshot({ path: file });
    out.push({ mode: mode.n, page: s.page, ayah: s.ayah, clicked, labels, file, geom: await geomOf(`/pages/${s.page}.jpg`) });
  }
}

// ── سيناريو البحث: كلمة «مسد» ثم الانتقال والتظليل ──
await page.setViewportSize({ width: 1500, height: 950 });
await loadPage(111, "/pages/602.jpg");
const searchFlow = await page.evaluate(async () => {
  const tab = [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("بحث الكلمات"));
  if (tab) tab.click();
  return !!tab;
});
await page.waitForTimeout(400);
const typed = await page.locator('input[placeholder*="كلمة"], input[value=""]').first().fill("مسد").then(() => true).catch(() => false);
await page.keyboard.press("Enter");
await page.waitForTimeout(1200);
const hitClicked = await page.evaluate(() => {
  const btn = [...document.querySelectorAll("button")].find((b) => /\bمسد\b/.test(b.textContent || "") && b.offsetParent !== null);
  if (!btn) return false;
  btn.click();
  return true;
});
await page.waitForTimeout(900);
await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
await page.screenshot({ path: "tools/shot-search-masad.png" });
out.push({ search: { searchFlow, typed, hitClicked }, file: "tools/shot-search-masad.png", geom: await geomOf("/pages/602.jpg") });

await browser.close();
const fs = await import("node:fs");
fs.writeFileSync("tools/tmp-shots.json", JSON.stringify({ out, errors }, null, 1));
console.log("shots:", out.length, "errors:", errors.length);
