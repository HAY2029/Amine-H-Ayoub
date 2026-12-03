import { Jimp } from "jimp";
const X0=48,X1=1212,DARK=135;
const n=process.argv[2]||"602";
const img=await Jimp.read(`public/pages/${n}.jpg`);
const {width,height,data}=img.bitmap;
const prof=new Array(height).fill(0);
for(let y=0;y<height;y++){let c=0;for(let x=X0;x<=X1;x++){const i=(y*width+x)*4,r=data[i],g=data[i+1],b=data[i+2];if(0.299*r+0.587*g+0.114*b<DARK)c++;}prof[y]=c;}
const a=+process.argv[3]||400, b=+process.argv[4]||660;
for(let y=a;y<b;y+=1) { if (y%5===0) process.stdout.write(`\n${y}:`); process.stdout.write(` ${prof[y]}`); }
console.log();
