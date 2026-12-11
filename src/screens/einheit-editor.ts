import { sessionInputSchema } from '../../shared/schemas.js';
import type { SessionWithSets } from '../../shared/types.js';
import type { Operation } from '../../shared/types.js';
import type { EngineStore, SyncEngine } from '../sync/engine.js';
import type { SetDraft } from '../lib/eintragen.js';
import { createSheet } from '../components/sheet.js';
import { createSetsEditor } from '../components/sets-editor.js';
import { el } from '../lib/dom.js';

export interface EinheitForm {
  sessionDate: string;
  note: string | null;
  sets: SetDraft[];
}

/** Fallback, falls die Übung (z. B. gelöscht) nicht mehr im Store ist. */
const DEFAULT_INCREMENT_KG = 2.5;

/**
 * Validiert das Formular über sessionInputSchema und baut eine session.upsert-
 * Operation mit der bestehenden Session-id. Der Server ersetzt dabei Datum,
 * Notiz und alle Sätze der Einheit. Wirft bei ungültiger Eingabe (ZodError).
 */
export function buildEinheitSavePayload(session: SessionWithSets, form: EinheitForm): Operation {
  const parsed = sessionInputSchema.parse({
    id: session.id,
    exerciseId: session.exerciseId,
    sessionDate: form.sessionDate,
    note: form.note,
    sets: form.sets,
  });
  return {
    opId: crypto.randomUUID(),
    type: 'session.upsert',
    payload: { ...parsed, note: parsed.note ?? null },
  };
}

export function buildEinheitDeletePayload(session: SessionWithSets): Operation {
  return {
    opId: crypto.randomUUID(),
    type: 'session.delete',
    payload: { id: session.id },
  };
}

export interface EinheitEditorDeps {
  store: EngineStore;
  session: SessionWithSets;
  sync: SyncEngine;
  onClose: () => void;
}

/** Bottom-Sheet zum Korrigieren einer Einheit: Datum, Sätze, Notiz – oder Löschen. */
export function renderEinheitEditor(deps: EinheitEditorDeps): void {
  const exercise = deps.store.getState().exercises.find((e) => e.id === deps.session.exerciseId);
  const incrementKg = exercise?.incrementKg ?? DEFAULT_INCREMENT_KG;

  const sheet = createSheet({ title: 'Einheit bearbeiten', onClose: deps.onClose });
  const content = el('div', 'einheit-editor');

  const dateLabel = el('label', 'field-label', 'Datum');
  const dateInput = el('input', 'field-input');
  dateInput.type = 'date';
  dateInput.value = deps.session.sessionDate;

  const setsLabel = el('div', 'field-label', 'Sätze');
  const editor = createSetsEditor({
    initial: deps.session.sets.map((s) => ({ weightKg: s.weightKg, reps: s.reps })),
    incrementKg,
  });

  const noteLabel = el('label', 'field-label', 'Notiz (optional)');
  const noteInput = el('textarea', 'field-input field-textarea');
  noteInput.value = deps.session.note ?? '';
  noteInput.rows = 3;

  const error = el('p', 'field-error', '');
  error.hidden = true;

  const save = el('button', 'btn btn-primary btn-block', 'Speichern');
  save.type = 'button';
  save.addEventListener('click', () => {
    error.hidden = true;
    try {
      const noteText = noteInput.value.trim();
      const op = buildEinheitSavePayload(deps.session, {
        sessionDate: dateInput.value,
        note: noteText === '' ? null : noteText,
        sets: editor.getSets(),
      });
      void deps.sync.enqueue(op);
      sheet.close();
    } catch {
      error.textContent = 'Eingabe ungültig – bitte Datum und Sätze prüfen.';
      error.hidden = false;
    }
  });

  const deleteBtn = el('button', 'btn btn-block delete-btn', 'Einheit löschen');
  deleteBtn.type = 'button';
  deleteBtn.addEventListener('click', () => {
    if (!window.confirm('Diese Einheit wirklich löschen?')) return;
    void deps.sync.enqueue(buildEinheitDeletePayload(deps.session));
    sheet.close();
  });

  content.append(dateLabel, dateInput, setsLabel, editor.el, noteLabel, noteInput, error, save, deleteBtn);
  sheet.setContent(content);
  document.body.append(sheet.el);
}
