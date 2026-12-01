const DB_NAME = "avenzo-persisted-cache";
const DB_VERSION = 1;
const STORE_NAME = "entries";

export type PersistedCacheEntry<T> = {
  value: T;
  savedAt: number;
};

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
}

export async function readPersistedCache<T>(key: string, maxAgeMs = 24 * 60 * 60 * 1000): Promise<PersistedCacheEntry<T> | null> {
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(key);
    request.onsuccess = () => {
      const entry = request.result as { key: string; value: T; savedAt: number } | undefined;
      db.close();
      if (!entry || Date.now() - entry.savedAt > maxAgeMs) return resolve(null);
      resolve({ value: entry.value, savedAt: entry.savedAt });
    };
    request.onerror = () => { db.close(); resolve(null); };
  });
}

export async function writePersistedCache<T>(key: string, value: T): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put({ key, value, savedAt: Date.now() });
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); resolve(); };
    tx.onabort = () => { db.close(); resolve(); };
  });
}

export async function clearPersistedCache(): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); resolve(); };
    tx.onabort = () => { db.close(); resolve(); };
  });
}
