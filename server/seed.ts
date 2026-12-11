import { randomUUID } from 'node:crypto';
import type { MuscleGroup } from '../shared/types.js';
import type { Db } from './db.js';

/** Grundliste: 20 Übungen (exakt aus dem Design-Dokument, Summe 20). */
export const SEED_EXERCISES: { name: string; muscleGroup: MuscleGroup }[] = [
  { name: 'Kniebeuge', muscleGroup: 'Beine' },
  { name: 'Beinpresse', muscleGroup: 'Beine' },
  { name: 'Rumänisches Kreuzheben', muscleGroup: 'Beine' },
  { name: 'Ausfallschritte', muscleGroup: 'Beine' },
  { name: 'Bulgarian Split Squat', muscleGroup: 'Beine' },
  { name: 'Abduktoren-Maschine', muscleGroup: 'Beine' },
  { name: 'Adduktoren-Maschine', muscleGroup: 'Beine' },
  { name: 'Wadenheben', muscleGroup: 'Beine' },
  { name: 'Hip Thrust', muscleGroup: 'Po' },
  { name: 'Beinstrecker', muscleGroup: 'Po' },
  { name: 'Beinbeuger', muscleGroup: 'Po' },
  { name: 'Latzug', muscleGroup: 'Rücken' },
  { name: 'Rudern am Kabel', muscleGroup: 'Rücken' },
  { name: 'Kreuzheben', muscleGroup: 'Rücken' },
  { name: 'Brustpresse', muscleGroup: 'Brust' },
  { name: 'Bankdrücken', muscleGroup: 'Brust' },
  { name: 'Schulterdrücken', muscleGroup: 'Schultern' },
  { name: 'Seitheben', muscleGroup: 'Schultern' },
  { name: 'Bizepscurls', muscleGroup: 'Arme' },
  { name: 'Trizepsdrücken am Kabel', muscleGroup: 'Arme' },
];

/**
 * Füllt die Grundliste ein – nur wenn die exercises-Tabelle leer ist.
 * Gibt die Anzahl eingefügter Übungen zurück (0 oder 20).
 */
export function seedExercises(db: Db, personId: string): number {
  const { c } = db.prepare('SELECT COUNT(*) AS c FROM exercises').get() as { c: number };
  if (c > 0) return 0;

  const now = new Date().toISOString();
  const insert = db.prepare(
    'INSERT INTO exercises (id, person_id, name, muscle_group, increment_kg, note, deleted, created_at) VALUES (?, ?, ?, ?, 2.5, NULL, 0, ?)',
  );
  const run = db.transaction(() => {
    for (const e of SEED_EXERCISES) {
      insert.run(randomUUID(), personId, e.name, e.muscleGroup, now);
    }
  });
  run();
  return SEED_EXERCISES.length;
}