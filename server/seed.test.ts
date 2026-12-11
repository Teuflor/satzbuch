import { describe, it, expect } from 'vitest';
import { seedExercises, SEED_EXERCISES } from './seed.js';
import { withTempDb, insertTestPerson } from './test-utils.js';

describe('SEED_EXERCISES', () => {
  it('enthält genau 20 Übungen', () => {
    expect(SEED_EXERCISES).toHaveLength(20);
  });
});

describe('seedExercises', () => {
  it('fügt bei leerer Tabelle alle 20 Übungen ein', async () => {
    await withTempDb((db) => {
      const pid = insertTestPerson(db);
      expect(seedExercises(db, pid)).toBe(20);
      const { c } = db.prepare('SELECT COUNT(*) AS c FROM exercises').get() as { c: number };
      expect(c).toBe(20);
    });
  });

  it('fügt beim zweiten Aufruf nichts ein', async () => {
    await withTempDb((db) => {
      const pid = insertTestPerson(db);
      seedExercises(db, pid);
      expect(seedExercises(db, pid)).toBe(0);
      const { c } = db.prepare('SELECT COUNT(*) AS c FROM exercises').get() as { c: number };
      expect(c).toBe(20);
    });
  });

  it('kennt alle Namen der Design-Liste', async () => {
    await withTempDb((db) => {
      const pid = insertTestPerson(db);
      seedExercises(db, pid);
      const rows = db.prepare('SELECT name FROM exercises').all() as { name: string }[];
      const names = new Set(rows.map((r) => r.name));
      for (const e of SEED_EXERCISES) {
        expect(names.has(e.name)).toBe(true);
      }
    });
  });

  it('hat die korrekte Gruppenverteilung (Beine 7, Po 4, Rücken 3, Brust 2, Schultern 2, Arme 2)', async () => {
    await withTempDb((db) => {
      const pid = insertTestPerson(db);
      seedExercises(db, pid);
      const rows = db.prepare('SELECT muscle_group AS g, COUNT(*) AS c FROM exercises GROUP BY muscle_group').all() as {
        g: string;
        c: number;
      }[];
      const byGroup = Object.fromEntries(rows.map((r) => [r.g, r.c]));
      expect(byGroup).toEqual({ Beine: 7, Po: 4, Rücken: 3, Brust: 2, Schultern: 2, Arme: 2 });
    });
  });

  it('setzt increment_kg=2.5 und note=NULL', async () => {
    await withTempDb((db) => {
      const pid = insertTestPerson(db);
      seedExercises(db, pid);
      const { inc, note } = db.prepare('SELECT increment_kg AS inc, note FROM exercises LIMIT 1').get() as {
        inc: number;
        note: string | null;
      };
      expect(inc).toBe(2.5);
      expect(note).toBeNull();
    });
  });
});