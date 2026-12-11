import { describe, it, expect } from 'vitest';
import { buildExercisePayload, validateForm, type ExerciseForm } from './uebung-editor.js';

const validForm: ExerciseForm = { name: 'Bankdrücken', muscleGroup: 'Brust', incrementKg: 2.5, note: null };

describe('validateForm', () => {
  it('gültiges Formular → null', () => {
    expect(validateForm(validForm)).toBeNull();
  });

  it('leerer Name → „Name fehlt"', () => {
    expect(validateForm({ ...validForm, name: '' })).toBe('Name fehlt');
    expect(validateForm({ ...validForm, name: '   ' })).toBe('Name fehlt');
  });

  it('Schrittweite außerhalb 0,25–100 → deutscher Hinweis', () => {
    expect(validateForm({ ...validForm, incrementKg: 0 })).toBe('Schrittweite muss zwischen 0,25 und 100 kg liegen');
    expect(validateForm({ ...validForm, incrementKg: 101 })).toBe('Schrittweite muss zwischen 0,25 und 100 kg liegen');
  });

  it('Notiz über 200 Zeichen → deutscher Hinweis', () => {
    expect(validateForm({ ...validForm, note: 'a'.repeat(201) })).toBe('Notiz ist zu lang (max. 200 Zeichen)');
    expect(validateForm({ ...validForm, note: 'a'.repeat(200) })).toBeNull();
  });
});

describe('buildExercisePayload', () => {
  it('baut eine exercise.upsert-Operation (neu, id wird erzeugt)', () => {
    const op = buildExercisePayload(validForm, null);
    expect(op.type).toBe('exercise.upsert');
    expect(op.opId).toMatch(/^[0-9a-f-]{36}$/);
    expect(op.payload.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(op.payload.name).toBe('Bankdrücken');
    expect(op.payload.muscleGroup).toBe('Brust');
    expect(op.payload.incrementKg).toBe(2.5);
    expect(op.payload.note).toBeNull();
  });

  it('schneidet den Namen ab (trim)', () => {
    const op = buildExercisePayload({ ...validForm, name: '  Kniebeuge  ' }, null);
    expect(op.payload.name).toBe('Kniebeuge');
  });

  it('bestehende id geht unverändert in den Payload', () => {
    const op = buildExercisePayload(validForm, 'x');
    expect(op.payload.id).toBe('x');
  });

  it('wirft bei ungültigem Formular mit dem deutschen Hinweis', () => {
    expect(() => buildExercisePayload({ ...validForm, name: '' }, null)).toThrow('Name fehlt');
    expect(() => buildExercisePayload({ ...validForm, incrementKg: 0 }, null)).toThrow('Schrittweite');
    expect(() => buildExercisePayload({ ...validForm, note: 'a'.repeat(201) }, null)).toThrow('Notiz');
  });
});