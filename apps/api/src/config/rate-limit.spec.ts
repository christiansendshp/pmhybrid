import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.validation.js';
import { parseRateLimit } from './rate-limit.js';

describe('RATE_LIMIT_PER_MINUTE (Roadmap GAP-56)', () => {
  it.each([undefined, '', '  '])(
    'is 100 requests a minute when it says %j',
    (raw) => {
      expect(parseRateLimit(raw, false)).toBe(100);
    },
  );

  it('takes a higher number outside production', () => {
    expect(parseRateLimit('5000', false)).toBe(5000);
  });

  it.each(['1', '100'])('takes %s in production', (raw) => {
    expect(parseRateLimit(raw, true)).toBe(Number(raw));
  });

  it('refuses a higher number in production', () => {
    expect(() => parseRateLimit('101', true)).toThrow(
      /cannot be above 100 in production/,
    );
  });

  it.each(['0', '-5', '2.5', 'many'])(
    'refuses %s rather than guess a limit',
    (raw) => {
      expect(() => parseRateLimit(raw, false)).toThrow(
        /must be a whole number of requests/,
      );
    },
  );

  it('stops the start of a production deployment that raises it', () => {
    expect(() =>
      validateEnv({
        DATABASE_URL: 'postgres://db',
        // Strong enough for production, so that the limit is what stops it.
        JWT_SECRET: randomBytes(48).toString('base64url'),
        NODE_ENV: 'production',
        RATE_LIMIT_PER_MINUTE: '5000',
      }),
    ).toThrow(/RATE_LIMIT_PER_MINUTE cannot be above/);
  });
});
