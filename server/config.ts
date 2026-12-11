export interface Config {
  port: number;
  dataDir: string;
  cookieSecure: boolean;
  trustProxy: boolean;
  rpId: string;
  rpName: string;
  rpOrigin: string;
}

export const DEFAULT_CONFIG: Config = {
  port: 8080,
  dataDir: '/data',
  cookieSecure: true,
  trustProxy: false,
  rpId: 'localhost',
  rpName: 'Satzbuch',
  rpOrigin: 'http://localhost:8080',
};

export function resolveConfig(overrides: Partial<Config> = {}): Config {
  return { ...DEFAULT_CONFIG, ...overrides };
}

/** Config aus Umgebungsvariablen; nicht gesetzte Variablen → Default. */
export function configFromEnv(env: NodeJS.ProcessEnv = process.env): Config {
  return resolveConfig({
    ...(env.PORT ? { port: Number(env.PORT) } : {}),
    ...(env.DATA_DIR ? { dataDir: env.DATA_DIR } : {}),
    ...(env.COOKIE_SECURE !== undefined ? { cookieSecure: env.COOKIE_SECURE === 'true' } : {}),
    ...(env.TRUST_PROXY !== undefined ? { trustProxy: env.TRUST_PROXY === 'true' } : {}),
    ...(env.RP_ID ? { rpId: env.RP_ID } : {}),
    ...(env.RP_ORIGIN ? { rpOrigin: env.RP_ORIGIN } : {}),
    ...(env.RP_NAME ? { rpName: env.RP_NAME } : {}),
  });
}