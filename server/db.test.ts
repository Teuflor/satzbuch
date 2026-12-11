import { describe, it, expect } from 'vitest';
import { openDb, mapExercise, mapSession, mapSet } from './db.js';
import { withTempDb } from './test-utils.js';

const TABLES = [
  'persons',
  'exercises',
  'training_sessions',
  'sets',
  'password_credentials',
  'passkeys',
  'auth_sessions',
  'login_attempts',
  'applied_ops',
  'schema_meta',
];

describe('openDb', () => {
  it('erzeugt alle Tabellen einer frischen DB', async () => {
    await withTempDb((db) => {
      const rows = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[];
      const names = rows.map((r) => r.name);
      for (const t of TABLES) {
        expect(names).toContain(t);
      }
    });
  });

  it('lässt sich mehrfach öffnen: keine Fehler, Version stabil', async () => {
    await withTempDb((db, dbPath) => {
      const v1 = (db.prepare('SELECT version FROM schema_meta').get() as { version: number }).version;
      db.close();
      const db2 = openDb(dbPath);
      try {
        const v2 = (db2.prepare('SELECT version FROM schema_meta').get() as { version: number }).version;
        expect(v2).toBe(v1);
      } finally {
        db2.close();
      }
    });
  });
});

describe('Row-Mapper', () => {
  it('mapExercise: snake_case → camelCase, deleted → boolean', () => {
    const row = {
      id: 'e1',
      name: 'Hip Thrust',
      muscle_group: 'Po',
      increment_kg: 2.5,
      note: null,
      deleted: 0,
      created_at: '2026-01-01T00:00:00.000Z',
    };
    expect(mapExercise(row)).toEqual({
      id: 'e1',
      name: 'Hip Thrust',
      muscleGroup: 'Po',
      incrementKg: 2.5,
      note: null,
      deleted: false,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it('mapSession: snake_case → camelCase, deleted → boolean', () => {
    const row = {
      id: 's1',
      exercise_id: 'e1',
      session_date: '2026-12-04',
      note: null,
      created_at: '2026-12-04T10:00:00.000Z',
      updated_at: '2026-12-04T10:00:00.000Z',
      deleted: 1,
    };
    expect(mapSession(row)).toEqual({
      id: 's1',
      exerciseId: 'e1',
      sessionDate: '2026-12-04',
      note: null,
      deleted: true,
      createdAt: '2026-12-04T10:00:00.000Z',
      updatedAt: '2026-12-04T10:00:00.000Z',
    });
  });

  it('mapSet: snake_case → camelCase', () => {
    const row = { id: 'st1', position: 2, weight_kg: 55, reps: 10 };
    expect(mapSet(row)).toEqual({ id: 'st1', position: 2, weightKg: 55, reps: 10 });
  });
});