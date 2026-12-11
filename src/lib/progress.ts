import type { SessionWithSets, TrainingSet } from '../../shared/types.js';
import { formatKg } from '../format.js';

export interface ProgressStats {
  lastMaxKg: number | null;
  lastMaxReps: number | null;
  bestKg: number | null;
  bestDate: string | null;
  sinceStartKg: number | null;
  startDate: string | null;
  sessionCount: number;
}

/** Schwerster Satz einer Einheit (bei Gleichstand zählt die erste Position). */
function heaviestSet(s: SessionWithSets): TrainingSet | null {
  let best: TrainingSet | null = null;
  for (const set of s.sets) {
    if (!best || set.weightKg > best.weightKg) best = set;
  }
  return best;
}

function heaviestKg(s: SessionWithSets): number {
  return heaviestSet(s)?.weightKg ?? 0;
}

/** Sortiert wie der Server: neueste zuerst. */
function sortByDateDesc(sessions: SessionWithSets[]): SessionWithSets[] {
  return [...sessions].sort((a, b) => b.sessionDate.localeCompare(a.sessionDate) || b.createdAt.localeCompare(a.createdAt));
}

/** Kennzahlen für den Verlauf-Screen (Mockup: „Zuletzt max.", „Bestwert", „Seit Start"). */
export function computeProgress(sessions: SessionWithSets[]): ProgressStats {
  const sorted = sortByDateDesc(sessions);
  if (sorted.length === 0) {
    return {
      lastMaxKg: null,
      lastMaxReps: null,
      bestKg: null,
      bestDate: null,
      sinceStartKg: null,
      startDate: null,
      sessionCount: 0,
    };
  }

  const lastBest = heaviestSet(sorted[0]);
  const oldestBest = heaviestSet(sorted[sorted.length - 1]);

  let bestKg: number | null = null;
  let bestDate: string | null = null;
  for (const s of sorted) {
    const h = heaviestSet(s);
    if (h && (bestKg === null || h.weightKg > bestKg)) {
      bestKg = h.weightKg;
      bestDate = s.sessionDate;
    }
  }

  return {
    lastMaxKg: lastBest?.weightKg ?? null,
    lastMaxReps: lastBest?.reps ?? null,
    bestKg,
    bestDate,
    sinceStartKg: bestKg !== null && oldestBest ? bestKg - oldestBest.weightKg : null,
    startDate: sorted[sorted.length - 1].sessionDate,
    sessionCount: sorted.length,
  };
}

/**
 * Tag rechts in der Einheiten-Liste: „Bestwert" (Gold),sonst Delta zur
 * vorhergehenden Einheit (grün/rot/grau) oder „–" ohne Vorgänger.
 */
export function sessionTag(
  s: SessionWithSets,
  prev: SessionWithSets | null,
  bestKg: number | null,
): { label: string; color: string } {
  const sBest = heaviestKg(s);
  if (bestKg !== null && sBest === bestKg) {
    return { label: 'Bestwert', color: 'var(--gold)' };
  }
  if (!prev) {
    return { label: '–', color: 'var(--muted)' };
  }
  const delta = sBest - heaviestKg(prev);
  if (delta > 0) return { label: `+${formatKg(delta)}`, color: 'var(--up)' };
  if (delta < 0) return { label: `\u2212${formatKg(Math.abs(delta))}`, color: 'var(--down)' };
  return { label: '± 0', color: 'var(--muted)' };
}