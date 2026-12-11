import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { openDb, type Db } from './db.js';

/** Frische, temporäre DB öffnen, fn ausführen, schließen und alle Dateien löschen. */
export async function withTempDb<T>(fn: (db: Db, dbPath: string) => T | Promise<T>): Promise<T> {
  const dbPath = path.join(os.tmpdir(), `satzbuch-test-${randomUUID()}.db`);
  const db = openDb(dbPath);
  try {
    return await fn(db, dbPath);
  } finally {
    try {
      db.close();
    } catch {
      // bereits geschlossen (Test hat db2-Muster verwendet) – fein
    }
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        fs.unlinkSync(dbPath + suffix);
      } catch {
        // Datei existiert nicht – fein
      }
    }
  }
}

/** Legt eine Test-Person an und gibt ihre id zurück (für fremdschlüsselpflichtige Einfüge). */
export function insertTestPerson(db: Db, name = 'Test'): string {
  const id = randomUUID();
  db.prepare('INSERT INTO persons (id, name, created_at) VALUES (?, ?, ?)').run(id, name, '2026-01-01T00:00:00.000Z');
  return id;
}