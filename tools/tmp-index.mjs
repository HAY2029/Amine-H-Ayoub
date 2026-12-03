import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem("mushaf:onboarded:v1","1");
    localStorage.setItem("mushaf:termsAccepted:v1","1");
    sessionStorage.setItem("mushaf:pickedSession","1");
  } catch {}
});
const p = await ctx.newPage();
await p.goto("http://127.0.0.1:5173/#/mushaf", { waitUntil: "load" });
await p.waitForTimeout(2500);
await p.evaluate(() => { [...document.querySelectorAll("button")].find(b => /ص\s*\d/.test(b.textContent||""))?.click(); });
await p.waitForTimeout(900);
const cells = await p.evaluate(() => [...document.querySelectorAll("button")].filter(b=>/^\d{1,3}\s/.test(b.textContent||"")).map(b=>b.textContent.replace(/\s+/g," ").trim()));
console.log("cells:", cells.length, JSON.stringify(cells.slice(0,30)));
await p.screenshot({ path: "tools/shot-page-index.png" });
await b.close();
