import { appendFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { DEMO_EMAIL, DEMO_PASSWORD } from './../prisma/demo-credentials.js';
import { assignProjectRole } from './helpers/roles.js';

const ROADMAP = `# Roadmap

## Active work

| ID | Name | Description | Acceptance check | Status | Owner | Depends on | Pause reason |
|---|---|---|---|---|---|---|---|
| TASK-01 | Work | Work to do. | It works. | TODO | — | — | — |
`;

const entry = (at: string, agent: string, task: string) =>
  `\n## [${at}] | ${agent} | ${task} | DONE\n- Summary: closed ${task}\n- Verify: checked\n`;

/**
 * What the ledger holds is stored by the sync that follows, whoever wrote the file last: a write of PM Hub's
 * own recorded the ledger as seen, and its entry, with any written there since the sync before, was not read
 * until the ledger changed again (Roadmap BUG-37).
 */
describe('Every ledger entry is stored, PM Hub having written the file or not (e2e, Roadmap BUG-37)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let token: string;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    prisma = moduleFixture.get(PrismaService);
    const login = await request(server())
      .post('/auth/login')
      .send({ email: DEMO_EMAIL, password: DEMO_PASSWORD })
      .expect(200);
    token = login.body.accessToken;
  });

  afterEach(async () => {
    await app.close();
  });

  const server = () => app.getHttpServer();
  const auth = () => `Bearer ${token}`;
  const unique = (label: string) =>
    `${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const get = (url: string) =>
    request(server()).get(url).set('Authorization', auth()).expect(200);
  const post = (url: string, body: Record<string, unknown> = {}) =>
    request(server())
      .post(url)
      .set('Authorization', auth())
      .send(body)
      .expect(201);
  const sync = (projectId: string) => post(`/projects/${projectId}/sync`);

  /** A project over a folder of its own with one task, held by a developer agent, read by a sync. */
  async function projectWithTask(ledger = '') {
    const docs = mkdtempSync(path.join(tmpdir(), 'pmhybrid-e2e-mirror-'));
    const ledgerFile = path.join(docs, 'Agentslog.md');
    writeFileSync(path.join(docs, 'Roadmap.md'), ROADMAP, 'utf-8');
    writeFileSync(ledgerFile, `# Agents log\n\n## Entries\n${ledger}`, 'utf-8');
    const projectId = (
      await post('/projects', { name: unique('Mirror E2E'), docsPath: docs })
    ).body.id as string;
    const agent = unique('agent');
    const developerId = (
      await post('/agents', {
        displayName: agent,
        providerType: 'custom',
        ledgerName: agent,
      })
    ).body.id as string;
    await post(`/projects/${projectId}/members`, { actorId: developerId });
    await assignProjectRole(
      server(),
      auth(),
      projectId,
      developerId,
      'DEVELOPER',
    );
    await sync(projectId);
    const [task] = (await get(`/projects/${projectId}/tasks`)).body as {
      id: string;
    }[];
    await post(`/projects/${projectId}/tasks/${task.id}/assign`, {
      actorId: developerId,
    });
    const start = () =>
      post(`/projects/${projectId}/tasks/${task.id}/transition`, {
        status: 'EN_DESARROLLO',
      });
    return { projectId, taskId: task.id, agent, ledgerFile, start };
  }

  const activityOf = async (projectId: string, taskId: string) =>
    (
      (await get(`/projects/${projectId}/tasks/${taskId}`)).body
        .agentLogEvents as { agentName: string; statusWord: string }[]
    ).map((event) => `${event.agentName} | ${event.statusWord}`);

  const stored = (projectId: string) =>
    prisma.agentLogEvent.count({ where: { projectId } });

  it("shows on the task the entry of a move made in PM Hub, though the files don't change again", async () => {
    const { projectId, taskId, agent, start } = await projectWithTask();
    await start();

    await sync(projectId);

    expect(await activityOf(projectId, taskId)).toEqual([
      `${agent} | IN_PROGRESS`,
    ]);
  });

  it('reads an entry written to the ledger just before a move in PM Hub wrote the same file', async () => {
    const { projectId, agent, ledgerFile, start } = await projectWithTask();
    appendFileSync(ledgerFile, entry('2026-10-01T10:00:00Z', agent, 'OLD-7'));
    await start();

    await sync(projectId);

    const untracked = await get(
      `/projects/${projectId}/documents/agentslog/untracked`,
    );
    expect(
      (untracked.body as { externalId: string }[]).map((w) => w.externalId),
    ).toEqual(['OLD-7']);
  });

  it('reads what it had never stored, as a database filled before this holds', async () => {
    const { projectId } = await projectWithTask(
      entry('2026-10-01T10:00:00Z', 'someone', 'TASK-01'),
    );
    await prisma.agentLogEvent.deleteMany({ where: { projectId } });

    await sync(projectId);

    expect(await stored(projectId)).toBe(1);
  });

  it('stores each entry once, however many syncs read it', async () => {
    const twice = entry('2026-10-01T10:00:00Z', 'someone', 'TASK-01');
    const { projectId } = await projectWithTask(twice + twice);

    await sync(projectId);
    await sync(projectId);

    expect(await stored(projectId)).toBe(1);
  });
});
