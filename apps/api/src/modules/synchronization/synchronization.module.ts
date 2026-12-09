import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { RoadmapModule } from '../roadmap/roadmap.module.js';
import { GitProvidersModule } from '../git-providers/git-providers.module.js';
import { AgentslogIngestionService } from './agentslog-ingestion.service.js';
import { HierarchySyncService } from './hierarchy-sync.service.js';
import { RevisionRetentionService } from './revision-retention.service.js';
import { RoadmapRemovalService } from './roadmap-removal.service.js';
import { SyncRunRetentionService } from './sync-run-retention.service.js';
import { SyncSchedulerService } from './sync-scheduler.service.js';
import { SynchronizationController } from './synchronization.controller.js';
import { StructureRemovalService } from './structure-removal.service.js';
import { SynchronizationService } from './synchronization.service.js';
import { WriteBackService } from './write-back.service.js';

@Module({
  imports: [AuthModule, AgentsModule, RoadmapModule, GitProvidersModule],
  controllers: [SynchronizationController],
  providers: [
    SynchronizationService,
    AgentslogIngestionService,
    WriteBackService,
    SyncSchedulerService,
    RevisionRetentionService,
    SyncRunRetentionService,
    HierarchySyncService,
    RoadmapRemovalService,
    StructureRemovalService,
  ],
  exports: [SynchronizationService, WriteBackService, RoadmapRemovalService],
})
export class SynchronizationModule {}
