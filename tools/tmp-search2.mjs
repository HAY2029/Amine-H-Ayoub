import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await b.newContext({ viewport: { width: 1500, height: 950 } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem("mushaf:onboarded:v1","1");
    localStorage.setItem("mushaf:termsAccepted:v1","1");
    sessionStorage.setItem("mushaf:pickedSession","1");
    Object.keys(localStorage).filter(k=>k.startsWith("mushaf:ayahCoordinates")).forEach(k=>localStorage.removeItem(k));
  } catch {}
});
const p = await ctx.newPage();
await p.goto("http://127.0.0.1:5173/#/mushaf", { waitUntil: "load" });
await p.waitForTimeout(2500);
// افتح لوحة الفهرس
const opened = await p.evaluate(() => {
  const btn = [...document.querySelectorAll("button")].find(b => /ص\s*\d/.test(b.textContent||""));
  if (!btn) return false; btn.click(); return true;
});
await p.waitForTimeout(800);
let hasSearch = await p.evaluate(() => [...document.querySelectorAll("button")].some(b => (b.textContent||"").includes("بحث الكلمات")));
console.log("opened", opened, "hasSearch", hasSearch);
if (!hasSearch) {
  const btns = await p.evaluate(()=>[...document.querySelectorAll("button")].map(b=>(b.textContent||"").trim().slice(0,20)).filter(Boolean).slice(0,25));
  console.log("buttons", JSON.stringify(btns));
} else {
  await p.evaluate(() => { [...document.querySelectorAll("button")].find(b=>(b.textContent||"").includes("بحث الكلمات"))?.click(); });
  await p.waitForTimeout(400);
  const input = p.locator('form input[type="text"], form input:not([type])').first();
  await input.fill("مسد").catch(async () => { await p.keyboard.type("مسد"); });
  await p.keyboard.press("Enter");
  await p.waitForTimeout(1500);
  const hits = await p.evaluate(() => [...document.querySelectorAll("button")].filter(b=>/مسد/.test(b.textContent||"")).length);
  await p.screenshot({ path: "tools/shot-search-results.png" });
  const clicked = await p.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find(b => /مسد/.test(b.textContent||"") && /الآية|صفحة/.test(b.textContent||""));
    if (!btn) return false; btn.click(); return true;
  });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: "tools/shot-search-jump.png" });
  const geom = await p.evaluate(() => {
    const img = document.querySelector('img[data-page-src]');
    const svg = img?.parentElement.querySelector("svg");
    const rects = svg ? [...svg.querySelectorAll("rect")].filter(r=>r.getAttribute("rx")) : [];
    return { src: img?.dataset.pageSrc, rects: rects.map(r=>[+r.getAttribute("x"),+r.getAttribute("y"),+r.getAttribute("width"),+r.getAttribute("height")]) };
  });
  console.log("hits", hits, "clicked", clicked, "geom", JSON.stringify(geom));
}
await b.close();
