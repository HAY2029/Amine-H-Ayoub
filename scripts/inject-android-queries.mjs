#!/usr/bin/env node
/**
 * إدخال <queries> في AndroidManifest.xml المولَّد بواسطة Tauri.
 * يسمح برؤية تطبيقي واتساب (العادي وBusiness) وفتح روابط https/whatsapp عبر ACTION_VIEW
 * على Android 11+ (Package visibility). يُنفَّذ بعد `tauri android init` وقبل البناء.
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const manifestPath = path.join(
  root,
  "src-tauri",
  "gen",
  "android",
  "app",
  "src",
  "main",
  "AndroidManifest.xml",
);

if (!fs.existsSync(manifestPath)) {
  console.log("Android project not found, skipping <queries> injection.");
  process.exit(0);
}

let manifest = fs.readFileSync(manifestPath, "utf8");

if (manifest.includes("<queries>")) {
  console.log("<queries> already present in AndroidManifest.xml.");
  process.exit(0);
}

const queriesBlock = `    <queries>
        <package android:name="com.whatsapp" />
        <package android:name="com.whatsapp.w4b" />
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:scheme="https" />
        </intent>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:scheme="whatsapp" />
        </intent>
    </queries>

`;

const appIndex = manifest.indexOf("<application");
if (appIndex === -1) {
  console.error("Cannot find <application> in AndroidManifest.xml; aborting <queries> injection.");
  process.exit(1);
}

manifest = manifest.slice(0, appIndex) + queriesBlock + manifest.slice(appIndex);
fs.writeFileSync(manifestPath, manifest, "utf8");
console.log("<queries> injected into AndroidManifest.xml.");
