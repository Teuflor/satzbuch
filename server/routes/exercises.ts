import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { exerciseInputSchema } from '../../shared/schemas.js';
import type { Db } from '../db.js';
import { mapExercise, type ExerciseRow } from '../db.js';
import { ApiError } from '../lib/errors.js';

/** Teilmenge von exerciseInputSchema (mind. 1 Feld) plus Soft-Delete-Flag. */
const exercisePatchSchema = exerciseInputSchema
  .partial()
  .extend({ deleted: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, { message: 'Mindestens ein Feld angeben' });

const EXERCISE_COLUMNS = 'id, name, muscle_group, increment_kg, note, created_at, deleted';

function fetchExercise(db: Db, id: string): ExerciseRow | undefined {
  return db.prepare(`SELECT ${EXERCISE_COLUMNS} FROM exercises WHERE id = ?`).get(id) as ExerciseRow | undefined;
}

export function exercisesRoutes(app: FastifyInstance, deps: { db: Db }): void {
  const { db } = deps;

  app.get('/api/exercises', async (request) => {
    const rows = db
      .prepare(`SELECT ${EXERCISE_COLUMNS} FROM exercises WHERE deleted = 0 ORDER BY name COLLATE NOCASE`)
      .all() as ExerciseRow[];
    return rows.map(mapExercise);
  });

  app.post('/api/exercises', async (request, reply) => {
    const input = exerciseInputSchema.parse(request.body);
    const id = input.id ?? randomUUID();
    if (fetchExercise(db, id)) {
      throw new ApiError(409, 'exists', 'Eine Übung mit dieser id existiert bereits.');
    }
    const createdAt = new Date().toISOString();
    db.prepare(
      'INSERT INTO exercises (id, person_id, name, muscle_group, increment_kg, note, created_at, deleted) VALUES (?, ?, ?, ?, ?, ?, ?, 0)',
    ).run(id, request.person!.id, input.name, input.muscleGroup, input.incrementKg, input.note ?? null, createdAt);
    reply.code(201);
    return { exercise: mapExercise(fetchExercise(db, id)!) };
  });

  app.patch('/api/exercises/:id', async (request) => {
    const { id } = request.params as { id: string };
    const row = fetchExercise(db, id);
    if (!row) {
      throw new ApiError(404, 'not_found', 'Übung nicht gefunden.');
    }
    const patch = exercisePatchSchema.parse(request.body);
    // Gelöschte Übungen sind „unsichtbar", außer es wird explizit deleted:false gesandt.
    if (row.deleted === 1 && patch.deleted !== false) {
      throw new ApiError(404, 'not_found', 'Übung nicht gefunden.');
    }

    const sets: string[] = [];
    const vals: unknown[] = [];
    if (patch.name !== undefined) { sets.push('name = ?'); vals.push(patch.name); }
    if (patch.muscleGroup !== undefined) { sets.push('muscle_group = ?'); vals.push(patch.muscleGroup); }
    if (patch.incrementKg !== undefined) { sets.push('increment_kg = ?'); vals.push(patch.incrementKg); }
    if (patch.note !== undefined) { sets.push('note = ?'); vals.push(patch.note); }
    if (patch.deleted !== undefined) { sets.push('deleted = ?'); vals.push(patch.deleted ? 1 : 0); }

    db.prepare(`UPDATE exercises SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
    return { exercise: mapExercise(fetchExercise(db, id)!) };
  });
}