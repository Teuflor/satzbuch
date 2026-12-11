import { describe, it, expect } from 'vitest';
import { summarizeExercises, filterSummaries, metaText, type ExerciseSummary } from './summary.js';
import type { Exercise, SessionWithSets, TrainingSet } from '../../shared/types.js';

function ex(id: string, name: string, muscleGroup: Exercise['muscleGroup']): Exercise {
  return { id, name, muscleGroup, incrementKg: 2.5, note: null, deleted: false, createdAt: '2026-11-01T00:00:00.000Z' };
}

function sets(values: [number, number][]): TrainingSet[] {
  return values.map(([weightKg, reps], i) => ({ id: `set-${i + 1}`, position: i + 1, weightKg, reps }));
}

function session(id: string, exerciseId: string, sessionDate: string, values: [number, number][], note: string | null = null): SessionWithSets {
  const s = sets(values);
  return {
    id,
    exerciseId,
    sessionDate,
    note,
    deleted: false,
    createdAt: `${sessionDate}T10:00:00.000Z`,
    updatedAt: `${sessionDate}T10:00:00.000Z`,
    sets: s,
  };
}

const hip = ex('e-hip', 'Hip Thrust', 'Po');
const knie = ex('e-knie', 'Kniebeuge', 'Beine');
const latzug = ex('e-latzug', 'Latzug', 'Rücken');

// Mockup-Zahlen: Hip Thrust 4.12. (50×12/55×10/60×8), 1.12. (50×12/55×10/57.5×8), 27.11. (45×12/50×10/55×8)
const hipSessions = [
  session('s-hip-3', 'e-hip', '2026-12-04', [
    [50, 12],
    [55, 10],
    [60, 8],
  ]),
  session('s-hip-2', 'e-hip', '2026-12-01', [
    [50, 12],
    [55, 10],
    [57.5, 8],
  ]),
  session('s-hip-1', 'e-hip', '2026-11-27', [
    [45, 12],
    [50, 10],
    [55, 8],
  ]),
];

const now = new Date(2026, 11, 11, 12, 0);

