import { Injectable, inject, signal } from '@angular/core';
import { ProjectMember, ProjectsService } from './projects.service.js';

/**
 * The members of the open project: the one copy its header and its sections show, and the one request they
 * share when they open together (Roadmap GAP-57). Provided by ProjectDashboard, next to ProjectContext.
 */
@Injectable()
export class ProjectMembers {
  private readonly projectsService = inject(ProjectsService);
  private readonly members = signal<ProjectMember[]>([]);
  private pending: { projectId: string; answer: Promise<ProjectMember[]> } | null = null;

  readonly list = this.members.asReadonly();

  /** Reads the members into {@link list}; whoever asks while they are on their way gets that same answer. */
  load(projectId: string): Promise<ProjectMember[]> {
    return this.pending?.projectId === projectId ? this.pending.answer : this.reload(projectId);
  }

  /** Reads them again after a change: a request already on its way may have been answered before it. */
  reload(projectId: string): Promise<ProjectMember[]> {
    const request = { projectId, answer: this.projectsService.listMembers(projectId) };
    this.pending = request;
    // Registered before any caller waits, so the list is up to date when their wait ends. The answer of a
    // request another one has replaced is left out of it.
    const settle = (members?: ProjectMember[]) => {
      if (this.pending !== request) return;
      this.pending = null;
      if (members) this.members.set(members);
    };
    void request.answer.then(settle, () => settle());
    return request.answer;
  }
}
