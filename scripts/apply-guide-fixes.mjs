import fs from "node:fs";

function fail(message) {
  console.error("GUIDE PATCH FAILED: " + message);
  process.exit(1);
}

function patchFile(file, patches) {
  if (!fs.existsSync(file)) fail("missing file: " + file);
  let text = fs.readFileSync(file, "utf8");
  for (const [name, regex, replacement] of patches) {
    const global = new RegExp(regex.source, regex.flags.includes("g") ? regex.flags : regex.flags + "g");
    const matches = text.match(global);
    if (!matches) fail(file + " -> " + name + ": pattern not found");
    if (matches.length > 1) fail(file + " -> " + name + ": matched " + matches.length + " times");
    text = text.replace(regex, () => replacement);
    console.log("ok: " + file + " -> " + name);
  }
  fs.writeFileSync(file, text, "utf8");
}

patchFile("src/utils/onboarding.ts", [
  [
    "guide-state",
    /export const resetMascotIntro = \(\): void => \{/,
    [
      "/* ===== جولة شرح التطبيق: تُفتح الأقسام للعرض أثناء الجولة فقط ===== */",
      "let appGuideActive = false;",
      "export const setAppGuideActive = (active: boolean): void => {",
      "  appGuideActive = active;",
      "  try {",
      "    if (typeof window !== \"undefined\") window.dispatchEvent(new Event(\"mushaf:guide_mode\"));",
      "  } catch { /* ignore */ }",
      "};",
      "export const isAppGuideActive = (): boolean => appGuideActive;",
      "",
      "export const resetMascotIntro = (): void => {",
    ].join("\n"),
  ],
]);

patchFile("src/data/kidsProfile.ts", [
  [
    "guide-import",
    /import \{ logActivity \} from "\.\/activityLog";/,
    "import { logActivity } from \"./activityLog\";\nimport { isAppGuideActive } from \"../utils/onboarding\";",
  ],
  [
    "kids-route-blocked-guide",
    /export const kidsRouteBlocked = \(\): boolean => \{\s*\/\/ في الوضع العادي: منع كامل حتى في وضع المطور\s*if \(isPureMode\(\)\) return true;/,
    [
      "export const kidsRouteBlocked = (): boolean => {",
      "  if (isAppGuideActive()) return false; // أثناء جولة شرح التطبيق: تُفتح الأقسام للعرض فقط",
      "  // في الوضع العادي: منع كامل حتى في وضع المطور",
      "  if (isPureMode()) return true;",
    ].join("\n"),
  ],
  [
    "games-locked-guide",
    /export const isGamesLocked = \(\): boolean => \{\s*if \(typeof window === "undefined"\) return false;/,
    [
      "export const isGamesLocked = (): boolean => {",
      "  if (typeof window === \"undefined\") return false;",
      "  if (isAppGuideActive()) return false; // أثناء جولة الشرح تُعرض الألعاب بشكلها الكامل",
    ].join("\n"),
  ],
  [
    "games-age-guide",
    /export const gamesAgeAllowed = \(p\?: KidsProfile \| null\): boolean => profileAge\(p\) >= MIN_GAMES_AGE;/,
    "export const gamesAgeAllowed = (p?: KidsProfile | null): boolean => isAppGuideActive() || profileAge(p) >= MIN_GAMES_AGE;",
  ],
]);

patchFile("src/data/kidsSchedule.ts", [
  [
    "schedule-guide-import",
    /const SCHEDULE_KEY = "mushaf:kids_schedule";/,
    "import { isAppGuideActive } from \"../utils/onboarding\";\n\nconst SCHEDULE_KEY = \"mushaf:kids_schedule\";",
  ],
  [
    "schedule-guide-time",
    /export function isTimeAllowed\(\): \{ allowed: boolean; reason\?: string \} \{\s*const schedule = getKidsSchedule\(\);/,
    [
      "export function isTimeAllowed(): { allowed: boolean; reason?: string } {",
      "  if (isAppGuideActive()) return { allowed: true };",
      "  const schedule = getKidsSchedule();",
    ].join("\n"),
  ],
]);

patchFile("src/App.tsx", [
  [
    "guide-import",
    /import \{ isOnboarded, hasSeenAppGuide, hasSeenWidgetPrompt \} from "\.\/utils\/onboarding";/,
    "import { isOnboarded, hasSeenAppGuide, hasSeenWidgetPrompt, isAppGuideActive } from \"./utils/onboarding\";",
  ],
  [
    "gate-tick-state",
    /const \[, setGateTick\] = useState\(0\);/,
    "const [gateTick, setGateTick] = useState(0);",
  ],
  [
    "child-account-guide",
    /const needsChildAccount = CHILD_ACCOUNT_ROUTES\.has\(path\) && getProfiles\(\)\.length === 0;/,
    [
      "  // أثناء جولة شرح التطبيق: تُفتح كل الأقسام للعرض فقط بلا بوابات",
      "  const guideMode = isAppGuideActive();",
      "  const needsChildAccount = !guideMode && CHILD_ACCOUNT_ROUTES.has(path) && getProfiles().length === 0;",
    ].join("\n"),
  ],
  [
    "parent-gate-guide",
    /const gated = inKidsMode && PARENT_ROUTES\.has\(path\) && !isParentSessionUnlocked\(\);/,
    "const gated = !guideMode && inKidsMode && PARENT_ROUTES.has(path) && !isParentSessionUnlocked();",
  ],
  [
    "games-lock-gate-guide",
    /const gamesLockedGated = inKidsMode && \(path === "\/games" \|\| path === "\/shop"\) && isGamesLocked\(\);/,
    "const gamesLockedGated = !guideMode && inKidsMode && (path === \"/games\" || path === \"/shop\") && isGamesLocked();",
  ],
  [
    "check-mode-guide",
    /const checkMode = \(\) => \{\s*if \(!isKidsMode\(\)\) return;\s*const p = location\.pathname;/,
    [
      "const checkMode = () => {",
      "      if (!isKidsMode()) return;",
      "      // أثناء جولة شرح التطبيق: لا تُطبَّق بوابات الطرد",
      "      if (isAppGuideActive()) return;",
      "      const p = location.pathname;",
    ].join("\n"),
  ],
  [
    "popstate-guide",
    /const handlePopState = \(\) => \{\s*if \(!isKidsMode\(\)\) return;\s*const p = window\.location\.hash/,
    [
      "const handlePopState = () => {",
      "      if (!isKidsMode()) return;",
      "      if (isAppGuideActive()) return;",
      "      const p = window.location.hash",
    ].join("\n"),
  ],
  [
    "bump-add-guide",
    /window\.addEventListener\("mushaf:activeprofile", bump\);\s*window\.addEventListener\("storage", bump\);/,
    [
      "window.addEventListener(\"mushaf:activeprofile\", bump);",
      "    window.addEventListener(\"mushaf:guide_mode\", bump);",
      "    window.addEventListener(\"storage\", bump);",
    ].join("\n"),
  ],
  [
    "bump-remove-guide",
    /window\.removeEventListener\("mushaf:activeprofile", bump\);\s*window\.removeEventListener\("storage", bump\);/,
    [
      "window.removeEventListener(\"mushaf:activeprofile\", bump);",
      "      window.removeEventListener(\"mushaf:guide_mode\", bump);",
      "      window.removeEventListener(\"storage\", bump);",
    ].join("\n"),
  ],
  [
    "check-mode-deps",
    /\}, \[location\.pathname, navigate\]\);/,
    "}, [location.pathname, navigate, gateTick]);",
  ],
]);

console.log("All guide patches applied.");
