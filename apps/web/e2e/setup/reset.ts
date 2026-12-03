import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import {
  API_DIR,
  DOCS_COPY_DIR,
  E2E_DATABASE_URL,
  REPO_ROOT,
  SCRATCH_PROJECTS_DIR,
  SEED_DEMO_DOCS_DIR,
  assertE2eDatabase,
} from './env';
import {
  CREATED_PERSONAS,
  MOBILE,
  PERSONAS,
  SEEDED_EMAILS,
  SELF,
  WEBSITE,
} from '../personas/personas';

/**
 * Leaves the suite's database in a known state (Roadmap TEST-02b), whatever the
 * specs before did and in whatever order they ran.
 *
 * A re-seed alone is not a reset: the seed upserts with `update: {}`, a removed
 * member is a soft delete, a deactivated actor stays deactivated and role
 * permissions are only ever added (docs/features/known-limitations.md). So the
 * data is wiped first, then seeded, then the demo documents are copied:
 *
 * 1. every table is truncated except the migrations, the actors (with their
 *    credentials and agent profiles) and the role/permission catalog — the
 *    actors stay so that a session opened before the reset still signs in;
 * 2. actors the specs created are deleted, the kept ones are reactivated and
 *    their agent profiles put back to the seed's defaults; roles the specs
 *    created are deleted, and the seed grants the system roles their default
 *    permissions again on empty tables (so an edited role is exactly the
 *    catalog's again);
 * 3. `prisma db seed` recreates the three projects, their tasks and the demo
 *    documents under apps/api/prisma/demo-projects/;
 * 4. those documents (and pmhybrid-self's Roadmap and Agentslog) are copied into
 *    the suite's scratch folder and the projects are pointed at the copies: no
 *    test writes back into the repo's docs/ or into the dev database's demo files;
 * 5. with `keepPersonas`, the personas keep their project roles (the setup
 *    project gives them through the UI the first time; a spec-level reset puts
 *    the same grants back directly, to keep the sessions it saved valid).
 *
 * Refuses any database but `pmhybrid_e2e_ui`.
 */
export interface ResetOptions {
  /** Keep the personas (and their grants); false deletes them too, for the setup project to recreate. */
  keepPersonas: boolean;
  /** Print what it does. */
  verbose?: boolean;
}

const KEPT_TABLES = new Set([
  '_prisma_migrations',
  'Actor',
  'UserCredential',
  'AgentProfile',
  'Role',
  'Permission',
]);

const SEEDED_NAMES: Record<string, string> = {
  'demo-human@pmhybrid.local': 'Demo Human',
  'demo-agent@pmhybrid.local': 'Demo Agent',
  'ana@pmhybrid.local': 'Ana García',
  'codex@pmhybrid.local': 'Codex',
};

// The Prisma client lives in apps/api (pnpm keeps each package's dependencies apart).
const apiRequire = createRequire(path.join(API_DIR, 'package.json'));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PrismaClient, Prisma } = apiRequire('@prisma/client') as typeof import('@prisma/client');

export async function resetE2eDatabase(options: ResetOptions): Promise<void> {
  assertE2eDatabase(E2E_DATABASE_URL);
  const log = (message: string) => options.verbose && console.log(`[reset] ${message}`);
  const prisma = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
  try {
    const tables = await prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
    const toTruncate = tables.map((t) => t.tablename).filter((name) => !KEPT_TABLES.has(name));
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE ${toTruncate.map((name) => `"${name}"`).join(', ')} RESTART IDENTITY CASCADE`,
    );
    log(`truncated ${toTruncate.length} tables`);

    await prisma.role.deleteMany({ where: { isSystem: false } });

    const keep = [...SEEDED_EMAILS];
    if (options.keepPersonas) keep.push(...CREATED_PERSONAS.map((p) => p.email));
    const gone = await prisma.actor.findMany({
      where: { OR: [{ email: null }, { email: { notIn: keep } }] },
      select: { id: true },
    });
    const goneIds = gone.map((a) => a.id);
    await prisma.userCredential.deleteMany({ where: { actorId: { in: goneIds } } });
    await prisma.agentProfile.deleteMany({ where: { actorId: { in: goneIds } } });
    await prisma.actor.deleteMany({ where: { id: { in: goneIds } } });
    log(`deleted ${goneIds.length} actors the specs created`);

    await prisma.actor.updateMany({
      data: { isActive: true, summaryFrequency: 'WEEKLY', summaryLastSentAt: null },
    });
    for (const [email, displayName] of Object.entries(SEEDED_NAMES)) {
      await prisma.actor.updateMany({ where: { email }, data: { displayName } });
    }
    if (options.keepPersonas) {
      for (const persona of CREATED_PERSONAS) {
        await prisma.actor.updateMany({
          where: { email: persona.email },
          data: { displayName: persona.displayName },
        });
      }
    }
    await prisma.agentProfile.updateMany({
      data: {
        providerType: 'custom',
        modelName: null,
        configJson: Prisma.DbNull,
        stageRole: 'BOTH',
      },
    });

    execSync('pnpm --filter api exec prisma db seed', {
      cwd: REPO_ROOT,
      env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL },
      stdio: options.verbose ? 'inherit' : 'pipe',
    });
    log('seeded');

    rmSync(DOCS_COPY_DIR, { recursive: true, force: true });
    rmSync(SCRATCH_PROJECTS_DIR, { recursive: true, force: true });
    mkdirSync(SCRATCH_PROJECTS_DIR, { recursive: true });
    const copies: [string, string][] = [
      [WEBSITE.id, 'website-relaunch'],
      [MOBILE.id, 'mobile-app'],
    ];
    for (const [projectId, dirName] of copies) {
      const target = path.join(DOCS_COPY_DIR, dirName);
      cpSync(path.join(SEED_DEMO_DOCS_DIR, dirName), target, { recursive: true });
      await prisma.project.update({ where: { id: projectId }, data: { docsPath: target } });
    }
    const selfTarget = path.join(DOCS_COPY_DIR, 'pmhybrid-self');
    mkdirSync(selfTarget, { recursive: true });
    for (const file of ['Roadmap.md', 'Agentslog.md']) {
      cpSync(path.join(REPO_ROOT, 'docs', file), path.join(selfTarget, file));
    }
    await prisma.project.update({ where: { id: SELF.id }, data: { docsPath: selfTarget } });
    log(`documents copied to ${DOCS_COPY_DIR}`);

    if (options.keepPersonas) {
      await grantPersonas(prisma);
      log('personas granted their project roles');
    }
  } finally {
    await prisma.$disconnect();
  }
}

type Client = InstanceType<typeof PrismaClient>;

async function grantPersonas(prisma: Client): Promise<void> {
  const roles = await prisma.role.findMany({ where: { scope: 'PROJECT' } });
  const roleId = new Map(roles.map((r) => [r.name, r.id]));
  for (const persona of Object.values(PERSONAS)) {
    const actor = await prisma.actor.findUnique({ where: { email: persona.email } });
    if (!actor) continue;
    for (const [projectId, roleName] of Object.entries(persona.grants)) {
      await prisma.projectMember.upsert({
        where: { projectId_actorId: { projectId, actorId: actor.id } },
        update: { isActive: true },
        create: { projectId, actorId: actor.id },
      });
      await prisma.actorRole.create({
        data: { actorId: actor.id, roleId: roleId.get(roleName)!, projectId },
      });
    }
  }
}

if (require.main === module) {
  const keepPersonas = !process.argv.includes('--full');
  resetE2eDatabase({ keepPersonas, verbose: true }).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
