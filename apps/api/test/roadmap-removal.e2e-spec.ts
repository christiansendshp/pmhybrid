import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { DEMO_EMAIL, DEMO_PASSWORD } from './../prisma/demo-credentials.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { createScratchDocsPath } from './helpers/scratch-docs.js';

interface Row {
  id: string;
  status?: string;
  dependsOn?: string;
}

const line = ({ id, status = 'TODO', dependsOn = '—' }: Row) =>
  `| ${id} | Work ${id} | Work to do on ${id}. | It works. | ${status} | — | ${dependsOn} | — |`;

const roadmap = (...rows: Row[]) =>
  [
    '# Roadmap',
    '',
    '## Active work',
    '',
    '| ID | Name | Description | Acceptance check | Status | Owner | Depends on | Pause reason |',
    '|---|---|---|---|---|---|---|---|',
    ...(rows.length > 0
      ? rows.map(line)
      : ['| — | — | — | — | — | — | — | — |']),
    '',
    '<!-- context:end -->',
    '',
    '## Near term',
    '',
    '| ID | Name | Acceptance check | Status | Depends on |',
    '|---|---|---|---|---|',
    '| — | — | — | TODO | — |',
    '',
  ].join('\n');

const entry = (at: string, id: string, status: string) =>
  [
    '',
    `## [${at}] | tester | ${id} | ${status} | Work ${id}`,
    '- Summary: s',
    '- Verify: v',
    '',
  ].join('\n');

const ledger = (...entries: string[]) =>
  `# Agents log\n\n## Entries\n${entries.join('')}`;

/**
 * A line that leaves the Roadmap, with nothing in the ledger saying the work was done, takes its task out of
 * every view and leaves it listed as ELIMINADA; the line, or a closing entry, brings it back (Roadmap GAP-77,
 * BR-003, ADR-041).
 */
