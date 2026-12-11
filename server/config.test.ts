import { describe, it, expect } from 'vitest';
import { configFromEnv, DEFAULT_CONFIG } from './config.js';

describe('configFromEnv', () => {
  it('ohne Env-Variablen: Defaults', () => {
    expect(configFromEnv({})).toEqual(DEFAULT_CONFIG);
  });

  it('PORT und DATA_DIR überschreiben die Defaults', () => {
    const config = configFromEnv({ PORT: '9999', DATA_DIR: '/tmp/x' });
    expect(config.port).toBe(9999);
    expect(config.dataDir).toBe('/tmp/x');
  });

  it("COOKIE_SECURE='false' → false, 'true' → true, unset → Default true", () => {
    expect(configFromEnv({ COOKIE_SECURE: 'false' }).cookieSecure).toBe(false);
    expect(configFromEnv({ COOKIE_SECURE: 'true' }).cookieSecure).toBe(true);
    expect(configFromEnv({}).cookieSecure).toBe(true);
  });

  it("TRUST_PROXY nur bei 'true'", () => {
    expect(configFromEnv({ TRUST_PROXY: 'true' }).trustProxy).toBe(true);
    expect(configFromEnv({ TRUST_PROXY: 'false' }).trustProxy).toBe(false);
    expect(configFromEnv({}).trustProxy).toBe(false);
  });

  it('RP_ID, RP_ORIGIN und RP_NAME überschreiben explizit', () => {
    const config = configFromEnv({
      RP_ID: 'satzbuch.example.com',
      RP_ORIGIN: 'https://satzbuch.example.com',
      RP_NAME: 'Satzbuch Prod',
    });
    expect(config.rpId).toBe('satzbuch.example.com');
    expect(config.rpOrigin).toBe('https://satzbuch.example.com');
    expect(config.rpName).toBe('Satzbuch Prod');
  });
});