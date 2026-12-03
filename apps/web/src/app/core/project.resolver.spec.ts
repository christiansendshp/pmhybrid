import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  RedirectCommand,
  Router,
  UrlTree,
  convertToParamMap,
} from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { projectResolver } from './project.resolver.js';
import { ProjectsService } from './projects.service.js';

/** The API is authoritative; the resolver only avoids showing a project a person cannot open (Roadmap TEST-01c). */
describe('projectResolver', () => {
  let getById: ReturnType<typeof vi.fn>;
  let createUrlTree: ReturnType<typeof vi.fn>;
  const projectsTree = {} as UrlTree;

  beforeEach(() => {
    getById = vi.fn();
    createUrlTree = vi.fn().mockReturnValue(projectsTree);
    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectsService, useValue: { getById } },
        { provide: Router, useValue: { createUrlTree } },
      ],
    });
  });

  function run(params: Record<string, string>) {
    const route = { paramMap: convertToParamMap(params) } as ActivatedRouteSnapshot;
    return TestBed.runInInjectionContext(() => projectResolver(route, {} as never));
  }

  it('hands the project of a member to the route', async () => {
    getById.mockResolvedValue({ id: 'p1' });

    await expect(run({ projectId: 'p1' })).resolves.toEqual({ id: 'p1' });
    expect(getById).toHaveBeenCalledWith('p1');
  });

  it('sends a non-member (the API refuses the project) back to the list of projects', async () => {
    getById.mockRejectedValue(new Error('403'));

    await expect(run({ projectId: 'p1' })).resolves.toEqual(new RedirectCommand(projectsTree));
    expect(createUrlTree).toHaveBeenCalledWith(['/projects']);
  });

  it('sends a route without a project id back to the list, without asking the API', async () => {
    await expect(run({})).resolves.toEqual(new RedirectCommand(projectsTree));
    expect(getById).not.toHaveBeenCalled();
  });
});
