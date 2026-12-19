/** مزامنة Offline-First مع TiDB Cloud عبر طبقة /api (بدون أسرار في الواجهة). */
const localKey = (scope: string, key: string) => `tidb:${scope}:${key}`;

async function postJson(path: string, body: any) {
  try {
    await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    /* يُعاد لاحقاً */
  }
}

export function saveProgressLocal(key: string, payload: any) {
  try { localStorage.setItem(localKey("progress", key), JSON.stringify(payload)); } catch { /* ignore */ }
  void postJson("/api/progress", { key, payload });
}

export async function loadProgress(key: string) {
  let local: any = null;
  try { const raw = localStorage.getItem(localKey("progress", key)); if (raw) local = JSON.parse(raw); } catch { /* ignore */ }
  try {
    const res = await fetch(`/api/progress?key=${encodeURIComponent(key)}`);
    const json = await res.json();
    if (json?.ok && json.data) {
      try { localStorage.setItem(localKey("progress", key), JSON.stringify(json.data)); } catch { /* ignore */ }
      return json.data;
    }
  } catch { /* ignore */ }
  return local;
}

export function saveCertificateLocal(key: string, payload: any) {
  try { localStorage.setItem(localKey("certificates", key), JSON.stringify(payload)); } catch { /* ignore */ }
  void postJson("/api/certificates", { key, payload });
}

export async function loadCertificates(key: string) {
  let local: any = null;
  try { const raw = localStorage.getItem(localKey("certificates", key)); if (raw) local = JSON.parse(raw); } catch { /* ignore */ }
  try {
    const res = await fetch(`/api/certificates?key=${encodeURIComponent(key)}`);
    const json = await res.json();
    if (json?.ok && json.data) {
      try { localStorage.setItem(localKey("certificates", key), JSON.stringify(json.data)); } catch { /* ignore */ }
      return json.data;
    }
  } catch { /* ignore */ }
  return local;
}

export function savePartsLocal(key: string, payload: any) {
  try { localStorage.setItem(localKey("parts", key), JSON.stringify(payload)); } catch { /* ignore */ }
  void postJson("/api/sync-parts", { key, payload });
}

export async function loadParts(key: string) {
  let local: any = null;
  try { const raw = localStorage.getItem(localKey("parts", key)); if (raw) local = JSON.parse(raw); } catch { /* ignore */ }
  try {
    const res = await fetch(`/api/sync-parts?key=${encodeURIComponent(key)}`);
    const json = await res.json();
    if (json?.ok && json.data) {
      try { localStorage.setItem(localKey("parts", key), JSON.stringify(json.data)); } catch { /* ignore */ }
      return json.data;
    }
  } catch { /* ignore */ }
  return local;
}
