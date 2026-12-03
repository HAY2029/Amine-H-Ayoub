import { Jimp } from "jimp";
const img = await Jimp.read("public/pages/601.jpg");
const { width, height, data } = img.bitmap;
const X0=48,X1=1212;
const prof=new Array(height).fill(0);
for(let y=0;y<height;y++){let c=0;for(let x=X0;x<=X1;x++){const i=(y*width+x)*4,r=data[i],g=data[i+1],b=data[i+2];if(0.299*r+0.587*g+0.114*b<135)c++;}prof[y]=c;}
console.log("rows 1400-1929:");
for(let y=1400;y<1929;y+=4) console.log(y, prof[y]);
