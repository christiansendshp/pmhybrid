import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { PERMISSIONS } from '@pmhybrid/shared-types';
import { CurrentActorId } from '../../common/decorators/current-actor-id.decorator.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import { PermissionGuard } from '../../common/guards/permission.guard.js';
import { ProjectMemberGuard } from '../../common/guards/project-member.guard.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AgentLedgerLinkService } from '../agents/agent-ledger-link.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { SynchronizationService } from './synchronization.service.js';

/** "Sincronizar ahora" (brief §11) and a read-only sync-run history for the project. */
@UseGuards(JwtAuthGuard, ProjectMemberGuard)
@Controller('projects/:projectId')
export class SynchronizationController {
  constructor(
    private readonly synchronizationService: SynchronizationService,
    private readonly prisma: PrismaService,
    private readonly agentLinks: AgentLedgerLinkService,
  ) {}

  /** A run creates and changes tasks, so starting one takes the permission to write them (Roadmap BUG-26). */
  @UseGuards(PermissionGuard)
  @RequirePermission(PERMISSIONS.TASK_WRITE)
  @Post('sync')
  triggerManualSync(
    @Param('projectId') projectId: string,
    @CurrentActorId() requesterActorId: string,
  ) {
    return this.synchronizationService.runSync(
      projectId,
      'MANUAL',
      requesterActorId,
    );
  }

  /**
   * The names the documents carry that no agent answers to, or two do, with a count each
   * (Roadmap TASK-02). Read-only.
   */
  @Get('unresolved-names')
  unresolvedNames(@Param('projectId') projectId: string) {
    return this.agentLinks.unresolved(projectId);
  }

  @Get('sync-runs')
  listSyncRuns(@Param('projectId') projectId: string) {
    return this.prisma.syncRun.findMany({
      where: { projectId },
      orderBy: { startedAt: 'desc' },
      take: 20,
    });
  }
}
