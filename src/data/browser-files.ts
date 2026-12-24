import { StoreError } from "./store";

const databaseName = "storage-files";
const storeName = "files";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Runs one request and waits until it is safely stored. */
async function run<T>(
  mode: IDBTransactionMode,
  start: (files: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      const request = start(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export async function saveBrowserFile(id: string, contents: Blob) {
  try {
    await run("readwrite", (files) => files.put(contents, id));
  } catch {
    throw new StoreError(
      "The file couldn't be saved. This browser may be out of space.",
    );
  }
}

export async function readBrowserFile(id: string): Promise<Blob> {
  const contents = await run<Blob | undefined>("readonly", (files) =>
    files.get(id),
  ).catch(() => undefined);
  if (!contents) throw new StoreError("This file is no longer available.");
  return contents;
}
