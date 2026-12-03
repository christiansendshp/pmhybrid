import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { DOCS_COPY_DIR, SCRATCH_PROJECTS_DIR } from '../setup/env';

/**
 * The copies of a demo project's documents the suite's projects point at
 * (`apps/web/e2e/.work/docs/<dir>`), never the repo's own docs/ nor the seed's
 * originals. A test edits them the way an agent or a person edits the file.
 */
export const DEMO_DOCS = {
  website: path.join(DOCS_COPY_DIR, 'website-relaunch'),
  mobile: path.join(DOCS_COPY_DIR, 'mobile-app'),
} as const;

export function readDoc(dir: string, file: 'Roadmap.md' | 'Agentslog.md'): string {
  return readFileSync(path.join(dir, file), 'utf-8');
}

export function writeDoc(dir: string, file: 'Roadmap.md' | 'Agentslog.md', text: string): void {
  writeFileSync(path.join(dir, file), text, 'utf-8');
}

/** Replaces exactly one occurrence of `from` in a document copy (throws otherwise). */
export function editDoc(
  dir: string,
  file: 'Roadmap.md' | 'Agentslog.md',
  from: string,
  to: string,
): void {
  const text = readDoc(dir, file);
  const count = text.split(from).length - 1;
  if (count !== 1) {
    throw new Error(`${file}: expected one "${from}", found ${count}`);
  }
  writeDoc(dir, file, text.replace(from, to));
}

/** An empty folder for a project a test creates, under the suite's scratch root. */
export function newProjectFolder(name: string): string {
  const dir = path.join(SCRATCH_PROJECTS_DIR, name);
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function fileExists(dir: string, file: string): boolean {
  return existsSync(path.join(dir, file));
}

/** A ledger entry in the skill's format, as an agent appends it. */
export function ledgerEntry(entry: {
  at: string;
  agent: string;
  id: string;
  word: string;
  summary: string;
}): string {
  return [
    `## [${entry.at}] | ${entry.agent} | ${entry.id} | ${entry.word}`,
    '',
    `- Summary: ${entry.summary}`,
    '- Files: —',
    '- Verify: —',
    '- Follow-up: —',
  ].join('\n');
}

/** `YYYY-MM-DD` of a day relative to today (UTC). */
export function isoDay(offsetDays: number): string {
  const day = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  return day.toISOString().slice(0, 10);
}
