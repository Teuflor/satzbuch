import { describe, it, expect } from 'vitest';
import { buildEinheitSavePayload, buildEinheitDeletePayload } from './einheit-editor.js';
import type { SessionWithSets } from '../../shared/types.js';

const SESSION_ID = '40e196ba-881b-495b-bb87-fd46c3f9a79a';
const EXERCISE_ID = '0b7d3c55-5b0e-4a51-9a4e-0c1a7d2f3e10';

const session: SessionWithSets = {
  id: SESSION_ID,
  exerciseId: EXERCISE_ID,
  sessionDate: '2026-12-04',
  note: 'Alt Notiz',
  deleted: false,
  createdAt: '2026-12-04T10:00:00.000Z',
  updatedAt: '2026-12-04T10:00:00.000Z',
  sets: [{ id: 'set-1', position: 1, weightKg: 60, reps: 8 }],
};

describe('buildEinheitSavePayload', () => {
  it('baut eine session.upsert-Operation mit Session-id, Übung, Datum, Notiz und Sätzen', () => {
    const op = buildEinheitSavePayload(session, {
      sessionDate: '2026-12-20',
      note: 'Neue Notiz',
      sets: [
        { weightKg: 55, reps: 10 },
        { weightKg: 60, reps: 8 },
      ],
    });
    expect(op.type).toBe('session.upsert');
    expect(op.opId).toBeTruthy();
    expect(op.payload.id).toBe(SESSION_ID);
    expect(op.payload.exerciseId).toBe(EXERCISE_ID);
    expect(op.payload.sessionDate).toBe('2026-12-20');
    expect(op.payload.note).toBe('Neue Notiz');
    expect(op.payload.sets).toEqual([
      { weightKg: 55, reps: 10 },
      { weightKg: 60, reps: 8 },
    ]);
  });

  it('lehnt ein ungültiges Datum ab (Schema wirft)', () => {
    expect(() =>
      buildEinheitSavePayload(session, { sessionDate: '13.12.2026', note: null, sets: [{ weightKg: 60, reps: 8 }] }),
    ).toThrow();
  });

  it('lehnt eine Einheit ohne Sätze ab (Schema wirft)', () => {
    expect(() => buildEinheitSavePayload(session, { sessionDate: '2026-12-20', note: null, sets: [] })).toThrow();
  });

  it('leere Notiz → note:null', () => {
    const op = buildEinheitSavePayload(session, { sessionDate: '2026-12-20', note: null, sets: [{ weightKg: 60, reps: 8 }] });
    expect(op.payload.note).toBeNull();
  });
});

describe('buildEinheitDeletePayload', () => {
  it('baut eine session.delete-Operation mit der Session-id', () => {
    const op = buildEinheitDeletePayload(session);
    expect(op.type).toBe('session.delete');
    expect(op.opId).toBeTruthy();
    expect(op.payload).toEqual({ id: SESSION_ID });
  });
});
