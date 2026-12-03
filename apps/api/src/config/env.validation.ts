import { homedir } from 'node:os';
import { parseRateLimit } from './rate-limit.js';
import { weakJwtSecretReason } from './secret-strength.js';

export interface EnvConfig {
  DATABASE_URL: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  JWT_REFRESH_EXPIRES_IN: string;
  PORT: number;
  SYNC_DEFAULT_INTERVAL_MINUTES: number;
  /** Scheduled sync on or off; manual sync always works. The e2e suite turns it off. */
  SYNC_SCHEDULER_ENABLED: boolean;
  /** How many revisions of each document to keep (Roadmap BUG-07c); the newest survive, older ones are deleted daily. 0 keeps everything. */
  DOCUMENT_REVISION_RETENTION: number;
  /** How many sync runs of each project to keep (Roadmap TASK-50); the newest survive, older ones are deleted daily, but every failed run stays. 0 keeps everything. */
  SYNC_RUN_RETENTION: number;
  /** How many days a read notification is kept after it was read (Roadmap TASK-51); older ones are deleted daily, unread ones never. 0 keeps everything. */
  NOTIFICATION_RETENTION_DAYS: number;
  GIT_PROVIDER_TYPE: string;
  /** Filesystem browser (docsPath picker) is confined to this directory and its descendants. */
  PROJECT_DOCS_BROWSE_ROOT: string;
  /** `container|host` pairs separated by `;`: the user's own name for a mounted folder (Roadmap UX-05), used to show paths, to read a typed Windows path and to tell that two mounts are one folder. Empty when the API does not run in a container. */
  PROJECT_DOCS_HOST_MOUNTS: string;
  /** GitHub REST API token used only when GIT_PROVIDER_TYPE=github (Roadmap GAP-23). */
  GITHUB_TOKEN: string;
  /** HMAC secret for verifying `/webhooks/github` deliveries (Roadmap GAP-29); empty disables the endpoint. */
  GITHUB_WEBHOOK_SECRET: string;
  /** Requests one client may make to one route in a minute (Roadmap GAP-56); production may only lower the default. */
  RATE_LIMIT_PER_MINUTE: number;
}

const DEFAULT_REVISION_RETENTION = 200;
const DEFAULT_SYNC_RUN_RETENTION = 500;
const DEFAULT_NOTIFICATION_RETENTION_DAYS = 90;

/**
 * A whole number of things to keep, 0 for "all"; anything else stops the start rather than silently keeping or
 * deleting the wrong amount.
 */
function parseRetention(
  raw: string | undefined,
  name: string,
  fallback: number,
  what: string,
): number {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(
      `${name} must be a whole number of ${what} to keep (0 keeps them all)`,
    );
  }
  return value;
}

const REQUIRED_KEYS: Array<keyof EnvConfig> = ['DATABASE_URL', 'JWT_SECRET'];

/**
 * Hand-rolled on purpose: a schema-validation library (Joi/Zod) is
 * unnecessary weight for a handful of flat env vars. Revisit if the env
 * surface grows.
 */
export function validateEnv(
  raw: Record<string, string | undefined>,
): EnvConfig {
  const missing = REQUIRED_KEYS.filter((key) => !raw[key]);
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}`,
    );
  }

  // The secret signs every token. In production a weak one stops the start;
  // elsewhere it only warns (in main.ts), so a laptop, CI and the e2e suite
  // keep working with a placeholder (Roadmap SECURITY-04a).
  const production = raw.NODE_ENV?.toLowerCase() === 'production';
  const weakSecret = weakJwtSecretReason(raw.JWT_SECRET!);
  if (weakSecret && production) {
    throw new Error(`JWT_SECRET is too weak for production: ${weakSecret}`);
  }

  return {
    RATE_LIMIT_PER_MINUTE: parseRateLimit(
      raw.RATE_LIMIT_PER_MINUTE,
      production,
    ),
    DATABASE_URL: raw.DATABASE_URL!,
    JWT_SECRET: raw.JWT_SECRET!,
    JWT_EXPIRES_IN: raw.JWT_EXPIRES_IN ?? '15m',
    JWT_REFRESH_EXPIRES_IN: raw.JWT_REFRESH_EXPIRES_IN ?? '7d',
    PORT: raw.PORT ? Number(raw.PORT) : 3000,
    SYNC_DEFAULT_INTERVAL_MINUTES: raw.SYNC_DEFAULT_INTERVAL_MINUTES
      ? Number(raw.SYNC_DEFAULT_INTERVAL_MINUTES)
      : 5,
    SYNC_SCHEDULER_ENABLED:
      raw.SYNC_SCHEDULER_ENABLED?.toLowerCase() !== 'false',
    DOCUMENT_REVISION_RETENTION: parseRetention(
      raw.DOCUMENT_REVISION_RETENTION,
      'DOCUMENT_REVISION_RETENTION',
      DEFAULT_REVISION_RETENTION,
      'revisions',
    ),
    SYNC_RUN_RETENTION: parseRetention(
      raw.SYNC_RUN_RETENTION,
      'SYNC_RUN_RETENTION',
      DEFAULT_SYNC_RUN_RETENTION,
      'sync runs',
    ),
    NOTIFICATION_RETENTION_DAYS: parseRetention(
      raw.NOTIFICATION_RETENTION_DAYS,
      'NOTIFICATION_RETENTION_DAYS',
      DEFAULT_NOTIFICATION_RETENTION_DAYS,
      'days',
    ),
    GIT_PROVIDER_TYPE: raw.GIT_PROVIDER_TYPE ?? 'local',
    PROJECT_DOCS_BROWSE_ROOT: raw.PROJECT_DOCS_BROWSE_ROOT ?? homedir(),
    PROJECT_DOCS_HOST_MOUNTS: raw.PROJECT_DOCS_HOST_MOUNTS ?? '',
    GITHUB_TOKEN: raw.GITHUB_TOKEN ?? '',
    GITHUB_WEBHOOK_SECRET: raw.GITHUB_WEBHOOK_SECRET ?? '',
  };
}
