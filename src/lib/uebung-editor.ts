import { exerciseInputSchema } from '../../shared/schemas.js';
import type { MuscleGroup, Operation } from '../../shared/types.js';

export interface ExerciseForm {
  name: string;
  muscleGroup: MuscleGroup;
  incrementKg: number;
  note: string | null;
}

/** Client-Validierung mit deutschen Meldungen; null = gültig. */
export function validateForm(form: ExerciseForm): string | null {
  if (form.name.trim() === '') return 'Name fehlt';
  if (!(form.incrementKg >= 0.25 && form.incrementKg <= 100)) {
    return 'Schrittweite muss zwischen 0,25 und 100 kg liegen';
  }
  if (form.note !== null && form.note.length > 200) return 'Notiz ist zu lang (max. 200 Zeichen)';
  return null;
}

/**
 * Validiert (wirft bei ungültig mit deutschem Hinweis) und baut die
 * exercise.upsert-Operation. Die id bleibt unvalidiert (bestehende ids
 * kommen unverändert aus dem Mirror); neu erzeugt mit randomUUID().
 */
export function buildExercisePayload(form: ExerciseForm, existingId: string | null): Operation {
  const error = validateForm(form);
  if (error) throw new Error(error);

  exerciseInputSchema.parse({
    name: form.name.trim(),
    muscleGroup: form.muscleGroup,
    incrementKg: form.incrementKg,
    note: form.note,
  });

  return {
    opId: crypto.randomUUID(),
    type: 'exercise.upsert',
    payload: {
      id: existingId ?? crypto.randomUUID(),
      name: form.name.trim(),
      muscleGroup: form.muscleGroup,
      incrementKg: form.incrementKg,
      note: form.note,
    },
  };
}