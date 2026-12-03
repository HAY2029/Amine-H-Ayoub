// إصلاح مربعات التظليل: تصحيح أزواج السور/الصفحات المهاجرة رأسياً وإعادة بناء
// مربعات سورة النصر والمسد على صفحة 602 حسب أسطر الصفحة الحقيقية.
// الاستخدام: node tools/fix-boxes.mjs
import fs from "node:fs";

const FILES = ["src/data/shading/boxes-dump.json", "boxes-dump.json"];
const BASE_COLOR = "#eab308";

// إزاحة رأسية لسور محددة على صفحات محددة (موجبة = للأسفل)
const SHIFTS = [
  { page: "/pages/600.jpg", surah: 103, dy: 85 },
  { page: "/pages/601.jpg", surah: 108, dy: -120 },
  { page: "/pages/598.jpg", surah: 99, dy: 100 },
  { page: "/pages/597.jpg", surah: 98, dy: 100 },
  { page: "/pages/598.jpg", surah: 98, dy: 100 },
  { page: "/pages/588.jpg", surah: 84, dy: 110 },
];

// مربعات مبنية على قياس أسطر الصفحة 602 (النصر + المسد)
const REBUILT = {
  "/pages/602.jpg": {
    110: [
      { surah: 110, ayah: 0, x: 337, y: 810, width: 580, height: 76, label: "البسملة", color: BASE_COLOR },
      { surah: 110, ayah: 1, x: 470, y: 897, width: 736, height: 96, label: "الآية 1", color: BASE_COLOR },
      { surah: 110, ayah: 2, x: 55, y: 897, width: 410, height: 96, label: "الآية 2", color: BASE_COLOR },
      { surah: 110, ayah: 2, x: 510, y: 1009, width: 696, height: 120, label: "الآية 2", color: BASE_COLOR },
      { surah: 110, ayah: 3, x: 55, y: 1009, width: 450, height: 120, label: "الآية 3", color: BASE_COLOR },
      { surah: 110, ayah: 3, x: 230, y: 1137, width: 791, height: 85, label: "الآية 3", color: BASE_COLOR },
    ],
    111: [
      { surah: 111, ayah: 0, x: 337, y: 1412, width: 580, height: 68, label: "البسملة", color: BASE_COLOR },
      { surah: 111, ayah: 1, x: 590, y: 1475, width: 614, height: 92, label: "الآية 1", color: BASE_COLOR },
      { surah: 111, ayah: 2, x: 54, y: 1475, width: 531, height: 92, label: "الآية 2", color: BASE_COLOR },
      { surah: 111, ayah: 2, x: 900, y: 1599, width: 304, height: 90, label: "الآية 2", color: BASE_COLOR },
      { surah: 111, ayah: 3, x: 355, y: 1599, width: 540, height: 90, label: "الآية 3", color: BASE_COLOR },
      { surah: 111, ayah: 4, x: 55, y: 1599, width: 290, height: 90, label: "الآية 4", color: BASE_COLOR },
      { surah: 111, ayah: 4, x: 745, y: 1710, width: 459, height: 98, label: "الآية 4", color: BASE_COLOR },
      { surah: 111, ayah: 5, x: 100, y: 1710, width: 640, height: 98, label: "الآية 5", color: BASE_COLOR },
    ],
  },
};

const PAGE_H = 1929;

for (const file of FILES) {
  if (!fs.existsSync(file)) { console.log("skip", file); continue; }
  const data = JSON.parse(fs.readFileSync(file, "utf8"));

  // 1) الإزاحات
  for (const { page, surah, dy } of SHIFTS) {
    const boxes = data[page];
    if (!boxes) { console.log(`⚠ لا صفحة ${page}`); continue; }
    boxes.forEach((b) => {
      if (b.surah !== surah) return;
      b.y = Math.max(0, Math.min(PAGE_H - b.height, b.y + dy));
    });
  }

  // 2) إعادة بناء النصر والمسد
  for (const [page, groups] of Object.entries(REBUILT)) {
    const boxes = data[page];
    if (!boxes) { console.log(`⚠ لا صفحة ${page}`); continue; }
    const kept = boxes.filter((b) => !Object.keys(groups).map(Number).includes(b.surah));
    // حافظ على توقيتات الصوت إن وُجدت لنفس الآية
    const withAudio = Object.entries(groups).flatMap(([, list]) =>
      list.map((box) => {
        const old = boxes.find((b) => b.surah === box.surah && b.ayah === box.ayah && b.audioStart !== undefined);
        return old
          ? { ...box, ...(old.audioStart !== undefined ? { audioStart: old.audioStart, audioEnd: old.audioEnd } : {}) }
          : box;
      }),
    );
    data[page] = [...kept, ...withAudio].sort((a, b) => a.y - b.y || b.x - a.x);
  }

  fs.writeFileSync(file, JSON.stringify(data, null, 2));
  console.log("updated", file);
}
