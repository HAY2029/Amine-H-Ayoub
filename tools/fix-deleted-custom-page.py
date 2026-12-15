import json, shutil, os, datetime

BAD = "custom:1781558255520"
stamp = datetime.datetime.now().strftime("%Y-%m-%dT%H-%M-%S")
backup_dir = os.path.join("backups", "deleted-page-" + stamp)
os.makedirs(backup_dir, exist_ok=True)

box_files = ["ملف_التظليل/shading_data.json", "src/data/shading/boxes-dump.json", "boxes-dump.json"]
info_files = ["ملف_التظليل/surah_info_data.json", "src/data/shading/surah-info-dump.json"]

for path in box_files + info_files:
    if os.path.exists(path):
        shutil.copy2(path, os.path.join(backup_dir, os.path.basename(path)))

# 1. احذف مربعات الصفحة المحذوفة نهائياً
for path in box_files:
    if not os.path.exists(path):
        continue
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    removed = len(data.get(BAD, []))
    if BAD in data:
        del data[BAD]
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
    print(path, "removed boxes:", removed)

# 2. أعد ربط معلومات السورة التي كانت تشير إلى الصفحة المحذوفة
for path in info_files:
    if not os.path.exists(path):
        continue
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    changed = []
    for key, meta in data.items():
        if isinstance(meta, dict) and meta.get("pageSrc") == BAD:
            meta["pageSrc"] = "/pages/581.jpg"
            meta["updatedAt"] = int(datetime.datetime.now().timestamp() * 1000)
            changed.append(key)
    if changed:
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
    print(path, "relinked surahs:", changed)

print("backup:", backup_dir)