describe('summarizeExercises', () => {
  it('leitet Bestwert, Wiederholungen, Trend und Meta aus den Mockup-Zahlen ab', () => {
    const [s] = summarizeExercises([hip], hipSessions, now);
    expect(s.lastSession?.id).toBe('s-hip-3');
    expect(s.lastBestKg).toBe(60);
    expect(s.lastReps).toBe(8);
    expect(s.trendKg).toBe(2.5); // 60 − 57.5
    expect(s.setCount).toBe(3);
    expect(s.daysAgo).toBe(7); // 4.12. → 11.12.
    expect(metaText(s)).toBe('3 Sätze · vor 7 Tagen');
  });

  it('Sparkline: ein Punkt pro der letzten ≤ 6 Einheiten, chronologisch, y-Skalierung 21..3', () => {
    const [s] = summarizeExercises([hip], hipSessions, now);
    // chronologisch: 55 (27.11.), 57.5 (1.12.), 60 (4.12.) → y: 21, 12, 3; x: 3, 26, 49
    expect(s.sparkPoints).toBe('3,21 26,12 49,3');
  });

  it('Sparkline nimmt nur die letzten 6 Einheiten', () => {
    const fix = [
      session('a', 'e-hip', '2026-11-01', [[40, 10]]),
      session('b', 'e-hip', '2026-11-02', [[41, 10]]),
      session('c', 'e-hip', '2026-11-03', [[42, 10]]),
      session('d', 'e-hip', '2026-11-04', [[43, 10]]),
      session('e', 'e-hip', '2026-11-05', [[44, 10]]),
      session('f', 'e-hip', '2026-11-06', [[45, 10]]),
      session('g', 'e-hip', '2026-11-07', [[46, 10]]),
      session('h', 'e-hip', '2026-11-08', [[47, 10]]),
    ];
    const [s] = summarizeExercises([hip], fix, now);
    expect(s.sparkPoints.split(' ')).toHaveLength(6);
  });

  it('flache Entwicklung → y=12 (Mitte)', () => {
    const flach = [
      session('s-f-1', 'e-knie', '2026-12-02', [[35, 10]]),
      session('s-f-2', 'e-knie', '2026-11-28', [[35, 10]]),
    ];
    const [s] = summarizeExercises([knie], flach, now);
    expect(s.trendKg).toBe(0);
    expect(s.sparkPoints).toBe('3,12 49,12');
  });

  it('eine einzige Einheit → ein mittlerer Punkt', () => {
    const [s] = summarizeExercises([knie], [session('s-einzeln', 'e-knie', '2026-12-01', [[40, 10]])], now);
    expect(s.sparkPoints).toBe('26,12');
    expect(s.trendKg).toBeNull(); // erst ab 2 Einheiten
  });

  it('Gleichstand beim schwersten Satz → erste Position zählt', () => {
    const [s] = summarizeExercises(
      [knie],
      [session('s-tie', 'e-knie', '2026-12-01', [[50, 10], [50, 8]])],
      now,
    );
    expect(s.lastBestKg).toBe(50);
    expect(s.lastReps).toBe(10);
  });

  it('Übung ohne Einheit: alles null, Meta „Noch keine Einheit"', () => {
    const [s] = summarizeExercises([latzug], [], now);
    expect(s.lastSession).toBeNull();
    expect(s.lastBestKg).toBeNull();
    expect(s.lastReps).toBeNull();
    expect(s.trendKg).toBeNull();
    expect(s.setCount).toBeNull();
    expect(s.daysAgo).toBeNull();
    expect(metaText(s)).toBe('Noch keine Einheit');
  });

  it('heute ↔ „heute“, gestern ↔ „gestern“, Singular bei 1 Satz', () => {
    const [heute] = summarizeExercises([hip], [session('s-h', 'e-hip', '2026-12-11', [[50, 10]])], now);
    const [gestern] = summarizeExercises([hip], [session('s-g', 'e-hip', '2026-12-10', [[50, 10]])], now);
    expect(heute.daysAgo).toBe(0);
    expect(metaText(heute)).toBe('1 Satz · heute');
    expect(gestern.daysAgo).toBe(1);
    expect(metaText(gestern)).toBe('1 Satz · gestern');
  });

  it('sortiert: letzte Einheit zuerst (daysAgo aufsteigend), Übungslose ans Ende, dann Name', () => {
    const einheiten = [
      session('s-hip', 'e-hip', '2026-12-11', [[50, 10]]), // heute
      session('s-knie', 'e-knie', '2026-11-29', [[40, 10]]), // vor 12 Tagen
    ];
    const result = summarizeExercises([latzug, knie, hip], einheiten, now);
    expect(result.map((s) => s.exercise.id)).toEqual(['e-hip', 'e-knie', 'e-latzug']);
  });

  it('bei gleichem daysAgo: alphabetisch nach Name', () => {
    const einheiten = [
      session('s-z', 'e-zita', '2026-12-01', [[10, 10]]),
      session('s-a', 'e-alpha', '2026-12-01', [[10, 10]]),
    ];
    const zita = ex('e-zita', 'Zita-Übung', 'Arme');
    const alpha = ex('e-alpha', 'Alpha-Übung', 'Arme');
    const result = summarizeExercises([zita, alpha], einheiten, now);
    expect(result.map((s) => s.exercise.id)).toEqual(['e-alpha', 'e-zita']);
  });
});

describe('filterSummaries', () => {
  const summaries: ExerciseSummary[] = summarizeExercises([hip, knie], hipSessions, now);

  it('query findet per case-insensitive Substring', () => {
    const result = filterSummaries(summaries, 'thrust', 'Alle');
    expect(result.map((s) => s.exercise.id)).toEqual(['e-hip']);
  });

  it('leere query → alles', () => {
    expect(filterSummaries(summaries, '', 'Alle')).toHaveLength(2);
  });

  it('gruppe filtert exakt', () => {
    expect(filterSummaries(summaries, '', 'Po').map((s) => s.exercise.id)).toEqual(['e-hip']);
    expect(filterSummaries(summaries, '', 'Beine').map((s) => s.exercise.id)).toEqual(['e-knie']);
  });

  it('query und gruppe kombinieren sich', () => {
    expect(filterSummaries(summaries, 'knie', 'Po')).toHaveLength(0);
    expect(filterSummaries(summaries, 'knie', 'Beine')).toHaveLength(1);
  });
});