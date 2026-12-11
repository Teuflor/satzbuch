import { describe, it, expect } from 'vitest';
import { createApi, ApiError, type ExerciseInput } from './api.js';

interface MockCall {
  url: string;
  init?: RequestInit;
}

function mockFetch(response: { status?: number; body?: unknown }): { fetchImpl: typeof fetch; calls: MockCall[] } {
  const calls: MockCall[] = [];
  const status = response.status ?? 200;
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    // 204 darf keinen Body haben (der Response-Constructor sonst einen Fehler).
    const body = status === 204 ? null : response.body !== undefined ? JSON.stringify(response.body) : '';
    return new Response(body, { status, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

describe('api.ts', () => {
  describe('request', () => {
    it('gibt ok-JSON zurück', async () => {
      const { fetchImpl } = mockFetch({ body: { person: { id: 'p1', name: 'Theri', createdAt: 'x' } } });
      const api = createApi(fetchImpl);
      const result = await api.me();
      expect(result.person.name).toBe('Theri');
    });

    it('wirft bei !ok eine ApiError mit status und code', async () => {
      const { fetchImpl } = mockFetch({
        status: 401,
        body: { error: { code: 'unauthenticated', message: 'Nicht angemeldet.' } },
      });
      const api = createApi(fetchImpl);
      try {
        await api.me();
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(ApiError);
        const err = e as ApiError;
        expect(err.status).toBe(401);
        expect(err.code).toBe('unauthenticated');
        expect(err.message).toBe('Nicht angemeldet.');
      }
    });

    it('serialisiert den Body als JSON und setzt credentials + content-type', async () => {
      const { fetchImpl, calls } = mockFetch({ body: { exercise: {} } });
      const api = createApi(fetchImpl);
      const input = { name: 'Bankdrücken', muscleGroup: 'Brust', incrementKg: 2.5 } satisfies ExerciseInput;
      await api.createExercise(input);
      expect(calls).toHaveLength(1);
      expect(calls[0].url).toBe('/api/exercises');
      expect(calls[0].init?.method).toBe('POST');
      expect(calls[0].init?.body).toBe(JSON.stringify(input));
      expect(calls[0].init?.credentials).toBe('same-origin');
      expect((calls[0].init?.headers as Record<string, string>)['content-type']).toBe('application/json');
    });

    it('GET ohne Body sendet keinen content-type', async () => {
      const { fetchImpl, calls } = mockFetch({ body: [] });
      const api = createApi(fetchImpl);
      await api.exercises();
      expect(calls[0].init?.method).toBe('GET');
      expect(calls[0].init?.body).toBeUndefined();
      expect(calls[0].init?.headers).toBeUndefined();
    });

    it('204 → undefined', async () => {
      const { fetchImpl } = mockFetch({ status: 204 });
      const api = createApi(fetchImpl);
      await expect(api.logout()).resolves.toBeUndefined();
    });
  });

  describe('URL-Aufbau', () => {
    it('sessions() hängt Filter an', async () => {
      const { fetchImpl, calls } = mockFetch({ body: [] });
      const api = createApi(fetchImpl);
      await api.sessions({ exerciseId: 'x1', from: '2026-11-01', to: '2026-12-01' });
      expect(calls[0].url).toBe('/api/sessions?exerciseId=x1&from=2026-11-01&to=2026-12-01');
    });

    it('sessions() ohne Parameter ohne Query', async () => {
      const { fetchImpl, calls } = mockFetch({ body: [] });
      const api = createApi(fetchImpl);
      await api.sessions();
      expect(calls[0].url).toBe('/api/sessions');
    });

    it('exportUrl()', () => {
      const api = createApi(mockFetch({}).fetchImpl);
      expect(api.exportUrl()).toBe('/api/export.csv');
    });
  });

  describe('Auth-Methoden', () => {
    it('register/login senden name + password als JSON', async () => {
      const { fetchImpl, calls } = mockFetch({ body: { person: {} } });
      const api = createApi(fetchImpl);
      await api.register('Theri', 'geheim123');
      expect(calls[0].url).toBe('/api/auth/register');
      expect(calls[0].init?.body).toBe(JSON.stringify({ name: 'Theri', password: 'geheim123' }));
      await api.login('Theri', 'geheim123');
      expect(calls[1].url).toBe('/api/auth/login');
    });

    it('submitOperations sendet {operations}', async () => {
      const { fetchImpl, calls } = mockFetch({ body: { results: [] } });
      const api = createApi(fetchImpl);
      const ops = [{ opId: 'o1', type: 'exercise.delete', payload: { id: 'e1' } }] as const;
      await api.submitOperations([...ops]);
      expect(calls[0].url).toBe('/api/sync/operations');
      expect(calls[0].init?.body).toBe(JSON.stringify({ operations: [...ops] }));
    });
  });
});