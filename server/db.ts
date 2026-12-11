import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import type { Exercise, MuscleGroup, Session, TrainingSet } from '../shared/types.js';
import { MIGRATIONS } from './migrations.js';

/**
 * Instanztyp von better-sqlite3. Die @types exportieren den Instanztyp nicht
 * unter dem Namen `Database` (export = Namespace), daher hier aliasiert.
 */
export type Db = InstanceType<typeof Database>;

export interface ExerciseRow {
  id: string;
  name: string;
  muscle_group: string;
  increment_kg: number;
  note: string | null;
  deleted: number;
  created_at: string;
}

export interface SessionRow {
  id: string;
  exercise_id: string;
  session_date: string;
  note: string | null;
  created_at: string;
  updated_at: string;
  deleted: number;
}

export interface SetRow {
  id: string;
  position: number;
  weight_kg: number;
  reps: number;
}

/** Öffnet (oder legt an) die SQLite-DB und wendet ausstehende Migrationen an. */
export function openDb(dbPath: string): Db {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec('CREATE TABLE IF NOT EXISTS schema_meta (version INTEGER PRIMARY KEY)');
  const row = db.prepare('SELECT MAX(version) AS v FROM schema_meta').get() as { v: number | null };
  const current = row.v ?? 0;

  for (let i = current; i < MIGRATIONS.length; i++) {
    const sql = MIGRATIONS[i];
    const version = i + 1;
    db.transaction(() => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_meta (version) VALUES (?)').run(version);
    })();
  }

  return db;
}

export function mapExercise(row: ExerciseRow): Exercise {
  return {
    id: row.id,
    name: row.name,
    muscleGroup: row.muscle_group as MuscleGroup,
    incrementKg: row.increment_kg,
    note: row.note,
    deleted: row.deleted === 1,
    createdAt: row.created_at,
  };
}

export function mapSession(row: SessionRow): Session {
  return {
    id: row.id,
    exerciseId: row.exercise_id,
    sessionDate: row.session_date,
    note: row.note,
    deleted: row.deleted === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapSet(row: SetRow): TrainingSet {
  return {
    id: row.id,
    position: row.position,
    weightKg: row.weight_kg,
    reps: row.reps,
  };
}