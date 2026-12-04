import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.validation.js';

const compose = readFileSync(
  new URL('../../../../docker-compose.prod.yml', import.meta.url),
  'utf-8',
);
const defaults = validateEnv({
  DATABASE_URL: 'postgres://db',
  JWT_SECRET: 'change-me',
});

describe('the retention settings in the production compose file (Roadmap GAP-75)', () => {
  it.each([
    'DOCUMENT_REVISION_RETENTION',
    'SYNC_RUN_RETENTION',
    'NOTIFICATION_RETENTION_DAYS',
  ] as const)('hands %s to the API, with the default the API has', (name) => {
    expect(compose).toContain(`${name}: \${${name}:-${defaults[name]}}`);
  });
});
