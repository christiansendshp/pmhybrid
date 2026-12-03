import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import {
  SKILL_AGENTSLOG,
  SKILL_ROADMAP,
} from './../src/modules/roadmap/skill-format.fixtures.js';
import { DEMO_EMAIL, DEMO_PASSWORD } from './../prisma/demo-credentials.js';
import { createScratchDocsPath } from './helpers/scratch-docs.js';

/** A Roadmap of the old tables with one Active work row, `| B-1 | <outcome> | <check> | <status> | <owner> |`. */
function oldTables(
  status: string,
  { outcome = 'Title', check = 'check', owner = '—' } = {},
): string {
  return [
    '# Roadmap',
    '',
    '## Active work',
    '',
    '| ID | Outcome | Acceptance check | Status | Owner | Depends on |',
    '| --- | --- | --- | --- | --- | --- |',
    `| B-1 | ${outcome} | ${check} | ${status} | ${owner} | — |`,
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
}

const YAML_ROADMAP = [
  '# Roadmap',
  '',
  '## Plan',
  '',
  '### Y-1 — Entry',
  '',
  '```yaml',
  'id: Y-1',
  'type: TASK',
  'title: Title of Y-1',
  'status: BACKLOG',
  '```',
  '',
].join('\n');

/**
 * Assigning in PM Hub moves a task to ASIGNADA. The row did not say so, so the
 * agent's next move in the document met an unwritten PM Hub change and raised a
 * conflict, and so did the move after it was resolved (Roadmap BUG-29).
 */
describe('An agent picks up in the documents what PM Hub handed out (e2e, Roadmap BUG-29)', () => {
  let app: INestApplication<App>;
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

  /** A project over a scratch folder holding `roadmap`, already synced. */
  async function projectWith(roadmap: string, agentslog?: string) {
    const docsPath = createScratchDocsPath();
    const file = path.join(docsPath, 'Roadmap.md');
    writeFileSync(file, roadmap, 'utf-8');
    if (agentslog) {
      writeFileSync(path.join(docsPath, 'Agentslog.md'), agentslog, 'utf-8');
    }
    const res = await request(server())
      .post('/projects')
      .set('Authorization', auth())
      .send({
        name: `Pickup E2E ${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
        docsPath,
      })
      .expect(201);
    const projectId = res.body.id as string;
    await sync(projectId);
    return {
      projectId,
      read: () => readFileSync(file, 'utf-8'),
      /** The agent's own edit of the document. */
      edit: (from: string | RegExp, to: string) => {
        const before = readFileSync(file, 'utf-8');
        const after = before.replace(from, to);
        expect(after).not.toBe(before);
        writeFileSync(file, after, 'utf-8');
      },
    };
  }

  async function sync(projectId: string) {
    const run = await request(server())
      .post(`/projects/${projectId}/sync`)
      .set('Authorization', auth())
      .expect(201);
    return run.body.summary as { conflictsRaised: number };
  }

  async function taskOf(projectId: string, externalId: string) {
    const list = await request(server())
      .get(`/projects/${projectId}/tasks`)
      .set('Authorization', auth())
      .expect(200);
    return list.body.find(
      (t: { externalId: string }) => t.externalId === externalId,
    ) as {
      id: string;
      title: string;
      status: string;
      acceptanceCriteria: string;
      assigneeActorId: string | null;
    };
  }

  /** The seeded agent, as a member of the project. */
  async function agentMember(projectId: string) {
    const agents = await request(server())
      .get('/agents')
      .set('Authorization', auth())
      .expect(200);
    const actorId = agents.body[0].id as string;
    await request(server())
      .post(`/projects/${projectId}/members`)
      .set('Authorization', auth())
      .send({ actorId })
      .expect(201);
    return actorId;
  }

  async function assign(projectId: string, taskId: string, actorId: string) {
    await request(server())
      .post(`/projects/${projectId}/tasks/${taskId}/assign`)
      .set('Authorization', auth())
      .send({ actorId })
      .expect(201);
  }

  async function move(projectId: string, taskId: string, status: string) {
    await request(server())
      .post(`/projects/${projectId}/tasks/${taskId}/transition`)
      .set('Authorization', auth())
      .send({ status })
      .expect(201);
  }

  async function rename(projectId: string, taskId: string, title: string) {
    await request(server())
      .patch(`/projects/${projectId}/tasks/${taskId}`)
      .set('Authorization', auth())
      .send({ title })
      .expect(200);
  }

  async function openConflictId(projectId: string) {
    const open = await request(server())
      .get(`/projects/${projectId}/conflicts?resolved=false`)
      .set('Authorization', auth())
      .expect(200);
    expect(open.body).toHaveLength(1);
    return open.body[0].id as string;
  }

  const keepDocument = (projectId: string, conflictId: string) =>
    request(server())
      .post(`/projects/${projectId}/conflicts/${conflictId}/resolve`)
      .set('Authorization', auth())
      .send({ strategy: 'KEEP_EXTERNAL' })
      .expect(201);

  /** An assigned `B-1` (or the given task) of the project. */
  async function handedOut(project: { projectId: string }, externalId = 'B-1') {
    const task = await taskOf(project.projectId, externalId);
    const actorId = await agentMember(project.projectId);
    await assign(project.projectId, task.id, actorId);
    return { taskId: task.id, actorId };
  }

  describe('the row says what the assignment did', () => {
    it('writes ASIGNADA into a row of the old tables', async () => {
      const project = await projectWith(oldTables('PENDIENTE'));

      await handedOut(project);

      expect(project.read()).toMatch(/\| B-1 \| Title \| check \| ASIGNADA \|/);
    });

    it('writes READY into an entry of the YAML format', async () => {
      const project = await projectWith(YAML_ROADMAP);

      await handedOut(project, 'Y-1');

      expect(project.read()).toMatch(/^status: READY$/m);
    });

    it('leaves TODO in the skill tables, whose TODO covers ASIGNADA', async () => {
      const project = await projectWith(SKILL_ROADMAP, SKILL_AGENTSLOG);

      await handedOut(project, 'F01-E01-T05');

      expect(project.read()).toMatch(
        /\| F01-E01-T05 \| Validate headers \| a bad header is reported \| TODO \|/,
      );
    });
  });

  describe('the agent then starts it in the document', () => {
    it.each([
      {
        format: 'old tables',
        roadmap: oldTables('PENDIENTE'),
        agentslog: undefined,
        id: 'B-1',
        from: '| ASIGNADA |',
        to: '| EN_DESARROLLO |',
      },
      {
        format: 'YAML entries',
        roadmap: YAML_ROADMAP,
        agentslog: undefined,
        id: 'Y-1',
        from: 'status: READY',
        to: 'status: IN_PROGRESS',
      },
      {
        format: 'skill tables',
        roadmap: SKILL_ROADMAP,
        agentslog: SKILL_AGENTSLOG,
        id: 'F01-E01-T05',
        from: 'a bad header is reported | TODO |',
        to: 'a bad header is reported | IN_PROGRESS |',
      },
    ])(
      'is applied without a conflict ($format)',
      async ({ roadmap, agentslog, id, from, to }) => {
        const project = await projectWith(roadmap, agentslog);
        await handedOut(project, id);
        project.edit(from, to);

        const summary = await sync(project.projectId);

        expect([
          summary.conflictsRaised,
          (await taskOf(project.projectId, id)).status,
        ]).toEqual([0, 'EN_DESARROLLO']);
      },
    );
  });

  describe('moves back to the backlog', () => {
    it('writes PENDIENTE into the row when a person unassigns the state', async () => {
      const project = await projectWith(oldTables('ASIGNADA'));
      const task = await taskOf(project.projectId, 'B-1');

      await move(project.projectId, task.id, 'PENDIENTE');

      expect(project.read()).toMatch(
        /\| B-1 \| Title \| check \| PENDIENTE \|/,
      );
    });

    it('writes ASIGNADA into the row when work is given back', async () => {
      const project = await projectWith(oldTables('EN_DESARROLLO'));
      const task = await taskOf(project.projectId, 'B-1');

      await move(project.projectId, task.id, 'ASIGNADA');

      expect(project.read()).toMatch(/\| B-1 \| Title \| check \| ASIGNADA \|/);
    });

    it('removing the member who held it leaves a later document edit clean', async () => {
      const project = await projectWith(oldTables('PENDIENTE'));
      const { actorId } = await handedOut(project);
      await request(server())
        .delete(`/projects/${project.projectId}/members/${actorId}`)
        .set('Authorization', auth())
        .expect(200);
      project.edit('| Title |', '| Retitled by hand |');

      const summary = await sync(project.projectId);

      const task = await taskOf(project.projectId, 'B-1');
      expect([summary.conflictsRaised, task.title, task.status]).toEqual([
        0,
        'Retitled by hand',
        'PENDIENTE',
      ]);
    });
  });

  describe('removing a member takes their name out of the rows they held (Roadmap GAP-63)', () => {
    /** An agent of its own in the project, so its names are in no other row of the fixtures. */
    async function leaver(projectId: string) {
      const unique = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
      const name = `Leaver ${unique}`;
      const alias = `leaver-${unique}`;
      const agent = await request(server())
        .post('/agents')
        .set('Authorization', auth())
        .send({ displayName: name, providerType: 'custom', aliases: [alias] })
        .expect(201);
      const actorId = agent.body.id as string;
      await request(server())
        .post(`/projects/${projectId}/members`)
        .set('Authorization', auth())
        .send({ actorId })
        .expect(201);
      return { actorId, name, alias };
    }

    const remove = (projectId: string, actorId: string) =>
      request(server())
        .delete(`/projects/${projectId}/members/${actorId}`)
        .set('Authorization', auth())
        .expect(200);

    const formats = [
      {
        format: 'old tables',
        roadmap: oldTables('PENDIENTE'),
        agentslog: undefined,
        id: 'B-1',
      },
      {
        format: 'YAML entries',
        roadmap: YAML_ROADMAP,
        agentslog: undefined,
        id: 'Y-1',
      },
      {
        format: 'skill tables',
        roadmap: SKILL_ROADMAP,
        agentslog: SKILL_AGENTSLOG,
        id: 'F01-E01-T05',
      },
    ];

    /** A task handed to a new agent, who is then removed from the project. */
    async function handedOutAndRemoved({
      roadmap,
      agentslog,
      id,
    }: (typeof formats)[number]) {
      const project = await projectWith(roadmap, agentslog);
      const { actorId, name } = await leaver(project.projectId);
      await assign(
        project.projectId,
        (await taskOf(project.projectId, id)).id,
        actorId,
      );
      expect(project.read()).toContain(name);
      await remove(project.projectId, actorId);
      return { project, name };
    }

    it.each(formats)(
      'the document no longer names them ($format)',
      async (format) => {
        const { project, name } = await handedOutAndRemoved(format);

        expect(project.read()).not.toContain(name);
      },
    );

    it.each(formats)(
      'the next sync raises no conflict and leaves the task to nobody ($format)',
      async (format) => {
        const { project } = await handedOutAndRemoved(format);

        const summary = await sync(project.projectId);

        expect([
          summary.conflictsRaised,
          (await taskOf(project.projectId, format.id)).assigneeActorId,
        ]).toEqual([0, null]);
      },
    );

    it('empties the owner of work in development, which keeps its state', async () => {
      const project = await projectWith(oldTables('PENDIENTE'));
      const { actorId } = await leaver(project.projectId);
      const task = await taskOf(project.projectId, 'B-1');
      await assign(project.projectId, task.id, actorId);
      await move(project.projectId, task.id, 'EN_DESARROLLO');

      await remove(project.projectId, actorId);

      expect(project.read()).toMatch(
        /\| B-1 \| Title \| check \| EN_DESARROLLO \| — \|/,
      );
    });

    it('takes out a name they also go by, as the document wrote it', async () => {
      const project = await projectWith(oldTables('PENDIENTE'));
      const { actorId, alias } = await leaver(project.projectId);
      project.edit('| PENDIENTE | — |', `| PENDIENTE | ${alias} |`);
      await sync(project.projectId);
      expect((await taskOf(project.projectId, 'B-1')).assigneeActorId).toBe(
        actorId,
      );

      await remove(project.projectId, actorId);

      expect(project.read()).toMatch(
        /\| B-1 \| Title \| check \| PENDIENTE \| — \|/,
      );
    });

    it('leaves a row the document already gave to somebody else', async () => {
      const project = await projectWith(oldTables('PENDIENTE'));
      const { actorId, name } = await leaver(project.projectId);
      await assign(
        project.projectId,
        (await taskOf(project.projectId, 'B-1')).id,
        actorId,
      );
      project.edit(new RegExp(`${name}@[^ |]+`), 'somebody-else');

      await remove(project.projectId, actorId);

      expect(project.read()).toContain('| somebody-else |');
    });
  });

  describe('giving work back lowers the coarse word of the row', () => {
    it.each([
      {
        format: 'skill tables',
        roadmap: SKILL_ROADMAP,
        agentslog: SKILL_AGENTSLOG,
        id: 'F01-E01-T01',
        written:
          /\| F01-E01-T01 \| Ship the importer \| the importer reads a CSV \| TODO \|/,
      },
      {
        format: 'YAML entries',
        roadmap: YAML_ROADMAP.replace('status: BACKLOG', 'status: IN_PROGRESS'),
        agentslog: undefined,
        id: 'Y-1',
        written: /^status: READY$/m,
      },
    ])(
      'the next sync keeps the task ASIGNADA without a conflict ($format)',
      async ({ roadmap, agentslog, id, written }) => {
        const project = await projectWith(roadmap, agentslog);
        const task = await taskOf(project.projectId, id);
        await move(project.projectId, task.id, 'ASIGNADA');
        expect(project.read()).toMatch(written);

        const summary = await sync(project.projectId);

        expect([
          summary.conflictsRaised,
          (await taskOf(project.projectId, id)).status,
        ]).toEqual([0, 'ASIGNADA']);
      },
    );
  });

  describe('after a conflict is settled for the document', () => {
    /** The agent starts the row before PM Hub has read it, while a person assigns the task. */
    async function contestedPickup() {
      const project = await projectWith(oldTables('PENDIENTE'));
      const task = await taskOf(project.projectId, 'B-1');
      const actorId = await agentMember(project.projectId);
      project.edit('| PENDIENTE |', '| EN_DESARROLLO |');
      await assign(project.projectId, task.id, actorId);
      expect((await sync(project.projectId)).conflictsRaised).toBe(1);
      return { project, conflictId: await openConflictId(project.projectId) };
    }

    it('the next move in the document is applied without another conflict', async () => {
      const { project, conflictId } = await contestedPickup();
      await keepDocument(project.projectId, conflictId);
      project.edit('| EN_DESARROLLO |', '| TERMINADA |');

      const summary = await sync(project.projectId);

      expect([
        summary.conflictsRaised,
        (await taskOf(project.projectId, 'B-1')).status,
      ]).toEqual([0, 'TERMINADA']);
    });

    /** B-1 retitled both in the document and in PM Hub, and the conflict that raises. */
    async function retitledOnBothSides() {
      const project = await projectWith(oldTables('PENDIENTE'));
      const task = await taskOf(project.projectId, 'B-1');
      project.edit('| Title |', '| Document title |');
      await rename(project.projectId, task.id, 'PM Hub title');
      expect((await sync(project.projectId)).conflictsRaised).toBe(1);
      return {
        project,
        taskId: task.id,
        titleConflictId: await openConflictId(project.projectId),
      };
    }

    async function rewriteCheck(projectId: string, taskId: string) {
      await request(server())
        .patch(`/projects/${projectId}/tasks/${taskId}`)
        .set('Authorization', auth())
        .send({ acceptanceCriteria: 'PM Hub check' })
        .expect(200);
    }

    it('keeps defending the app while another conflict of the task is open', async () => {
      const { project, taskId, titleConflictId } = await retitledOnBothSides();
      project.edit('| check |', '| document check |');
      await rewriteCheck(project.projectId, taskId);
      expect((await sync(project.projectId)).conflictsRaised).toBe(1);
      await keepDocument(project.projectId, titleConflictId);
      project.edit('| Document title |', '| Second document title |');

      const summary = await sync(project.projectId);

      expect(summary.conflictsRaised).toBe(1);
    });

    it('keeps defending an app edit of a cell the document changed after the conflict was raised', async () => {
      const { project, taskId, titleConflictId } = await retitledOnBothSides();
      project.edit('| check |', '| document check |');
      await rewriteCheck(project.projectId, taskId);
      await keepDocument(project.projectId, titleConflictId);

      const summary = await sync(project.projectId);

      expect([
        summary.conflictsRaised,
        (await taskOf(project.projectId, 'B-1')).acceptanceCriteria,
      ]).toEqual([1, 'PM Hub check']);
    });

    it('a move the row does not record, made while the conflict was open, is still defended', async () => {
      const project = await projectWith(oldTables('EN_DESARROLLO'));
      const task = await taskOf(project.projectId, 'B-1');
      project.edit('| Title |', '| Document title |');
      await rename(project.projectId, task.id, 'PM Hub title');
      expect((await sync(project.projectId)).conflictsRaised).toBe(1);
      // QA is not written to the row (BR-014), which still says EN_DESARROLLO.
      await move(project.projectId, task.id, 'QA');
      await keepDocument(
        project.projectId,
        await openConflictId(project.projectId),
      );
      project.edit('| check |', '| a new check |');

      await sync(project.projectId);

      expect((await taskOf(project.projectId, 'B-1')).status).toBe('QA');
    });
  });

  describe('an edit written while the row lags behind the board', () => {
    it('does not let a later document edit silently take a task out of QA', async () => {
      const project = await projectWith(oldTables('EN_DESARROLLO'));
      const task = await taskOf(project.projectId, 'B-1');
      await move(project.projectId, task.id, 'QA');
      await rename(project.projectId, task.id, 'Renamed in PM Hub');
      project.edit('| check |', '| a new check |');

      await sync(project.projectId);

      expect((await taskOf(project.projectId, 'B-1')).status).toBe('QA');
    });
  });
});
