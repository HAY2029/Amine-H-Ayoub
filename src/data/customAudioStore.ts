export interface CustomAudio {
  id: string;
  title: string;
  blob: Blob;
  order: number;
  createdAt: number;
}

const DB_NAME = "LearnQuranKids_AudioDB";
const STORE_NAME = "custom_audios";
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;
// رقم جيل الاتصال: عند إغلاق/استبدال الاتصال نرفع الجيل حتى لا يُلغي وعدٌ قديم الوعدَ الجديد
let dbGeneration = 0;

function openDB(): Promise<IDBDatabase> {
  const generation = ++dbGeneration;
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("order", "order", { unique: false });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      const invalidate = () => {
        // نُصفّر الوعد فقط إن كان هذا الاتصال هو الحالي
        if (generation === dbGeneration) dbPromise = null;
      };
      // قد يُغلق المتصفح الاتصال (تبويب آخر/تحديث الصفحة/نسخة أحدث من القاعدة):
      // نُصفّر الوعد حتى يُعاد فتح اتصال جديد في الطلب التالي بدل رمي InvalidStateError
      db.onclose = invalidate;
      db.onversionchange = () => {
        try { db.close(); } catch { /* ignore */ }
        invalidate();
      };
      resolve(db);
    };

    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(request.error ?? new Error("IndexedDB open blocked"));
  });
}

function getDB(): Promise<IDBDatabase> {
  if (!dbPromise) dbPromise = openDB();
  return dbPromise;
}

/** عملية واحدة داخل متجر الصوت — تُلغي الوعد عندما يُغلق الاتصال وتعيد المحاولة مرة واحدة. */
function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

const RETRYABLE = new Set(["InvalidStateError", "TransactionInactiveError", "NotFoundError"]);

/**
 * ينفّذ معاملة على متجر الصوت، وإن كان اتصال القاعدة قد أُغلق للتوّ (InvalidStateError)
 * يفتح اتصالاً جديداً ويعيد المحاولة مرة واحدة — بدل أن تفشل قائمة التلاوات في التحميل.
 */
async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => Promise<T> | T): Promise<T> {
  const attempt = async (): Promise<T> => {
    const db = await getDB();
    const tx = db.transaction(STORE_NAME, mode);
    return await run(tx.objectStore(STORE_NAME));
  };

  try {
    return await attempt();
  } catch (err) {
    const name = (err as DOMException)?.name;
    if (name && RETRYABLE.has(name)) {
      dbPromise = null;
      return attempt();
    }
    throw err;
  }
}

export async function saveCustomAudio(audio: CustomAudio): Promise<void> {
  await withStore("readwrite", (store) => requestToPromise(store.put(audio)));
}

export async function getAllCustomAudios(): Promise<CustomAudio[]> {
  const results = await withStore("readonly", (store) => requestToPromise(store.getAll()));
  const list = (results as CustomAudio[]) || [];
  return list.sort((a, b) => a.order - b.order);
}

export async function deleteCustomAudio(id: string): Promise<void> {
  await withStore("readwrite", (store) => requestToPromise(store.delete(id)));
}

export async function updateCustomAudioOrder(updates: { id: string, order: number }[]): Promise<void> {
  if (updates.length === 0) return;
  await withStore("readwrite", async (store) => {
    for (const update of updates) {
      const item = (await requestToPromise(store.get(update.id))) as CustomAudio | undefined;
      if (item) {
        item.order = update.order;
        await requestToPromise(store.put(item));
      }
    }
  });
}

export async function updateCustomAudioTitle(id: string, newTitle: string): Promise<void> {
  await withStore("readwrite", async (store) => {
    const item = (await requestToPromise(store.get(id))) as CustomAudio | undefined;
    if (!item) throw new Error("Audio not found");
    item.title = newTitle;
    await requestToPromise(store.put(item));
  });
}
