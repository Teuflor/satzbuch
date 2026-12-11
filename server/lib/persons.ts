import { randomUUID } from 'node:crypto';
import type { Person } from '../../shared/types.js';
import type { Db } from '../db.js';
import { hashPassword } from './passwords.js';
import { seedExercises } from '../seed.js';

/**
 * Legt eine Person mit Passwort-Zugang an und füllt die Grundliste
 * (Konzept: „Übung … startet mit der Grundliste"). Für den ersten
 * Account ruft sie seedExercises auf (idempotent: nur bei leerer Tabelle).
 */
export async function insertPerson(db: Db, name: string, password: string): Promise<Person> {
  const id = randomUUID();
  const now = new Date().toISOString();
  const { hash, salt } = await hashPassword(password);
  db.transaction(() => {
    db.prepare('INSERT INTO persons (id, name, created_at) VALUES (?, ?, ?)').run(id, name, now);
    db.prepare('INSERT INTO password_credentials (person_id, hash, salt) VALUES (?, ?, ?)').run(id, hash, salt);
    seedExercises(db, id);
  })();
  return { id, name, createdAt: now };
}