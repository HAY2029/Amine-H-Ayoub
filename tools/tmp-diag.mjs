import { Jimp } from "jimp";
import fs from "node:fs";
const X0=48,X1=1212,DARK=135;
const img = await Jimp.read("public/pages/602.jpg");
const { width, height, data } = img.bitmap;
const M = new Uint8Array(width*height);
for (let y=0;y<height;y++) for (let x=X0;x<=X1;x++){
  const i=(y*width+x)*4, r=data[i],g=data[i+1],b=data[i+2];
  if (0.299*r+0.587*g+0.114*b < DARK) M[y*width+x]=1;
}
const bands=[]; let s=-1,last=-1;
const rowInk=[];
for(let y=0;y<height;y++){ let n=0; for(let x=X0;x<=X1;x++) n+=M[y*width+x]; rowInk[y]=n; }
for(let y=0;y<height;y++){
  if(rowInk[y]>3){ if(s<0)s=y; last=y; } else if(s>=0 && y-last>2){ bands.push({top:s,bottom:last}); s=-1; }
}
if(s>=0)bands.push({top:s,bottom:last});
console.log(bands.map(b=>`${b.top}-${b.bottom}(h${b.bottom-b.top+1})`).join("  "));
console.log("rows 1370-1400 ink:", rowInk.slice(1370,1400).join(","));
