import type { Exercise, SessionWithSets, Snapshot } from '../../shared/types.js';

/** Name der gemeinsamen Client-DB (Mirror + Outbox teilen sie). */
export const DB_NAME = 'satzbuch';
const DB_VERSION = 1;

export interface Mirror {
  getAllExercises(): Promise<Exercise[]>;
  putExercise(e: Exercise): Promise<void>;
  getSessions(): Promise<SessionWithSets[]>;
  putSession(s: SessionWithSets): Promise<void>;
  /** Ersetzt Übungen und Einheiten vollständig durch den Server-Stand. */
  replaceAll(snapshot: Snapshot): Promise<void>;
  /** Löscht alle lokalen Daten inkl. Outbox (Abmelden / andere Person). */
  clearAll(): Promise<void>;
  getMeta(key: string): Promise<unknown>;
  setMeta(key: string, value: unknown): Promise<void>;
}

/* ── IDB-Helfer (promise-basiert) ── */

export function idbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function idbTxDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** Öffnet (oder legt an) die Satzbuch-DB mit allen Stores – Mirror und Outbox teilen sie. */
export function openIdb(name: string = DB_NAME): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('exercises')) db.createObjectStore('exercises', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { autoIncrement: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/* ── Mirror ── */

export function createMirror(dbName: string = DB_NAME): Mirror {
  let dbPromise: Promise<IDBDatabase> | null = null;
  const db = (): Promise<IDBDatabase> => (dbPromise ??= openIdb(dbName));

  return {
    async getAllExercises() {
      const d = await db();
      const all = (await idbRequest(d.transaction('exercises', 'readonly').objectStore('exercises').getAll())) as Exercise[];
      return all.filter((e) => !e.deleted);
    },

    async putExercise(e) {
      const d = await db();
      const tx = d.transaction('exercises', 'readwrite');
      tx.objectStore('exercises').put(e);
      await idbTxDone(tx);
    },

    async getSessions() {
      const d = await db();
      const all = (await idbRequest(d.transaction('sessions', 'readonly').objectStore('sessions').getAll())) as SessionWithSets[];
      return all
        .filter((s) => !s.deleted)
        .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate) || b.createdAt.localeCompare(a.createdAt));
    },

    async putSession(s) {
      const d = await db();
      const tx = d.transaction('sessions', 'readwrite');
      tx.objectStore('sessions').put(s);
      await idbTxDone(tx);
    },

    async replaceAll(snapshot) {
      const d = await db();
      const tx = d.transaction(['exercises', 'sessions', 'meta'], 'readwrite');
      const exStore = tx.objectStore('exercises');
      const sesStore = tx.objectStore('sessions');
      const metaStore = tx.objectStore('meta');

      // Alle Anfragen synchron anstoßen, damit die Transaktion nicht vorzeitig committet.
      // Erst leeren: Der Snapshot ist der komplette Server-Stand. Zeilen, die der
      // Server nicht (mehr) kennt – z. B. nach Server-Neuaufsetzen –, sonst ewig sichtbar.
      const pending: Promise<unknown>[] = [idbRequest(exStore.clear()), idbRequest(sesStore.clear())];
      for (const e of snapshot.exercises) pending.push(idbRequest(exStore.put(e)));
      for (const id of snapshot.deletedExerciseIds) pending.push(idbRequest(exStore.delete(id)));
      for (const s of snapshot.sessions) pending.push(idbRequest(sesStore.put(s)));
      for (const id of snapshot.deletedSessionIds) pending.push(idbRequest(sesStore.delete(id)));
      pending.push(idbRequest(metaStore.put({ key: 'lastServerTime', value: snapshot.serverTime })));

      await Promise.all(pending);
      await idbTxDone(tx);
    },

    async clearAll() {
      const d = await db();
      const names = ['exercises', 'sessions', 'meta', 'outbox'];
      const tx = d.transaction(names, 'readwrite');
      const pending = names.map((n) => idbRequest(tx.objectStore(n).clear()));
      await Promise.all(pending);
      await idbTxDone(tx);
    },

    async getMeta(key) {
      const d = await db();
      const row = (await idbRequest(d.transaction('meta', 'readonly').objectStore('meta').get(key))) as
        | { key: string; value: unknown }
        | undefined;
      return row?.value;
    },

    async setMeta(key, value) {
      const d = await db();
      const tx = d.transaction('meta', 'readwrite');
      tx.objectStore('meta').put({ key, value });
      await idbTxDone(tx);
    },
  };
}