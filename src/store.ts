import type { Exercise, SessionWithSets, Person } from '../shared/types.js';
import type { Route } from './router.js';

export interface AppState {
  person: Person | null;
  exercises: Exercise[];
  sessions: SessionWithSets[];
  online: boolean;
  outboxCount: number;
  route: Route;
}

const state: AppState = {
  person: null,
  exercises: [],
  sessions: [],
  online: true,
  outboxCount: 0,
  route: { name: 'uebersicht' },
};

const listeners = new Set<() => void>();

export function getState(): AppState {
  return state;
}

export function setState(patch: Partial<AppState>): void {
  Object.assign(state, patch);
  for (const fn of listeners) fn();
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}