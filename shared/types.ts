export type MuscleGroup = 'Beine' | 'Po' | 'Rücken' | 'Brust' | 'Schultern' | 'Arme';

export interface Person {
  id: string;
  name: string;
  createdAt: string;
}

export interface Exercise {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  incrementKg: number;
  note: string | null;
  deleted: boolean;
  createdAt: string;
}

export interface SetInput {
  weightKg: number;
  reps: number;
}

export interface TrainingSet {
  id: string;
  position: number;
  weightKg: number;
  reps: number;
}

export interface Session {
  id: string;
  exerciseId: string;
  sessionDate: string;
  note: string | null;
  deleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SessionWithSets extends Session {
  sets: TrainingSet[];
}

export interface Snapshot {
  serverTime: string;
  exercises: Exercise[];
  sessions: SessionWithSets[];
  deletedExerciseIds: string[];
  deletedSessionIds: string[];
}

export type OperationType =
  | 'exercise.upsert'
  | 'exercise.delete'
  | 'session.upsert'
  | 'session.update'
  | 'session.delete';

export interface Operation {
  opId: string;
  type: OperationType;
  payload: Record<string, unknown>;
}

export interface OperationResult {
  opId: string;
  ok: boolean;
  error?: { code: string; message: string };
}