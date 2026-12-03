import { Jimp } from "jimp";
for (const f of ["tools/shot-602-masad-spread.png","tools/shot-603-nas-spread.png"]) {
  const img = await Jimp.read(f);
  img.resize({ w: 1200 });
  await img.write(f.replace(".png","-small.jpg"), { quality: 84 });
  console.log(f.replace(".png","-small.jpg"));
}
