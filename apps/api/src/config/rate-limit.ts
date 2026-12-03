/** Requests one client may make to one route in a minute, unless the route sets its own (ADR-017). */
export const DEFAULT_RATE_LIMIT_PER_MINUTE = 100;

/**
 * `RATE_LIMIT_PER_MINUTE` (Roadmap GAP-56, ADR-028). The default is sized for a
 * person clicking through the app; a program that drives the app, such as the
 * browser accessibility suite, asks for more. A production deployment may only
 * lower it: a higher value stops the start there.
 */
export function parseRateLimit(
  raw: string | undefined,
  production: boolean,
): number {
  if (raw === undefined || raw.trim() === '') {
    return DEFAULT_RATE_LIMIT_PER_MINUTE;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(
      'RATE_LIMIT_PER_MINUTE must be a whole number of requests, 1 or more',
    );
  }
  if (production && value > DEFAULT_RATE_LIMIT_PER_MINUTE) {
    throw new Error(
      `RATE_LIMIT_PER_MINUTE cannot be above ${DEFAULT_RATE_LIMIT_PER_MINUTE} in production`,
    );
  }
  return value;
}
