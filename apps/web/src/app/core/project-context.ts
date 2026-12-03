import { Injectable, signal } from '@angular/core';
import { Project } from './projects.service.js';

/**
 * The open project, shared by its header and the sections routed inside it.
 * Provided by ProjectDashboard, so each project page gets its own instance
 * and a change made in one section (a rename in Settings) shows in the header.
 */
@Injectable()
export class ProjectContext {
  readonly project = signal<Project | null>(null);
  /** The requester's permissions in this project; the API enforces them regardless. */
  readonly permissions = signal<string[]>([]);
  /**
   * Every person and agent by id, deactivated ones included, for showing a name
   * where the API stored an id (the audit, Roadmap BUG-30). The header reads them anyway.
   */
  readonly actorNames = signal<ReadonlyMap<string, string>>(new Map());
  /** Bumped by the header after "Sincronizar ahora" succeeds, so the section in view reads its data again (Roadmap BUG-27). */
  readonly synced = signal(0);
}
