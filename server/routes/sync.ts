import type { FastifyInstance } from 'fastify';
import { syncOperationsSchema } from '../../shared/schemas.js';
import type { OperationResult, Snapshot } from '../../shared/types.js';
import type { Db } from '../db.js';
import { mapExercise, mapSession, type ExerciseRow, type SessionRow } from '../db.js';
import { loadSessionWithSets } from './sessions.js';
import { applyOperation } from '../lib/ops.js';

export function syncRoutes(app: FastifyInstance, deps: { db: Db }): void {
  const { db } = deps;

  app.get('/api/sync/snapshot', async (): Promise<Snapshot> => {
    const exerciseRows = db
      .prepare('SELECT id, name, muscle_group, increment_kg, note, created_at, deleted FROM exercises WHERE deleted = 0 ORDER BY name COLLATE NOCASE')
      .all() as ExerciseRow[];
    const sessionRows = db
      .prepare(
        'SELECT id, exercise_id, session_date, note, created_at, updated_at, deleted FROM training_sessions WHERE deleted = 0 ORDER BY session_date DESC, created_at DESC',
      )
      .all() as SessionRow[];
    const deletedExerciseIds = (db.prepare('SELECT id FROM exercises WHERE deleted = 1').all() as { id: string }[]).map((r) => r.id);
    const deletedSessionIds = (db.prepare('SELECT id FROM training_sessions WHERE deleted = 1').all() as { id: string }[]).map((r) => r.id);

    return {
      serverTime: new Date().toISOString(),
      exercises: exerciseRows.map(mapExercise),
      sessions: sessionRows.map((r) => loadSessionWithSets(db, r.id)!),
      deletedExerciseIds,
      deletedSessionIds,
    };
  });

  app.post('/api/sync/operations', async (request) => {
    const { operations } = syncOperationsSchema.parse(request.body);
    const personId = request.person!.id;
    const results: OperationResult[] = [];

    for (const op of operations) {
      const already = db.prepare('SELECT op_id FROM applied_ops WHERE op_id = ?').get(op.opId);
      if (already) {
        // Idempotenz (Review Focus 3): bereits angewendete opId → ok, ohne Effekt.
        results.push({ opId: op.opId, ok: true });
        continue;
      }
      let opResult: OperationResult = { opId: op.opId, ok: false };
      db.transaction(() => {
        opResult = applyOperation(db, personId, op);
        if (opResult.ok) {
          db.prepare('INSERT INTO applied_ops (op_id, applied_at) VALUES (?, ?)').run(op.opId, new Date().toISOString());
        }
      })();
      results.push(opResult);
    }

    return { results };
  });
}