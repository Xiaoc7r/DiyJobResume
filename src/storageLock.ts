// Web Locks order callbacks, but a different renderer can still read an
// older localStorage snapshot after acquiring the lock. Publish a small
// receipt after the data. IndexedDB only holds the receipt, never the resume.
const store = "revisions";
let connection: Promise<IDBDatabase | undefined> | undefined;

function revisions() {
  return (connection ??= new Promise<IDBDatabase | undefined>((resolve) => {
    const request = indexedDB.open("diyjobresume.writes.v1", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onerror = request.onblocked = () => resolve(undefined);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = db.onclose = () => {
        db.close();
        connection = undefined;
      };
      resolve(db);
    };
  }).catch(() => undefined));
}

function readRevision(db: IDBDatabase, key: string) {
  return new Promise<number | undefined>((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function publish(db: IDBDatabase, key: string, revision: number) {
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.objectStore(store).put(revision, key);
  });
}

export class StorageSyncError extends Error {
  constructor() {
    super("其他窗口的保存尚未同步。请稍后重试，或先下载备份。");
  }
}

// If a tab closed between the two writes the local counter can be ahead.
// Never wait for a value it has already passed.
async function waitForRevision(key: string, expected: number) {
  const synced = () => Number(localStorage.getItem(key)) >= expected;
  if (synced()) return;
  await new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(deadline);
      window.removeEventListener("storage", check);
      if (error) reject(error);
      else resolve();
    };
    function check() {
      try {
        if (synced()) finish();
      } catch {
        finish(new StorageSyncError());
      }
    }
    const deadline = setTimeout(() => {
      // Clearing localStorage can leave the separate receipt database intact.
      try {
        if (synced() || localStorage.getItem(key) === null) finish();
        else finish(new StorageSyncError());
      } catch {
        finish(new StorageSyncError());
      }
    }, 1500);
    window.addEventListener("storage", check);
    check();
  });
}

export async function withWriteLock(key: string, write: () => void | false) {
  if (!navigator.locks?.request) return write();
  return navigator.locks.request(key, async () => {
    const db = await revisions();
    if (!db) return write();
    const marker = key + ".revision";
    const previous = (await readRevision(db, marker)) ?? 0;
    if (previous) await waitForRevision(marker, previous);
    if (write() === false) return;
    const revision =
      Math.max(Number(localStorage.getItem(marker)) || 0, previous) + 1;
    localStorage.setItem(marker, String(revision));
    await publish(db, marker, revision);
  });
}
