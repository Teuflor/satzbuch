import { sessionUpdateSchema } from '../../shared/schemas.js';
import type { SessionWithSets } from '../../shared/types.js';
import type { Operation } from '../../shared/types.js';
import type { EngineStore, SyncEngine } from '../sync/engine.js';
import { createSheet } from '../components/sheet.js';
import { el } from '../lib/dom.js';

export interface EinheitForm {
  sessionDate: string;
  note: string | null;
}

/**
 * Validiert das Formular über sessionUpdateSchema und baut die Sync-Operation.
 * Wirft bei ungültigem Datum (ZodError).
 */
export function buildEinheitUpdatePayload(session: SessionWithSets, form: EinheitForm): Operation {
  const parsed = sessionUpdateSchema.parse({
    id: session.id,
    sessionDate: form.sessionDate,
    note: form.note,
  });
  return {
    opId: crypto.randomUUID(),
    type: 'session.update',
    payload: { id: parsed.id, sessionDate: parsed.sessionDate, note: parsed.note ?? null },
  };
}

export interface EinheitEditorDeps {
  store: EngineStore;
  session: SessionWithSets;
  sync: SyncEngine;
  onClose: () => void;
}

/** Bottom-Sheet zum Ändern von Datum und Notiz einer Einheit (Sätze bleiben). */
export function renderEinheitEditor(deps: EinheitEditorDeps): void {
  const sheet = createSheet({ title: 'Einheit bearbeiten', onClose: deps.onClose });
  const content = el('div', 'einheit-editor');

  const dateLabel = el('label', 'field-label', 'Datum');
  const dateInput = el('input', 'field-input');
  dateInput.type = 'date';
  dateInput.value = deps.session.sessionDate;

  const noteLabel = el('label', 'field-label', 'Notiz (optional)');
  const noteInput = el('textarea', 'field-input field-textarea');
  noteInput.value = deps.session.note ?? '';
  noteInput.rows = 3;

  const error = el('p', 'field-error', '');
  error.hidden = true;

  const save = el('button', 'btn btn-primary btn-block', 'Speichern');
  save.type = 'button';
  save.addEventListener('click', () => {
    try {
      const noteText = noteInput.value.trim();
      const op = buildEinheitUpdatePayload(deps.session, {
        sessionDate: dateInput.value,
        note: noteText === '' ? null : noteText,
      });
      void deps.sync.enqueue(op);
      deps.onClose();
    } catch {
      error.textContent = 'Ungültiges Datum (erwartet JJJJ-MM-TT).';
      error.hidden = false;
    }
  });

  content.append(dateLabel, dateInput, noteLabel, noteInput, error, save);
  sheet.setContent(content);
  document.body.append(sheet.el);
}