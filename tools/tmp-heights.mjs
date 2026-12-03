import fs from "node:fs";
const d = JSON.parse(fs.readFileSync("boxes-dump.json","utf8"));
let tall = [];
for (const [src, boxes] of Object.entries(d)) {
  const hs = [...new Set(boxes.map(b=>b.height))].sort((a,b)=>a-b);
  console.log(src.padEnd(20), "heights:", hs.join(","));
  for (const b of boxes) if (b.height > 170 || b.x < 0 || b.y < 0) tall.push(`${src} ${b.surah}:${b.ayah} x${b.x} y${b.y} w${b.width} h${b.height}`);
}
console.log("--- suspicious ---\n" + (tall.join("\n")||"none"));
