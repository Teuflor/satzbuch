import { sessionInputSchema } from '../../shared/schemas.js';
import type { SessionWithSets } from '../../shared/types.js';
import { formatKg, formatDateLabel, formatTodayLabel } from '../format.js';
import { prefillSets, clampWeight, clampReps, addSet, removeSet, isRecord, recordMessage, type SetDraft } from '../lib/eintragen.js';
import { createSheet } from '../components/sheet.js';
import { createStepper } from '../components/stepper.js';
import { el } from '../lib/dom.js';
import type { EngineStore, SyncEngine } from '../sync/engine.js';

export interface EintragenDeps {
  store: EngineStore;
  exerciseId: string;
  sync: SyncEngine;
  onClose: () => void;
}

function setLine(s: SessionWithSets): string {
  return s.sets.map((set) => `${formatKg(set.weightKg)}×${set.reps}`).join(' · ');
}

function allTimeBest(sessions: SessionWithSets[]): number | null {
  let best: number | null = null;
  for (const s of sessions) {
    for (const set of s.sets) {
      if (best === null || set.weightKg > best) best = set.weightKg;
    }
  }
  return best;
}

function todayIso(): string {
  const d = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Bottom-Sheet „Satz eintragen" (Screen 3): Pre-fill, Stepper, Bestwert-Banner, Speichern. */
export function renderEintragen(deps: EintragenDeps): void {
  const state = deps.store.getState();
  const exercise = state.exercises.find((e) => e.id === deps.exerciseId);
  if (!exercise) {
    deps.onClose();
    return;
  }

  const exerciseSessions = state.sessions.filter((s) => s.exerciseId === deps.exerciseId);
  const last = exerciseSessions[0] ?? null; // Store liefert neueste zuerst
  const bestKg = allTimeBest(exerciseSessions);
  const incrementKg = exercise.incrementKg; // Primitive für die Stepper-Closures

  const sheet = createSheet({ title: exercise.name, onClose: deps.onClose });
  const content = el('div', 'eintragen');

  content.append(
    el('div', 'eintragen-date muted', `${formatTodayLabel(new Date())} · Datum wird automatisch gesetzt 📅`),
  );
  content.append(
    last
      ? el('div', 'eintragen-last muted', `Letztes Mal (${formatDateLabel(last.sessionDate)}): ${setLine(last)}`)
      : el('div', 'eintragen-last muted', `Erste Einheit – wir starten mit ${formatKg(20)} kg × 10`),
  );

  /** Entwurf – lebt im Closure, Re-Render bei jeder Änderung. */
  let sets: SetDraft[] = prefillSets(last);

  const setsWrap = el('div', 'eintragen-sets');
  const banner = el('div', 'record-banner', '');
  banner.hidden = true;
  const error = el('p', 'field-error', '');
  error.hidden = true;
  const saveBtn = el('button', 'btn btn-primary btn-block save-btn', 'Speichern');
  saveBtn.type = 'button';
  const savedInfo = el('p', 'saved-info muted', '');
  savedInfo.hidden = true;

  function renderSets(): void {
    setsWrap.textContent = '';
    sets.forEach((s, i) => {
      const row = el('div', 'eintragen-set');
      row.append(el('div', 'eintragen-set-label', `Satz ${i + 1}`));
      row.append(
        createStepper({
          value: formatKg(s.weightKg),
          unit: 'kg',
          onDec: () => {
            s.weightKg = clampWeight(s.weightKg - incrementKg, incrementKg);
            renderSets();
          },
          onInc: () => {
            s.weightKg = clampWeight(s.weightKg + incrementKg, incrementKg);
            renderSets();
          },
          labelDec: `Satz ${i + 1}: ${formatKg(incrementKg)} kg weniger`,
          labelInc: `Satz ${i + 1}: ${formatKg(incrementKg)} kg mehr`,
        }),
      );
      row.append(
        createStepper({
          value: String(s.reps),
          unit: 'Wdh.',
          onDec: () => {
            s.reps = clampReps(s.reps - 1);
            renderSets();
          },
          onInc: () => {
            s.reps = clampReps(s.reps + 1);
            renderSets();
          },
          labelDec: `Satz ${i + 1}: eine Wiederholung weniger`,
          labelInc: `Satz ${i + 1}: eine Wiederholung mehr`,
        }),
      );
      setsWrap.append(row);
    });

    if (isRecord(sets, bestKg)) {
      banner.textContent = `🏆 ${recordMessage(sets, bestKg)}`;
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }
  }
  renderSets();

  const addBtn = el('button', 'add-set-btn', '+ Satz hinzufügen');
  addBtn.type = 'button';
  addBtn.addEventListener('click', () => {
    sets = addSet(sets, incrementKg);
    renderSets();
  });

  const removeBtn = el('button', 'remove-set-btn', 'Letzten Satz entfernen');
  removeBtn.type = 'button';
  removeBtn.addEventListener('click', () => {
    sets = removeSet(sets);
    renderSets();
  });

  saveBtn.addEventListener('click', () => {
    error.hidden = true;
    const payload = {
      exerciseId: deps.exerciseId,
      sessionDate: todayIso(),
      note: null,
      sets,
    };
    const parsed = sessionInputSchema.safeParse(payload);
    if (!parsed.success) {
      error.textContent = 'Eingabe ungültig – bitte prüfen.';
      error.hidden = false;
      return;
    }
    void deps.sync.enqueue({
      opId: crypto.randomUUID(),
      type: 'session.upsert',
      payload: parsed.data,
    });
    saveBtn.disabled = true;
    saveBtn.classList.add('save-btn-done');
    saveBtn.textContent = 'Gespeichert';
    const time = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    savedInfo.textContent = `Gespeichert am ${time} Uhr`;
    savedInfo.hidden = false;
  });

  content.append(setsWrap, addBtn, removeBtn, banner, error, saveBtn, savedInfo);
  sheet.setContent(content);
  document.body.append(sheet.el);
}