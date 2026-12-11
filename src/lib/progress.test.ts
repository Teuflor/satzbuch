import { describe, it, expect } from 'vitest';
import { computeProgress, sessionTag } from './progress.js';
import type { SessionWithSets, TrainingSet } from '../../shared/types.js';

function sets(values: [number, number][]): TrainingSet[] {
  return values.map(([weightKg, reps], i) => ({ id: `set-${i + 1}`, position: i + 1, weightKg, reps }));
}

function session(id: string, sessionDate: string, values: [number, number][]): SessionWithSets {
  return {
    id,
    exerciseId: 'e-hip',
    sessionDate,
    note: null,
    deleted: false,
    createdAt: `${sessionDate}T10:00:00.000Z`,
    updatedAt: `${sessionDate}T10:00:00.000Z`,
    sets: sets(values),
  };
}

// Mockup-Hip-Thrust-Daten: 4.12. (bis 60), 1.12. (bis 57,5), Sep-Start (40 kg)
const hipSessions = [
  session('s-412', '2026-12-04', [
    [50, 12],
    [55, 10],
    [60, 8],
  ]),
  session('s-112', '2026-12-01', [
    [50, 12],
    [55, 10],
    [57.5, 8],
  ]),
  session('s-sep', '2026-09-15', [[40, 10]]),
];

describe('computeProgress', () => {
  it('leitet Kennzahlen aus den Mockup-Daten ab', () => {
    const stats = computeProgress(hipSessions);
    expect(stats.lastMaxKg).toBe(60);
    expect(stats.lastMaxReps).toBe(8);
    expect(stats.bestKg).toBe(60);
    expect(stats.bestDate).toBe('2026-12-04');
    expect(stats.sinceStartKg).toBe(20); // 60 − 40
    expect(stats.startDate).toBe('2026-09-15');
    expect(stats.sessionCount).toBe(3);
  });

  it('ohne Einheiten: alles null, sessionCount 0 (Review Focus 5)', () => {
    const stats = computeProgress([]);
    expect(stats).toEqual({
      lastMaxKg: null,
      lastMaxReps: null,
      bestKg: null,
      bestDate: null,
      sinceStartKg: null,
      startDate: null,
      sessionCount: 0,
    });
  });

  it('eine einzige Einheit: sinceStart 0, Start = dieses Datum', () => {
    const stats = computeProgress([session('s', '2026-12-01', [[40, 10]])]);
    expect(stats.sinceStartKg).toBe(0);
    expect(stats.startDate).toBe('2026-12-01');
    expect(stats.sessionCount).toBe(1);
  });
});

describe('sessionTag', () => {
  const a = session('a', '2026-11-01', [[40, 10]]);
  const b = session('b', '2026-11-08', [[42.5, 10]]);
  const c = session('c', '2026-11-15', [[40, 10]]);
  const flat1 = session('f1', '2026-11-01', [[50, 10]]);
  const flat2 = session('f2', '2026-11-08', [[50, 10]]);

  it('Einheit mit Allzeitschwerster → Bestwert in Gold', () => {
    expect(sessionTag(b, a, 42.5)).toEqual({ label: 'Bestwert', color: 'var(--gold)' });
  });

  it('+2,5 in Grün', () => {
    expect(sessionTag(b, a, 50)).toEqual({ label: '+2,5', color: 'var(--up)' });
  });

  it('± 0 in Grau', () => {
    expect(sessionTag(flat2, flat1, 60)).toEqual({ label: '± 0', color: 'var(--muted)' });
  });

  it('−2,5 in Rot (Minuszeichen U+2212)', () => {
    expect(sessionTag(c, b, 50)).toEqual({ label: '\u22122,5', color: 'var(--down)' });
  });

  it('erste Einheit ohne prev → „–"', () => {
    expect(sessionTag(a, null, 50)).toEqual({ label: '–', color: 'var(--muted)' });
  });
});