import type { SessionWithSets } from '../../shared/types.js';
import { formatKg } from '../format.js';

export interface SetDraft {
  weightKg: number;
  reps: number;
}

export const MAX_SETS = 30;
export const FALLBACK_WEIGHT_KG = 20;
export const FALLBACK_REPS = 10;

/** „Letztes Mal" 1:1 übernehmen; ohne letzte Einheit der Mockup-Fallback. */
export function prefillSets(last: SessionWithSets | null): SetDraft[] {
  if (!last || last.sets.length === 0) {
    return [{ weightKg: FALLBACK_WEIGHT_KG, reps: FALLBACK_REPS }];
  }
  return last.sets.map((s) => ({ weightKg: s.weightKg, reps: s.reps }));
}

/** Clamp auf 0…9999. Das Increment dient nur der Signatur-Konsistenz – gerastet wird nicht. */
export function clampWeight(w: number, _incrementKg: number): number {
  return Math.min(9999, Math.max(0, w));
}

export function clampReps(r: number): number {
  return Math.min(999, Math.max(1, Math.round(r)));
}

/** Letzten Satz kopieren; Cap 30 → Liste unverändert. */
export function addSet(sets: SetDraft[], _incrementKg: number): SetDraft[] {
  if (sets.length >= MAX_SETS) return sets;
  const last = sets[sets.length - 1];
  return [...sets, { weightKg: last.weightKg, reps: last.reps }];
}

/** Letzten Satz entfernen; Minimum 1 → Liste unverändert. */
export function removeSet(sets: SetDraft[]): SetDraft[] {
  if (sets.length <= 1) return sets;
  return sets.slice(0, -1);
}

export function maxWeight(sets: SetDraft[]): number {
  return sets.reduce((m, s) => Math.max(m, s.weightKg), 0);
}

/** Erst wenn der Entwurf den bisherigen Allzeitschwerster STRICT übertrifft. */
export function isRecord(sets: SetDraft[], bestKg: number | null): boolean {
  return bestKg !== null && maxWeight(sets) > bestKg;
}

export function recordMessage(sets: SetDraft[], bestKg: number | null): string {
  return `Neuer Bestwert: ${formatKg(maxWeight(sets))} kg. Bisher ${formatKg(bestKg ?? 0)} kg.`;
}