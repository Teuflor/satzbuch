import { formatKg } from '../format.js';
import { clampWeight, clampReps, addSet, removeSet, type SetDraft } from '../lib/eintragen.js';
import { createStepper } from './stepper.js';
import { el } from '../lib/dom.js';

export interface SetsEditorOpts {
  initial: SetDraft[];
  incrementKg: number;
  /** Nach jeder Änderung (Stepper, Satz dazu/weg). */
  onChange?: (sets: SetDraft[]) => void;
}

export interface SetsEditor {
  el: HTMLElement;
  getSets(): SetDraft[];
}

/**
 * Satz-Liste mit Gewichts- und Wiederholungs-Steppern plus
 * „+ Satz hinzufügen" / „Letzten Satz entfernen".
 * Gemeinsam genutzt von „Satz eintragen" und „Einheit bearbeiten".
 */
export function createSetsEditor(opts: SetsEditorOpts): SetsEditor {
  const { incrementKg } = opts;
  let sets: SetDraft[] = opts.initial.map((s) => ({ ...s }));

  const wrap = el('div', 'sets-editor');
  const list = el('div', 'eintragen-sets');

  const addBtn = el('button', 'add-set-btn', '+ Satz hinzufügen');
  addBtn.type = 'button';
  addBtn.addEventListener('click', () => {
    sets = addSet(sets, incrementKg);
    render();
  });

  const removeBtn = el('button', 'remove-set-btn', 'Letzten Satz entfernen');
  removeBtn.type = 'button';
  removeBtn.addEventListener('click', () => {
    sets = removeSet(sets);
    render();
  });

  function render(): void {
    list.textContent = '';
    sets.forEach((s, i) => {
      const row = el('div', 'eintragen-set');
      row.append(el('div', 'eintragen-set-label', `Satz ${i + 1}`));
      row.append(
        createStepper({
          value: formatKg(s.weightKg),
          unit: 'kg',
          onDec: () => {
            s.weightKg = clampWeight(s.weightKg - incrementKg, incrementKg);
            render();
          },
          onInc: () => {
            s.weightKg = clampWeight(s.weightKg + incrementKg, incrementKg);
            render();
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
            render();
          },
          onInc: () => {
            s.reps = clampReps(s.reps + 1);
            render();
          },
          labelDec: `Satz ${i + 1}: eine Wiederholung weniger`,
          labelInc: `Satz ${i + 1}: eine Wiederholung mehr`,
        }),
      );
      list.append(row);
    });
    // Mit nur einem Satz gibt es nichts zu entfernen.
    removeBtn.hidden = sets.length <= 1;
    opts.onChange?.(sets);
  }

  wrap.append(list, addBtn, removeBtn);
  render();

  return {
    el: wrap,
    getSets: () => sets.map((s) => ({ ...s })),
  };
}
