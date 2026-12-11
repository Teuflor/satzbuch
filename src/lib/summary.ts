import type { Exercise, SessionWithSets, TrainingSet, MuscleGroup } from '../../shared/types.js';

export interface ExerciseSummary {
  exercise: Exercise;
  lastSession: SessionWithSets | null;
  lastBestKg: number | null;
  lastReps: number | null;
  trendKg: number | null;
  /** SVG-Punkte (format „x,y x,y") für viewBox „0 0 52 24"; leer ohne Einheit. */
  sparkPoints: string;
  /** Sätze der letzten Einheit; null ohne Einheit. */
  setCount: number | null;
  daysAgo: number | null;
}

const SPARK_W = 52;
const SPARK_H = 24;
const SPARK_PAD = 3;
const SPARK_MAX_SESSIONS = 6;

function daysBetween(iso: string, now: Date): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return 0;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((today.getTime() - d.getTime()) / 86400000);
}

/** Schwerster Satz; bei Gleichstand zählt die erste Position (Streng > erhält den ersten). */
function heaviestSet(s: SessionWithSets): TrainingSet | null {
  let best: TrainingSet | null = null;
  for (const set of s.sets) {
    if (!best || set.weightKg > best.weightKg) best = set;
  }
  return best;
}

/**
 * Sparkline-Punkte für chronologische Werte (älteste zuerst):
 * x über die Breite mit 3px-Padding, y skaliert min..max auf 21..3;
 * bei ≤ 1 Wert oder flacher Entwicklung y = 12 (Mitte).
 */
function sparkline(values: number[]): string {
  const n = values.length;
  if (n === 0) return '';
  const round1 = (v: number): number => Math.round(v * 10) / 10;
  const x = (i: number): number => (n === 1 ? SPARK_W / 2 : SPARK_PAD + (i * (SPARK_W - 2 * SPARK_PAD)) / (n - 1));
  if (n === 1) return `${round1(x(0))},12`;
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) {
    return values.map((_, i) => `${round1(x(i))},12`).join(' ');
  }
  const y = (v: number): number => SPARK_H - SPARK_PAD - ((v - min) / (max - min)) * (SPARK_H - 2 * SPARK_PAD);
  return values.map((v, i) => `${round1(x(i))},${round1(y(v))}`).join(' ');
}

/**
 * Leitet pro Übung die Anzeigewerte ab: letzte Einheit, Bestwert/Wiederholungen,
 * Trend (letztes Best − davorgehendes Best, erst ab 2 Einheiten), Sparkline
 * (schwerster Satz pro der letzten ≤ 6 Einheiten) und daysAgo.
 * Sortierung: mit letzter Einheit zuerst (daysAgo aufsteigend), Übungslose ans Ende, dann Name.
 */
export function summarizeExercises(exercises: Exercise[], sessions: SessionWithSets[], now: Date): ExerciseSummary[] {
  const byExercise = new Map<string, SessionWithSets[]>();
  for (const s of sessions) {
    const list = byExercise.get(s.exerciseId) ?? [];
    list.push(s);
    byExercise.set(s.exerciseId, list);
  }
  // wie der Server: session_date DESC, created_at DESC
  for (const list of byExercise.values()) {
    list.sort((a, b) => b.sessionDate.localeCompare(a.sessionDate) || b.createdAt.localeCompare(a.createdAt));
  }

  const summaries: ExerciseSummary[] = exercises.map((exercise) => {
    const list = byExercise.get(exercise.id) ?? [];
    const lastSession = list[0] ?? null;
    if (!lastSession) {
      return {
        exercise,
        lastSession: null,
        lastBestKg: null,
        lastReps: null,
        trendKg: null,
        sparkPoints: '',
        setCount: null,
        daysAgo: null,
      };
    }
    const best = heaviestSet(lastSession);
    const bests = list.map((s) => heaviestSet(s)?.weightKg ?? 0);
    const trendKg = list.length >= 2 ? bests[0] - bests[1] : null;
    const lastSixChronologisch = list.slice(0, SPARK_MAX_SESSIONS).reverse();
    return {
      exercise,
      lastSession,
      lastBestKg: best?.weightKg ?? null,
      lastReps: best?.reps ?? null,
      trendKg,
      sparkPoints: sparkline(lastSixChronologisch.map((s) => heaviestSet(s)?.weightKg ?? 0)),
      setCount: lastSession.sets.length,
      daysAgo: Math.max(0, daysBetween(lastSession.sessionDate, now)),
    };
  });

  summaries.sort((a, b) => {
    const aHas = a.daysAgo === null ? 1 : 0;
    const bHas = b.daysAgo === null ? 1 : 0;
    if (aHas !== bHas) return aHas - bHas;
    if (aHas === 0 && a.daysAgo !== b.daysAgo) return (a.daysAgo as number) - (b.daysAgo as number);
    return a.exercise.name.localeCompare(b.exercise.name, 'de');
  });
  return summaries;
}

/** Suche (case-insensitive Substring auf Name) + Muskelgruppe filtern. */
export function filterSummaries(summaries: ExerciseSummary[], query: string, group: MuscleGroup | 'Alle'): ExerciseSummary[] {
  const q = query.trim().toLowerCase();
  return summaries.filter((s) => {
    if (q && !s.exercise.name.toLowerCase().includes(q)) return false;
    if (group !== 'Alle' && s.exercise.muscleGroup !== group) return false;
    return true;
  });
}

/** Karten-Meta-Text: „3 Sätze · vor 7 Tagen" bzw. „Noch keine Einheit". */
export function metaText(s: ExerciseSummary): string {
  if (s.lastSession === null || s.setCount === null || s.daysAgo === null) {
    return 'Noch keine Einheit';
  }
  const rel = s.daysAgo === 0 ? 'heute' : s.daysAgo === 1 ? 'gestern' : `vor ${s.daysAgo} Tagen`;
  const saetze = s.setCount === 1 ? '1 Satz' : `${s.setCount} Sätze`;
  return `${saetze} · ${rel}`;
}