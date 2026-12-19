#!/usr/bin/env node
/**
 * إدخال ودجت «آية اليوم» و«ذكر اليوم» في مشروع أندرويد المولَّد بواسطة Tauri.
 * يُنفَّذ بعد `tauri android init` وقبل `tauri android build`.
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const androidMain = path.join(root, "src-tauri", "gen", "android", "app", "src", "main");
const manifestPath = path.join(androidMain, "AndroidManifest.xml");
const javaDir = path.join(androidMain, "java");
const resDir = path.join(androidMain, "res");
const srcDir = path.join(root, "widgets", "android");

if (!fs.existsSync(manifestPath)) {
  console.log("Android project not found, skipping widget injection.");
  process.exit(0);
}

// 1) اكتشاف الحزمة من MainActivity.kt
function findMainActivity(dir) {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findMainActivity(full);
      if (found) return found;
    } else if (entry.name === "MainActivity.kt" || entry.name === "MainActivity.java") {
      return full;
    }
  }
  return null;
}

const mainActivity = findMainActivity(javaDir);
if (!mainActivity) {
  console.log("MainActivity not found, skipping widget injection.");
  process.exit(0);
}

const mainSource = fs.readFileSync(mainActivity, "utf8");
const pkgMatch = mainSource.match(/^\s*package\s+([\w.]+)/m);
if (!pkgMatch) {
  console.error("Cannot detect Android package name.");
  process.exit(1);
}
const pkg = pkgMatch[1];
const javaTargetDir = path.dirname(mainActivity);

// 2) نسخ ملفات المصدر (Kotlin) مع استبدال اسم الحزمة
const providerFiles = ["QuranWidgetProvider.kt", "QuranStyleWidgets.kt", "QuranDhikrWidgetProvider.kt"];
for (const file of providerFiles) {
  const srcPath = path.join(srcDir, file);
  if (!fs.existsSync(srcPath)) continue;
  const providerSrc = fs.readFileSync(srcPath, "utf8");
  fs.writeFileSync(
    path.join(javaTargetDir, file),
    providerSrc.replace(/__ANDROID_PACKAGE__/g, pkg),
    "utf8"
  );
}

// 3) نسخ ملفات الموارد (التخطيط + الوصف + الخلفية)
function copyDir(from, to) {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(src, dst);
    else fs.copyFileSync(src, dst);
  }
}
copyDir(path.join(srcDir, "res"), resDir);

// 4) إضافة نصوص الوصف إلى strings.xml
const valuesDir = path.join(resDir, "values");
fs.mkdirSync(valuesDir, { recursive: true });
const stringsPath = path.join(valuesDir, "strings.xml");
const descEntries = [
  '    <string name="quran_widget_description">آية اليوم من مصحف أيوب أمين</string>',
  '    <string name="quran_widget_night_description">آية اليوم — شكل ليل النجوم</string>',
  '    <string name="quran_widget_rose_description">آية اليوم — شكل وردي أنيق</string>',
  '    <string name="quran_widget_ocean_description">آية اليوم — شكل أزرق المحيط</string>',
  '    <string name="quran_widget_sand_description">آية اليوم — شكل ذهبي دافئ</string>',
  '    <string name="quran_widget_royal_description">آية اليوم — شكل بنفسجي ملكي</string>',
  '    <string name="quran_dhikr_widget_description">ذكر اليوم من مصحف أيوب أمين</string>',
];
if (!fs.existsSync(stringsPath)) {
  fs.writeFileSync(
    stringsPath,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${descEntries.join("\n")}\n</resources>\n`,
    "utf8"
  );
} else {
  let strings = fs.readFileSync(stringsPath, "utf8");
  let changed = false;
  // اسم التطبيق الظاهر في الإشعارات ومركز الوسائط والشاشة الرئيسية
  if (/<string name="app_name">[^<]*<\/string>/.test(strings)) {
    strings = strings.replace(/<string name="app_name">[^<]*<\/string>/, '<string name="app_name">مصحف أيوب أمين</string>');
    changed = true;
  }
  for (const entry of descEntries) {
    const name = entry.match(/name="([^"]+)"/)?.[1];
    if (name && !strings.includes(`name="${name}"`)) {
      strings = strings.replace("</resources>", `${entry}\n</resources>`);
      changed = true;
    }
  }
  if (changed) fs.writeFileSync(stringsPath, strings, "utf8");
}

// 5) تسجيل المستقبِلَين في AndroidManifest.xml
let manifest = fs.readFileSync(manifestPath, "utf8");
let manifestChanged = false;
const receivers = [
  {
    cls: "QuranWidgetProvider",
    label: "آية اليوم — مصحف أيوب أمين",
    info: "@xml/quran_widget_info",
  },
  {
    cls: "QuranNightWidgetProvider",
    label: "آية اليوم — ليل النجوم",
    info: "@xml/quran_widget_night_info",
  },
  {
    cls: "QuranRoseWidgetProvider",
    label: "آية اليوم — وردي أنيق",
    info: "@xml/quran_widget_rose_info",
  },
  {
    cls: "QuranOceanWidgetProvider",
    label: "آية اليوم — أزرق المحيط",
    info: "@xml/quran_widget_ocean_info",
  },
  {
    cls: "QuranSandWidgetProvider",
    label: "آية اليوم — ذهبي دافئ",
    info: "@xml/quran_widget_sand_info",
  },
  {
    cls: "QuranRoyalWidgetProvider",
    label: "آية اليوم — بنفسجي ملكي",
    info: "@xml/quran_widget_royal_info",
  },
  {
    cls: "QuranDhikrWidgetProvider",
    label: "ذكر اليوم — مصحف أيوب أمين",
    info: "@xml/quran_dhikr_widget_info",
  },
];
for (const r of receivers) {
  if (manifest.includes(r.cls)) continue;
  const receiver = `
        <receiver
            android:name=".${r.cls}"
            android:exported="true"
            android:label="${r.label}">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="${r.info}" />
        </receiver>
    `;
  manifest = manifest.replace("</application>", `${receiver}</application>`);
  manifestChanged = true;
}
if (manifestChanged) fs.writeFileSync(manifestPath, manifest, "utf8");

console.log(`Android widgets injected (package ${pkg})`);
