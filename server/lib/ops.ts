import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { ZodError } from 'zod';
import { exerciseInputSchema, sessionInputSchema, sessionUpdateSchema } from '../../shared/schemas.js';
import type { Operation, OperationResult } from '../../shared/types.js';
import type { Db } from '../db.js';

const idSchema = z.object({ id: z.uuid() });

function result(op: Operation, ok: boolean, error?: { code: string; message: string }): OperationResult {
  return error ? { opId: op.opId, ok, error } : { opId: op.opId, ok };
}

/**
 * Wendet eine Sync-Operation auf die DB an (ohne eigene Transaktion – die
 * Route bündelt Op + applied_ops-Eintrag). Idempotenz gegenüber opId
 * übernimmt die Route über applied_ops.
 */
export function applyOperation(db: Db, personId: string, op: Operation): OperationResult {
  try {
    switch (op.type) {
      case 'exercise.upsert': {
        const input = exerciseInputSchema.parse(op.payload);
        const id = input.id ?? randomUUID();
        const existing = db.prepare('SELECT person_id FROM exercises WHERE id = ?').get(id) as
          | { person_id: string }
          | undefined;
        if (existing && existing.person_id !== personId) {
          // Fremde Übung: wie „nicht vorhanden" behandeln, nichts überschreiben.
          return result(op, false, { code: 'not_found', message: 'Übung nicht gefunden.' });
        }
        if (existing) {
          // Übung hat kein updated_at; LWW: der eingehende Upsert gewinnt (auch ggü. Soft-Delete).
          db.prepare('UPDATE exercises SET name = ?, muscle_group = ?, increment_kg = ?, note = ?, deleted = 0 WHERE id = ?').run(
            input.name,
            input.muscleGroup,
            input.incrementKg,
            input.note ?? null,
            id,
          );
        } else {
          db.prepare(
            'INSERT INTO exercises (id, person_id, name, muscle_group, increment_kg, note, created_at, deleted) VALUES (?, ?, ?, ?, ?, ?, ?, 0)',
          ).run(id, personId, input.name, input.muscleGroup, input.incrementKg, input.note ?? null, new Date().toISOString());
        }
        return result(op, true);
      }

      case 'exercise.delete': {
        const { id } = idSchema.parse(op.payload);
        // Unbekannte ids sind kein Fehler (Client kannte sie evtl. nicht).
        db.prepare('UPDATE exercises SET deleted = 1 WHERE id = ? AND person_id = ?').run(id, personId);
        return result(op, true);
      }

      case 'session.upsert': {
        const input = sessionInputSchema.parse(op.payload);
        const ex = db.prepare('SELECT id, deleted FROM exercises WHERE id = ? AND person_id = ?').get(input.exerciseId, personId) as
          | { id: string; deleted: number }
          | undefined;
        if (!ex || ex.deleted === 1) {
          return result(op, false, { code: 'exercise_not_found', message: 'Übung nicht gefunden.' });
        }
        const id = input.id ?? randomUUID();
        const owner = db.prepare('SELECT person_id FROM training_sessions WHERE id = ?').get(id) as
          | { person_id: string }
          | undefined;
        if (owner && owner.person_id !== personId) {
          return result(op, false, { code: 'not_found', message: 'Einheit nicht gefunden.' });
        }
        const now = new Date().toISOString();
        db.transaction(() => {
          if (owner) {
            db.prepare(
              'UPDATE training_sessions SET exercise_id = ?, session_date = ?, note = ?, updated_at = ? WHERE id = ?',
            ).run(input.exerciseId, input.sessionDate, input.note ?? null, now, id);
          } else {
            db.prepare(
              'INSERT INTO training_sessions (id, exercise_id, person_id, session_date, note, created_at, updated_at, deleted) VALUES (?, ?, ?, ?, ?, ?, ?, 0)',
            ).run(id, input.exerciseId, personId, input.sessionDate, input.note ?? null, now, now);
          }
          db.prepare('DELETE FROM sets WHERE session_id = ?').run(id);
          const insertSet = db.prepare('INSERT INTO sets (id, session_id, position, weight_kg, reps) VALUES (?, ?, ?, ?, ?)');
          input.sets.forEach((s, i) => {
            insertSet.run(randomUUID(), id, i + 1, s.weightKg, s.reps);
          });
        })();
        return result(op, true);
      }

      case 'session.update': {
        const input = sessionUpdateSchema.parse(op.payload);
        const row = db
          .prepare('SELECT id FROM training_sessions WHERE id = ? AND person_id = ? AND deleted = 0')
          .get(input.id, personId);
        if (!row) {
          return result(op, false, { code: 'not_found', message: 'Einheit nicht gefunden.' });
        }
        const sets: string[] = [];
        const vals: unknown[] = [];
        if (input.sessionDate !== undefined) {
          sets.push('session_date = ?');
          vals.push(input.sessionDate);
        }
        if ('note' in op.payload) {
          sets.push('note = ?');
          vals.push(input.note ?? null);
        }
        sets.push('updated_at = ?');
        vals.push(new Date().toISOString());
        db.prepare(`UPDATE training_sessions SET ${sets.join(', ')} WHERE id = ?`).run(...vals, input.id);
        return result(op, true);
      }

      case 'session.delete': {
        const { id } = idSchema.parse(op.payload);
        // Unbekannte ids sind kein Fehler (symmetrisch zu exercise.delete).
        db.prepare('UPDATE training_sessions SET deleted = 1, updated_at = ? WHERE id = ? AND person_id = ?').run(
          new Date().toISOString(),
          id,
          personId,
        );
        return result(op, true);
      }
    }
  } catch (e) {
    if (e instanceof ZodError) {
      return result(op, false, { code: 'validation', message: 'Eingabe ungültig' });
    }
    throw e;
  }
}