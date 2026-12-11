import type { Db } from '../db.js';

export const MAX_FAILS = 5;
export const LOCK_MINUTES = 15;

interface AttemptRow {
  fails: number;
  locked_until: string | null;
}

function getAttempt(db: Db, key: string): AttemptRow | undefined {
  return db.prepare('SELECT fails, locked_until FROM login_attempts WHERE key = ?').get(key) as
    | AttemptRow
    | undefined;
}

export function isLocked(db: Db, key: string, now: Date): boolean {
  const row = getAttempt(db, key);
  if (!row?.locked_until) return false;
  return new Date(row.locked_until).getTime() > now.getTime();
}

/**
 * Zählt einen Fehlversuch. Ab MAX_FAILS wird locked_until = now + LOCK_MINUTES
 * gesetzt. Gibt zurück, ob (und bis wann) dadurch gesperrt wurde.
 */
export function registerFailure(db: Db, key: string, now: Date): { locked: boolean; lockedUntil: string | null } {
  const row = getAttempt(db, key);
  const fails = (row?.fails ?? 0) + 1;
  let lockedUntil: string | null = null;
  if (fails >= MAX_FAILS) {
    lockedUntil = new Date(now.getTime() + LOCK_MINUTES * 60 * 1000).toISOString();
  }
  db.prepare(
    `INSERT INTO login_attempts (key, fails, locked_until) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET fails = excluded.fails, locked_until = excluded.locked_until`,
  ).run(key, fails, lockedUntil);
  return { locked: lockedUntil !== null, lockedUntil };
}

export function clearFailures(db: Db, key: string): void {
  db.prepare('DELETE FROM login_attempts WHERE key = ?').run(key);
}