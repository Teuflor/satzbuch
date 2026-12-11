import { describe, it, expect } from 'vitest';
import {
  prefillSets,
  clampWeight,
  clampReps,
  addSet,
  removeSet,
  isRecord,
  recordMessage,
  maxWeight,
} from './eintragen.js';
import type { SessionWithSets } from '../../shared/types.js';

const lastSession: SessionWithSets = {
  id: '40e196ba-881b-495b-bb87-fd46c3f9a79a',
  exerciseId: 'e-hip',
  sessionDate: '2026-12-04',
  note: null,
  deleted: false,
  createdAt: '2026-12-04T10:00:00.000Z',
  updatedAt: '2026-12-04T10:00:00.000Z',
  sets: [
    { id: 'set-1', position: 1, weightKg: 50, reps: 12 },
    { id: 'set-2', position: 2, weightKg: 55, reps: 10 },
    { id: 'set-3', position: 3, weightKg: 60, reps: 8 },
  ],
};

describe('prefillSets', () => {
  it('übernimmt Gewicht und Wdh. der letzten Einheit 1:1', () => {
    expect(prefillSets(lastSession)).toEqual([
      { weightKg: 50, reps: 12 },
      { weightKg: 55, reps: 10 },
      { weightKg: 60, reps: 8 },
    ]);
  });

  it('ohne letzte Einheit: Mockup-Fallback 20 kg × 10', () => {
    expect(prefillSets(null)).toEqual([{ weightKg: 20, reps: 10 }]);
  });
});

describe('clampWeight', () => {
  it('clamppt auf 0…9999', () => {
    expect(clampWeight(-5, 2.5)).toBe(0);
    expect(clampWeight(10000, 2.5)).toBe(9999);
    expect(clampWeight(62.5, 2.5)).toBe(62.5);
  });
});

describe('clampReps', () => {
  it('clamppt auf 1…999', () => {
    expect(clampReps(0)).toBe(1);
    expect(clampReps(1000)).toBe(999);
    expect(clampReps(8)).toBe(8);
  });
});

describe('addSet', () => {
  it('kopiert den letzten Satz', () => {
    const result = addSet([{ weightKg: 55, reps: 10 }], 2.5);
    expect(result).toEqual([
      { weightKg: 55, reps: 10 },
      { weightKg: 55, reps: 10 },
    ]);
  });

  it('bei 30 Sätzen bleibt die Liste unverändert (Cap)', () => {
    const vol = Array.from({ length: 30 }, () => ({ weightKg: 50, reps: 10 }));
    expect(addSet(vol, 2.5)).toEqual(vol);
  });
});

describe('removeSet', () => {
  it('bei 1 Satz bleibt die Liste unverändert (Minimum)', () => {
    const einzeln = [{ weightKg: 50, reps: 10 }];
    expect(removeSet(einzeln)).toEqual(einzeln);
  });

  it('sonst verschwindet der letzte', () => {
    expect(removeSet([{ weightKg: 50, reps: 10 }, { weightKg: 55, reps: 8 }])).toEqual([{ weightKg: 50, reps: 10 }]);
  });
});

describe('isRecord / recordMessage / maxWeight', () => {
  it('höher als der bisherige Bestwert → true', () => {
    expect(isRecord([{ weightKg: 62.5, reps: 8 }], 60)).toBe(true);
  });

  it('genau so hoch wie der Bestwert → kein neuer Bestwert', () => {
    expect(isRecord([{ weightKg: 60, reps: 8 }], 60)).toBe(false);
  });

  it('ohne bisherigen Bestwert (erste Einheit) → kein Banner', () => {
    expect(isRecord([{ weightKg: 60, reps: 8 }], null)).toBe(false);
  });

  it('recordMessage formatiert mit Dezimalkomma', () => {
    expect(recordMessage([{ weightKg: 62.5, reps: 8 }], 60)).toBe('Neuer Bestwert: 62,5 kg. Bisher 60 kg.');
  });

  it('maxWeight nimmt das schwerste Weight', () => {
    expect(maxWeight([{ weightKg: 40, reps: 10 }, { weightKg: 62.5, reps: 8 }])).toBe(62.5);
  });
});