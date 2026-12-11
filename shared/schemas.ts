import { z } from 'zod';
import type { MuscleGroup } from './types.js';

export const MUSCLE_GROUPS: readonly MuscleGroup[] = ['Beine', 'Po', 'Rücken', 'Brust', 'Schultern', 'Arme'];

/** Echtes Datum im Format YYYY-MM-DD? (Round-Trip über Date.UTC fängt 30. Februar etc.) */
export function isValidDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

const dateSchema = z.string().refine(isValidDate, { message: 'Ungültiges Datum (erwartet YYYY-MM-DD)' });

/**
 * ≤ 2 Nachkommastellen, floating-point-sicher:
 * Math.round(n*100)/100 === n (der direkte n*100-Vergleich weist z.B. 2.55
 * wegen 2.55*100 = 254.99999999999997 fälschlicherweise ab).
 */
const hasAtMost2Decimals = (n: number): boolean => Number.isFinite(n) && Math.round(n * 100) / 100 === n;
const decimals2 = { message: 'Maximal 2 Nachkommastellen erlaubt' };

export const exerciseInputSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1).max(60),
  muscleGroup: z.enum(MUSCLE_GROUPS),
  incrementKg: z.number().min(0.25).max(100).refine(hasAtMost2Decimals, decimals2),
  note: z.string().max(200).nullish(),
});

export const setSchema = z.object({
  weightKg: z.number().min(0).max(9999).refine(hasAtMost2Decimals, decimals2),
  reps: z.number().int().min(1).max(999),
});

export const sessionInputSchema = z.object({
  id: z.uuid().optional(),
  exerciseId: z.uuid(),
  sessionDate: dateSchema,
  note: z.string().max(200).nullish(),
  sets: z.array(setSchema).min(1).max(30),
});

const sessionUpdateBase = z.object({
  id: z.uuid(),
  sessionDate: dateSchema.optional(),
  note: z.string().max(200).nullish(),
});
const mindestensEinFeld = { message: 'Mindestens ein Feld (sessionDate oder note) muss gesetzt sein' };

/** Für Sync-Operationen (session.update): id + zu ändernde Felder. */
export const sessionUpdateSchema = sessionUpdateBase.refine(
  (o) => o.sessionDate !== undefined || 'note' in o,
  mindestensEinFeld,
);

/** Für REST-PATCH (id steht in der URL): zu ändernde Felder, mind. 1. */
export const sessionUpdateBodySchema = sessionUpdateBase.omit({ id: true }).refine(
  (o) => o.sessionDate !== undefined || 'note' in o,
  mindestensEinFeld,
);

/** Query-Filter für GET /api/sessions. */
export const sessionQuerySchema = z.object({
  exerciseId: z.uuid().optional(),
  from: dateSchema.optional(),
  to: dateSchema.optional(),
});

export const registerSchema = z.object({
  name: z.string().trim().min(1).max(60),
  password: z.string().min(8).max(100),
});

export const loginSchema = z.object({
  name: z.string().min(1),
  password: z.string().min(1),
});

export const operationSchema = z.object({
  opId: z.uuid(),
  type: z.enum(['exercise.upsert', 'exercise.delete', 'session.upsert', 'session.update', 'session.delete']),
  payload: z.record(z.string(), z.unknown()),
});

export const syncOperationsSchema = z.object({
  operations: z.array(operationSchema).min(1).max(100),
});