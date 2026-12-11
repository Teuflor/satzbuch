import path from 'node:path';
import { configFromEnv } from './config.js';
import { openDb } from './db.js';
import { buildApp } from './app.js';

/** Server-Bootstrap: Env-Config → SQLite → Fastify (API + statischer Client). */
const config = configFromEnv();
const db = openDb(path.join(config.dataDir, 'satzbuch.db'));
const app = buildApp({ config, db, static: { distDir: 'dist' }, logging: true });

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info(`${signal} erhalten – fahre herunter`);
  await app.close();
  db.close();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

await app.listen({ port: config.port, host: '0.0.0.0' });
app.log.info(`Satzbuch lauscht auf Port ${config.port} (Daten: ${config.dataDir})`);