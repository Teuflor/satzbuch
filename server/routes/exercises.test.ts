import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createTestApp, registerAndLogin, createPerson } from '../test-utils.js';
import type { Db } from '../db.js';

describe('Übungen-API', () => {
  let t: { app: FastifyInstance; db: Db; cleanup: () => Promise<void> };
  let cookie: string;

  beforeEach(async () => {
    t = await createTestApp();
    const person = await createPerson(t.db);
    ({ cookie } = await registerAndLogin(t.app, person.name));
  });

  afterEach(async () => {
    await t.cleanup();
  });

  /** Wird in den Tests aufgerufen – das Cookie existiert erst nach beforeEach. */
  const authHeaders = (): { cookie: string } => ({ cookie: `satzbuch_session=${cookie}` });

  const validExercise = { name: 'Bankdrücken', muscleGroup: 'Brust', incrementKg: 2.5 };

  describe('GET /api/exercises', () => {
    it('liefert die Seed-Grundliste (20 Übungen)', async () => {
      const res = await t.app.inject({ method: 'GET', url: '/api/exercises', headers: authHeaders() });
      expect(res.statusCode).toBe(200);
      const list = res.json();
      expect(list).toHaveLength(20);
      expect(list.every((e: { deleted: boolean }) => e.deleted === false)).toBe(true);
    });

    it('liefert angelegte Übungen alphabetisch untereinander', async () => {
      await t.app.inject({ method: 'POST', url: '/api/exercises', headers: authHeaders(), payload: { ...validExercise, name: 'Beta' } });
      await t.app.inject({ method: 'POST', url: '/api/exercises', headers: authHeaders(), payload: { ...validExercise, name: 'Alpha' } });
      const res = await t.app.inject({ method: 'GET', url: '/api/exercises', headers: authHeaders() });
      expect(res.statusCode).toBe(200);
      const names = res.json().map((e: { name: string }) => e.name).filter((n: string) => n === 'Alpha' || n === 'Beta');
      expect(names).toEqual(['Alpha', 'Beta']);
    });

    it('verlangt Authentication', async () => {
      const res = await t.app.inject({ method: 'GET', url: '/api/exercises' });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('POST /api/exercises', () => {
    it('legt eine gültige Übung an (201, alle Felder)', async () => {
      const res = await t.app.inject({ method: 'POST', url: '/api/exercises', headers: authHeaders(), payload: validExercise });
      expect(res.statusCode).toBe(201);
      const ex = res.json().exercise;
      expect(ex.id).toBeTruthy();
      expect(ex.name).toBe('Bankdrücken');
      expect(ex.muscleGroup).toBe('Brust');
      expect(ex.incrementKg).toBe(2.5);
      expect(ex.note).toBeNull();
      expect(ex.deleted).toBe(false);
      expect(ex.createdAt).toBeTruthy();
    });

    it('verlangt Authentication', async () => {
      const res = await t.app.inject({ method: 'POST', url: '/api/exercises', payload: validExercise });
      expect(res.statusCode).toBe(401);
    });

    it('lehnt leeren Namen mit 400 validation ab', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/exercises',
        headers: authHeaders(),
        payload: { ...validExercise, name: '' },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('validation');
    });

    it('lehnt unbekannte Muskelgruppe ab', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/exercises',
        headers: authHeaders(),
        payload: { ...validExercise, muscleGroup: 'Bauch' },
      });
      expect(res.statusCode).toBe(400);
    });

    it('lehnt incrementKg 0 ab', async () => {
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/exercises',
        headers: authHeaders(),
        payload: { ...validExercise, incrementKg: 0 },
      });
      expect(res.statusCode).toBe(400);
    });
  });

  describe('PATCH /api/exercises/:id', () => {
    it('ändert den Namen (200)', async () => {
      const post = await t.app.inject({ method: 'POST', url: '/api/exercises', headers: authHeaders(), payload: validExercise });
      const id = post.json().exercise.id;
      const res = await t.app.inject({
        method: 'PATCH',
        url: `/api/exercises/${id}`,
        headers: authHeaders(),
        payload: { name: 'Bankdrücken (Langhantel)' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().exercise.name).toBe('Bankdrücken (Langhantel)');
      // unveränderte Felder bleiben
      expect(res.json().exercise.muscleGroup).toBe('Brust');
    });

    it('antwortet bei unbekannter id mit 404', async () => {
      const res = await t.app.inject({
        method: 'PATCH',
        url: '/api/exercises/unbekannt',
        headers: authHeaders(),
        payload: { name: 'X' },
      });
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('not_found');
    });

    it('deleted:true nimmt die Übung aus GET heraus', async () => {
      const post = await t.app.inject({ method: 'POST', url: '/api/exercises', headers: authHeaders(), payload: validExercise });
      const id = post.json().exercise.id;
      const del = await t.app.inject({
        method: 'PATCH',
        url: `/api/exercises/${id}`,
        headers: authHeaders(),
        payload: { deleted: true },
      });
      expect(del.statusCode).toBe(200);
      expect(del.json().exercise.deleted).toBe(true);
      const list = await t.app.inject({ method: 'GET', url: '/api/exercises', headers: authHeaders() });
      expect(list.json().find((e: { id: string }) => e.id === id)).toBeUndefined();
      // 20 Seed-Übungen + 1 angelegte − 1 gelöschte
      expect(list.json()).toHaveLength(20);
    });

    it('gelöschte Übung ohne deleted:false im Body → 404', async () => {
      const post = await t.app.inject({ method: 'POST', url: '/api/exercises', headers: authHeaders(), payload: validExercise });
      const id = post.json().exercise.id;
      await t.app.inject({ method: 'PATCH', url: `/api/exercises/${id}`, headers: authHeaders(), payload: { deleted: true } });
      const res = await t.app.inject({
        method: 'PATCH',
        url: `/api/exercises/${id}`,
        headers: authHeaders(),
        payload: { name: 'Wird nicht geändert' },
      });
      expect(res.statusCode).toBe(404);
    });

    it('Wiederherstellen per deleted:false ist erlaubt', async () => {
      const post = await t.app.inject({ method: 'POST', url: '/api/exercises', headers: authHeaders(), payload: validExercise });
      const id = post.json().exercise.id;
      await t.app.inject({ method: 'PATCH', url: `/api/exercises/${id}`, headers: authHeaders(), payload: { deleted: true } });
      const res = await t.app.inject({
        method: 'PATCH',
        url: `/api/exercises/${id}`,
        headers: authHeaders(),
        payload: { deleted: false },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().exercise.deleted).toBe(false);
      const list = await t.app.inject({ method: 'GET', url: '/api/exercises', headers: authHeaders() });
      // 20 Seed-Übungen + die wiederhergestellte
      expect(list.json()).toHaveLength(21);
      expect(list.json().some((e: { id: string }) => e.id === id)).toBe(true);
    });
  });
});