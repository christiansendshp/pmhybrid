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

const entry = (id: string, type: string, parent?: string, status = 'READY') =>
  [
    `### ${id} — Entry`,
    '',
    '```yaml',
    `id: ${id}`,
    `type: ${type}`,
    `title: Title of ${id}`,
    `status: ${status}`,
    ...(parent ? [`parent: ${parent}`] : []),
    '```',
    '',
  ].join('\n');

const roadmap = (...entries: string[]) =>
  ['# Roadmap', '', '## Plan', '', ...entries].join('\n');

const closing = (id: string) =>
  [
    '# Agents log',
    '',
    '## Entries',
    '',
    `## [2026-12-01T10:00:00Z] | tester | ${id} | DONE | Closed`,
    '- Summary: s',
    '- Verify: v',
    '',
  ].join('\n');

const PHASE = entry('SP-1', 'PHASE');
const EPIC = entry('SE-1', 'EPIC', 'SP-1');
const OPEN_TASK = entry('ST-1', 'TASK', 'SE-1');
const DONE_TASK = entry('ST-1', 'TASK', 'SE-1', 'DONE');
/** A task under no phase or epic, which keeps the document stating a hierarchy. */
const OTHER_PHASE = entry('SP-9', 'PHASE');

interface Structure {
  id: string;
  externalId: string | null;
  name: string;
  phaseId?: string | null;
  deletedAt: string | null;
}

interface TaskView {
  id: string;
  externalId: string;
  phaseId: string | null;
  epicId: string | null;
}

/**
 * The owner asked that whatever line leaves the Roadmap be marked removed and leave the panels: a phase
 * or an epic that left stayed for good, whether or not its work was done (Roadmap GAP-78, ADR-042).
 */
