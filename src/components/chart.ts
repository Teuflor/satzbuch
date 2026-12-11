import type { SessionWithSets } from '../../shared/types.js';

export type Period = '1M' | '3M' | '1J' | 'Alle';

export interface ChartOpts {
  width: number;
  height: number;
  padLeft: number;
  padRight: number;
  padTop: number;
  padBottom: number;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/** Lokales Date → „YYYY-MM-DD". */
function toIsoDate(d: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Polyline-Punkte (Mockup-Format „30,130 55,116 …", 1 Nachkommastelle):
 * x gleichmäßig über die Breite (erste links, letzte rechts; 1 Punkt → Mitte),
 * y skaliert min..max auf (height−padBottom)..padTop; flat → Mitte.
 */
export function buildChartPoints(bests: { date: string; kg: number }[], opts: ChartOpts): string {
  const n = bests.length;
  if (n === 0) return '';
  const plotW = opts.width - opts.padLeft - opts.padRight;
  const baseY = opts.height - opts.padBottom;
  const midY = round1((baseY + opts.padTop) / 2);
  const x = (i: number): number => (n === 1 ? opts.padLeft + plotW / 2 : opts.padLeft + (i * plotW) / (n - 1));
  if (n === 1) return `${round1(x(0))},${midY}`;

  const kgs = bests.map((b) => b.kg);
  const min = Math.min(...kgs);
  const max = Math.max(...kgs);
  if (min === max) {
    return bests.map((_, i) => `${round1(x(i))},${midY}`).join(' ');
  }
  const y = (kg: number): number => baseY - ((kg - min) / (max - min)) * (baseY - opts.padTop);
  return bests.map((b, i) => `${round1(x(i))},${round1(y(b.kg))}`).join(' ');
}

/**
 * Filtert Einheiten nach Zeitraum (Cutoff = now − X, inklusiv).
 * Leere Periode → leere Liste (kein Auto-Include; der Screen zeigt einen Hinweis).
 */
export function filterByPeriod(sessions: SessionWithSets[], period: Period, now: Date): SessionWithSets[] {
  if (period === 'Alle') return sessions;
  const cutoff = new Date(now);
  if (period === '1M') cutoff.setMonth(cutoff.getMonth() - 1);
  else if (period === '3M') cutoff.setMonth(cutoff.getMonth() - 3);
  else cutoff.setFullYear(cutoff.getFullYear() - 1);
  const cutoffIso = toIsoDate(cutoff);
  return sessions.filter((s) => s.sessionDate >= cutoffIso);
}