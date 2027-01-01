import { readResume, type Resume } from "./flow";

const store = "versions";
const interval = 5 * 60_000;
export const versionLimit = 20;
export type VersionKey = [string, number, "auto" | "manual"];

function openVersions() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("diyjobresume.history", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      request.onsuccess = () => request.result.close();
      reject(new Error("历史记录暂时不可用"));
    };
    request.onsuccess = () => resolve(request.result);
  });
}

async function transaction<T>(
  mode: IDBTransactionMode,
  run: (table: IDBObjectStore, done: (value: T) => void) => void,
) {
  const db = await openVersions();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      let result: T;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      run(tx.objectStore(store), (value) => {
        result = value;
      });
    });
  } finally {
    db.close();
  }
}

const range = (id: string) => IDBKeyRange.bound([id], [id, []]);
export function listVersions(id: string) {
  return transaction<VersionKey[]>("readonly", (table, done) => {
    const keys = table.getAllKeys(range(id));
    keys.onsuccess = () => done((keys.result as VersionKey[]).reverse());
  });
}
export async function getVersion(key: VersionKey) {
  const raw = await transaction<unknown>("readonly", (table, done) => {
    const request = table.get(key);
    request.onsuccess = () => done(request.result);
  });
  return readResume(raw);
}
export function deleteVersions(id: string) {
  return transaction<void>("readwrite", (table) => {
    table.delete(range(id));
  });
}

// Read only keys, even when older versions contain large pictures. Check the
// interval inside the write transaction so two tabs share the same limit.
export function saveVersion(id: string, doc: Resume, manual = false) {
  return transaction<void>("readwrite", (table) => {
    const request = table.getAllKeys(range(id));
    request.onsuccess = () => {
      const keys = request.result as VersionKey[];
      const last = keys.at(-1)?.[1] ?? 0;
      const now = Date.now();
      if (!manual && now >= last && now - last < interval) return;
      const key: VersionKey = [
        id,
        Math.max(now, last + 1),
        manual ? "manual" : "auto",
      ];
      table.add(doc, key);
      for (const stale of keys.slice(
        0,
        Math.max(0, keys.length - versionLimit + 1),
      ))
        table.delete(stale);
    };
  });
}

export function autoVersions() {
  const next = new Map<string, number>();
  return (id: string, doc: Resume, onError: () => void) => {
    const now = Date.now();
    if (now < (next.get(id) ?? 0)) return;
    next.set(id, now + interval);
    void saveVersion(id, doc).catch(onError);
  };
}
