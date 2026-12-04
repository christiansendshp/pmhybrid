import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { DEMO_EMAIL, DEMO_PASSWORD } from './../prisma/demo-credentials.js';
import { createScratchDocsPath } from './helpers/scratch-docs.js';

interface LedgerEntry {
  at: string;
  task: string;
  word: string;
  lines?: string[];
}

const ledger = (...entries: LedgerEntry[]) =>
  [
    '# Agents log',
    '',
    '## Entries',
    '',
    ...entries.flatMap((entry) => [
      `## [${entry.at}] | tester | ${entry.task} | ${entry.word}`,
      '',
      '- Summary: s',
      '- Verify: v',
      ...(entry.lines ?? []),
      '',
    ]),
  ].join('\n');

const roadmap = (...ids: string[]) =>
  [
    '# Roadmap',
    '',
    '## Active work',
    '',
    '| ID | Outcome | Acceptance check | Status | Owner | Depends on |',
    '| --- | --- | --- | --- | --- | --- |',
    ...ids.map((id) => `| ${id} | Work ${id} | check | IN PROGRESS | — | — |`),
    '',
    '## Near term',
    '',
    '| ID | Outcome | Acceptance check | Status | Depends on |',
    '| --- | --- | --- | --- | --- |',
    '| — | — | — | — | — |',
    '',
    '## Blocked',
    '',
    '| ID | Blocker | Needed decision or event | Owner |',
    '| --- | --- | --- | --- |',
    '| — | — | — | — |',
    '',
  ].join('\n');

