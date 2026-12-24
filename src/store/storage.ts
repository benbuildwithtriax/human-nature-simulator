/**
 * Where the society is kept between visits.
 *
 * A town of a hundred people outgrows the few megabytes a browser allows in localStorage within a
 * year or two of simulated time, so the save lives in IndexedDB, which has no such ceiling. It is
 * still entirely local: one record, in this browser, on this device.
 *
 * Saves written by earlier versions (to localStorage) are still read, upgraded, and moved across
 * the first time the society is saved again. If IndexedDB is unavailable — some private-browsing
 * modes — localStorage is used as before, with its trimmed-record fallback.
 */
import { clearWorld, loadWorld, parseWorld, saveWorld, serialise } from '../engine/persistence';
import type { World } from '../engine/types';

export const DB_NAME = 'human-nature-simulator';
export const STORE = 'society';
export const RECORD = 'current';

let db: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  db ??= new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no IndexedDB'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
  });
  db.catch(() => (db = null));
  return db;
}

function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const t = d.transaction(STORE, mode);
        const req = run(t.objectStore(STORE));
        t.oncomplete = () => resolve(req.result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

/** The saved society, upgraded to the current format; null if there is none or it cannot be read. */
export async function readSaved(): Promise<World | null> {
  try {
    const raw = await tx<unknown>('readonly', (s) => s.get(RECORD));
    if (typeof raw === 'string') {
      const w = parseWorld(raw);
      if (w) return w;
    }
  } catch {
    /* fall through to the older store */
  }
  return loadWorld();
}

let writing = false;
let queued: { json: string; world: World; done: (ok: boolean) => void } | null = null;
let movedLegacy = false;

/**
 * Save the society. Writes never overlap: if one is in flight, only the newest request waits behind
 * it, so a fast-running simulation cannot queue up a backlog of stale saves.
 */
export function writeSaved(world: World, done: (ok: boolean) => void) {
  const job = { json: serialise(world), world, done };
  if (writing) {
    queued = job;
    return;
  }
  writing = true;
  const finish = (ok: boolean) => {
    job.done(ok);
    writing = false;
    const next = queued;
    queued = null;
    if (next) writeSaved(next.world, next.done);
  };
  tx('readwrite', (s) => s.put(job.json, RECORD)).then(
    () => {
      if (!movedLegacy) {
        movedLegacy = true;
        clearWorld();
      }
      finish(true);
    },
    () => finish(saveWorld(world)),
  );
}

export async function eraseSaved() {
  clearWorld();
  try {
    await tx('readwrite', (s) => s.delete(RECORD));
  } catch {
    /* nothing to erase */
  }
}
