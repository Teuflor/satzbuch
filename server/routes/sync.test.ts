import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { createTestApp, registerAndLogin, createPerson } from '../test-utils.js';
import type { Db } from '../db.js';

describe('Sync-API', () => {
  let t: { app: FastifyInstance; db: Db; cleanup: () => Promise<void> };
  let cookie: string;
  let exerciseId: string;

  beforeEach(async () => {
    t = await createTestApp();
    const person = await createPerson(t.db);
    ({ cookie } = await registerAndLogin(t.app, person.name));
    const ex = await t.app.inject({
      method: 'POST',
      url: '/api/exercises',
      headers: authHeaders(),
      payload: { name: 'Hip Thrust', muscleGroup: 'Po', incrementKg: 2.5 },
    });
    exerciseId = ex.json().exercise.id;
  });

  afterEach(async () => {
    await t.cleanup();
  });

  /** Wird in den Tests aufgerufen – das Cookie existiert erst nach beforeEach. */
  const authHeaders = (): { cookie: string } => ({ cookie: `satzbuch_session=${cookie}` });

  async function sendOperations(operations: { opId?: string; type: string; payload: Record<string, unknown> }[]) {
    return t.app.inject({
      method: 'POST',
      url: '/api/sync/operations',
      headers: authHeaders(),
      payload: {
        operations: operations.map((o) => ({ opId: o.opId ?? randomUUID(), type: o.type, payload: o.payload })),
      },
    });
  }

  async function createSessionViaApi(sessionDate: string): Promise<string> {
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/sessions',
      headers: authHeaders(),
      payload: { exerciseId, sessionDate, sets: [{ weightKg: 40, reps: 10 }] },
    });
    return res.json().session.id;
  }

  describe('GET /api/sync/snapshot', () => {
    it('liefert Struktur und Zahlen nach Seed + 2 Einheiten', async () => {
      await createSessionViaApi('2026-12-01');
      await createSessionViaApi('2026-12-05');
      const res = await t.app.inject({ method: 'GET', url: '/api/sync/snapshot', headers: authHeaders() });
      expect(res.statusCode).toBe(200);
      const snap = res.json();
      expect(snap.serverTime).toBeTruthy();
      expect(snap.exercises).toHaveLength(21); // 20 Seed-Grundliste + Hip Thrust aus beforeEach
      expect(snap.sessions).toHaveLength(2);
      expect(snap.sessions[0].sets.length).toBeGreaterThanOrEqual(1);
      expect(snap.deletedExerciseIds).toEqual([]);
      expect(snap.deletedSessionIds).toEqual([]);
    });

    it('listet soft-gelöschte Übungen in deletedExerciseIds', async () => {
      await t.app.inject({ method: 'PATCH', url: `/api/exercises/${exerciseId}`, headers: authHeaders(), payload: { deleted: true } });
      const res = await t.app.inject({ method: 'GET', url: '/api/sync/snapshot', headers: authHeaders() });
      const snap = res.json();
      expect(snap.deletedExerciseIds).toContain(exerciseId);
      expect(snap.exercises.find((e: { id: string }) => e.id === exerciseId)).toBeUndefined();
      expect(snap.exercises).toHaveLength(20); // 21 − gelöschte Hip Thrust
    });

    it('verlangt Authentication', async () => {
      const res = await t.app.inject({ method: 'GET', url: '/api/sync/snapshot' });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('POST /api/sync/operations', () => {
    it('session.upsert legt eine Einheit mit Sätzen an', async () => {
      const res = await sendOperations([
        {
          type: 'session.upsert',
          payload: { exerciseId, sessionDate: '2026-12-10', sets: [{ weightKg: 50, reps: 10 }, { weightKg: 60, reps: 8 }] },
        },
      ]);
      expect(res.statusCode).toBe(200);
      expect(res.json().results[0].ok).toBe(true);
      const list = await t.app.inject({ method: 'GET', url: '/api/sessions', headers: authHeaders() });
      const sessions = list.json();
      expect(sessions).toHaveLength(1);
      expect(sessions[0].sets).toHaveLength(2);
    });

    it('gleicher Payload mit neuer opId → zweite Einheit', async () => {
      const payload = { exerciseId, sessionDate: '2026-12-10', sets: [{ weightKg: 50, reps: 10 }] };
      const res = await sendOperations([
        { type: 'session.upsert', payload },
        { type: 'session.upsert', payload },
      ]);
      expect(res.json().results.every((r: { ok: boolean }) => r.ok)).toBe(true);
      const list = await t.app.inject({ method: 'GET', url: '/api/sessions', headers: authHeaders() });
      expect(list.json()).toHaveLength(2);
    });

    it('identische opId zweimal → zweites Mal ok, ohne zweite Einheit (Review Focus 3)', async () => {
      const opId = randomUUID();
      const payload = { exerciseId, sessionDate: '2026-12-10', sets: [{ weightKg: 50, reps: 10 }] };
      const first = await sendOperations([{ opId, type: 'session.upsert', payload }]);
      expect(first.json().results[0].ok).toBe(true);
      const second = await sendOperations([{ opId, type: 'session.upsert', payload }]);
      expect(second.json().results[0].ok).toBe(true);
      const list = await t.app.inject({ method: 'GET', url: '/api/sessions', headers: authHeaders() });
      expect(list.json()).toHaveLength(1);
    });

    it('gemischter Batch: ungültige Op → ok:false, andere werden angewendet', async () => {
      const res = await sendOperations([
        { type: 'session.upsert', payload: { exerciseId, sessionDate: '2026-12-10', sets: [{ weightKg: 50, reps: 10 }] } },
        { type: 'session.upsert', payload: {} }, // ungültig: keine Pflichtfelder
        { type: 'exercise.upsert', payload: { name: 'Kniebeuge', muscleGroup: 'Beine', incrementKg: 2.5 } },
      ]);
      const results = res.json().results;
      expect(results).toHaveLength(3);
      expect(results[0].ok).toBe(true);
      expect(results[1].ok).toBe(false);
      expect(results[1].error.code).toBe('validation');
      expect(results[2].ok).toBe(true);
      const list = await t.app.inject({ method: 'GET', url: '/api/sessions', headers: authHeaders() });
      expect(list.json()).toHaveLength(1);
      const exList = await t.app.inject({ method: 'GET', url: '/api/exercises', headers: authHeaders() });
      expect(exList.json().some((e: { name: string }) => e.name === 'Kniebeuge')).toBe(true);
    });

    it('session.upsert auf gelöschte Übung → ok:false', async () => {
      await t.app.inject({ method: 'PATCH', url: `/api/exercises/${exerciseId}`, headers: authHeaders(), payload: { deleted: true } });
      const res = await sendOperations([
        { type: 'session.upsert', payload: { exerciseId, sessionDate: '2026-12-10', sets: [{ weightKg: 50, reps: 10 }] } },
      ]);
      expect(res.json().results[0].ok).toBe(false);
      const list = await t.app.inject({ method: 'GET', url: '/api/sessions', headers: authHeaders() });
      expect(list.json()).toEqual([]);
    });

    it('hält die Reihenfolge im Batch ein: zwei upserts derselben Einheit, letzter gewinnt', async () => {
      const sessionId = randomUUID();
      const res = await sendOperations([
        { type: 'session.upsert', payload: { id: sessionId, exerciseId, sessionDate: '2026-12-10', sets: [{ weightKg: 40, reps: 10 }] } },
        { type: 'session.upsert', payload: { id: sessionId, exerciseId, sessionDate: '2026-12-10', sets: [{ weightKg: 50, reps: 5 }] } },
      ]);
      expect(res.json().results.every((r: { ok: boolean }) => r.ok)).toBe(true);
      const list = await t.app.inject({ method: 'GET', url: '/api/sessions', headers: authHeaders() });
      const sessions = list.json();
      expect(sessions).toHaveLength(1);
      expect(sessions[0].sets).toEqual([{ id: expect.any(String), position: 1, weightKg: 50, reps: 5 }]);
    });

    it('session.update-Op ändert nur Datum/Notiz, Sätze bleiben identisch', async () => {
      const sessionId = await createSessionViaApi('2026-12-01');
      const before = (await t.app.inject({ method: 'GET', url: '/api/sessions', headers: authHeaders() })).json()[0];
      const res = await sendOperations([
        { type: 'session.update', payload: { id: sessionId, sessionDate: '2026-12-20', note: 'Nachtrag' } },
      ]);
      expect(res.json().results[0].ok).toBe(true);
      const after = (await t.app.inject({ method: 'GET', url: `/api/sessions`, headers: authHeaders() })).json()[0];
      expect(after.sessionDate).toBe('2026-12-20');
      expect(after.note).toBe('Nachtrag');
      expect(after.sets).toEqual(before.sets);
    });

    it('session.update auf unbekannte id → ok:false', async () => {
      const res = await sendOperations([
        { type: 'session.update', payload: { id: randomUUID(), sessionDate: '2026-12-20' } },
      ]);
      expect(res.json().results[0].ok).toBe(false);
      expect(res.json().results[0].error.code).toBe('not_found');
    });

    it('eine zweite Person kann Übungen und Einheiten der ersten nicht ändern', async () => {
      const sessionId = await createSessionViaApi('2026-12-01');
      await createPerson(t.db, 'Zweit');
      const { cookie: otherCookie } = await registerAndLogin(t.app, 'Zweit');
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/sync/operations',
        headers: { cookie: `satzbuch_session=${otherCookie}` },
        payload: {
          operations: [
            {
              opId: randomUUID(),
              type: 'exercise.upsert',
              payload: { id: exerciseId, name: 'Übernommen', muscleGroup: 'Po', incrementKg: 2.5 },
            },
            {
              opId: randomUUID(),
              type: 'session.upsert',
              payload: { id: sessionId, exerciseId, sessionDate: '2026-12-02', sets: [{ weightKg: 1, reps: 1 }] },
            },
            { opId: randomUUID(), type: 'session.update', payload: { id: sessionId, note: 'fremd' } },
          ],
        },
      });
      expect(res.json().results.map((r: { ok: boolean }) => r.ok)).toEqual([false, false, false]);

      const ex = (await t.app.inject({ method: 'GET', url: '/api/exercises', headers: authHeaders() }))
        .json()
        .find((e: { id: string }) => e.id === exerciseId);
      expect(ex.name).toBe('Hip Thrust');
      const s = (await t.app.inject({ method: 'GET', url: '/api/sessions', headers: authHeaders() })).json()[0];
      expect(s.sessionDate).toBe('2026-12-01');
      expect(s.note ?? null).toBeNull();
    });

    it('exercise.upsert-Op legt an; gleicher Payload mit neuer opId aktualisiert', async () => {
      const id = randomUUID();
      const first = await sendOperations([
        { type: 'exercise.upsert', payload: { id, name: 'Kniebeuge', muscleGroup: 'Beine', incrementKg: 2.5 } },
      ]);
      expect(first.json().results[0].ok).toBe(true);
      const second = await sendOperations([
        { type: 'exercise.upsert', payload: { id, name: 'Kniebeuge (Langhantel)', muscleGroup: 'Beine', incrementKg: 5 } },
      ]);
      expect(second.json().results[0].ok).toBe(true);
      const list = await t.app.inject({ method: 'GET', url: '/api/exercises', headers: authHeaders() });
      const found = list.json().filter((e: { id: string }) => e.id === id);
      expect(found).toHaveLength(1);
      expect(found[0].name).toBe('Kniebeuge (Langhantel)');
      expect(found[0].incrementKg).toBe(5);
    });

    it('exercise.delete-Op macht die Übung unsichtbar, unbekannter Eintrag bleibt ok', async () => {
      const res = await sendOperations([
        { type: 'exercise.delete', payload: { id: exerciseId } },
        { type: 'exercise.delete', payload: { id: randomUUID() } },
      ]);
      expect(res.json().results.every((r: { ok: boolean }) => r.ok)).toBe(true);
      const list = await t.app.inject({ method: 'GET', url: '/api/exercises', headers: authHeaders() });
      expect(list.json().find((e: { id: string }) => e.id === exerciseId)).toBeUndefined();
    });

    it('session.delete-Op macht die Einheit unsichtbar', async () => {
      const sessionId = await createSessionViaApi('2026-12-01');
      const res = await sendOperations([{ type: 'session.delete', payload: { id: sessionId } }]);
      expect(res.json().results[0].ok).toBe(true);
      const list = await t.app.inject({ method: 'GET', url: '/api/sessions', headers: authHeaders() });
      expect(list.json()).toEqual([]);
    });

    it('leere Operations-Liste → 400', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/sync/operations',
        headers: authHeaders(),
        payload: { operations: [] },
      });
      expect(res.statusCode).toBe(400);
    });
  });
});