/** The stage words of the ledger are read and kept, and BR-003's terminal word stays the exact DONE (Roadmap TASK-06). */
describe('Stage words of the ledger (e2e, Roadmap TASK-06)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let ownerToken: string;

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
    ownerToken = login.body.accessToken;
  });

  afterEach(async () => {
    await app.close();
  });

  const server = () => app.getHttpServer();
  const auth = () => `Bearer ${ownerToken}`;
  const unique = (label: string) =>
    `${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

  async function project(docs: { roadmap: string; entries: LedgerEntry[] }) {
    const docsPath = createScratchDocsPath();
    writeFileSync(path.join(docsPath, 'Roadmap.md'), docs.roadmap, 'utf-8');
    writeFileSync(
      path.join(docsPath, 'Agentslog.md'),
      ledger(...docs.entries),
      'utf-8',
    );
    const created = await request(server())
      .post('/projects')
      .set('Authorization', auth())
      .send({ name: unique('Stage words E2E'), docsPath })
      .expect(201);
    return { projectId: created.body.id as string, docsPath };
  }

  const sync = (projectId: string) =>
    request(server())
      .post(`/projects/${projectId}/sync`)
      .set('Authorization', auth());

  const events = async (projectId: string) =>
    Object.fromEntries(
      (await prisma.agentLogEvent.findMany({ where: { projectId } })).map(
        (event) => [
          `${event.taskExternalId}|${event.statusWord}`,
          {
            canonicalStatus: event.canonicalStatus,
            statusQualifier: event.statusQualifier,
            handoffTo: event.handoffTo,
            reviewResult: event.reviewResult,
          },
        ],
      ),
    );

  const entries: LedgerEntry[] = [
    { at: '2026-10-13T10:00:00Z', task: 'SW-1', word: 'IN_PROGRESS' },
    {
      at: '2026-10-13T10:05:00Z',
      task: 'SW-1',
      word: 'REVIEW',
      lines: ['- Handoff: qa-agent'],
    },
    {
      at: '2026-10-13T10:10:00Z',
      task: 'SW-7',
      word: 'REVIEW',
      lines: ['- Review: FAIL - the edge case'],
    },
    {
      at: '2026-10-13T10:00:00Z',
      task: 'SW-2',
      word: 'IN_PROGRESS (revisión, 3 correcciones)',
    },
    { at: '2026-10-13T10:00:00Z', task: 'SW-3', word: 'DONE (2 de 3 partes)' },
    { at: '2026-10-13T10:00:00Z', task: 'SW-4', word: 'HALLAZGO' },
    { at: '2026-10-13T10:00:00Z', task: 'SW-8', word: 'EN CURSO' },
  ];

  it('stores what each word says, its qualifier and the handoff and review lines, and OTHER for a word it does not know', async () => {
    const { projectId } = await project({
      roadmap: roadmap('SW-1', 'SW-2', 'SW-3', 'SW-4', 'SW-7', 'SW-8'),
      entries,
    });

    await sync(projectId).expect(201);

    expect(await events(projectId)).toEqual({
      'SW-1|IN_PROGRESS': {
        canonicalStatus: 'IN_PROGRESS',
        statusQualifier: null,
        handoffTo: null,
        reviewResult: null,
      },
      'SW-1|REVIEW': {
        canonicalStatus: 'REVIEW',
        statusQualifier: null,
        handoffTo: 'qa-agent',
        reviewResult: null,
      },
      'SW-7|REVIEW': {
        canonicalStatus: 'REVIEW',
        statusQualifier: null,
        handoffTo: null,
        reviewResult: 'FAIL',
      },
      'SW-2|IN_PROGRESS (revisión, 3 correcciones)': {
        canonicalStatus: 'IN_PROGRESS',
        statusQualifier: 'revisión, 3 correcciones',
        handoffTo: null,
        reviewResult: null,
      },
      'SW-3|DONE (2 de 3 partes)': {
        canonicalStatus: 'DONE_PARTIAL',
        statusQualifier: '2 de 3 partes',
        handoffTo: null,
        reviewResult: null,
      },
      'SW-4|HALLAZGO': {
        canonicalStatus: 'FINDING',
        statusQualifier: null,
        handoffTo: null,
        reviewResult: null,
      },
      'SW-8|EN CURSO': {
        canonicalStatus: 'OTHER',
        statusQualifier: null,
        handoffTo: null,
        reviewResult: null,
      },
    });
  });

  it('keeps the handoff and the review result of the two review entries apart', async () => {
    const { projectId } = await project({
      roadmap: roadmap('SW-1', 'SW-7'),
      entries,
    });

    await sync(projectId).expect(201);

    const reviews = await prisma.agentLogEvent.findMany({
      where: { projectId, statusWord: 'REVIEW' },
      orderBy: { timestampFromLog: 'asc' },
    });
    expect(
      reviews.map((event) => [event.handoffTo, event.reviewResult]),
    ).toEqual([
      ['qa-agent', null],
      [null, 'FAIL'],
    ]);
  });

  it('classifies the entries that were read before, on the next sync, and a third sync changes nothing', async () => {
    const { projectId } = await project({
      roadmap: roadmap('SW-1', 'SW-2', 'SW-3', 'SW-4', 'SW-7', 'SW-8'),
      entries,
    });
    await sync(projectId).expect(201);
    const classified = await events(projectId);
    // What the events of a project read before this existed look like.
    await prisma.agentLogEvent.updateMany({
      where: { projectId },
      data: { canonicalStatus: null, statusQualifier: null },
    });

    await sync(projectId).expect(201);
    const restored = await events(projectId);
    await sync(projectId).expect(201);

    expect(restored).toEqual(classified);
    expect(await events(projectId)).toEqual(restored);
  });

  describe('BR-003: a row that disappears is completed only by the exact word DONE', () => {
    it('does not complete a task whose row went with only a partial close in the ledger: it is removed instead', async () => {
      const { projectId, docsPath } = await project({
        roadmap: roadmap('SW-5', 'SW-6'),
        entries: [
          { at: '2026-10-13T10:00:00Z', task: 'SW-5', word: 'DONE parcial' },
          { at: '2026-10-13T10:00:00Z', task: 'SW-6', word: 'DONE' },
        ],
      });
      await sync(projectId).expect(201);
      writeFileSync(path.join(docsPath, 'Roadmap.md'), roadmap(), 'utf-8');

      const run = await sync(projectId).expect(201);

      expect(run.body.summary).toMatchObject({
        completedViaRemoval: 1,
        tasksRemoved: 1,
      });
      const tasks = await prisma.task.findMany({ where: { projectId } });
      const outcome = Object.fromEntries(
        tasks.map((task) => [
          task.externalId,
          [task.status === 'TERMINADA', task.removalCause],
        ]),
      );
      expect(outcome).toEqual({
        'SW-5': [false, 'ROADMAP'],
        'SW-6': [true, null],
      });
    });
  });

  describe('the words of the ledger, listed (Roadmap TASK-30)', () => {
    const words = (projectId: string) =>
      request(server())
        .get(`/projects/${projectId}/documents/agentslog/words`)
        .set('Authorization', auth());

    it('lists each distinct word with its status, how many entries carry it and an example qualifier, the unknown words first', async () => {
      const { projectId } = await project({
        roadmap: roadmap('SW-1', 'SW-2', 'SW-3', 'SW-4', 'SW-7', 'SW-8'),
        entries: [
          ...entries,
          { at: '2026-10-13T11:00:00Z', task: 'SW-8', word: 'EN CURSO' },
          { at: '2026-10-13T11:05:00Z', task: 'SW-9', word: 'BLOQUEADO_PO' },
        ],
      });
      await sync(projectId).expect(201);

      const res = await words(projectId).expect(200);

      expect(
        (
          res.body as {
            word: string;
            canonicalStatus: string;
            entries: number;
            qualifier: string | null;
          }[]
        ).map((row) => [row.word, row.canonicalStatus, row.entries, row.qualifier]),
      ).toEqual([
        ['EN CURSO', 'OTHER', 2, null],
        ['REVIEW', 'REVIEW', 2, null],
        ['BLOQUEADO_PO', 'BLOCKED', 1, 'PO'],
        ['DONE (2 de 3 partes)', 'DONE_PARTIAL', 1, '2 de 3 partes'],
        ['HALLAZGO', 'FINDING', 1, null],
        ['IN_PROGRESS', 'IN_PROGRESS', 1, null],
        [
          'IN_PROGRESS (revisión, 3 correcciones)',
          'IN_PROGRESS',
          1,
          'revisión, 3 correcciones',
        ],
      ]);
    });

    it('is empty for a project whose ledger has no entries', async () => {
      const { projectId } = await project({ roadmap: roadmap(), entries: [] });
      await sync(projectId).expect(201);

      const res = await words(projectId).expect(200);

      expect(res.body).toEqual([]);
    });

    it('is refused to someone who is not a member of the project', async () => {
      const { projectId } = await project({ roadmap: roadmap(), entries: [] });
      const email = `${unique('outsider')}@pmhybrid.local`;
      await request(server())
        .post('/users')
        .set('Authorization', auth())
        .send({ displayName: 'Outsider', email, password: 'password123' })
        .expect(201);
      const login = await request(server())
        .post('/auth/login')
        .send({ email, password: 'password123' })
        .expect(200);

      await request(server())
        .get(`/projects/${projectId}/documents/agentslog/words`)
        .set('Authorization', `Bearer ${login.body.accessToken}`)
        .expect(403);
    });
  });
});
