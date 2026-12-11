import type { SessionWithSets } from '../../shared/types.js';
import { formatKg, formatDateLabel, formatWeekday, formatTrend } from '../format.js';
import { computeProgress, sessionTag } from '../lib/progress.js';
import { buildChartPoints, filterByPeriod, type Period } from '../components/chart.js';
import { el, svgEl } from '../lib/dom.js';
import type { EngineStore, SyncEngine } from '../sync/engine.js';
import { renderEinheitEditor } from './einheit-editor.js';

export interface UebungDeps {
  store: EngineStore;
  sync: SyncEngine;
  exerciseId: string;
  onBack: () => void;
  onEdit: () => void;
  onEintragen: () => void;
}

const CHART_W = 320;
const CHART_H = 156;
const CHART_OPTS = { width: CHART_W, height: CHART_H, padLeft: 30, padRight: 10, padTop: 10, padBottom: 24 };
const MONTHS_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const PERIODS: Period[] = ['1M', '3M', '1J', 'Alle'];

/** Zeitraum-Toggle überlebt Re-Renders. */
let currentPeriod: Period = 'Alle';

function heaviestKg(s: SessionWithSets): number {
  let best = 0;
  for (const set of s.sets) {
    if (set.weightKg > best) best = set.weightKg;
  }
  return best;
}

function setLine(s: SessionWithSets): string {
  return s.sets.map((set) => `${formatKg(set.weightKg)}×${set.reps}`).join(' · ');
}

