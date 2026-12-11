import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import type { FastifyInstance } from 'fastify';
import type { Person } from '../shared/types.js';
import { openDb, type Db } from './db.js';
import { buildApp } from './app.js';
import { hashPassword } from './lib/passwords.js';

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
      // bereits geschlossen – fein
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

/** Legt Person + Passwort-Zugang direkt in der DB an (ohne HTTP); für Tests. */
export async function createPerson(db: Db, name = 'Theri', password = 'geheim123'): Promise<Person> {
  const id = randomUUID();
  const now = new Date().toISOString();
  const { hash, salt } = await hashPassword(password);
  db.prepare('INSERT INTO persons (id, name, created_at) VALUES (?, ?, ?)').run(id, name, now);
  db.prepare('INSERT INTO password_credentials (person_id, hash, salt) VALUES (?, ?, ?)').run(id, hash, salt);
  return { id, name, createdAt: now };
}

/** Test-App mit frischer DB (openMigrations läuft über openDb). */
export async function createTestApp(): Promise<{ app: FastifyInstance; db: Db; cleanup: () => Promise<void> }> {
  const dbPath = path.join(os.tmpdir(), `satzbuch-test-${randomUUID()}.db`);
  const db = openDb(dbPath);
  const app = buildApp({ db });
  await app.ready();
  const cleanup = async (): Promise<void> => {
    await app.close();
    try {
      db.close();
    } catch {
      // bereits geschlossen – fein
    }
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        fs.unlinkSync(dbPath + suffix);
      } catch {
        // Datei existiert nicht – fein
      }
    }
  };
  return { app, db, cleanup };
}

/** Holt den Satzbuch-Session-Cookie-Wert aus einer Antwort. */
export function getCookie(res: { headers: Record<string, unknown> }): string {
  const sc = res.headers['set-cookie'];
  const list: string[] = sc === undefined ? [] : Array.isArray(sc) ? sc.map(String) : [String(sc)];
  for (const c of list) {
    const m = /^satzbuch_session=([^;]*)/.exec(c);
    if (m) return m[1];
  }
  throw new Error('Kein Session-Cookie in der Antwort');
}

/** Registriert (falls nötig) und loggt sich ein; liefert Cookie + Person. */
export async function registerAndLogin(
  app: FastifyInstance,
  name = 'Theri',
  password = 'geheim123',
): Promise<{ cookie: string; person: Person }> {
  const setup = await app.inject({ method: 'GET', url: '/api/auth/setup' });
  if (setup.json().required === true) {
    const reg = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { name, password } });
    if (reg.statusCode !== 201) throw new Error(`Registrierung fehlgeschlagen: ${reg.statusCode} ${reg.body}`);
  }
  const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { name, password } });
  if (login.statusCode !== 200) throw new Error(`Login fehlgeschlagen: ${login.statusCode} ${login.body}`);
  return { cookie: getCookie(login), person: login.json().person };
}