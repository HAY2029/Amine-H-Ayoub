import { Jimp } from "jimp";
const X0=48,X1=1212,DARK=135;
const n=process.argv[2], a=+process.argv[3], b=+process.argv[4];
const img=await Jimp.read(`public/pages/${n}.jpg`);
const {width,height,data}=img.bitmap;
const M=new Uint8Array(width*height);
for(let y=0;y<height;y++)for(let x=X0;x<=X1;x++){const i=(y*width+x)*4,r=data[i],g=data[i+1],bb=data[i+2];if(0.299*r+0.587*g+0.114*bb<DARK)M[y*width+x]=1;}
const band={top:a,bottom:b};
const runs=[];let s=-1,last=-1;
for(let x=X0;x<=X1;x++){let c=0;for(let y=a;y<=b;y++)c+=M[y*width+x];if(c>0){if(s<0)s=x;last=x;}else if(s>=0&&x-last>6){runs.push([s,last]);s=-1;}}
if(s>=0)runs.push([s,last]);
runs.forEach(([l,r])=>{
  let ink=0; const mid0=Math.round(l+(r-l)*0.35), mid1=Math.round(l+(r-l)*0.65);
  let mid=0, edge=0;
  for(let x=l;x<=r;x++)for(let y=a;y<=b;y++){ if(M[y*width+x]){ ink++; if(x>=mid0&&x<=mid1) mid++; else edge++; } }
  console.log(`x${l}-${r} w${r-l+1} ink${ink} midFrac=${(mid/(ink||1)).toFixed(2)}`);
});
