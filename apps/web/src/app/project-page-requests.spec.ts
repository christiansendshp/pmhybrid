import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { routes } from './app.routes';
// The route loads these as they are opened. Loaded with the spec instead, no test pays for the first load of
// the board within its own time limit: 4 s of a full run, against 15 s (Roadmap GAP-57).
import './features/kanban/kanban';
import './features/project-dashboard/project-dashboard';
import './features/project-settings/project-settings';
import './features/task-detail/task-detail';

const PROJECT = {
  id: 'p1',
  name: 'Website Relaunch',
  description: null,
  repoUrl: null,
  docsPath: './docs',
  syncIntervalMinutes: 5,
  instantCloseMinutes: 5,
  staleAfterHours: 72,
  wipLimitDevelopment: null,
  wipLimitQa: null,
  wipLimitAgent: null,
  qaApprovalRequired: false,
  ledgerQaHandoff: false,
  progressRollupStrategy: 'EQUAL_WEIGHT_AVERAGE',
  status: 'ACTIVE',
  createdAt: '2026-09-01T09:00:00.000Z',
  lead: null,
};

const TASK = {
  id: 't1',
  projectId: 'p1',
  externalId: 'PMH-1',
  title: 'Build API',
  status: 'ASIGNADA',
  statusChangedAt: '2026-10-01T10:00:00.000Z',
  createdAt: '2026-09-15T09:00:00.000Z',
  updatedAt: '2026-09-15T09:00:00.000Z',
  computedProgress: 0,
  subtasks: [],
  dependencies: [],
  assignments: [],
  assignee: null,
  reviewer: null,
  agentLogEvents: [],
};

@Component({ template: '' })
class ProjectList {}

/** The project's own route, as the application declares it, without the shell around it. */
const projectRoute = routes
  .flatMap((route) => route.children ?? [])
  .find((route) => route.path === 'projects/:projectId')!;

describe('what opening a project page asks the API for (Roadmap GAP-57)', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([projectRoute, { path: 'projects', component: ProjectList }]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  function pathOf(request: TestRequest): string {
    return new URL(request.request.url, 'http://api.test').pathname;
  }

  function answer(request: TestRequest): void {
    const path = pathOf(request);
    if (path === '/projects/p1') {
      request.flush(PROJECT);
    } else if (path === '/projects/p1/tasks/t1') {
      request.flush(TASK);
    } else if (path === '/projects/p1/task-table') {
      request.flush({ items: [], total: 0, page: 1, pageSize: 50 });
    } else {
      request.flush([]);
    }
  }

  /** Opens the address and answers whatever the page asks until it stops asking; returns the paths asked. */
  async function open(url: string, reply = answer): Promise<string[]> {
    const harness = await RouterTestingHarness.create();
    let arrived = false;
    const navigation = harness.navigateByUrl(url).then(() => (arrived = true));
    const asked: string[] = [];
    for (let quietTurns = 0; quietTurns < 3;) {
      // A turn of the event loop lets the page ask for what follows the last answers.
      await new Promise((resolve) => setTimeout(resolve));
      harness.detectChanges();
      const pending = http.match(() => true);
      quietTurns = arrived && pending.length === 0 ? quietTurns + 1 : 0;
      for (const request of pending) {
        asked.push(pathOf(request));
        reply(request);
      }
    }
    await navigation;
    return asked;
  }

  const times = (asked: string[], path: string) => asked.filter((one) => one === path).length;

  it.each([
    ['the board', '/projects/p1/kanban'],
    ['the list', '/projects/p1/list'],
    ['a task', '/projects/p1/tasks/t1'],
    ['the settings', '/projects/p1/settings'],
  ])('asks once for the project and once for its members on %s', async (_page, url) => {
    const asked = await open(url);

    expect({
      project: times(asked, '/projects/p1'),
      members: times(asked, '/projects/p1/members'),
    }).toEqual({ project: 1, members: 1 });
  });

  it('takes whoever may not read the project to the list of projects', async () => {
    await open('/projects/p1/kanban', (request) =>
      request.flush({ message: 'Forbidden' }, { status: 403, statusText: 'Forbidden' }),
    );

    expect(TestBed.inject(Router).url).toBe('/projects');
  });
});
