import type { MuscleGroup } from '../../shared/types.js';
import { MUSCLE_GROUPS } from '../../shared/schemas.js';
import type { EngineStore, SyncEngine } from '../sync/engine.js';
import { buildExercisePayload, type ExerciseForm } from '../lib/uebung-editor.js';
import { createSheet } from '../components/sheet.js';
import { el } from '../lib/dom.js';

export type { ExerciseForm };

export interface UebungEditorDeps {
  store: EngineStore;
  /** Ohne id: neue Übung; mit id: bearbeiten (+ Löschen). */
  exerciseId?: string;
  sync: SyncEngine;
  onClose: () => void;
  onDelete?: () => void;
}

export function renderUebungEditor(deps: UebungEditorDeps): void {
  const existing = deps.exerciseId
    ? deps.store.getState().exercises.find((e) => e.id === deps.exerciseId)
    : undefined;

  const sheet = createSheet({
    title: existing ? 'Übung bearbeiten' : 'Neue Übung',
    onClose: deps.onClose,
  });
  const content = el('div', 'uebung-editor');

  const nameLabel = el('label', 'field-label', 'Name');
  const nameInput = el('input', 'field-input');
  nameInput.type = 'text';
  nameInput.value = existing?.name ?? '';
  nameInput.placeholder = 'z. B. Hip Thrust';

  const groupLabel = el('label', 'field-label', 'Muskelgruppe');
  const groupSelect = el('select', 'field-input');
  for (const group of MUSCLE_GROUPS) {
    const option = el('option', undefined, group);
    option.value = group;
    groupSelect.append(option);
  }
  groupSelect.value = existing?.muscleGroup ?? 'Beine';

  const incLabel = el('label', 'field-label', 'Schrittweite (kg)');
  const incInput = el('input', 'field-input');
  incInput.type = 'number';
  incInput.step = '0.25';
  incInput.min = '0.25';
  incInput.max = '100';
  incInput.value = String(existing?.incrementKg ?? 2.5);

  const noteLabel = el('label', 'field-label', 'Notiz (optional)');
  const noteInput = el('textarea', 'field-input field-textarea');
  noteInput.value = existing?.note ?? '';
  noteInput.rows = 2;
  noteInput.placeholder = 'z. B. Sitzhöhe am Gerät';

  const error = el('p', 'field-error', '');
  error.hidden = true;

  const saveBtn = el('button', 'btn btn-primary btn-block', 'Speichern');
  saveBtn.type = 'button';
  saveBtn.addEventListener('click', () => {
    error.hidden = true;
    const noteText = noteInput.value.trim();
    try {
      const op = buildExercisePayload(
        {
          name: nameInput.value,
          muscleGroup: groupSelect.value as MuscleGroup,
          incrementKg: Number(incInput.value),
          note: noteText === '' ? null : noteText,
        },
        deps.exerciseId ?? null,
      );
      void deps.sync.enqueue(op);
      deps.onClose();
    } catch (e) {
      error.textContent = e instanceof Error ? e.message : 'Eingabe ungültig.';
      error.hidden = false;
    }
  });

  content.append(nameLabel, nameInput, groupLabel, groupSelect, incLabel, incInput, noteLabel, noteInput, error, saveBtn);

  if (deps.exerciseId && deps.onDelete) {
    const deleteBtn = el('button', 'btn btn-block delete-btn', 'Löschen');
    deleteBtn.type = 'button';
    deleteBtn.addEventListener('click', () => {
      if (!window.confirm('Wirklich löschen? Der Verlauf bleibt erhalten.')) return;
      void deps.sync.enqueue({
        opId: crypto.randomUUID(),
        type: 'exercise.delete',
        payload: { id: deps.exerciseId },
      });
      deps.onClose();
      deps.onDelete?.();
    });
    content.append(deleteBtn);
  }

  sheet.setContent(content);
  document.body.append(sheet.el);
}