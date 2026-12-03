import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem("mushaf:onboarded:v1", "1");
    localStorage.setItem("mushaf:termsAccepted:v1", "1");
    sessionStorage.setItem("mushaf:pickedSession", "1");
    localStorage.setItem("mushaf:lastPage:src", "/pages/602.jpg");
  } catch {}
});
const p = await ctx.newPage();
p.on("pageerror", e => console.log("ERR", String(e).slice(0,200)));
p.on("console", m => { if (m.type()==="error") console.log("CONSOLE", m.text().slice(0,160)); });
await p.goto("http://127.0.0.1:5173/#/mushaf", { waitUntil: "load" });
await p.waitForTimeout(4000);
console.log("HASH", await p.evaluate(()=>location.hash));
console.log("IMGS", await p.evaluate(()=>[...document.querySelectorAll('img[data-page-src]')].map(i=>i.dataset.pageSrc)));
console.log("TEXT", (await p.evaluate(()=>document.body.innerText)).slice(0,200).replace(/\n/g," | "));
await p.screenshot({ path: "tools/tmp-debug.png" });
await b.close();
