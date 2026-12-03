// أداة تشخيص مؤقتة: تقيس موضع مربع التظليل الفعلي (DOM) مقابل موضعه المتوقّع
// على الصورة المرئية (object-contain) لصفحة مصحف. الاستخدام:
//   node tools/_diag-overlay.mjs <pageNum> <single|spread> [surahNum]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const pageNum = process.argv[2] || "602";
const mode = process.argv[3] || "single";
const surahArg = process.argv[4] || "";
// خريطة الصفحة → أول سورة فيها (للانتقال عبر ?surah=)
const PAGE_FIRST_SURAH = { "600": 103, "601": 106, "602": 109, "603": 112, "581": 78, "598": 98 };
const navSurah = surahArg || PAGE_FIRST_SURAH[pageNum] || "1";
const outDir = "tools/_diag";
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

const isSpread = mode === "spread";
const viewport = isSpread ? { width: 1440, height: 900 } : { width: 900, height: 900 };

async function run() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1'],
    defaultViewport: { ...viewport, deviceScaleFactor: 1 },
  });
  const page = await browser.newPage();
  await page.evaluateOnNewDocument((pn) => {
    localStorage.setItem('mushaf:onboarded:v1', '1');
    localStorage.setItem('app_intro_seen_device_v3', 'true');
    localStorage.setItem('mushaf:notif:lesson', new Date().toDateString());
    sessionStorage.setItem('mushaf:pickedSession', '1');
    sessionStorage.setItem('app_intro_seen_session_v3', 'true');
    localStorage.setItem('mushaf:hideShading', '0');
  }, pageNum);

  await page.goto(`http://localhost:5173/#/mushaf?surah=${navSurah}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  // انتظر تحميل الصور
  await new Promise(r => setTimeout(r, 4000));

  // فعّل تظليل آية عبر نقر نقطة الآية (hotspot)
  const clicked = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button[aria-label]'));
    const target = btns.find(b => /آية/.test(b.getAttribute('aria-label') || ''));
    if (target) { target.click(); return target.getAttribute('aria-label'); }
    return null;
  });
  await new Promise(r => setTimeout(r, 800));

  const data = await page.evaluate((pn) => {
    const imgSel = `img.mushaf-page-img[data-page-src="/pages/${pn}.jpg"]`;
    const img = document.querySelector(imgSel);
    if (!img) return { error: 'no img', imgs: Array.from(document.querySelectorAll('img.mushaf-page-img')).map(i => i.getAttribute('data-page-src')) };
    const r = img.getBoundingClientRect();
    const nw = img.naturalWidth, nh = img.naturalHeight;
    const scale = Math.min(r.width / nw, r.height / nh);
    const cw = nw * scale, ch = nh * scale;
    const cx = r.left + (r.width - cw) / 2;
    const cy = r.top + (r.height - ch) / 2;
    const rects = Array.from(document.querySelectorAll("svg rect")).filter(x => x.getAttribute('class') && /ayah/.test(x.getAttribute('class'))).map(x => {
      const b = x.getBoundingClientRect();
      const cb = x.getAttribute('class');
      return {
        cls: cb,
        x: +x.getAttribute('x'), y: +x.getAttribute('y'), w: +x.getAttribute('width'), h: +x.getAttribute('height'),
        screen: { left: +b.left.toFixed(1), top: +b.top.toFixed(1), width: +b.width.toFixed(1), height: +b.height.toFixed(1) },
      };
    });
    return {
      imgRect: { left: +r.left.toFixed(1), top: +r.top.toFixed(1), width: +r.width.toFixed(1), height: +r.height.toFixed(1) },
      natural: { w: nw, h: nh },
      contentBox: { left: +cx.toFixed(1), top: +cy.toFixed(1), width: +cw.toFixed(1), height: +ch.toFixed(1) },
      rects,
    };
  }, pageNum);

  console.log(JSON.stringify({ clicked, data }, null, 2));

  const shot = `${outDir}/diag-${pageNum}-${mode}.png`;
  await page.screenshot({ path: shot });
  console.log('screenshot:', shot);

  await browser.close();
}
run().catch(e => { console.error(e); process.exit(1); });
