/**
 * Geordnete Migrationen: ein Eintrag = eine Version (1-basiert).
 * openDb wendet alle Migrationen mit index >= aktueller Version in Transaktion an.
 */
export const MIGRATIONS: string[] = [
  // v1: Initiales Schema (vgl. Design-Dokument „Datenmodell")
  `
  CREATE TABLE persons (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL
  );

  CREATE TABLE exercises (
    id TEXT PRIMARY KEY,
    person_id TEXT NOT NULL REFERENCES persons(id),
    name TEXT NOT NULL,
    muscle_group TEXT NOT NULL,
    increment_kg REAL NOT NULL,
    note TEXT,
    deleted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE training_sessions (
    id TEXT PRIMARY KEY,
    exercise_id TEXT NOT NULL REFERENCES exercises(id),
    person_id TEXT NOT NULL REFERENCES persons(id),
    session_date TEXT NOT NULL,
    note TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE sets (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES training_sessions(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    weight_kg REAL NOT NULL,
    reps INTEGER NOT NULL
  );

  CREATE TABLE password_credentials (
    person_id TEXT PRIMARY KEY REFERENCES persons(id),
    hash TEXT NOT NULL,
    salt TEXT NOT NULL
  );

  CREATE TABLE passkeys (
    id TEXT PRIMARY KEY,
    person_id TEXT NOT NULL REFERENCES persons(id),
    credential_id TEXT UNIQUE NOT NULL,
    public_key TEXT NOT NULL,
    counter INTEGER NOT NULL,
    nickname TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE auth_sessions (
    token_hash TEXT PRIMARY KEY,
    person_id TEXT NOT NULL REFERENCES persons(id),
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE login_attempts (
    key TEXT PRIMARY KEY,
    fails INTEGER NOT NULL,
    locked_until TEXT
  );

  CREATE TABLE applied_ops (
    op_id TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL
  );
  `,
];