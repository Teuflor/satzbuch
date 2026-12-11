import { describe, it, expect } from 'vitest';
import { buildApp } from './app.js';

describe('GET /api/healthz', () => {
  it('antwortet 200 mit ok:true', async () => {
    const app = buildApp();
    const res = await app.inject({ method: 'GET', url: '/api/healthz' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });
});