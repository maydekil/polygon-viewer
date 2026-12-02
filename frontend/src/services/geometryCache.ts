import type { ParsedGeometry } from "../features/spatial";

const store = "geometry";
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("polygon-viewer:parsed:v1", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readGeometry(version: string): Promise<ParsedGeometry | undefined> {
  const db = await open();
  try {
    return await new Promise<ParsedGeometry | undefined>((resolve, reject) => {
      const request = db.transaction(store).objectStore(store).get(version);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}

export async function saveGeometry(version: string, snapshot: ParsedGeometry) {
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(store, "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      const entries = transaction.objectStore(store);
      entries.clear();
      entries.put(snapshot, version);
    });
  } finally { db.close(); }
}