describe('A phase or an epic that leaves the Roadmap (e2e, Roadmap GAP-78)', () => {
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
    const login = await request(app.getHttpServer())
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

  const get = (url: string) =>
    request(server()).get(url).set('Authorization', auth());

  const post = (url: string, body: object = {}) =>
    request(server()).post(url).set('Authorization', auth()).send(body);

  async function project(...entries: string[]) {
    const docsPath = createScratchDocsPath();
    const file = path.join(docsPath, 'Roadmap.md');
    const write = (...next: string[]) =>
      writeFileSync(file, roadmap(...next), 'utf-8');
    write(...entries);
    const created = await post('/projects', {
      name: `Structure removal E2E ${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      docsPath,
    }).expect(201);
    const projectId = created.body.id as string;
    const sync = async () =>
      (await post(`/projects/${projectId}/sync`).expect(201)).body
        .summary as Record<string, number>;
    await sync();
    return { projectId, docsPath, write, sync };
  }

  const list = async (
    projectId: string,
    kind: 'phases' | 'epics',
    query = '',
  ) =>
    (await get(`/projects/${projectId}/${kind}${query}`).expect(200))
      .body as Structure[];

  const named = async (
    projectId: string,
    kind: 'phases' | 'epics',
    query = '',
  ) =>
    (await list(projectId, kind, query)).map((item) => item.externalId).sort();

  const taskOf = async (projectId: string, externalId: string) =>
    (
      (await get(`/projects/${projectId}/tasks`).expect(200)).body as TaskView[]
    ).find((task) => task.externalId === externalId)!;

  describe('with work still open', () => {
    async function epicGone() {
      const p = await project(PHASE, EPIC, OPEN_TASK);
      const [epic] = await list(p.projectId, 'epics');
      p.write(PHASE, OPEN_TASK);
      const summary = await p.sync();
      return { ...p, epic, summary };
    }

    it('takes the epic out of the lists and lists it as removed', async () => {
      const { projectId, summary } = await epicGone();

      expect([
        summary.structureRemoved,
        await named(projectId, 'epics'),
        await named(projectId, 'epics', '?removed=true'),
      ]).toEqual([1, [], ['SE-1']]);
    });

    it('leaves nothing pointing to it', async () => {
      const { projectId } = await epicGone();

      expect(await taskOf(projectId, 'ST-1')).toMatchObject({ epicId: null });
    });

    it('takes it out of the progress view', async () => {
      const { projectId } = await epicGone();

      const progress = await get(`/projects/${projectId}/progress`).expect(200);

      expect([progress.body.phases[0].epics, progress.body.epics]).toEqual([
        [],
        [],
      ]);
    });

    it('says in the audit trail why it went', async () => {
      const { epic } = await epicGone();

      const event = await prisma.auditEvent.findFirst({
        where: { entityType: 'Epic', entityId: epic.id, operation: 'DELETE' },
      });

      expect(event).toMatchObject({
        origin: 'SYNC',
        newValue: { reason: 'its entry left the Roadmap' },
      });
    });

    it('neither opens it nor lets anything new point to it', async () => {
      const { projectId, epic } = await epicGone();

      const page = await get(`/projects/${projectId}/epics/${epic.id}`);
      const task = await post(`/projects/${projectId}/tasks`, {
        name: 'Under a removed epic',
        epicId: epic.id,
      });
      const template = await post(`/projects/${projectId}/templates`, {
        name: 'Under a removed epic',
        order: 1,
        epicId: epic.id,
      });

      expect([page.status, task.status, template.status]).toEqual([
        404, 400, 400,
      ]);
    });

    it('does nothing more on the next run', async () => {
      const { sync } = await epicGone();

      expect(await sync()).toMatchObject({
        structureRemoved: 0,
        structureRestored: 0,
      });
    });

    it('tells the other members, by the count of phases and epics (Roadmap GAP-80)', async () => {
      const p = await project(PHASE, EPIC, OPEN_TASK, OTHER_PHASE);
      const email = `structure-member-${Date.now()}@pmhybrid.local`;
      const created = await post('/users', {
        displayName: 'Structure reader',
        email,
        password: 'password123',
      }).expect(201);
      await post(`/projects/${p.projectId}/members`, {
        actorId: created.body.id,
      }).expect(201);
      const login = await request(server())
        .post('/auth/login')
        .send({ email, password: 'password123' })
        .expect(200);

      p.write(OPEN_TASK, OTHER_PHASE);
      await p.sync();

      const told = await request(server())
        .get('/notifications')
        .set('Authorization', `Bearer ${login.body.accessToken}`)
        .expect(200);
      expect(
        told.body
          .filter(
            (notification: { type: string }) =>
              notification.type === 'ROADMAP_ROWS_REMOVED',
          )
          .map((notification: { payload: object }) => notification.payload),
      ).toMatchObject([{ tasksRemoved: 0, structureRemoved: 2 }]);
    });

    it('removes a phase and the epic under it together', async () => {
      const p = await project(PHASE, EPIC, OPEN_TASK, OTHER_PHASE);

      p.write(OPEN_TASK, OTHER_PHASE);
      const summary = await p.sync();

      expect([
        summary.structureRemoved,
        await named(p.projectId, 'phases'),
        await named(p.projectId, 'phases', '?removed=true'),
        await taskOf(p.projectId, 'ST-1'),
      ]).toEqual([
        2,
        ['SP-9'],
        ['SP-1'],
        expect.objectContaining({ phaseId: null, epicId: null }),
      ]);
    });
  });

  describe('coming back', () => {
    it('brings both back with what hung from them when their entries return', async () => {
      const p = await project(PHASE, EPIC, OPEN_TASK, OTHER_PHASE);
      const phase = (await list(p.projectId, 'phases')).find(
        (item) => item.externalId === 'SP-1',
      )!;
      const [epic] = await list(p.projectId, 'epics');
      const template = await post(`/projects/${p.projectId}/templates`, {
        name: 'Made in the app',
        order: 1,
        epicId: epic.id,
      }).expect(201);
      p.write(OPEN_TASK, OTHER_PHASE);
      await p.sync();

      p.write(PHASE, EPIC, OPEN_TASK, OTHER_PHASE);
      const summary = await p.sync();

      expect({
        restored: summary.structureRestored,
        epicPhase: (await list(p.projectId, 'epics'))[0].phaseId,
        task: await taskOf(p.projectId, 'ST-1'),
        template: (
          await prisma.template.findUniqueOrThrow({
            where: { id: template.body.id },
          })
        ).epicId,
      }).toEqual({
        restored: 2,
        epicPhase: phase.id,
        task: expect.objectContaining({ phaseId: phase.id, epicId: epic.id }),
        template: epic.id,
      });
    });

    it('brings it back when the ledger closes it after it left', async () => {
      const p = await project(PHASE, EPIC, OPEN_TASK);
      p.write(PHASE, OPEN_TASK);
      await p.sync();

      writeFileSync(
        path.join(p.docsPath, 'Agentslog.md'),
        closing('SE-1'),
        'utf-8',
      );
      const summary = await p.sync();
      await p.sync();

      expect([
        summary.structureRestored,
        await named(p.projectId, 'epics'),
        (await taskOf(p.projectId, 'ST-1')).epicId,
      ]).toEqual([1, ['SE-1'], (await list(p.projectId, 'epics'))[0].id]);
    });

    it('brings back what the removal let go when its work is finished after it went', async () => {
      const p = await project(PHASE, EPIC, OPEN_TASK, OTHER_PHASE);
      p.write(OTHER_PHASE);
      await p.sync();

      writeFileSync(
        path.join(p.docsPath, 'Agentslog.md'),
        closing('ST-1'),
        'utf-8',
      );
      const summary = await p.sync();
      const task = await taskOf(p.projectId, 'ST-1');

      expect({
        restored: summary.structureRestored,
        phases: await named(p.projectId, 'phases'),
        epics: await named(p.projectId, 'epics'),
        task: [task.phaseId === null, task.epicId === null],
      }).toEqual({
        restored: 2,
        phases: ['SP-1', 'SP-9'],
        epics: ['SE-1'],
        task: [false, false],
      });
    });

    it('does not bring it back while some of the work it held is open', async () => {
      const p = await project(
        PHASE,
        EPIC,
        OPEN_TASK,
        entry('ST-2', 'TASK', 'SE-1'),
      );
      p.write(PHASE, entry('ST-2', 'TASK', 'SE-1'));
      await p.sync();

      writeFileSync(
        path.join(p.docsPath, 'Agentslog.md'),
        closing('ST-1'),
        'utf-8',
      );
      await p.sync();

      expect(await named(p.projectId, 'epics')).toEqual([]);
    });
  });

  describe('with its work done', () => {
    it('keeps an epic whose tasks are all done', async () => {
      const p = await project(PHASE, EPIC, DONE_TASK);

      p.write(PHASE, DONE_TASK);
      const summary = await p.sync();

      expect([
        summary.structureRemoved,
        await named(p.projectId, 'epics'),
      ]).toEqual([0, ['SE-1']]);
    });

    it('keeps an epic the ledger says is done', async () => {
      const p = await project(PHASE, EPIC, OPEN_TASK);
      writeFileSync(
        path.join(p.docsPath, 'Agentslog.md'),
        closing('SE-1'),
        'utf-8',
      );

      p.write(PHASE, OPEN_TASK);
      await p.sync();

      expect(await named(p.projectId, 'epics')).toEqual(['SE-1']);
    });

    it('does not ask again when work under it is opened later', async () => {
      const p = await project(PHASE, EPIC, DONE_TASK);
      p.write(PHASE, DONE_TASK);
      await p.sync();

      p.write(PHASE, OPEN_TASK);
      await p.sync();
      await p.sync();

      expect(await named(p.projectId, 'epics')).toEqual(['SE-1']);
    });

    it('judges it again once its entry has been back', async () => {
      const p = await project(PHASE, EPIC, DONE_TASK);
      p.write(PHASE, DONE_TASK);
      await p.sync();
      p.write(PHASE, EPIC, OPEN_TASK);
      await p.sync();

      p.write(PHASE, OPEN_TASK);
      await p.sync();

      expect(await named(p.projectId, 'epics')).toEqual([]);
    });
  });

  describe('what is never removed', () => {
    it('keeps an epic whose entry cannot be read', async () => {
      const p = await project(PHASE, EPIC, OPEN_TASK);

      p.write(PHASE, EPIC.replace('title:', 'title: broken: '), OPEN_TASK);
      await p.sync();

      expect(await named(p.projectId, 'epics')).toEqual(['SE-1']);
    });

    it('keeps everything when the document states nothing at all', async () => {
      const p = await project(PHASE, EPIC, OPEN_TASK);

      writeFileSync(
        path.join(p.docsPath, 'Roadmap.md'),
        '# Roadmap\n\nNothing here yet.\n',
        'utf-8',
      );
      await p.sync();

      expect([
        await named(p.projectId, 'phases'),
        await named(p.projectId, 'epics'),
      ]).toEqual([['SP-1'], ['SE-1']]);
    });

    it('keeps a phase made in the app', async () => {
      const p = await project(PHASE, EPIC, OPEN_TASK);
      await post(`/projects/${p.projectId}/phases`, {
        name: 'Made in the app',
        order: 9,
      }).expect(201);

      p.write(OTHER_PHASE, OPEN_TASK);
      await p.sync();

      expect(await named(p.projectId, 'phases')).toEqual(['SP-9', null]);
    });
  });
});
