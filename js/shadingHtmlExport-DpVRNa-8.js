import{getSavedAyahCoordinates as S,AYAH_COORDINATES as k,getPageAyahBoxes as A}from"./ayahCoordinates-DprbeReX.js";import{getAllPageImages as E,getCustomPages as U,normalizeImageKey as w,pageNumForKey as T}from"./customPages-BsYggtLU.js";import{as as B,aP as I}from"../assets/index-D2QMKYeq.js";const _=(()=>{const r=new Uint32Array(256);for(let e=0;e<256;e++){let t=e;for(let s=0;s<8;s++)t=t&1?3988292384^t>>>1:t>>>1;r[e]=t>>>0}return r})(),C=r=>{let e=4294967295;for(let t=0;t<r.length;t++)e=_[(e^r[t])&255]^e>>>8;return(e^4294967295)>>>0},P=(r=new Date)=>{const e=(r.getHours()&31)<<11|(r.getMinutes()&63)<<5|r.getSeconds()>>1&31,t=(r.getFullYear()-1980&127)<<9|(r.getMonth()+1&15)<<5|r.getDate()&31;return{time:e,date:t}},D=r=>{const e=new TextEncoder,{time:t,date:s}=P(),o=[],n=[];let u=0;const a=f=>{n.push(f)};for(const f of r){const b=e.encode(f.name),m=f.data,v=C(m),h=m.length,x=new Uint8Array(30+b.length),d=new DataView(x.buffer);d.setUint32(0,67324752,!0),d.setUint16(4,20,!0),d.setUint16(6,2048,!0),d.setUint16(8,0,!0),d.setUint16(10,t,!0),d.setUint16(12,s,!0),d.setUint32(14,v,!0),d.setUint32(18,h,!0),d.setUint32(22,h,!0),d.setUint16(26,b.length,!0),d.setUint16(28,0,!0),x.set(b,30),a(x),a(m);const y=new Uint8Array(46+b.length),i=new DataView(y.buffer);i.setUint32(0,33639248,!0),i.setUint16(4,20,!0),i.setUint16(6,20,!0),i.setUint16(8,2048,!0),i.setUint16(10,0,!0),i.setUint16(12,t,!0),i.setUint16(14,s,!0),i.setUint32(16,v,!0),i.setUint32(20,h,!0),i.setUint32(24,h,!0),i.setUint16(28,b.length,!0),i.setUint16(30,0,!0),i.setUint16(32,0,!0),i.setUint16(34,0,!0),i.setUint16(36,0,!0),i.setUint32(38,0,!0),i.setUint32(42,u,!0),y.set(b,46),o.push(y),u+=x.length+h}const c=[];let p=0;for(const f of o)c.push(f),p+=f.length;const g=new Uint8Array(22),l=new DataView(g.buffer);return l.setUint32(0,101010256,!0),l.setUint16(4,0,!0),l.setUint16(6,0,!0),l.setUint16(8,r.length,!0),l.setUint16(10,r.length,!0),l.setUint32(12,p,!0),l.setUint32(16,u,!0),l.setUint16(20,0,!0),new Blob([...n,...c,g],{type:"application/zip"})},L={"image/png":"png","image/webp":"webp","image/gif":"gif","image/jpeg":"jpg","image/jpg":"jpg"},j=(r,e)=>{const t=r.match(/\/pages\/(\d+)\./i);return t?`pages/${t[1]}.${e}`:`pages/${r.replace(/^\/+/,"").replace(/[^a-zA-Z0-9_-]+/g,"_").replace(/^_+|_+$/g,"")||"page"}.${e}`},O=`<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>المصحف المظلَّل</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #14120f; color: #f5f0e6; font-family: "Segoe UI", Tahoma, Arial, sans-serif; }
  header { position: sticky; top: 0; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; padding: 10px 12px; background: rgba(20,18,15,.92); border-bottom: 1px solid #3a3123; backdrop-filter: blur(6px); }
  header h1 { margin: 0 8px; font-size: 17px; color: #fbbf24; }
  button, select { font: inherit; font-size: 13px; font-weight: 700; color: #f5f0e6; background: #2a2318; border: 1px solid #4b3f2a; border-radius: 10px; padding: 7px 12px; cursor: pointer; }
  button:hover { background: #3a3020; }
  button:active { transform: scale(.97); }
  select { max-width: 240px; }
  main { display: flex; justify-content: center; padding: 14px 10px 130px; }
  .page-wrap { position: relative; width: min(92vw, 760px); aspect-ratio: 1260 / 1929; background: #fffdf8; border-radius: 10px; overflow: hidden; box-shadow: 0 10px 40px rgba(0,0,0,.5); }
  .page-wrap img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: fill; user-select: none; }
  .page-wrap svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  .box { fill: transparent; stroke: rgba(245, 158, 11, .28); stroke-width: 2.5; cursor: pointer; transition: fill .15s, stroke .15s; }
  .box:hover { fill: rgba(245, 158, 11, .14); stroke: rgba(245, 158, 11, .75); }
  .box.active-teacher { fill: rgba(245, 158, 11, .38); stroke: #f59e0b; stroke-width: 5; filter: drop-shadow(0 0 8px rgba(245,158,11,.8)); }
  .box.active-kids { fill: rgba(14, 165, 233, .35); stroke: #0ea5e9; stroke-width: 5; filter: drop-shadow(0 0 8px rgba(14,165,233,.8)); }
  .box.selected { fill: rgba(245, 158, 11, .22); stroke: #fbbf24; stroke-width: 4; }
  footer { position: fixed; bottom: 0; left: 0; right: 0; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px; padding: 10px 12px; background: rgba(20,18,15,.95); border-top: 1px solid #3a3123; }
  audio { width: min(92vw, 520px); height: 40px; }
  #status { font-size: 13px; font-weight: 700; color: #d6cbb5; min-width: 120px; text-align: center; }
  .hint { font-size: 11px; color: #a89b82; text-align: center; margin-top: 6px; }
</style>
</head>
<body>
<header>
  <h1>المصحف المظلَّل</h1>
  <button id="prevBtn" type="button">◀ السابقة</button>
  <select id="pageSelect"></select>
  <button id="nextBtn" type="button">التالية ▶</button>
</header>
<main>
  <div>
    <div class="page-wrap" id="pageWrap">
      <img id="pageImg" alt="">
      <svg id="overlay" viewBox="0 0 1260 1929" preserveAspectRatio="none"></svg>
    </div>
    <div class="hint">اضغط على أي آية لتشغيل تلاوتها مع إضاءة التظليل. الأصفر للمعلّم والأزرق للطفل.</div>
  </div>
</main>
<footer>
  <span id="status">جاهز</span>
  <audio id="player" controls preload="metadata"></audio>
</footer>
<script src="shading-data.js"><\/script>
<script>
(function () {
  var DATA = window.MUSHAF_DATA || { pages: [] };
  var PAGE_SIZE = { width: 1260, height: 1929 };
  var AUDIO_BASES = [
    "https://huggingface.co/datasets/hammoualiyoucef20/quran-audio/resolve/main/",
    "https://archive.org/download/quran-audio-files-for-kids/"
  ];
  var pages = DATA.pages || [];
  var current = 0;
  var selectedBox = null;
  var activeBox = null;
  var activeKind = "";
  var activeIndex = -1;
  var currentSurah = 0;
  var baseIndex = 0;

  var img = document.getElementById("pageImg");
  var svg = document.getElementById("overlay");
  var sel = document.getElementById("pageSelect");
  var player = document.getElementById("player");
  var statusEl = document.getElementById("status");

  function boxTimeRange(box) {
    var startT = null, endT = null, kStart = null, kEnd = null;
    if (typeof box.audioStart === "number" && typeof box.audioEnd === "number" && box.audioEnd > box.audioStart) {
      startT = box.audioStart; endT = box.audioEnd;
    } else if (Array.isArray(box.parts) && box.parts.length) {
      var first = box.parts[0], last = box.parts[box.parts.length - 1];
      if (typeof first.tStart === "number" && typeof last.tEnd === "number" && last.tEnd > first.tStart) {
        startT = first.tStart; endT = last.tEnd;
      }
    }
    if (typeof box.kidsStart === "number" && typeof box.kidsEnd === "number" && box.kidsEnd > box.kidsStart) {
      kStart = box.kidsStart; kEnd = box.kidsEnd;
    }
    return { startT: startT, endT: endT, kStart: kStart, kEnd: kEnd };
  }

  function fillPageSelect() {
    pages.forEach(function (p, i) {
      var opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = p.label || p.src;
      sel.appendChild(opt);
    });
  }

  function findBoxIndex(box) {
    var list = (pages[current] && pages[current].boxes) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] === box) return i;
    }
    return -1;
  }

  function render() {
    var page = pages[current];
    if (!page) return;
    img.src = page.image;
    img.alt = page.label || "";
    sel.value = String(current);
    svg.innerHTML = "";
    page.boxes.forEach(function (box, i) {
      var rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("x", String(box.x));
      rect.setAttribute("y", String(box.y));
      rect.setAttribute("width", String(box.width));
      rect.setAttribute("height", String(box.height));
      rect.setAttribute("rx", "22");
      rect.setAttribute("ry", "18");
      rect.setAttribute("class", "box");
      var title = document.createElementNS("http://www.w3.org/2000/svg", "title");
      title.textContent = (box.label || ("آية " + box.ayah)) + " - سورة " + box.surah;
      rect.appendChild(title);
      rect.addEventListener("click", function () { onBoxClick(box); });
      svg.appendChild(rect);
      box.__el = rect;
      box.__page = current;
    });
    highlight();
  }

  function highlight() {
    pages.forEach(function (p, pi) {
      (p.boxes || []).forEach(function (box) {
        if (!box.__el) return;
        var cls = "box";
        if (box === activeBox) {
          cls += activeKind === "kids" ? " active-kids" : " active-teacher";
        } else if (box === selectedBox && pi === current) {
          cls += " selected";
        }
        box.__el.setAttribute("class", cls);
      });
    });
  }

  function setStatus(t) { statusEl.textContent = t; }

  function loadSurah(surah, startAt, autoplay) {
    if (!surah || surah < 1) return;
    var url = AUDIO_BASES[baseIndex] + surah + ".mp3";
    var changed = currentSurah !== surah || !player.src;
    currentSurah = surah;
    if (changed) {
      player.src = url;
      player.onloadedmetadata = function () {
        if (typeof startAt === "number" && isFinite(startAt)) {
          try { player.currentTime = startAt; } catch (e) {}
        }
        if (autoplay) player.play().catch(function () {});
      };
    } else {
      if (typeof startAt === "number" && isFinite(startAt)) {
        try { player.currentTime = startAt; } catch (e) {}
      }
      if (autoplay) player.play().catch(function () {});
    }
  }

  player.addEventListener("error", function () {
    if (baseIndex < AUDIO_BASES.length - 1) {
      baseIndex++;
      var s = currentSurah;
      currentSurah = 0;
      loadSurah(s, player.currentTime || 0, !player.paused);
    } else {
      setStatus("تعذّر تحميل الصوت (تحتاج إنترنت)");
    }
  });

  function onBoxClick(box) {
    selectedBox = box;
    var r = boxTimeRange(box);
    var startAt = r.startT;
    if (startAt === null) startAt = r.kStart;
    if (startAt === null) {
      highlight();
      setStatus("هذه الآية بلا توقيت صوت");
      return;
    }
    baseIndex = 0;
    setStatus("سورة " + box.surah + " - " + (box.label || ("آية " + box.ayah)));
    loadSurah(box.surah, startAt, true);
    highlight();
  }

  var rafId = 0;
  function tick() {
    rafId = 0;
    if (!player.paused && !player.ended) {
      var t = player.currentTime;
      var found = null;
      var foundKind = "";
      var foundPage = -1;
      pages.forEach(function (p, pi) {
        (p.boxes || []).forEach(function (box) {
          if (box.surah !== currentSurah) return;
          var r = boxTimeRange(box);
          if (r.kStart !== null && t >= r.kStart - 0.05 && t <= r.kEnd + 0.15) {
            found = box; foundKind = "kids"; foundPage = pi;
          } else if (found === null && r.startT !== null && t >= r.startT - 0.05 && t <= r.endT + 0.15) {
            found = box; foundKind = "teacher"; foundPage = pi;
          }
        });
      });
      if (found && found !== activeBox) {
        activeBox = found;
        activeKind = foundKind;
        if (foundPage >= 0 && foundPage !== current) {
          current = foundPage;
          render();
        } else {
          highlight();
        }
      } else if (!found && activeBox) {
        activeBox = null; activeKind = "";
        highlight();
      }
    }
    if (!player.paused && !player.ended) {
      rafId = window.setTimeout(tick, 90);
    }
  }
  function startTick() { if (!rafId) rafId = window.setTimeout(tick, 90); }
  player.addEventListener("play", function () { setStatus("جارٍ التشغيل"); startTick(); });
  player.addEventListener("pause", function () { if (!player.ended) setStatus("متوقف"); });
  player.addEventListener("ended", function () { activeBox = null; activeKind = ""; highlight(); setStatus("انتهى"); });

  document.getElementById("prevBtn").addEventListener("click", function () {
    if (current > 0) { current--; render(); }
  });
  document.getElementById("nextBtn").addEventListener("click", function () {
    if (current < pages.length - 1) { current++; render(); }
  });
  sel.addEventListener("change", function () {
    current = parseInt(sel.value, 10) || 0;
    render();
  });

  if (!pages.length) {
    setStatus("لا توجد صفحات في الملف");
  } else {
    fillPageSelect();
    render();
    setStatus("جاهز - " + pages.length + " صفحة");
  }
})();
<\/script>
</body>
</html>
`,z=async r=>{try{const e=await fetch(r);if(!e.ok)return null;const t=await e.blob();return!t.size||t.type&&!t.type.startsWith("image/")?null:{bytes:new Uint8Array(await t.arrayBuffer()),type:t.type||"image/jpeg"}}catch{return null}},N=async r=>{const e=new TextEncoder,t=[],s=[];let o=0,n=0;for(const a of r){if(!a.imageUrl||a.boxes.length===0){o++;continue}const c=await z(a.imageUrl);if(!c){o++;continue}const p=L[c.type]||"jpg",g=j(a.src,p);t.push({name:g,data:c.bytes}),s.push({src:a.src,label:a.label||a.src,image:g,boxes:a.boxes}),n+=a.boxes.length}const u="window.MUSHAF_DATA = "+JSON.stringify({exportedAt:new Date().toISOString(),pages:s})+`;
`;return t.push({name:"index.html",data:e.encode(O)}),t.push({name:"shading-data.js",data:e.encode(u)}),{blob:D(t),pages:s.length,boxes:n,missing:o}},K=async()=>{const r=S(),e=new Set([...Object.keys(r),...Object.keys(k)]);let t={};try{t=await E()||{}}catch{t={}}const s=U(),o=[];for(const n of e){const u=A(n);if(!u.length)continue;const a=w(n)||n,c=t[n]||t[a]||"";let p="";if(c&&(c.startsWith("data:")||c.startsWith("http")||c.startsWith("blob:"))?p=c:!n.startsWith("custom:")&&!n.startsWith("/custom:")&&(p=n),!p)continue;const g=s.find(b=>b.src===n||w(b.src)===a),l=T(n),f=(g==null?void 0:g.name)||(Number.isFinite(l)&&l!==Number.MAX_SAFE_INTEGER?`صفحة ${l}`:n);o.push({src:n,label:f,imageUrl:p,boxes:u})}return o},H=async()=>{const r=await K(),e=await N(r),t=`mushaf-shaded-${new Date().toISOString().slice(0,10)}.zip`;if(e.pages>0){let s=null;if(B())try{const o=new Uint8Array(await e.blob.arrayBuffer());let n="";const u=32768;for(let a=0;a<o.length;a+=u)n+=String.fromCharCode(...o.subarray(a,a+u));s=await I(btoa(n),t)}catch{s=null}if(!s){const o=URL.createObjectURL(e.blob),n=document.createElement("a");n.href=o,n.download=t,document.body.appendChild(n),n.click(),n.remove(),setTimeout(()=>URL.revokeObjectURL(o),4e3)}}return{result:e,fileName:t}};export{H as d};
