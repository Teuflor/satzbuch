import { describe, it, expect } from 'vitest';
import { buildChartPoints, filterByPeriod, type Period } from './chart.js';
import type { SessionWithSets } from '../../shared/types.js';

const opts = { width: 320, height: 156, padLeft: 30, padRight: 10, padTop: 10, padBottom: 24 };

function session(id: string, sessionDate: string): SessionWithSets {
  return {
    id,
    exerciseId: 'e-hip',
    sessionDate,
    note: null,
    deleted: false,
    createdAt: `${sessionDate}T10:00:00.000Z`,
    updatedAt: `${sessionDate}T10:00:00.000Z`,
    sets: [{ id: `${id}-set`, position: 1, weightKg: 40, reps: 10 }],
  };
}

describe('buildChartPoints', () => {
  const bests = [
    { date: '2026-09-15', kg: 40 },
    { date: '2026-11-01', kg: 50 },
    { date: '2026-12-04', kg: 60 },
  ];

  it('liefert ein Koordinaten-Paar pro Punkt, x monoton, y im Plotbereich', () => {
    const points = buildChartPoints(bests, opts).split(' ');
    expect(points).toHaveLength(3);
    const coords = points.map((p) => p.split(',').map(Number));
    expect(coords[0][0]).toBeLessThan(coords[1][0]);
    expect(coords[1][0]).toBeLessThan(coords[2][0]);
    for (const [, y] of coords) {
      expect(y).toBeGreaterThanOrEqual(opts.padTop);
      expect(y).toBeLessThanOrEqual(opts.height - opts.padBottom);
    }
    // höchster Wert oben (kleinstes y), niedrigster unten
    expect(coords[2][1]).toBeLessThan(coords[0][1]);
  });

  it('erste links, letzte rechts (mit Padding)', () => {
    const coords = buildChartPoints(bests, opts).split(' ').map((p) => Number(p.split(',')[0]));
    expect(coords[0]).toBe(opts.padLeft);
    expect(coords[2]).toBe(opts.width - opts.padRight);
  });

  it('flache Entwicklung → y = Mitte', () => {
    const flat = [
      { date: '2026-11-01', kg: 50 },
      { date: '2026-12-01', kg: 50 },
    ];
    const midY = (opts.height - opts.padBottom + opts.padTop) / 2;
    const points = buildChartPoints(flat, opts).split(' ');
    expect(points.every((p) => p.split(',')[1] === String(midY))).toBe(true);
  });

  it('einzelner Punkt → x = Mitte', () => {
    const midX = opts.padLeft + (opts.width - opts.padLeft - opts.padRight) / 2;
    expect(buildChartPoints([{ date: '2026-12-01', kg: 50 }], opts)).toBe(`${midX},71`);
  });

  it('leere Liste → leerer String', () => {
    expect(buildChartPoints([], opts)).toBe('');
  });
});

describe('filterByPeriod', () => {
  const sessions = [
    session('s1', '2026-09-15'),
    session('s2', '2026-11-20'),
    session('s3', '2026-12-01'),
    session('s4', '2026-12-04'),
  ];
  const now = new Date(2026, 11, 11, 12, 0);

  it('1M enthält nur Nov/Dez-Einheiten', () => {
    const result = filterByPeriod(sessions, '1M', now);
    expect(result.map((s) => s.id)).toEqual(['s2', 's3', 's4']);
  });

  it('3M inkludiert den Sep-Start (Cutoff 11.09.)', () => {
    const result = filterByPeriod(sessions, '3M', now);
    expect(result.map((s) => s.id)).toEqual(['s1', 's2', 's3', 's4']);
  });

  it('1J und Alle liefern alles', () => {
    expect(filterByPeriod(sessions, '1J', now)).toHaveLength(4);
    expect(filterByPeriod(sessions, 'Alle', now)).toHaveLength(4);
  });

  it('leere Periode → leer (der Filter ist ehrlich)', () => {
    const alteOnly = [session('alt', '2020-01-01')];
    expect(filterByPeriod(alteOnly, '1M', now)).toHaveLength(0);
  });
});