import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createTestApp, registerAndLogin, createPerson } from '../test-utils.js';
import type { Db } from '../db.js';

describe('CSV-Export', () => {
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

  async function createExercise(name: string, muscleGroup: string): Promise<string> {
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/exercises',
      headers: authHeaders(),
      payload: { name, muscleGroup, incrementKg: 2.5 },
    });
    return res.json().exercise.id;
  }

  async function createSession(exerciseId: string, sessionDate: string, sets: { weightKg: number; reps: number }[], note?: string): Promise<void> {
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/sessions',
      headers: authHeaders(),
      payload: { exerciseId, sessionDate, sets, ...(note !== undefined ? { note } : {}) },
    });
    if (res.statusCode !== 201) throw new Error(`Einheit fehlgeschlagen: ${res.statusCode} ${res.body}`);
  }

  async function getExport() {
    return t.app.inject({ method: 'GET', url: '/api/export.csv', headers: authHeaders() });
  }

  it('exportiert eine Zeile pro Satz, exakt sortiert und formatiert', async () => {
    const idA = await createExercise('Übung A', 'Beine');
    const idB = await createExercise('Übung B', 'Po');
    // B ist neuer (12-02) → trotz „A < B" alphabetisch zuerst nach Datum-DESC
    await createSession(idA, '2026-12-01', [{ weightKg: 40, reps: 10 }, { weightKg: 50, reps: 8 }], 'Notiz A');
    await createSession(idB, '2026-12-02', [{ weightKg: 60, reps: 5 }, { weightKg: 52.5, reps: 5 }]);

    const res = await getExport();
    expect(res.statusCode).toBe(200);
    expect(String(res.headers['content-type'])).toContain('text/csv');
    expect(String(res.headers['content-disposition'])).toContain('satzbuch-export.csv');
    expect(res.body.startsWith('\uFEFF')).toBe(true); // UTF-8-BOM (für Excel)
    const lines = res.body.slice(1).split('\n');
    expect(lines).toEqual([
      'Datum;Übung;Muskelgruppe;Satz;Gewicht (kg);Wiederholungen;Notiz',
      '2026-12-02;Übung B;Po;1;60;5;',
      '2026-12-02;Übung B;Po;2;52,5;5;',
      '2026-12-01;Übung A;Beine;1;40;10;Notiz A',
      '2026-12-01;Übung A;Beine;2;50;8;',
    ]);
  });

  it('verlangt Authentication', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/api/export.csv' });
    expect(res.statusCode).toBe(401);
  });

  it('ohne Einheiten nur BOM + Kopfzeile', async () => {
    const res = await getExport();
    expect(res.statusCode).toBe(200);
    const lines = res.body.slice(1).split('\n');
    expect(lines).toEqual(['Datum;Übung;Muskelgruppe;Satz;Gewicht (kg);Wiederholungen;Notiz']);
  });

  it('setzt Notizen mit Semikolon in Anführungszeichen', async () => {
    const id = await createExercise('Hip Thrust', 'Po');
    await createSession(id, '2026-12-01', [{ weightKg: 40, reps: 10 }], 'Schwer; heute');
    const res = await getExport();
    const lines = res.body.slice(1).split('\n');
    expect(lines[1]).toBe('2026-12-01;Hip Thrust;Po;1;40;10;"Schwer; heute"');
  });

  it('verdoppelt Anführungszeichen in Notizen', async () => {
    const id = await createExercise('Kniebeuge', 'Beine');
    await createSession(id, '2026-12-01', [{ weightKg: 40, reps: 10 }], 'Sagte "super"');
    const res = await getExport();
    const lines = res.body.slice(1).split('\n');
    expect(lines[1]).toBe('2026-12-01;Kniebeuge;Beine;1;40;10;"Sagte ""super"""');
  });

  it('enthält keine gelöschten Übungen oder Einheiten', async () => {
    const id = await createExercise('Bankdrücken', 'Brust');
    await createSession(id, '2026-12-01', [{ weightKg: 40, reps: 10 }]);
    await t.app.inject({ method: 'PATCH', url: `/api/exercises/${id}`, headers: authHeaders(), payload: { deleted: true } });
    const res = await getExport();
    const lines = res.body.slice(1).split('\n');
    expect(lines).toHaveLength(1); // nur Kopfzeile
  });
});