describe('Rows that leave the Roadmap (e2e, Roadmap GAP-77)', () => {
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
  const auth = (token = ownerToken) => `Bearer ${token}`;
  const unique = (label: string) =>
    `${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

  const roadmapFile = (docsPath: string) => path.join(docsPath, 'Roadmap.md');
  const ledgerFile = (docsPath: string) => path.join(docsPath, 'Agentslog.md');
  const readRoadmap = (docsPath: string) =>
    readFileSync(roadmapFile(docsPath), 'utf-8');
  const writeRows = (docsPath: string, ...rows: Row[]) =>
    writeFileSync(roadmapFile(docsPath), roadmap(...rows), 'utf-8');

  const sync = async (projectId: string) =>
    (
      await request(server())
        .post(`/projects/${projectId}/sync`)
        .set('Authorization', auth())
        .expect(201)
    ).body.summary as Record<string, number>;

  async function project(rows: Row[], entries: string[] = []) {
    const docsPath = createScratchDocsPath();
    writeRows(docsPath, ...rows);
    writeFileSync(ledgerFile(docsPath), ledger(...entries), 'utf-8');
    const created = await request(server())
      .post('/projects')
      .set('Authorization', auth())
      .send({ name: unique('Removal by row E2E'), docsPath })
      .expect(201);
    const projectId = created.body.id as string;
    await sync(projectId);
    return { projectId, docsPath };
  }

  const taskOf = (projectId: string, externalId: string) =>
    prisma.task.findFirstOrThrow({ where: { projectId, externalId } });

  /** R-1 in development and R-2 waiting, then the row of R-1 taken out of the Roadmap and synced. */
  async function oneRowGone() {
    const made = await project(
      [{ id: 'R-1', status: 'IN_PROGRESS' }, { id: 'R-2' }],
      [entry('2026-10-20T10:00:00Z', 'R-1', 'IN_PROGRESS')],
    );
    writeRows(made.docsPath, { id: 'R-2' });
    const summary = await sync(made.projectId);
    const task = await taskOf(made.projectId, 'R-1');
    return { ...made, summary, task };
  }

  const removedRows = async (projectId: string) =>
    (
      await request(server())
        .get(`/projects/${projectId}/task-table?status=ELIMINADA`)
        .set('Authorization', auth())
        .expect(200)
    ).body as {
      total: number;
      items: {
        externalId: string;
        status: string;
        removalCause: string;
        deletedAt: string;
      }[];
    };

  async function member(projectId: string) {
    const email = `${unique('removal-member')}@pmhybrid.local`;
    const created = await request(server())
      .post('/users')
      .set('Authorization', auth())
      .send({ displayName: 'Row holder', email, password: 'password123' })
      .expect(201);
    await request(server())
      .post(`/projects/${projectId}/members`)
      .set('Authorization', auth())
      .send({ actorId: created.body.id })
      .expect(201);
    const login = await request(server())
      .post('/auth/login')
      .send({ email, password: 'password123' })
      .expect(200);
    return {
      id: created.body.id as string,
      token: login.body.accessToken as string,
    };
  }

  const assign = (projectId: string, taskId: string, actorId: string) =>
    request(server())
      .post(`/projects/${projectId}/tasks/${taskId}/assign`)
      .set('Authorization', auth())
      .send({ actorId })
      .expect(201);

  const removeInApp = (projectId: string, taskId: string) =>
    request(server())
      .delete(`/projects/${projectId}/tasks/${taskId}`)
      .set('Authorization', auth())
      .expect(200);

  describe('a row that leaves with nothing in the ledger closing it', () => {
    it('removes the task, keeping the status it had, and raises no question', async () => {
      const { summary, task } = await oneRowGone();

      expect(summary).toMatchObject({
        tasksRemoved: 1,
        completedViaRemoval: 0,
        conflictsRaised: 0,
      });
      expect(task).toMatchObject({
        status: 'EN_DESARROLLO',
        removalCause: 'ROADMAP',
        roadmapTable: null,
        deletedAt: expect.any(Date),
      });
    });

    it('takes the task off the board, the table and its own page', async () => {
      const { projectId, task } = await oneRowGone();

      const board = await request(server())
        .get(`/projects/${projectId}/tasks`)
        .set('Authorization', auth())
        .expect(200);
      const table = await request(server())
        .get(`/projects/${projectId}/task-table`)
        .set('Authorization', auth())
        .expect(200);
      await request(server())
        .get(`/projects/${projectId}/tasks/${task.id}`)
        .set('Authorization', auth())
        .expect(404);

      const idsOf = (cards: { externalId: string }[]) =>
        cards.map((card) => card.externalId);
      expect([idsOf(board.body), idsOf(table.body.items)]).toEqual([
        ['R-2'],
        ['R-2'],
      ]);
    });

    it('lists it, and only it, when the table is asked for the removed tasks', async () => {
      const { projectId } = await oneRowGone();

      const listed = await removedRows(projectId);

      expect(listed.total).toBe(1);
      expect(listed.items).toMatchObject([
        {
          externalId: 'R-1',
          status: 'EN_DESARROLLO',
          removalCause: 'ROADMAP',
          deletedAt: expect.any(String),
        },
      ]);
    });

    it('records in the audit trail that its row left', async () => {
      const { projectId, task } = await oneRowGone();

      const audit = await request(server())
        .get(
          `/projects/${projectId}/audit?entityType=Task&entityId=${task.id}&operation=DELETE`,
        )
        .set('Authorization', auth())
        .expect(200);

      expect(audit.body).toMatchObject([
        { origin: 'SYNC', newValue: { reason: 'its row left the Roadmap' } },
      ]);
    });

    it('does nothing more about it on the next sync', async () => {
      const { projectId } = await oneRowGone();

      const again = await sync(projectId);

      expect(again).toMatchObject({
        tasksRemoved: 0,
        tasksRestored: 0,
        conflictsRaised: 0,
      });
    });

    it('closes a question an earlier version had left open about it', async () => {
      const { projectId, docsPath } = await project([
        { id: 'R-1' },
        { id: 'R-2' },
      ]);
      const task = await taskOf(projectId, 'R-1');
      const left = await prisma.conflict.create({
        data: {
          projectId,
          kind: 'ROADMAP_ROW_DISAPPEARED_NO_TERMINAL_LOG',
          entityType: 'Task',
          entityId: task.id,
          localVersion: {
            externalId: 'R-1',
            status: 'PENDIENTE',
            roadmapTable: 'ACTIVE',
          },
        },
      });
      writeRows(docsPath, { id: 'R-2' });

      await sync(projectId);

      expect(
        await prisma.conflict.findUniqueOrThrow({ where: { id: left.id } }),
      ).toMatchObject({
        resolutionStrategy: 'DISMISSED',
        resolvedAt: expect.any(Date),
      });
    });

    it('leaves alone a task a person had already kept without its row', async () => {
      const { projectId, docsPath } = await project([
        { id: 'R-1' },
        { id: 'R-2' },
      ]);
      const task = await taskOf(projectId, 'R-1');
      const asked = await prisma.conflict.create({
        data: {
          projectId,
          kind: 'ROADMAP_ROW_DISAPPEARED_NO_TERMINAL_LOG',
          entityType: 'Task',
          entityId: task.id,
          localVersion: {
            externalId: 'R-1',
            status: 'PENDIENTE',
            roadmapTable: 'ACTIVE',
          },
        },
      });
      writeRows(docsPath, { id: 'R-2' });
      await request(server())
        .post(`/projects/${projectId}/conflicts/${asked.id}/resolve`)
        .set('Authorization', auth())
        .send({ strategy: 'KEEP_LOCAL' })
        .expect(201);

      const runs = [await sync(projectId), await sync(projectId)];

      expect(runs.map((run) => run.tasksRemoved)).toEqual([0, 0]);
      expect((await taskOf(projectId, 'R-1')).deletedAt).toBeNull();
    });

    it('removes the task of an ID that was changed, and creates the one of the new ID', async () => {
      const { projectId, docsPath } = await project([{ id: 'R-1' }]);
      writeRows(docsPath, { id: 'R-7' });

      const summary = await sync(projectId);

      expect(summary).toMatchObject({ tasksRemoved: 1, tasksCreated: 1 });
      expect((await removedRows(projectId)).items).toMatchObject([
        { externalId: 'R-1' },
      ]);
    });

    it('drops its assignments from the recent activity of the dashboard', async () => {
      const { projectId, docsPath } = await project([
        { id: 'R-1' },
        { id: 'R-2' },
      ]);
      // A person of this test's own: the activity of the demo owner is shared with every file beside it.
      const holder = await member(projectId);
      await assign(projectId, (await taskOf(projectId, 'R-1')).id, holder.id);
      const assignedTitles = async () =>
        (
          await request(server())
            .get('/dashboard/activity')
            .set('Authorization', auth(holder.token))
            .expect(200)
        ).body.recentAssignments.map(
          (assignment: { task: { title: string } }) => assignment.task.title,
        ) as string[];
      expect(await assignedTitles()).toEqual(['Work R-1']);

      writeRows(docsPath, { id: 'R-2' });
      await sync(projectId);

      expect(await assignedTitles()).toEqual([]);
    });

    it('tells the other members once, by a count, and says nothing of a run that removed nothing (Roadmap GAP-80)', async () => {
      const { projectId, docsPath } = await project([
        { id: 'R-1' },
        { id: 'R-2' },
        { id: 'R-3' },
      ]);
      const reader = await member(projectId);

      writeRows(docsPath, { id: 'R-3' });
      await sync(projectId);
      await sync(projectId);

      const told = (
        await request(server())
          .get('/notifications')
          .set('Authorization', auth(reader.token))
          .expect(200)
      ).body.filter(
        (notification: { type: string }) =>
          notification.type === 'ROADMAP_ROWS_REMOVED',
      ) as { payload: Record<string, number> }[];
      expect(told.map((notification) => notification.payload)).toMatchObject([
        { tasksRemoved: 2, structureRemoved: 0 },
      ]);
      // Whoever ran the sync saw the result in the run itself.
      const runner = await request(server())
        .get('/notifications')
        .set('Authorization', auth())
        .expect(200);
      expect(
        runner.body.filter(
          (notification: { type: string }) =>
            notification.type === 'ROADMAP_ROWS_REMOVED',
        ),
      ).toEqual([]);
    });
  });

  describe('a row that comes back', () => {
    it('brings the task back with its status, its assignee and its table', async () => {
      const { projectId, docsPath } = await project([
        { id: 'R-1' },
        { id: 'R-2' },
      ]);
      const holder = await member(projectId);
      await assign(projectId, (await taskOf(projectId, 'R-1')).id, holder.id);
      const withRow = readRoadmap(docsPath);
      writeRows(docsPath, { id: 'R-2' });
      await sync(projectId);

      writeFileSync(roadmapFile(docsPath), withRow, 'utf-8');
      const summary = await sync(projectId);

      expect(summary).toMatchObject({
        tasksRestored: 1,
        tasksCreated: 0,
        conflictsRaised: 0,
      });
      expect(await taskOf(projectId, 'R-1')).toMatchObject({
        status: 'ASIGNADA',
        assigneeActorId: holder.id,
        roadmapTable: 'ACTIVE',
        deletedAt: null,
        removalCause: null,
      });
    });

    it('brings it back as nobody’s and waiting when its assignee has left the project', async () => {
      const { projectId, docsPath } = await project([
        { id: 'R-1' },
        { id: 'R-2' },
      ]);
      const holder = await member(projectId);
      await assign(projectId, (await taskOf(projectId, 'R-1')).id, holder.id);
      const withRow = readRoadmap(docsPath);
      writeRows(docsPath, { id: 'R-2' });
      await sync(projectId);
      await request(server())
        .delete(`/projects/${projectId}/members/${holder.id}`)
        .set('Authorization', auth())
        .expect(200);

      writeFileSync(roadmapFile(docsPath), withRow, 'utf-8');
      await sync(projectId);

      const task = await taskOf(projectId, 'R-1');
      expect(task).toMatchObject({
        status: 'PENDIENTE',
        assigneeActorId: null,
        deletedAt: null,
      });
      expect(
        await prisma.taskAssignment.count({
          where: { taskId: task.id, unassignedAt: null },
        }),
      ).toBe(0);
    });

    it('is waited for as an outside reference by what depended on it, and linked again', async () => {
      const rows: Row[] = [{ id: 'R-1' }, { id: 'R-2', dependsOn: 'R-1' }];
      const { projectId, docsPath } = await project(rows);
      const target = await taskOf(projectId, 'R-1');
      const dependent = await taskOf(projectId, 'R-2');
      const dependencies = () =>
        prisma.taskDependency.findMany({
          where: { taskId: dependent.id },
          select: { dependsOnTaskId: true, rawExternalRef: true },
        });

      writeRows(docsPath, rows[1]);
      await sync(projectId);
      const whileGone = await dependencies();
      writeRows(docsPath, ...rows);
      await sync(projectId);

      expect([whileGone, await dependencies()]).toEqual([
        [{ dependsOnTaskId: null, rawExternalRef: 'R-1' }],
        [{ dependsOnTaskId: target.id, rawExternalRef: 'R-1' }],
      ]);
    });

    it('takes its subtasks back, which stood alone while it was gone', async () => {
      const rows: Row[] = [{ id: 'R-1' }, { id: 'R-2' }];
      const { projectId, docsPath } = await project(rows);
      const parent = await taskOf(projectId, 'R-1');
      const child = await taskOf(projectId, 'R-2');
      await request(server())
        .patch(`/projects/${projectId}/tasks/${child.id}`)
        .set('Authorization', auth())
        .send({ parentTaskId: parent.id })
        .expect(200);
      const parentOfChild = async () =>
        (await taskOf(projectId, 'R-2')).parentTaskId;

      writeRows(docsPath, rows[1]);
      await sync(projectId);
      const whileGone = await parentOfChild();
      writeRows(docsPath, ...rows);
      await sync(projectId);

      expect([whileGone, await parentOfChild()]).toEqual([null, parent.id]);
    });
  });

  describe('a closing entry that comes after the row left, in a project that requires QA approval', () => {
    it('brings the task back in QA and asks someone who can approve, and does not remove it again', async () => {
      const { projectId, docsPath } = await project(
        [{ id: 'R-1', status: 'IN_PROGRESS' }, { id: 'R-2' }],
        [
          entry('2026-10-20T10:00:00Z', 'R-1', 'IN_PROGRESS'),
          entry('2026-10-20T10:30:00Z', 'R-1', 'REVIEW'),
        ],
      );
      await request(server())
        .patch(`/projects/${projectId}`)
        .set('Authorization', auth())
        .send({ qaApprovalRequired: true })
        .expect(200);
      writeRows(docsPath, { id: 'R-2' });
      await sync(projectId);
      writeFileSync(
        ledgerFile(docsPath),
        readFileSync(ledgerFile(docsPath), 'utf-8') +
          entry('2026-10-20T11:00:00Z', 'R-1', 'DONE'),
        'utf-8',
      );

      await sync(projectId);
      const later = await sync(projectId);

      const task = await taskOf(projectId, 'R-1');
      expect(task).toMatchObject({ status: 'QA', deletedAt: null });
      expect(later).toMatchObject({ tasksRemoved: 0 });
      expect(
        await prisma.conflict.findMany({
          where: { projectId, entityId: task.id, resolvedAt: null },
          select: { kind: true },
        }),
      ).toEqual([{ kind: 'QA_APPROVAL_REQUIRED' }]);
    });
  });

  describe('a task a person removed in the app', () => {
    it('stays removed when a row names it again', async () => {
      const { projectId, docsPath } = await project([{ id: 'R-1' }]);
      const task = await taskOf(projectId, 'R-1');
      await removeInApp(projectId, task.id);
      writeRows(docsPath, { id: 'R-1' });

      const summary = await sync(projectId);

      expect(summary).toMatchObject({ tasksRestored: 0, tasksCreated: 0 });
      expect((await taskOf(projectId, 'R-1')).deletedAt).not.toBeNull();
    });

    it('is listed among the removed ones as removed in the app', async () => {
      const { projectId } = await project([{ id: 'R-1' }]);
      await removeInApp(projectId, (await taskOf(projectId, 'R-1')).id);

      expect((await removedRows(projectId)).items).toMatchObject([
        { externalId: 'R-1', removalCause: 'APP' },
      ]);
    });

    it('is not linked to by a dependency written afterwards', async () => {
      const { projectId, docsPath } = await project([{ id: 'R-1' }]);
      await removeInApp(projectId, (await taskOf(projectId, 'R-1')).id);
      writeRows(docsPath, { id: 'R-2', dependsOn: 'R-1' });

      await sync(projectId);

      expect(
        await prisma.taskDependency.findMany({
          where: { taskId: (await taskOf(projectId, 'R-2')).id },
          select: { dependsOnTaskId: true, rawExternalRef: true },
        }),
      ).toEqual([{ dependsOnTaskId: null, rawExternalRef: 'R-1' }]);
    });
  });

  describe('restoring the row of a removed task', () => {
    const restoreRow = (projectId: string, taskId: string, token = ownerToken) =>
      request(server())
        .post(`/projects/${projectId}/tasks/${taskId}/restore-row`)
        .set('Authorization', auth(token));

    const cellsOf = (docsPath: string, id: string) =>
      readRoadmap(docsPath)
        .split('\n')
        .find((text) => text.startsWith(`| ${id} |`))
        ?.split('|')
        .map((cell) => cell.trim())
        .slice(1, -1);

    it('brings the task back and writes its row with the title, the acceptance check and the status', async () => {
      const { projectId, docsPath, task } = await oneRowGone();

      await restoreRow(projectId, task.id).expect(201);

      expect(cellsOf(docsPath, 'R-1')).toEqual([
        'R-1',
        'Work R-1',
        'Work R-1',
        'It works.',
        'IN_PROGRESS',
        '—',
        '—',
        '—',
      ]);
      expect((await taskOf(projectId, 'R-1')).deletedAt).toBeNull();
    });

    it('writes a task that was waiting as a row that says TODO', async () => {
      const { projectId, docsPath } = await project([
        { id: 'R-1' },
        { id: 'R-2' },
      ]);
      writeRows(docsPath, { id: 'R-2' });
      await sync(projectId);

      await restoreRow(projectId, (await taskOf(projectId, 'R-1')).id).expect(
        201,
      );

      expect(cellsOf(docsPath, 'R-1')?.[4]).toBe('TODO');
    });

    it('adds nothing to the ledger, which already tells the task’s history', async () => {
      const { projectId, docsPath, task } = await oneRowGone();
      const before = readFileSync(ledgerFile(docsPath), 'utf-8');

      await restoreRow(projectId, task.id).expect(201);

      expect(readFileSync(ledgerFile(docsPath), 'utf-8')).toBe(before);
    });

    it('is read back by the next sync as the same task, in the table of its row', async () => {
      const { projectId, task } = await oneRowGone();
      await restoreRow(projectId, task.id).expect(201);

      const summary = await sync(projectId);

      expect(summary).toMatchObject({
        tasksCreated: 0,
        tasksRemoved: 0,
        conflictsRaised: 0,
      });
      expect(await taskOf(projectId, 'R-1')).toMatchObject({
        id: task.id,
        roadmapTable: 'ACTIVE',
        deletedAt: null,
      });
    });

    it('records in the audit trail who restored it, and from where', async () => {
      const { projectId, task } = await oneRowGone();

      await restoreRow(projectId, task.id).expect(201);

      const events = await prisma.auditEvent.findMany({
        where: {
          projectId,
          entityId: task.id,
          operation: { in: ['RESTORE', 'WRITE_BACK'] },
        },
        select: { operation: true, origin: true, actorId: true },
      });
      expect(events).toEqual(
        expect.arrayContaining([
          { operation: 'RESTORE', origin: 'UI', actorId: expect.any(String) },
          {
            operation: 'WRITE_BACK',
            origin: 'UI',
            actorId: expect.any(String),
          },
        ]),
      );
    });

    it('is refused for a task a person removed, which stays removed', async () => {
      const { projectId } = await project([{ id: 'R-1' }]);
      const task = await taskOf(projectId, 'R-1');
      await removeInApp(projectId, task.id);

      const refused = await restoreRow(projectId, task.id).expect(400);

      expect(refused.body.message).toBe(
        'Only a task removed because its row left the Roadmap can have it restored',
      );
      expect((await taskOf(projectId, 'R-1')).deletedAt).not.toBeNull();
    });

    it('finds nothing to restore on a task that is not removed', async () => {
      const { projectId } = await project([{ id: 'R-1' }]);

      await restoreRow(projectId, (await taskOf(projectId, 'R-1')).id).expect(
        404,
      );
    });

    it('is refused to a member who may not write tasks', async () => {
      const { projectId, task } = await oneRowGone();
      const reader = await member(projectId);

      await restoreRow(projectId, task.id, reader.token).expect(403);

      expect((await taskOf(projectId, 'R-1')).deletedAt).not.toBeNull();
    });

    it('is no longer a way to resolve a conflict', async () => {
      const { projectId } = await project([
        { id: 'R-9', status: 'SOMETHING_WEIRD' },
      ]);
      const conflict = await prisma.conflict.findFirstOrThrow({
        where: { projectId, resolvedAt: null },
      });

      await request(server())
        .post(`/projects/${projectId}/conflicts/${conflict.id}/resolve`)
        .set('Authorization', auth())
        .send({ strategy: 'RESTORE_ROW' })
        .expect(400);
    });
  });
});
