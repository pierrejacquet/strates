import type { CampaignSnapshot } from "./simulation.js";

const database = "strates-campaign";
const storeName = "world";
const slot = "current";
const revisionKey = "revision";

export class SaveConflict extends Error {}

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Stockage local bloqué."));
  });
}

export async function readCampaign() {
  const db = await open();
  try {
    return await new Promise<{ snapshot?: CampaignSnapshot; revision: number }>((resolve, reject) => {
      const transaction = db.transaction(storeName, "readonly");
      const store = transaction.objectStore(storeName);
      const snapshot = store.get(slot);
      const revision = store.get(revisionKey);
      transaction.oncomplete = () => resolve({ snapshot: snapshot.result, revision: revision.result ?? 0 });
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export async function writeCampaign(snapshot: CampaignSnapshot, expectedRevision: number) {
  const db = await open();
  try {
    return await new Promise<number>((resolve, reject) => {
      const transaction = db.transaction(storeName, "readwrite");
      const store = transaction.objectStore(storeName);
      const request = store.get(revisionKey);
      const next = expectedRevision + 1;
      let conflict = false;
      request.onsuccess = () => {
        if ((request.result ?? 0) !== expectedRevision) {
          conflict = true;
          transaction.abort();
          return;
        }
        store.put(snapshot, slot);
        store.put(next, revisionKey);
      };
      transaction.oncomplete = () => resolve(next);
      transaction.onabort = () => reject(conflict ? new SaveConflict("Cette partie a été sauvegardée dans un autre onglet.") : transaction.error);
    });
  } finally {
    db.close();
  }
}
