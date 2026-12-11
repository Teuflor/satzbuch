import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createTestApp, registerAndLogin, createPerson } from '../test-utils.js';
import type { Db } from '../db.js';

describe('Einheiten-API', () => {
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

  async function createSession(sessionDate: string, sets: { weightKg: number; reps: number }[] = [{ weightKg: 40, reps: 10 }]): Promise<string> {
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/sessions',
      headers: authHeaders(),
      payload: { exerciseId, sessionDate, sets },
    });
    if (res.statusCode !== 201) throw new Error(`Anlage fehlgeschlagen: ${res.statusCode} ${res.body}`);
    return res.json().session.id;
  }

  describe('POST /api/sessions', () => {
    it('legt eine Einheit mit Sätzen in Reihenfolge an (201)', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/sessions',
        headers: authHeaders(),
        payload: {
          exerciseId,
          sessionDate: '2026-12-11',
          note: 'Finales Set schwer',
          sets: [
            { weightKg: 50, reps: 12 },
            { weightKg: 60, reps: 8 },
          ],
        },
      });
      expect(res.statusCode).toBe(201);
      const session = res.json().session;
      expect(session.id).toBeTruthy();
      expect(session.exerciseId).toBe(exerciseId);
      expect(session.sessionDate).toBe('2026-12-11');
      expect(session.note).toBe('Finales Set schwer');
      expect(session.deleted).toBe(false);
      expect(session.sets).toHaveLength(2);
      expect(session.sets[0]).toMatchObject({ position: 1, weightKg: 50, reps: 12 });
      expect(session.sets[1]).toMatchObject({ position: 2, weightKg: 60, reps: 8 });
      expect(session.sets[0].id).toBeTruthy();
      expect(session.sets[1].id).toBeTruthy();
      expect(session.sets[0].id).not.toBe(session.sets[1].id);
    });

    it('verlangt Authentication', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/sessions',
        payload: { exerciseId, sessionDate: '2026-12-11', sets: [{ weightKg: 40, reps: 10 }] },
      });
      expect(res.statusCode).toBe(401);
    });

    it('lehnt eine gelöschte Übung mit 404 exercise_not_found ab', async () => {
      await t.app.inject({ method: 'PATCH', url: `/api/exercises/${exerciseId}`, headers: authHeaders(), payload: { deleted: true } });
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/sessions',
        headers: authHeaders(),
        payload: { exerciseId, sessionDate: '2026-12-11', sets: [{ weightKg: 40, reps: 10 }] },
      });
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('exercise_not_found');
    });

    it('lehnt leere Satzliste mit 400 ab', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/sessions',
        headers: authHeaders(),
        payload: { exerciseId, sessionDate: '2026-12-11', sets: [] },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('validation');
    });

    it('lehnt negatives Gewicht ab (Review Focus 1)', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/sessions',
        headers: authHeaders(),
        payload: { exerciseId, sessionDate: '2026-12-11', sets: [{ weightKg: -2, reps: 10 }] },
      });
      expect(res.statusCode).toBe(400);
    });

    it('lehnt einen 30. Februar mit 400 ab', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/sessions',
        headers: authHeaders(),
        payload: { exerciseId, sessionDate: '2026-02-30', sets: [{ weightKg: 40, reps: 10 }] },
      });
      expect(res.statusCode).toBe(400);
    });

    it('lehnt eine unbekannte Übung ab', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/sessions',
        headers: authHeaders(),
        payload: { exerciseId: '00000000-0000-4000-8000-000000000000', sessionDate: '2026-12-11', sets: [{ weightKg: 40, reps: 10 }] },
      });
      expect(res.statusCode).toBe(404);
    });
  });

  describe('GET /api/sessions', () => {
    it('sortiert nach Datum absteigend', async () => {
      await createSession('2026-10-01');
      await createSession('2026-11-03');
      await createSession('2026-12-01');
      const res = await t.app.inject({ method: 'GET', url: '/api/sessions', headers: authHeaders() });
      expect(res.statusCode).toBe(200);
      expect(res.json().map((s: { sessionDate: string }) => s.sessionDate)).toEqual(['2026-12-01', '2026-11-03', '2026-10-01']);
    });

    it('filtert nach exerciseId', async () => {
      const ex2 = await t.app.inject({
        method: 'POST',
        url: '/api/exercises',
        headers: authHeaders(),
        payload: { name: 'Kniebeuge', muscleGroup: 'Beine', incrementKg: 2.5 },
      });
      const ex2Id = ex2.json().exercise.id;
      await createSession('2026-12-01');
      await t.app.inject({
        method: 'POST',
        url: '/api/sessions',
        headers: authHeaders(),
        payload: { exerciseId: ex2Id, sessionDate: '2026-12-02', sets: [{ weightKg: 80, reps: 5 }] },
      });
      const res = await t.app.inject({ method: 'GET', url: `/api/sessions?exerciseId=${exerciseId}`, headers: authHeaders() });
      expect(res.statusCode).toBe(200);
      const list = res.json();
      expect(list).toHaveLength(1);
      expect(list[0].exerciseId).toBe(exerciseId);
    });

    it('filtert nach from (inklusiv)', async () => {
      await createSession('2026-10-01');
      await createSession('2026-12-01');
      const res = await t.app.inject({ method: 'GET', url: '/api/sessions?from=2026-11-01', headers: authHeaders() });
      expect(res.statusCode).toBe(200);
      expect(res.json().map((s: { sessionDate: string }) => s.sessionDate)).toEqual(['2026-12-01']);
    });

    it('lehnt ungültige Filterwerte mit 400 ab', async () => {
      const res = await t.app.inject({ method: 'GET', url: '/api/sessions?from=gestern', headers: authHeaders() });
      expect(res.statusCode).toBe(400);
    });

    it('verlangt Authentication', async () => {
      const res = await t.app.inject({ method: 'GET', url: '/api/sessions' });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('PATCH /api/sessions/:id', () => {
    it('ändert das Datum und die Reihenfolge', async () => {
      const idA = await createSession('2026-10-01');
      await createSession('2026-12-01');
      const res = await t.app.inject({
        method: 'PATCH',
        url: `/api/sessions/${idA}`,
        headers: authHeaders(),
        payload: { sessionDate: '2026-11-15' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().session.sessionDate).toBe('2026-11-15');
      const list = await t.app.inject({ method: 'GET', url: '/api/sessions', headers: authHeaders() });
      expect(list.json().map((s: { sessionDate: string }) => s.sessionDate)).toEqual(['2026-12-01', '2026-11-15']);
    });

    it('antwortet bei unbekannter id mit 404', async () => {
      const res = await t.app.inject({
        method: 'PATCH',
        url: '/api/sessions/unbekannt',
        headers: authHeaders(),
        payload: { sessionDate: '2026-11-15' },
      });
      expect(res.statusCode).toBe(404);
    });

    it('lehnt einen leeren Body mit 400 ab', async () => {
      const id = await createSession('2026-10-01');
      const res = await t.app.inject({
        method: 'PATCH',
        url: `/api/sessions/${id}`,
        headers: authHeaders(),
        payload: {},
      });
      expect(res.statusCode).toBe(400);
    });
  });

  describe('DELETE /api/sessions/:id', () => {
    it('macht die Einheit unsichtbar (Soft-Delete, 204)', async () => {
      const id = await createSession('2026-12-01');
      const del = await t.app.inject({ method: 'DELETE', url: `/api/sessions/${id}`, headers: authHeaders() });
      expect(del.statusCode).toBe(204);
      const list = await t.app.inject({ method: 'GET', url: '/api/sessions', headers: authHeaders() });
      expect(list.json()).toEqual([]);
    });

    it('antwortet bei unbekannter id mit 404', async () => {
      const res = await t.app.inject({ method: 'DELETE', url: '/api/sessions/unbekannt', headers: authHeaders() });
      expect(res.statusCode).toBe(404);
    });
  });
});