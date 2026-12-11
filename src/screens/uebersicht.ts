import type { MuscleGroup } from '../../shared/types.js';
import { MUSCLE_GROUPS } from '../../shared/schemas.js';
import { formatFullDateLabel, formatKg, formatTrend } from '../format.js';
import { summarizeExercises, filterSummaries, metaText } from '../lib/summary.js';
import { el, svgEl } from '../lib/dom.js';
import type { EngineStore } from '../sync/engine.js';

export interface UebersichtDeps {
  store: EngineStore;
  onOpenExercise: (id: string) => void;
  onNewExercise: () => void;
  onOpenSettings: () => void;
}

/** Filterzustand überlebt Re-Renders (Suchfeld + Chips). */
let currentQuery = '';
let currentGroup: MuscleGroup | 'Alle' = 'Alle';

export function renderUebersicht(root: HTMLElement, deps: UebersichtDeps): void {
  const { exercises, sessions } = deps.store.getState();
  const now = new Date();
  const summaries = filterSummaries(summarizeExercises(exercises, sessions, now), currentQuery, currentGroup);

  root.textContent = '';
  const screen = el('main', 'screen uebersicht');

  // ── Kopfzeile: Datumszeile + Titel + Einstellungen ──
  const header = el('header', 'uebersicht-header');
  const dateLine = el('div', 'muted uebersicht-date', formatFullDateLabel(now));
  const titleRow = el('div', 'uebersicht-title-row');
  const title = el('h1', 'uebersicht-title', 'Satzbuch');
  const settingsBtn = el('button', 'icon-btn', '⚙');
  settingsBtn.type = 'button';
  settingsBtn.setAttribute('aria-label', 'Einstellungen');
  settingsBtn.addEventListener('click', () => deps.onOpenSettings());
  titleRow.append(title, settingsBtn);
  header.append(dateLine, titleRow);
  screen.append(header);

  // ── Suche ──
  const search = el('input', 'uebersicht-search');
  search.type = 'search';
  search.placeholder = 'Übung suchen…';
  search.setAttribute('aria-label', 'Übung suchen');
  search.value = currentQuery;
  search.addEventListener('input', () => {
    currentQuery = search.value;
    renderUebersicht(root, deps);
    const input = root.querySelector<HTMLInputElement>('.uebersicht-search');
    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  });
  screen.append(search);

  // ── Filter-Chips ──
  const chips = el('div', 'uebersicht-chips');
  const groups: (MuscleGroup | 'Alle')[] = ['Alle', ...MUSCLE_GROUPS];
  for (const group of groups) {
    const chip = el('button', group === currentGroup ? 'chip chip-active' : 'chip', group);
    chip.type = 'button';
    chip.addEventListener('click', () => {
      currentGroup = group;
      renderUebersicht(root, deps);
    });
    chips.append(chip);
  }
  screen.append(chips);

  // ── Liste ──
  screen.append(el('h2', 'uebersicht-section', 'Zuletzt trainiert'));
  const list = el('div', 'uebersicht-list');
  for (const s of summaries) {
    const card = el('a', 'card exercise-card');
    card.href = `#/uebung/${s.exercise.id}`;
    card.addEventListener('click', (event) => {
      event.preventDefault();
      deps.onOpenExercise(s.exercise.id);
    });

    const main = el('div', 'exercise-card-main');
    main.append(el('div', 'exercise-card-name', s.exercise.name));
    main.append(el('div', 'muted exercise-card-meta', metaText(s)));

    const spark = svgEl('svg', { viewBox: '0 0 52 24', width: '52', height: '24', class: 'spark', 'aria-hidden': 'true' });
    if (s.sparkPoints) {
      const line = svgEl('polyline', {
        points: s.sparkPoints,
        fill: 'none',
        stroke: 'var(--accent)',
        'stroke-width': '2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      });
      spark.append(line);
    }

    const values = el('div', 'exercise-card-values');
    if (s.lastBestKg !== null) {
      values.append(el('div', 'exercise-card-weight', `${formatKg(s.lastBestKg)} kg`));
      const trendClass = s.trendKg === null || s.trendKg === 0 ? 'flat' : s.trendKg > 0 ? 'up' : 'down';
      values.append(el('div', `trend ${trendClass}`, formatTrend(s.trendKg)));
    }

    card.append(main, spark, values);
    list.append(card);
  }
  screen.append(list);

  // ── FAB ──
  const fab = el('button', 'btn btn-primary btn-block fab', 'Neue Übung');
  fab.type = 'button';
  fab.addEventListener('click', () => deps.onNewExercise());
  screen.append(fab);

  root.append(screen);
}