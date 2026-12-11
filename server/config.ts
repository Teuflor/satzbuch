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