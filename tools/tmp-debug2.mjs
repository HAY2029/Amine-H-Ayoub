import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem("mushaf:onboarded:v1","1");
    localStorage.setItem("mushaf:termsAccepted:v1","1");
    sessionStorage.setItem("mushaf:pickedSession","1");
  } catch {}
});
const p = await ctx.newPage();
for (const s of [111, 114, 104, 78]) {
  await p.goto(`http://127.0.0.1:5173/#/mushaf?surah=${s}`, { waitUntil: "load" });
  await p.waitForTimeout(2500);
  const imgs = await p.evaluate(()=>[...document.querySelectorAll('img[data-page-src]')].map(i=>i.dataset.pageSrc));
  const head = await p.evaluate(()=>document.querySelector('header')?.innerText?.replace(/\n/g,' | ').slice(0,40));
  console.log(s, JSON.stringify(imgs), head);
}
await b.close();
