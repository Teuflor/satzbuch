import type { z } from 'zod';
import { exerciseInputSchema, sessionInputSchema, sessionUpdateBodySchema } from '../shared/schemas.js';
import type { Exercise, SessionWithSets, Person, Snapshot, Operation, OperationResult } from '../shared/types.js';

export type ExerciseInput = z.input<typeof exerciseInputSchema>;
export type SessionInput = z.input<typeof sessionInputSchema>;
export type SessionUpdate = z.input<typeof sessionUpdateBodySchema>;
export type ExercisePatch = Partial<ExerciseInput> & { deleted?: boolean };
export interface PasskeyInfo {
  id: string;
  nickname: string | null;
  createdAt: string;
}
export interface SessionParams {
  exerciseId?: string;
  from?: string;
  to?: string;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiClient {
  request<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T>;
  setupStatus(): Promise<{ required: boolean }>;
  register(name: string, password: string): Promise<{ person: Person }>;
  login(name: string, password: string): Promise<{ person: Person }>;
  logout(): Promise<void>;
  me(): Promise<{ person: Person }>;
  exercises(): Promise<Exercise[]>;
  createExercise(input: ExerciseInput): Promise<{ exercise: Exercise }>;
  patchExercise(id: string, patch: ExercisePatch): Promise<{ exercise: Exercise }>;
  sessions(params?: SessionParams): Promise<SessionWithSets[]>;
  createSession(input: SessionInput): Promise<{ session: SessionWithSets }>;
  patchSession(id: string, patch: SessionUpdate): Promise<{ session: SessionWithSets }>;
  deleteSession(id: string): Promise<void>;
  snapshot(): Promise<Snapshot>;
  submitOperations(operations: Operation[]): Promise<{ results: OperationResult[] }>;
  passkeys(): Promise<PasskeyInfo[]>;
  passkeyRegisterBegin(): Promise<Record<string, unknown>>;
  passkeyRegisterFinish(response: unknown, challenge: string, nickname?: string): Promise<{ passkey: PasskeyInfo }>;
  passkeyLoginBegin(): Promise<Record<string, unknown>>;
  passkeyLoginFinish(response: unknown, challenge: string): Promise<{ person: Person }>;
  passkeyDelete(id: string): Promise<void>;
  exportUrl(): string;
}

export function createApi(fetchImpl: typeof fetch = fetch): ApiClient {
  async function request<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
    const hasBody = init?.body !== undefined;
    const res = await fetchImpl(path, {
      method: init?.method ?? 'GET',
      credentials: 'same-origin',
      ...(hasBody ? { headers: { 'content-type': 'application/json' } } : {}),
      ...(hasBody ? { body: JSON.stringify(init.body) } : {}),
    });

    if (!res.ok) {
      let code = 'internal';
      let message = 'Anfrage fehlgeschlagen.';
      try {
        const data = (await res.json()) as { error?: { code?: string; message?: string } };
        if (data.error?.code) code = data.error.code;
        if (data.error?.message) message = data.error.message;
      } catch {
        // Antwort war kein JSON – Defaults behalten
      }
      throw new ApiError(res.status, code, message);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  return {
    request,
    setupStatus: () => request('/api/auth/setup'),
    register: (name, password) => request('/api/auth/register', { method: 'POST', body: { name, password } }),
    login: (name, password) => request('/api/auth/login', { method: 'POST', body: { name, password } }),
    logout: () => request<void>('/api/auth/logout', { method: 'POST' }),
    me: () => request('/api/auth/me'),
    exercises: () => request<Exercise[]>('/api/exercises'),
    createExercise: (input) => request('/api/exercises', { method: 'POST', body: input }),
    patchExercise: (id, patch) => request(`/api/exercises/${id}`, { method: 'PATCH', body: patch }),
    sessions: (params) => {
      const q = new URLSearchParams();
      if (params?.exerciseId) q.set('exerciseId', params.exerciseId);
      if (params?.from) q.set('from', params.from);
      if (params?.to) q.set('to', params.to);
      const qs = q.toString();
      return request<SessionWithSets[]>(`/api/sessions${qs ? `?${qs}` : ''}`);
    },
    createSession: (input) => request('/api/sessions', { method: 'POST', body: input }),
    patchSession: (id, patch) => request(`/api/sessions/${id}`, { method: 'PATCH', body: patch }),
    deleteSession: (id) => request<void>(`/api/sessions/${id}`, { method: 'DELETE' }),
    snapshot: () => request<Snapshot>('/api/sync/snapshot'),
    submitOperations: (operations) => request('/api/sync/operations', { method: 'POST', body: { operations } }),
    passkeys: () => request<PasskeyInfo[]>('/api/auth/passkeys'),
    passkeyRegisterBegin: () => request('/api/auth/passkey/register/begin', { method: 'POST' }),
    passkeyRegisterFinish: (response, challenge, nickname) =>
      request('/api/auth/passkey/register/finish', {
        method: 'POST',
        body: { response, challenge, ...(nickname !== undefined ? { nickname } : {}) },
      }),
    passkeyLoginBegin: () => request('/api/auth/passkey/login/begin', { method: 'POST' }),
    passkeyLoginFinish: (response, challenge) =>
      request('/api/auth/passkey/login/finish', { method: 'POST', body: { response, challenge } }),
    passkeyDelete: (id) => request<void>(`/api/auth/passkeys/${id}`, { method: 'DELETE' }),
    exportUrl: () => '/api/export.csv',
  };
}