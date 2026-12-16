#!/usr/bin/env node
/**
 * إدخال ودجت «آية اليوم» في مشروع أندرويد المولَّد بواسطة Tauri.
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
const providerSrc = fs.readFileSync(path.join(srcDir, "QuranWidgetProvider.kt"), "utf8");
fs.writeFileSync(
  path.join(javaTargetDir, "QuranWidgetProvider.kt"),
  providerSrc.replace(/__ANDROID_PACKAGE__/g, pkg),
  "utf8"
);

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

// 4) إضافة نص الوصف إلى strings.xml
const valuesDir = path.join(resDir, "values");
fs.mkdirSync(valuesDir, { recursive: true });
const stringsPath = path.join(valuesDir, "strings.xml");
const descEntry = '    <string name="quran_widget_description">آية اليوم من مصحف أيوب أمين</string>';
if (!fs.existsSync(stringsPath)) {
  fs.writeFileSync(
    stringsPath,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${descEntry}\n</resources>\n`,
    "utf8"
  );
} else {
  const strings = fs.readFileSync(stringsPath, "utf8");
  if (!strings.includes("quran_widget_description")) {
    fs.writeFileSync(stringsPath, strings.replace("</resources>", `${descEntry}\n</resources>`), "utf8");
  }
}

// 5) تسجيل المستقبِل في AndroidManifest.xml
let manifest = fs.readFileSync(manifestPath, "utf8");
if (!manifest.includes("QuranWidgetProvider")) {
  const receiver = `
        <receiver
            android:name=".QuranWidgetProvider"
            android:exported="true"
            android:label="آية اليوم — مصحف أيوب أمين">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/quran_widget_info" />
        </receiver>
    `;
  manifest = manifest.replace("</application>", `${receiver}</application>`);
  fs.writeFileSync(manifestPath, manifest, "utf8");
}

console.log(`✅ Android widget injected (package ${pkg})`);
