import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { createMirror } from './mirror.js';
import type { Exercise, SessionWithSets, Snapshot } from '../../shared/types.js';

let n = 0;
const nextDb = (): string => `satzbuch-mirror-test-${++n}`;

const ex1: Exercise = {
  id: 'e1',
  name: 'Hip Thrust',
  muscleGroup: 'Po',
  incrementKg: 2.5,
  note: null,
  deleted: false,
  createdAt: '2026-01-01T00:00:00.000Z',
};
const ex2: Exercise = {
  id: 'e2',
  name: 'Kniebeuge',
  muscleGroup: 'Beine',
  incrementKg: 2.5,
  note: null,
  deleted: false,
  createdAt: '2026-01-01T00:00:00.000Z',
};
const s1: SessionWithSets = {
  id: 's1',
  exerciseId: 'e1',
  sessionDate: '2026-12-01',
  note: null,
  deleted: false,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  sets: [{ id: 'set1', position: 1, weightKg: 50, reps: 10 }],
};
const s2: SessionWithSets = {
  id: 's2',
  exerciseId: 'e2',
  sessionDate: '2026-12-05',
  note: null,
  deleted: false,
  createdAt: '2026-12-05T10:00:00.000Z',
  updatedAt: '2026-12-05T10:00:00.000Z',
  sets: [{ id: 'set2', position: 1, weightKg: 80, reps: 5 }],
};

function snap(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    serverTime: '2026-12-11T10:00:00.000Z',
    exercises: [ex1, ex2],
    sessions: [s1, s2],
    deletedExerciseIds: [],
    deletedSessionIds: [],
    ...overrides,
  };
}

describe('mirror', () => {
  it('replaceAll legt aktive Übungen und Einheiten ab', async () => {
    const mirror = createMirror(nextDb());
    await mirror.replaceAll(snap());
    const exercises = await mirror.getAllExercises();
    expect(exercises).toHaveLength(2);
    expect(exercises.map((e) => e.id).sort()).toEqual(['e1', 'e2']);
    expect(await mirror.getSessions()).toHaveLength(2);
  });

  it('getSessions sortiert nach Datum absteigend (wie der Server)', async () => {
    const mirror = createMirror(nextDb());
    await mirror.replaceAll(snap());
    const sessions = await mirror.getSessions();
    expect(sessions.map((s) => s.sessionDate)).toEqual(['2026-12-05', '2026-12-01']);
  });

  it('replaceAll entfernt in deletedIds gelistete Zeilen', async () => {
    const mirror = createMirror(nextDb());
    await mirror.replaceAll(snap());
    await mirror.replaceAll(
      snap({ exercises: [ex2], sessions: [s1], deletedExerciseIds: ['e1'], deletedSessionIds: ['s2'] }),
    );
    expect(await mirror.getAllExercises()).toHaveLength(1);
    expect((await mirror.getAllExercises())[0].id).toBe('e2');
    const sessions = await mirror.getSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].id).toBe('s1');
  });

  it('replaceAll entfernt Zeilen, die der Server nicht mehr kennt', async () => {
    const mirror = createMirror(nextDb());
    await mirror.replaceAll(snap());
    await mirror.replaceAll(snap({ exercises: [ex2], sessions: [s1], deletedExerciseIds: [], deletedSessionIds: [] }));
    expect((await mirror.getAllExercises()).map((e) => e.id)).toEqual(['e2']);
    expect((await mirror.getSessions()).map((x) => x.id)).toEqual(['s1']);
  });

  it('clearAll leert alle lokalen Daten', async () => {
    const mirror = createMirror(nextDb());
    await mirror.replaceAll(snap());
    await mirror.setMeta('personId', 'p-1');
    await mirror.clearAll();
    expect(await mirror.getAllExercises()).toHaveLength(0);
    expect(await mirror.getSessions()).toHaveLength(0);
    expect(await mirror.getMeta('personId')).toBeUndefined();
  });

  it('putExercise ist ein Upsert', async () => {
    const mirror = createMirror(nextDb());
    await mirror.putExercise(ex1);
    await mirror.putExercise({ ...ex1, name: 'Hip Thrust (eng)' });
    const all = await mirror.getAllExercises();
    expect(all).toHaveLength(1);
    expect(all[0].name).toBe('Hip Thrust (eng)');
  });

  it('putSession ist ein Upsert', async () => {
    const mirror = createMirror(nextDb());
    await mirror.putSession(s1);
    await mirror.putSession({ ...s1, note: 'Schwer' });
    const all = await mirror.getSessions();
    expect(all).toHaveLength(1);
    expect(all[0].note).toBe('Schwer');
  });

  it('gelöschte Zeilen tauchen in den Readern nicht auf', async () => {
    const mirror = createMirror(nextDb());
    await mirror.putExercise({ ...ex1, deleted: true });
    await mirror.putSession({ ...s1, deleted: true });
    expect(await mirror.getAllExercises()).toHaveLength(0);
    expect(await mirror.getSessions()).toHaveLength(0);
  });

  it('getMeta/setMeta', async () => {
    const mirror = createMirror(nextDb());
    expect(await mirror.getMeta('x')).toBeUndefined();
    await mirror.setMeta('x', { a: 1 });
    expect(await mirror.getMeta('x')).toEqual({ a: 1 });
    await mirror.setMeta('x', 2);
    expect(await mirror.getMeta('x')).toBe(2);
  });
});