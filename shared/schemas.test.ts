import { describe, it, expect } from 'vitest';
import { ZodError } from 'zod';
import {
  exerciseInputSchema,
  setSchema,
  sessionInputSchema,
  sessionUpdateSchema,
  registerSchema,
  loginSchema,
  syncOperationsSchema,
  isValidDate,
} from './schemas.js';

const UUID = '123e4567-e89b-42d3-a456-426614174000';

describe('exerciseInputSchema', () => {
  it('lässt gültige Übung durch', () => {
    const r = exerciseInputSchema.parse({ name: 'Hip Thrust', muscleGroup: 'Po', incrementKg: 2.5 });
    expect(r.name).toBe('Hip Thrust');
    expect(r.muscleGroup).toBe('Po');
  });

  it('lehnt leeren Namen ab', () => {
    expect(() => exerciseInputSchema.parse({ name: '', muscleGroup: 'Po', incrementKg: 2.5 })).toThrow(ZodError);
  });

  it('lehnt unbekannte Muskelgruppe ab', () => {
    expect(() => exerciseInputSchema.parse({ name: 'X', muscleGroup: 'Bauch', incrementKg: 2.5 })).toThrow(ZodError);
  });

  it('lehnt Schrittweite unter 0.25 ab', () => {
    expect(() => exerciseInputSchema.parse({ name: 'X', muscleGroup: 'Po', incrementKg: 0.1 })).toThrow(ZodError);
  });

  it('lehnt mehr als 2 Nachkommastellen ab', () => {
    expect(() => exerciseInputSchema.parse({ name: 'X', muscleGroup: 'Po', incrementKg: 2.555 })).toThrow(ZodError);
  });

  it('erlaubt genau 2 Nachkommastellen', () => {
    expect(() => exerciseInputSchema.parse({ name: 'X', muscleGroup: 'Po', incrementKg: 2.55 })).not.toThrow();
  });

  it('lehnt Notiz über 200 Zeichen ab', () => {
    expect(() =>
      exerciseInputSchema.parse({ name: 'X', muscleGroup: 'Po', incrementKg: 2.5, note: 'x'.repeat(201) }),
    ).toThrow(ZodError);
  });
});

describe('sessionUpdateSchema', () => {
  it('lässt Datum-Änderung durch', () => {
    const r = sessionUpdateSchema.parse({ id: UUID, sessionDate: '2026-12-05' });
    expect(r.sessionDate).toBe('2026-12-05');
  });

  it('verlangt mindestens ein änderbares Feld', () => {
    expect(() => sessionUpdateSchema.parse({ id: UUID })).toThrow(ZodError);
  });

  it('lehnt ungültiges Datumsformat ab', () => {
    expect(() => sessionUpdateSchema.parse({ id: UUID, sessionDate: '05.12.2026' })).toThrow(ZodError);
  });

  it('erlaubt Notiz-Löschung auf null', () => {
    expect(() => sessionUpdateSchema.parse({ id: UUID, note: null })).not.toThrow();
  });
});

describe('setSchema', () => {
  it('lässt gültigen Satz durch', () => {
    const r = setSchema.parse({ weightKg: 52.5, reps: 10 });
    expect(r.weightKg).toBe(52.5);
    expect(r.reps).toBe(10);
  });

  it('lehnt negatives Gewicht ab', () => {
    expect(() => setSchema.parse({ weightKg: -1, reps: 10 })).toThrow(ZodError);
  });

  it('lehnt Gewicht mit >2 Nachkommastellen ab', () => {
    expect(() => setSchema.parse({ weightKg: 52.555, reps: 10 })).toThrow(ZodError);
  });

  it('lehnt 0 Wiederholungen ab', () => {
    expect(() => setSchema.parse({ weightKg: 50, reps: 0 })).toThrow(ZodError);
  });

  it('lehnt über 999 Wiederholungen ab', () => {
    expect(() => setSchema.parse({ weightKg: 50, reps: 1000 })).toThrow(ZodError);
  });

  it('lehnt Gewicht als String ab', () => {
    expect(() => setSchema.parse({ weightKg: '50', reps: 10 })).toThrow(ZodError);
  });
});

describe('sessionInputSchema', () => {
  const gültig = {
    exerciseId: UUID,
    sessionDate: '2026-12-11',
    sets: [
      { weightKg: 50, reps: 12 },
      { weightKg: 55, reps: 10 },
    ],
  };

  it('lässt gültige Einheit mit 2 Sätzen durch', () => {
    const r = sessionInputSchema.parse(gültig);
    expect(r.sets).toHaveLength(2);
  });

  it('lehnt leere Satzliste ab', () => {
    expect(() => sessionInputSchema.parse({ ...gültig, sets: [] })).toThrow(ZodError);
  });

  it('lehnt 31 Sätze ab', () => {
    const sets = Array.from({ length: 31 }, () => ({ weightKg: 50, reps: 10 }));
    expect(() => sessionInputSchema.parse({ ...gültig, sets })).toThrow(ZodError);
  });

  it('lehnt unmögliches Datum ab (30. Februar)', () => {
    expect(() => sessionInputSchema.parse({ ...gültig, sessionDate: '2026-02-30' })).toThrow(ZodError);
  });

  it('lehnt deutsches Datumsformat ab', () => {
    expect(() => sessionInputSchema.parse({ ...gültig, sessionDate: '11.12.2026' })).toThrow(ZodError);
  });
});

describe('registerSchema', () => {
  it('lehnt zu kurzes Passwort ab', () => {
    expect(() => registerSchema.parse({ name: 'Theri', password: '1234567' })).toThrow(ZodError);
  });

  it('erlaubt 8-stelliges Passwort', () => {
    expect(() => registerSchema.parse({ name: 'Theri', password: '12345678' })).not.toThrow();
  });
});

describe('loginSchema', () => {
  it('erlaubt Name + beliebiges nicht-leeres Passwort (Fehler kommen aus der Prüfung, nicht dem Schema)', () => {
    expect(() => loginSchema.parse({ name: 'Theri', password: 'x' })).not.toThrow();
  });
});

describe('syncOperationsSchema', () => {
  const op = { opId: UUID, type: 'exercise.delete', payload: { id: UUID } };

  it('lehnt leeres Array ab', () => {
    expect(() => syncOperationsSchema.parse({ operations: [] })).toThrow(ZodError);
  });

  it('lehnt 101 Operationen ab', () => {
    const operations = Array.from({ length: 101 }, () => op);
    expect(() => syncOperationsSchema.parse({ operations })).toThrow(ZodError);
  });

  it('lässt 100 Operationen durch', () => {
    const operations = Array.from({ length: 100 }, () => op);
    expect(() => syncOperationsSchema.parse({ operations })).not.toThrow();
  });
});

describe('isValidDate', () => {
  it('kennt echte Daten', () => {
    expect(isValidDate('2026-12-11')).toBe(true);
  });

  it('kennt ungültigen Monat', () => {
    expect(isValidDate('2026-13-01')).toBe(false);
  });

  it('kennt unmöglichen Tag (30. Februar)', () => {
    expect(isValidDate('2026-02-30')).toBe(false);
  });
});