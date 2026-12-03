import { inject } from '@angular/core';
import { RedirectCommand, ResolveFn, Router } from '@angular/router';
import { Project, ProjectsService } from './projects.service.js';

/**
 * Reads the project a route opens, once, for its header (Roadmap GAP-57). The server is authoritative
 * (FASE-05, ProjectMemberGuard on the Nest side): GET /projects/:projectId answers 403 to a non-member, and
 * whoever cannot read the project goes back to the list of projects before any of its content shows.
 */
export const projectResolver: ResolveFn<Project> = async (route) => {
  const projectsService = inject(ProjectsService);
  const backToTheList = new RedirectCommand(inject(Router).createUrlTree(['/projects']));

  const projectId = route.paramMap.get('projectId');
  if (!projectId) {
    return backToTheList;
  }

  try {
    return await projectsService.getById(projectId);
  } catch {
    return backToTheList;
  }
};
