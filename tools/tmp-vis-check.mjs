import { Jimp } from "jimp";
import fs from "node:fs";
const data = JSON.parse(fs.readFileSync("boxes-dump.json","utf8"));
const colors=[0xff0000ff,0x0000ffff,0x00aa00ff,0xff00ffff,0xff8800ff,0x00ccccff,0x8800ffff,0x00ff88ff];
for (const page of process.argv.slice(2)) {
  const boxes = data[`/pages/${page}.jpg`]||[];
  const img = await Jimp.read(`public/pages/${page}.jpg`);
  boxes.forEach((b,i)=>{
    const c=colors[i%colors.length];
    for(let w=0;w<3;w++){
      for(let x=b.x;x<b.x+b.width;x++){ img.setPixelColor(c,x,b.y+w); img.setPixelColor(c,x,b.y+b.height-1-w); }
      for(let y=b.y;y<b.y+b.height;y++){ img.setPixelColor(c,b.x+w,y); img.setPixelColor(c,b.x+b.width-1-w,y); }
    }
  });
  await img.write(`tools/tmp-boxes-${page}.png`);
  console.log(page, boxes.length, "boxes");
}
