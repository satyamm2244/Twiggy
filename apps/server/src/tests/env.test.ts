import { describe, expect, it } from 'vitest';
import { getAllowedOrigins, parseEnv } from '../config/env.js';

describe('server env validation', () => {
  it('applies safe defaults in development without hardcoded secrets', () => {
    const parsed = parseEnv({ NODE_ENV: 'development' });

    expect(parsed.PORT).toBe(4000);
    expect(parsed.HOST).toBe('0.0.0.0');
    expect(parsed.LOG_LEVEL).toBe('info');
    expect(parsed.DATABASE_URL).toBeUndefined();
    expect(parsed.JWT_SECRET).toBeUndefined();
    expect(parsed.LLM_API_KEY).toBeUndefined();
  });

  it('rejects invalid PORT values', () => {
    expect(() => parseEnv({ NODE_ENV: 'test', PORT: '99999' })).toThrow(/PORT/);
  });

  it('rejects non-postgres DATABASE_URL values', () => {
    expect(() => parseEnv({ NODE_ENV: 'test', DATABASE_URL: 'mysql://localhost:3306/db' })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('rejects short JWT_SECRET values', () => {
    expect(() => parseEnv({ NODE_ENV: 'test', JWT_SECRET: 'too-short' })).toThrow(/JWT_SECRET/);
  });

  it('requires DATABASE_URL and JWT_SECRET in production', () => {
    expect(() => parseEnv({ NODE_ENV: 'production' })).toThrow(
      /DATABASE_URL.*JWT_SECRET|JWT_SECRET.*DATABASE_URL/,
    );
  });

  it('parses comma-separated CORS origins cleanly', () => {
    expect(getAllowedOrigins('http://localhost:3000, https://example.com')).toEqual([
      'http://localhost:3000',
      'https://example.com',
    ]);
  });
});
