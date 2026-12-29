import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const nextVersion = String(process.argv[2] || "").trim();
if (!/^\d+\.\d+\.\d+$/.test(nextVersion)) {
  console.error("Usage: node scripts/set-version.mjs <x.y.z>");
  process.exit(1);
}

for (const rel of ["package.json", "src-tauri/tauri.conf.json"]) {
  const file = path.join(root, rel);
  const data = JSON.parse(await readFile(file, "utf8"));
  data.version = nextVersion;
  await writeFile(file, JSON.stringify(data, null, 2) + "\n", "utf8");
  console.log(`${rel} -> ${nextVersion}`);
}

const cargoFile = path.join(root, "src-tauri/Cargo.toml");
const cargo = await readFile(cargoFile, "utf8");
const updatedCargo = cargo.replace(/^version = "[^"]+"/m, `version = "${nextVersion}"`);
await writeFile(cargoFile, updatedCargo, "utf8");
console.log(`src-tauri/Cargo.toml -> ${nextVersion}`);

const modalFile = path.join(root, "src/components/DownloadModal.tsx");
const modal = await readFile(modalFile, "utf8");
const updatedModal = modal.replace(/\b1\.1\.\d+\b/g, nextVersion);
if (updatedModal !== modal) {
  await writeFile(modalFile, updatedModal, "utf8");
  console.log(`src/components/DownloadModal.tsx -> ${nextVersion}`);
}
