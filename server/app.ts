import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import { ZodError } from 'zod';
import type { Database } from 'better-sqlite3';
import { ApiError } from './lib/errors.js';
import { resolveConfig, type Config } from './config.js';

export interface BuildAppOptions {
  config?: Partial<Config>;
  db?: Database;
  static?: { distDir: string };
}

export function buildApp(opts: BuildAppOptions = {}): FastifyInstance {
  const config = resolveConfig(opts.config);
  const app = Fastify({ logger: false, trustProxy: config.trustProxy });

  void app.register(cookie);

  app.setErrorHandler((err, _request, reply) => {
    if (err instanceof ApiError) {
      return reply.code(err.status).send({ error: { code: err.code, message: err.message } });
    }
    if (err instanceof ZodError) {
      return reply.code(400).send({ error: { code: 'validation', message: 'Eingabe ungültig' } });
    }
    app.log.error(err);
    return reply.code(500).send({ error: { code: 'internal', message: 'Interner Fehler' } });
  });

  app.get('/api/healthz', () => ({ ok: true }));

  // Hinweis: Datenrouten (db) werden ab Task 4, statischer Client (static) ab Task 18
  // registriert; die Signatur bleibt von hier an stabil.
  void opts.db;
  void opts.static;

  return app;
}