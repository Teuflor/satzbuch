import type { Operation } from '../../shared/types.js';
import { DB_NAME, idbRequest, idbTxDone, openIdb } from './mirror.js';

export interface Outbox {
  add(op: Operation): Promise<void>;
  all(): Promise<Operation[]>;
  remove(opId: string): Promise<void>;
  clear(): Promise<void>;
  count(): Promise<number>;
}

/**
 * Persistente Warteschlange lokaler Operationen (eigener Store in derselben
 * DB wie der Mirror). autoIncrement-Key = Einfüge-Reihenfolge.
 */
export function createOutbox(dbName: string = DB_NAME): Outbox {
  let dbPromise: Promise<IDBDatabase> | null = null;
  const db = (): Promise<IDBDatabase> => (dbPromise ??= openIdb(dbName));

  return {
    async add(op) {
      const d = await db();
      const tx = d.transaction('outbox', 'readwrite');
      tx.objectStore('outbox').put(op);
      await idbTxDone(tx);
    },

    async all() {
      const d = await db();
      // getAll liefert Einträge in Key-Order = Einfüge-Reihenfolge.
      return (await idbRequest(d.transaction('outbox', 'readonly').objectStore('outbox').getAll())) as Operation[];
    },

    async remove(opId) {
      const d = await db();
      const tx = d.transaction('outbox', 'readwrite');
      const store = tx.objectStore('outbox');
      const [keys, values] = (await Promise.all([idbRequest(store.getAllKeys()), idbRequest(store.getAll())])) as [
        IDBValidKey[],
        Operation[],
      ];
      const idx = values.findIndex((o) => o.opId === opId);
      if (idx >= 0) await idbRequest(store.delete(keys[idx]));
      await idbTxDone(tx);
    },

    async clear() {
      const d = await db();
      const tx = d.transaction('outbox', 'readwrite');
      tx.objectStore('outbox').clear();
      await idbTxDone(tx);
    },

    async count() {
      const d = await db();
      return idbRequest(d.transaction('outbox', 'readonly').objectStore('outbox').count());
    },
  };
}