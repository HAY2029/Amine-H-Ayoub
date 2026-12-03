import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await b.newContext({ viewport: { width: 1500, height: 950 } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem("mushaf:onboarded:v1", "1");
    localStorage.setItem("mushaf:termsAccepted:v1", "1");
    sessionStorage.setItem("mushaf:pickedSession", "1");
    Object.keys(localStorage).filter(k=>k.startsWith("mushaf:ayahCoordinates")).forEach(k=>localStorage.removeItem(k));
  } catch {}
});
const p = await ctx.newPage();
await p.goto("http://127.0.0.1:5173/#/mushaf", { waitUntil: "load" });
await p.waitForTimeout(2500);
const labels = await p.evaluate(() => [...document.querySelectorAll("button")].map(b => (b.textContent||"").trim().slice(0,24)).filter(Boolean).slice(0,40));
console.log("BUTTONS:", JSON.stringify(labels));
await b.close();