export function renderUebung(root: HTMLElement, deps: UebungDeps): void {
  const state = deps.store.getState();
  const exercise = state.exercises.find((e) => e.id === deps.exerciseId);

  root.textContent = '';
  const screen = el('main', 'screen uebung');

  if (!exercise) {
    const back = el('button', 'back-link', '‹ Übungen');
    back.type = 'button';
    back.addEventListener('click', deps.onBack);
    screen.append(back, el('p', 'muted', 'Übung nicht gefunden.'));
    root.append(screen);
    return;
  }

  const all = state.sessions.filter((s) => s.exerciseId === deps.exerciseId);
  const stats = computeProgress(all);
  const now = new Date();
  const inPeriod = filterByPeriod(all, currentPeriod, now);

  // ── Kopfzeile ──
  const topRow = el('div', 'uebung-top');
  const back = el('button', 'back-link', '‹ Übungen');
  back.type = 'button';
  back.addEventListener('click', deps.onBack);
  const editBtn = el('button', 'icon-btn', '✎');
  editBtn.type = 'button';
  editBtn.setAttribute('aria-label', 'Übung bearbeiten');
  editBtn.addEventListener('click', deps.onEdit);
  topRow.append(back, editBtn);
  screen.append(topRow);

  const titleRow = el('div', 'uebung-title-row');
  titleRow.append(el('h1', 'uebung-title', exercise.name), el('span', 'chip', exercise.muscleGroup));
  screen.append(titleRow);

  // ── Kennzahlen-Karten ──
  const statsRow = el('div', 'uebung-stats');

  const lastCard = el('div', 'card stat-card');
  lastCard.append(
    el('div', 'stat-label', 'Zuletzt max.'),
    el('div', 'stat-value', stats.lastMaxKg !== null ? `${formatKg(stats.lastMaxKg)} kg` : '–'),
    el('div', 'muted stat-sub', stats.lastMaxReps !== null ? `× ${stats.lastMaxReps} Wdh.` : 'Noch keine Einheit'),
  );

  const bestCard = el('div', 'card stat-card stat-card-dark');
  bestCard.append(
    el('div', 'stat-trophy', '🏆'),
    el('div', 'stat-label', 'Bestwert'),
    el('div', 'stat-value', stats.bestKg !== null ? `${formatKg(stats.bestKg)} kg` : '–'),
    el('div', 'stat-sub stat-sub-dark', stats.bestDate !== null ? formatDateLabel(stats.bestDate) : ''),
  );

  const startCard = el('div', 'card stat-card');
  const trendClass = stats.sinceStartKg === null || stats.sinceStartKg === 0 ? 'flat' : stats.sinceStartKg > 0 ? 'up' : 'down';
  startCard.append(
    el('div', 'stat-label', 'Seit Start'),
    el('div', `stat-value trend ${trendClass}`, formatTrend(stats.sinceStartKg)),
    el('div', 'muted stat-sub', stats.startDate !== null ? `seit ${formatDateLabel(stats.startDate)}` : ''),
  );

  statsRow.append(lastCard, bestCard, startCard);
  screen.append(statsRow);

  // ── Chart-Karte mit Zeitraum-Toggle ──
  const chartCard = el('div', 'card chart-card');
  const chartHead = el('div', 'chart-head');
  chartHead.append(el('h2', 'chart-title', 'Verlauf'));
  const toggle = el('div', 'period-toggle');
  for (const period of PERIODS) {
    const btn = el('button', period === currentPeriod ? 'period-btn period-btn-active' : 'period-btn', period.replace('1J', '1 J').replace('1M', '1 M').replace('3M', '3 M'));
    btn.type = 'button';
    btn.addEventListener('click', () => {
      currentPeriod = period;
      renderUebung(root, deps);
    });
    toggle.append(btn);
  }
  chartHead.append(toggle);
  chartCard.append(chartHead);

  if (inPeriod.length === 0) {
    chartCard.append(el('p', 'muted chart-empty', 'Noch keine Daten in diesem Zeitraum'));
  } else {
    // chronologisch (älteste zuerst) für die Punkte
    const chronological = [...inPeriod].reverse();
    const bests = chronological.map((s) => ({ date: s.sessionDate, kg: heaviestKg(s) }));
    const points = buildChartPoints(bests, CHART_OPTS);

    const svg = svgEl('svg', {
      viewBox: `0 0 ${CHART_W} ${CHART_H}`,
      width: '100%',
      height: String(CHART_H),
      class: 'chart',
      'aria-hidden': 'true',
      preserveAspectRatio: 'none',
    });

    // Gitterlinien (4 horizontale)
    for (let i = 0; i <= 3; i++) {
      const y = CHART_OPTS.padTop + (i * (CHART_H - CHART_OPTS.padTop - CHART_OPTS.padBottom)) / 3;
      svg.append(
        svgEl('line', {
          x1: String(CHART_OPTS.padLeft),
          x2: String(CHART_W - CHART_OPTS.padRight),
          y1: String(y),
          y2: String(y),
          stroke: 'var(--border)',
          'stroke-width': '1',
        }),
      );
    }

    const coords = points.split(' ').map((p) => p.split(',').map(Number));
    if (coords.length > 0) {
      // Area-Fill bis zur Basislinie
      const baseY = CHART_H - CHART_OPTS.padBottom;
      const areaPoints = `${coords[0][0]},${baseY} ${points} ${coords[coords.length - 1][0]},${baseY}`;
      svg.append(svgEl('polygon', { points: areaPoints, fill: 'var(--accent-soft)', stroke: 'none' }));
      svg.append(
        svgEl('polyline', {
          points,
          fill: 'none',
          stroke: 'var(--accent)',
          'stroke-width': '2',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      // Punkt auf der letzten Einheit – bei nur einer Einheit ist das die
      // einzige sichtbare Markierung (eine Linie braucht zwei Punkte).
      const [lastX, lastY] = coords[coords.length - 1];
      svg.append(
        svgEl('circle', {
          cx: String(lastX),
          cy: String(lastY),
          r: '5',
          fill: 'var(--accent)',
          stroke: 'var(--surface, #fff)',
          'stroke-width': '2',
        }),
      );
    }

    // Monats-Labels unter der Zeitachse
    const monthLabels = new Map<number, number>(); // Monatsindex → mittlere x-Position
    chronological.forEach((s, i) => {
      const month = Number(s.sessionDate.slice(5, 7)) - 1;
      const x = coords[i]?.[0] ?? 0;
      const existing = monthLabels.get(month);
      monthLabels.set(month, existing === undefined ? x : (existing + x) / 2);
    });
    for (const [month, x] of monthLabels) {
      const label = svgEl('text', {
        x: String(x),
        y: String(CHART_H - 6),
        'text-anchor': 'middle',
        class: 'chart-month',
      });
      label.textContent = MONTHS_SHORT[month];
      svg.append(label);
    }

    chartCard.append(svg);
  }
  screen.append(chartCard);

  // ── Einheiten-Liste ──
  screen.append(el('h2', 'uebung-section', `Verlauf – ${stats.sessionCount} ${stats.sessionCount === 1 ? 'Einheit' : 'Einheiten'}`));
  const list = el('div', 'uebung-list');
  const sortedDesc = [...all].sort((a, b) => b.sessionDate.localeCompare(a.sessionDate) || b.createdAt.localeCompare(a.createdAt));
  sortedDesc.forEach((s, i) => {
    const prev = sortedDesc[i + 1] ?? null;
    const tag = sessionTag(s, prev, stats.bestKg);
    const row = el('button', 'einheit-row');
    row.type = 'button';
    const left = el('div', 'einheit-row-main');
    left.append(
      el('div', 'einheit-row-date', `${formatWeekday(s.sessionDate)} ${formatDateLabel(s.sessionDate)}`),
      el('div', 'muted einheit-row-sets', `bis ${formatKg(heaviestKg(s))} kg · ${setLine(s)}`),
    );
    const right = el('div', 'einheit-row-tag', tag.label);
    right.style.color = tag.color;
    row.append(left, right);
    row.addEventListener('click', () => {
      renderEinheitEditor({ store: deps.store, session: s, sync: deps.sync, onClose: () => renderUebung(root, deps) });
    });
    list.append(row);
  });
  screen.append(list);

  // ── CTA ──
  const cta = el('button', 'btn btn-primary btn-block fab', 'Satz eintragen');
  cta.type = 'button';
  cta.addEventListener('click', deps.onEintragen);
  screen.append(cta);

  root.append(screen);
}