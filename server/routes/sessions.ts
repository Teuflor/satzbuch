import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { sessionInputSchema, sessionUpdateBodySchema, sessionQuerySchema } from '../../shared/schemas.js';
import type { SessionWithSets } from '../../shared/types.js';
import type { Db } from '../db.js';
import { mapSession, mapSet, type SessionRow, type SetRow } from '../db.js';
import { ApiError } from '../lib/errors.js';

/** Session + ihre Sätze (nach position) laden; null wenn es die Session nicht gibt. */
export function loadSessionWithSets(db: Db, id: string): SessionWithSets | null {
  const row = db
    .prepare('SELECT id, exercise_id, session_date, note, created_at, updated_at, deleted FROM training_sessions WHERE id = ?')
    .get(id) as SessionRow | undefined;
  if (!row) return null;
  const setRows = db
    .prepare('SELECT id, position, weight_kg, reps FROM sets WHERE session_id = ? ORDER BY position')
    .all(id) as SetRow[];
  return { ...mapSession(row), sets: setRows.map(mapSet) };
}

export function sessionsRoutes(app: FastifyInstance, deps: { db: Db }): void {
  const { db } = deps;

  app.get('/api/sessions', async (request) => {
    const q = sessionQuerySchema.parse(request.query);
    const where: string[] = ['deleted = 0'];
    const vals: unknown[] = [];
    if (q.exerciseId !== undefined) {
      where.push('exercise_id = ?');
      vals.push(q.exerciseId);
    }
    if (q.from !== undefined) {
      where.push('session_date >= ?');
      vals.push(q.from);
    }
    if (q.to !== undefined) {
      where.push('session_date <= ?');
      vals.push(q.to);
    }
    const rows = db
      .prepare(
        `SELECT id, exercise_id, session_date, note, created_at, updated_at, deleted
         FROM training_sessions WHERE ${where.join(' AND ')}
         ORDER BY session_date DESC, created_at DESC`,
      )
      .all(...vals) as SessionRow[];
    return rows.map((r) => loadSessionWithSets(db, r.id)!);
  });

  app.post('/api/sessions', async (request, reply) => {
    const input = sessionInputSchema.parse(request.body);

    const ex = db.prepare('SELECT id, deleted FROM exercises WHERE id = ?').get(input.exerciseId) as
      | { id: string; deleted: number }
      | undefined;
    if (!ex || ex.deleted === 1) {
      throw new ApiError(404, 'exercise_not_found', 'Übung nicht gefunden.');
    }

    const id = input.id ?? randomUUID();
    const now = new Date().toISOString();
    db.transaction(() => {
      db.prepare(
        'INSERT INTO training_sessions (id, exercise_id, person_id, session_date, note, created_at, updated_at, deleted) VALUES (?, ?, ?, ?, ?, ?, ?, 0)',
      ).run(id, input.exerciseId, request.person!.id, input.sessionDate, input.note ?? null, now, now);
      const insertSet = db.prepare('INSERT INTO sets (id, session_id, position, weight_kg, reps) VALUES (?, ?, ?, ?, ?)');
      input.sets.forEach((s, i) => {
        insertSet.run(randomUUID(), id, i + 1, s.weightKg, s.reps);
      });
    })();

    reply.code(201);
    return { session: loadSessionWithSets(db, id)! };
  });

  app.patch('/api/sessions/:id', async (request) => {
    const { id } = request.params as { id: string };
    const row = db.prepare('SELECT id FROM training_sessions WHERE id = ? AND deleted = 0').get(id);
    if (!row) {
      throw new ApiError(404, 'not_found', 'Einheit nicht gefunden.');
    }
    const patch = sessionUpdateBodySchema.parse(request.body);

    const sets: string[] = [];
    const vals: unknown[] = [];
    if (patch.sessionDate !== undefined) {
      sets.push('session_date = ?');
      vals.push(patch.sessionDate);
    }
    if ('note' in patch) {
      sets.push('note = ?');
      vals.push(patch.note ?? null);
    }
    sets.push('updated_at = ?');
    vals.push(new Date().toISOString());

    db.prepare(`UPDATE training_sessions SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
    return { session: loadSessionWithSets(db, id)! };
  });

  app.delete('/api/sessions/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = db.prepare('SELECT id FROM training_sessions WHERE id = ? AND deleted = 0').get(id);
    if (!row) {
      throw new ApiError(404, 'not_found', 'Einheit nicht gefunden.');
    }
    db.prepare('UPDATE training_sessions SET deleted = 1, updated_at = ? WHERE id = ?').run(new Date().toISOString(), id);
    reply.code(204);
  });
}