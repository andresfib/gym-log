// Keeps the log in IndexedDB on this device, one row per record (see model.js).
import { changedRecords, fromRecords, newerRecords } from './model.js';

let idb;
const stored = new Map();

const done = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export async function open() {
  const request = indexedDB.open('gym-log', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('records', { keyPath: 'id' });
  idb = await done(request);
  // Let a newer version of the app, open elsewhere, upgrade the database.
  idb.onversionchange = () => idb.close();
  const rows = await done(idb.transaction('records').objectStore('records').getAll());
  for (const r of rows) stored.set(r.id, r);
  return fromRecords(rows);
}

function write(records) {
  if (!records.length) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction('records', 'readwrite');
    for (const r of records) tx.objectStore('records').put(r);
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

/** Writes what changed in `db`. If it fails, the next save tries those records again. */
export async function save(db) {
  const changes = changedRecords(stored, db);
  const before = changes.map((r) => [r.id, stored.get(r.id)]);
  for (const r of changes) stored.set(r.id, r);
  try {
    await write(changes);
  } catch (error) {
    changes.forEach((r, i) => {
      if (stored.get(r.id) !== r) return;
      if (before[i][1]) stored.set(r.id, before[i][1]);
      else stored.delete(r.id);
    });
    throw error;
  }
}

export const records = () => [...stored.values()];

/** Adds records from a backup, newest version of each wins. Returns the resulting log. */
export async function merge(incoming) {
  const newer = newerRecords(stored, incoming);
  await write(newer);
  for (const r of newer) stored.set(r.id, r);
  return fromRecords(records());
}
