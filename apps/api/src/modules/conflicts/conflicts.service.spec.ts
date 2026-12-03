import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PermissionsResolverService } from '../../common/permissions-resolver.service.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type { WriteBackService } from '../synchronization/write-back.service.js';
import { ConflictsService } from './conflicts.service.js';

/**
 * Resolving a conflict needs `conflict.resolve` on the route (covered in
 * conflicts.e2e-spec.ts), but that must not become a way around the rules
 * of the change it applies (Roadmap SECURITY-02). No seeded role holds
 * `conflict.resolve` without also holding the permissions below, so this is
 * exercised with a stubbed permission set.
 */
function setup(options: {
  held: string[];
  taskStatus: string;
  kind?: string;
  localVersion?: object;
  externalVersion?: object;
  /** The task changed after it was read, so the guarded update matches nothing. */
  staleTask?: boolean;
  currentAssignee?: string | null;
  /** The task as PM Hub holds it after the resolution, which KEEP_LOCAL writes back. */
  currentTask?: Record<string, unknown>;
  /** The write-back to the document throws. */
  writeBackFails?: boolean;
  /** Writing the row of a vanished task back throws. */
  restoreFails?: boolean;
  /** What the membership lookup finds for the assignee being applied; default is an active member. */
  member?: { isActive: boolean; actor: { isActive: boolean } } | null;
}) {
  const conflict = {
    id: 'c1',
    projectId: 'p1',
    entityType: 'Task',
    entityId: 't1',
    kind: options.kind ?? 'CONCURRENT_FIELD_EDIT',
    localVersion: options.localVersion ?? { status: 'ASIGNADA' },
    externalVersion: options.externalVersion ?? { status: 'TERMINADA' },
    resolvedAt: null,
  };
  const taskUpdate = vi
    .fn()
    .mockResolvedValue({ count: options.staleTask ? 0 : 1 });
  const conflictUpdate = vi.fn().mockResolvedValue({ id: 'c1' });
  const tx = {
    task: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({
        status: options.taskStatus,
        assigneeActorId: options.currentAssignee ?? null,
      }),
      updateMany: taskUpdate,
    },
    conflict: { update: conflictUpdate },
    projectMember: {
      findUnique: vi
        .fn()
        .mockResolvedValue(
          options.member === undefined
            ? { isActive: true, actor: { isActive: true } }
            : options.member,
        ),
    },
    taskAssignment: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      create: vi.fn().mockResolvedValue({}),
    },
  };
  const prisma = {
    conflict: { findFirst: vi.fn().mockResolvedValue(conflict) },
    task: {
      findUnique: vi
        .fn()
        .mockResolvedValue(
          options.currentTask ?? { status: options.taskStatus },
        ),
    },
    $transaction: (callback: (client: typeof tx) => unknown) => callback(tx),
  } as unknown as PrismaService;
  const record = vi.fn().mockResolvedValue(undefined);
  const audit = { record } as unknown as AuditService;
  const resolver = {
    hasPermission: (_actor: string, permission: string) =>
      Promise.resolve(options.held.includes(permission)),
  } as unknown as PermissionsResolverService;
  const recordConflictResolution = options.writeBackFails
    ? vi.fn().mockRejectedValue(new Error('EACCES'))
    : vi.fn().mockResolvedValue(undefined);
  const recordTaskEvent = options.restoreFails
    ? vi.fn().mockRejectedValue(new Error('EACCES'))
    : vi.fn().mockResolvedValue(undefined);
  const recordDocumentSideTaken = vi.fn().mockResolvedValue(undefined);
  const writeBack = {
    recordConflictResolution,
    recordDocumentSideTaken,
    recordTaskEvent,
  } as unknown as WriteBackService;
  return {
    service: new ConflictsService(prisma, audit, resolver, writeBack),
    recordConflictResolution,
    recordDocumentSideTaken,
    recordTaskEvent,
    taskUpdate,
    conflictUpdate,
    record,
    assignmentCreate: tx.taskAssignment.create,
  };
}

describe('ConflictsService.resolve permissions (Roadmap SECURITY-02)', () => {
  it('refuses to apply TERMINADA without task.qa.approve and changes nothing', async () => {
    const { service, taskUpdate, conflictUpdate, record } = setup({
      held: ['task.status.transition', 'task.write', 'task.assign'],
      taskStatus: 'ASIGNADA',
    });

    await expect(
      service.resolve(
        'p1',
        'c1',
        { strategy: 'KEEP_EXTERNAL' } as never,
        'actor-1',
      ),
    ).rejects.toThrow(
      new ForbiddenException('Missing permission: task.qa.approve'),
    );
    expect(taskUpdate).not.toHaveBeenCalled();
    expect(conflictUpdate).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it('applies TERMINADA when the actor holds task.qa.approve, auditing STATUS_CHANGE too', async () => {
    const { service, taskUpdate, record } = setup({
      held: ['task.qa.approve'],
      taskStatus: 'ASIGNADA',
    });

    await service.resolve(
      'p1',
      'c1',
      { strategy: 'KEEP_EXTERNAL' } as never,
      'actor-1',
      'UI',
    );

    expect(taskUpdate).toHaveBeenCalledWith({
      where: { id: 't1', deletedAt: null, status: 'ASIGNADA' },
      // Finishing it stamps the completion date (Roadmap GAP-36d).
      data: {
        status: 'TERMINADA',
        completedAt: expect.any(Date),
        // The task entered a new state now (Roadmap TASK-11).
        statusChangedAt: expect.any(Date),
      },
    });
    const operations = record.mock.calls.map(([event]) => event.operation);
    expect(operations).toEqual(['STATUS_CHANGE', 'CONFLICT_RESOLVED']);
    expect(record.mock.calls[0][0]).toMatchObject({
      entityId: 't1',
      previousValue: { status: 'ASIGNADA' },
      newValue: { status: 'TERMINADA' },
      actorId: 'actor-1',
    });
  });

  it('holds a legal single step to that step’s own permission (QA -> TERMINADA needs approve, not transition)', async () => {
    const { service } = setup({
      held: ['task.status.transition', 'task.reopen'],
      taskStatus: 'QA',
    });

    await expect(
      service.resolve(
        'p1',
        'c1',
        { strategy: 'KEEP_EXTERNAL' } as never,
        'actor-1',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('needs task.write to apply any non-status field', async () => {
    const denied = setup({
      held: ['task.status.transition'],
      taskStatus: 'ASIGNADA',
      localVersion: { title: 'Mine' },
      externalVersion: { title: 'Theirs' },
    });
    await expect(
      denied.service.resolve(
        'p1',
        'c1',
        { strategy: 'KEEP_EXTERNAL' } as never,
        'actor-1',
      ),
    ).rejects.toThrow(new ForbiddenException('Missing permission: task.write'));

    const allowed = setup({
      held: ['task.write'],
      taskStatus: 'ASIGNADA',
      localVersion: { title: 'Mine' },
      externalVersion: { title: 'Theirs' },
    });
    await allowed.service.resolve(
      'p1',
      'c1',
      { strategy: 'KEEP_EXTERNAL' } as never,
      'actor-1',
    );
    expect(allowed.taskUpdate).toHaveBeenCalledWith({
      where: { id: 't1', deletedAt: null, status: 'ASIGNADA' },
      // The document's title is the document's again: whatever normalization the
      // old one had no longer applies (Roadmap GAP-39d).
      data: {
        title: 'Theirs',
        originalTitle: null,
        titleNormalization: null,
        titleNormalizationError: null,
        titleNormalizationAttempts: 0,
        titleNormalizedAt: null,
      },
    });
    // No status change, so no STATUS_CHANGE event.
    expect(allowed.record.mock.calls.map(([event]) => event.operation)).toEqual(
      ['CONFLICT_RESOLVED'],
    );
  });

  it('needs no task permission when the resolution applies nothing (KEEP_LOCAL, DISMISSED)', async () => {
    for (const strategy of ['KEEP_LOCAL', 'DISMISSED']) {
      const { service, taskUpdate, conflictUpdate } = setup({
        held: [],
        taskStatus: 'ASIGNADA',
      });
      await service.resolve('p1', 'c1', { strategy } as never, 'actor-1');
      expect(taskUpdate).not.toHaveBeenCalled();
      expect(conflictUpdate).toHaveBeenCalled();
    }
  });

  it('answers 409 and resolves nothing when the task changed after it was read (Roadmap BUG-04)', async () => {
    const { service, conflictUpdate, record } = setup({
      held: ['task.qa.approve'],
      taskStatus: 'ASIGNADA',
      staleTask: true,
    });

    await expect(
      service.resolve(
        'p1',
        'c1',
        { strategy: 'KEEP_EXTERNAL' } as never,
        'actor-1',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(conflictUpdate).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });
});

describe('ConflictsService.resolve assignee (Roadmap GAP-35a)', () => {
  const assigneeConflict = {
    kind: 'CONCURRENT_FIELD_EDIT',
    localVersion: { assigneeActorId: 'u1' },
    externalVersion: { assigneeActorId: 'u2' },
  };
  const keepExternal = { strategy: 'KEEP_EXTERNAL' } as never;

  it('needs task.assign, not task.write, and records the reassignment like any other', async () => {
    const { service, taskUpdate, assignmentCreate, record } = setup({
      held: ['task.assign'],
      taskStatus: 'ASIGNADA',
      currentAssignee: 'u1',
      ...assigneeConflict,
    });

    await service.resolve('p1', 'c1', keepExternal, 'actor-1');

    expect(taskUpdate).toHaveBeenCalledWith({
      where: {
        id: 't1',
        deletedAt: null,
        status: 'ASIGNADA',
        assigneeActorId: 'u1',
      },
      data: { assigneeActorId: 'u2' },
    });
    expect(assignmentCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        taskId: 't1',
        actorId: 'u2',
        assignedByActorId: 'actor-1',
      }),
    });
    expect(record.mock.calls.map(([event]) => event.operation)).toEqual([
      'REASSIGN',
      'CONFLICT_RESOLVED',
    ]);
  });

  it('refuses without task.assign, and needs the locked-reassign key once the task is EN_DESARROLLO', async () => {
    const withoutAssign = setup({
      held: ['task.write'],
      taskStatus: 'ASIGNADA',
      currentAssignee: 'u1',
      ...assigneeConflict,
    });
    await expect(
      withoutAssign.service.resolve('p1', 'c1', keepExternal, 'actor-1'),
    ).rejects.toThrow(
      new ForbiddenException('Missing permission: task.assign'),
    );

    const locked = setup({
      held: ['task.assign'],
      taskStatus: 'EN_DESARROLLO',
      currentAssignee: 'u1',
      ...assigneeConflict,
    });
    await expect(
      locked.service.resolve('p1', 'c1', keepExternal, 'actor-1'),
    ).rejects.toThrow(
      new ForbiddenException('Missing permission: task.reassign.locked'),
    );
    expect(locked.taskUpdate).not.toHaveBeenCalled();
  });

  it('refuses an assignee who is no longer an active member, changing nothing', async () => {
    for (const member of [
      null,
      { isActive: false, actor: { isActive: true } },
      { isActive: true, actor: { isActive: false } },
    ]) {
      const { service, taskUpdate, conflictUpdate } = setup({
        held: ['task.assign'],
        taskStatus: 'ASIGNADA',
        currentAssignee: 'u1',
        member,
        ...assigneeConflict,
      });
      await expect(
        service.resolve('p1', 'c1', keepExternal, 'actor-1'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(taskUpdate).not.toHaveBeenCalled();
      expect(conflictUpdate).not.toHaveBeenCalled();
    }
  });
});

describe('ConflictsService.resolve unrecognized status (Roadmap GAP-35b)', () => {
  const unrecognized = {
    kind: 'UNRECOGNIZED_STATUS',
    localVersion: { status: 'ASIGNADA' },
    externalVersion: { statusRaw: 'WIP' },
  };

  it('has no document value to keep: KEEP_EXTERNAL is a 400 and changes nothing', async () => {
    const { service, taskUpdate, conflictUpdate } = setup({
      held: ['task.qa.approve', 'task.write', 'task.status.transition'],
      taskStatus: 'ASIGNADA',
      ...unrecognized,
    });

    await expect(
      service.resolve(
        'p1',
        'c1',
        { strategy: 'KEEP_EXTERNAL' } as never,
        'actor-1',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(taskUpdate).not.toHaveBeenCalled();
    expect(conflictUpdate).not.toHaveBeenCalled();
  });

  it('lets a person choose a valid status, held to the permission of that move', async () => {
    const allowed = setup({
      held: ['task.status.transition'],
      taskStatus: 'ASIGNADA',
      ...unrecognized,
    });
    await allowed.service.resolve(
      'p1',
      'c1',
      {
        strategy: 'MANUAL_EDIT',
        manualValue: { status: 'EN_DESARROLLO' },
      } as never,
      'actor-1',
    );
    expect(allowed.taskUpdate).toHaveBeenCalledWith({
      where: { id: 't1', deletedAt: null, status: 'ASIGNADA' },
      data: { status: 'EN_DESARROLLO', statusChangedAt: expect.any(Date) },
    });

    const denied = setup({ held: [], taskStatus: 'ASIGNADA', ...unrecognized });
    await expect(
      denied.service.resolve(
        'p1',
        'c1',
        {
          strategy: 'MANUAL_EDIT',
          manualValue: { status: 'EN_DESARROLLO' },
        } as never,
        'actor-1',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('cannot be used to set the raw token: only contested, editable fields are accepted', async () => {
    const { service, taskUpdate } = setup({
      held: ['task.write'],
      taskStatus: 'ASIGNADA',
      ...unrecognized,
    });
    await expect(
      service.resolve(
        'p1',
        'c1',
        { strategy: 'MANUAL_EDIT', manualValue: { statusRaw: 'QA' } } as never,
        'actor-1',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(taskUpdate).not.toHaveBeenCalled();
  });
});

describe('ConflictsService.resolve of a disappeared row (Roadmap BUG-06a)', () => {
  const disappeared = {
    kind: 'ROADMAP_ROW_DISAPPEARED_NO_TERMINAL_LOG',
    localVersion: { externalId: 'PMH-5', status: 'ASIGNADA' },
    externalVersion: undefined,
  };

  it('records that the task has no row when it is kept or dismissed, so the sweep does not ask again — with no task permission', async () => {
    for (const strategy of ['KEEP_LOCAL', 'DISMISSED']) {
      const { service, taskUpdate } = setup({
        held: [],
        taskStatus: 'ASIGNADA',
        ...disappeared,
      });

      await service.resolve('p1', 'c1', { strategy } as never, 'actor-1');

      expect(taskUpdate).toHaveBeenCalledWith({
        where: { id: 't1', deletedAt: null },
        data: { roadmapTable: null, blockedSince: null },
      });
    }
  });

  it('leaves the table alone for any other kind of conflict', async () => {
    const { service, taskUpdate } = setup({
      held: [],
      taskStatus: 'ASIGNADA',
    });

    await service.resolve(
      'p1',
      'c1',
      { strategy: 'KEEP_LOCAL' } as never,
      'actor-1',
    );

    expect(taskUpdate).not.toHaveBeenCalled();
  });
});

describe('ConflictsService.resolve writes the chosen value to the document (Roadmap BUG-06b)', () => {
  const titleConflict = {
    localVersion: { title: 'Local title' },
    externalVersion: { title: 'Doc title' },
  };

  it('KEEP_LOCAL puts the task’s value into the document, given the value the document held', async () => {
    const { service, recordConflictResolution } = setup({
      held: [],
      taskStatus: 'ASIGNADA',
      currentTask: { title: 'Local title', status: 'ASIGNADA' },
      ...titleConflict,
    });

    await service.resolve(
      'p1',
      'c1',
      { strategy: 'KEEP_LOCAL' } as never,
      'actor-1',
    );

    expect(recordConflictResolution).toHaveBeenCalledWith(
      'p1',
      't1',
      { title: 'Local title' },
      { title: 'Doc title' },
      'actor-1',
      undefined,
      'UI',
    );
  });

  it('writes the chosen value back with the origin of the call, so an agent resolving through the API is not recorded as the application (Roadmap GAP-44)', async () => {
    const { service, recordConflictResolution } = setup({
      held: [],
      taskStatus: 'ASIGNADA',
      currentTask: { title: 'Local title', status: 'ASIGNADA' },
      ...titleConflict,
    });

    await service.resolve(
      'p1',
      'c1',
      { strategy: 'KEEP_LOCAL' } as never,
      'agent-1',
      'API',
    );

    expect(recordConflictResolution).toHaveBeenCalledWith(
      'p1',
      't1',
      { title: 'Local title' },
      { title: 'Doc title' },
      'agent-1',
      undefined,
      'API',
    );
  });

  it('MANUAL_EDIT writes the person’s value, and only fields whose value differs from the document', async () => {
    const { service, recordConflictResolution } = setup({
      held: ['task.write'],
      taskStatus: 'ASIGNADA',
      localVersion: { title: 'Local', acceptanceCriteria: 'Same' },
      externalVersion: { title: 'Doc', acceptanceCriteria: 'Same' },
    });

    await service.resolve(
      'p1',
      'c1',
      {
        strategy: 'MANUAL_EDIT',
        manualValue: { title: 'Merged', acceptanceCriteria: 'Same' },
      } as never,
      'actor-1',
    );

    expect(recordConflictResolution).toHaveBeenCalledWith(
      'p1',
      't1',
      { title: 'Merged' },
      { title: 'Doc' },
      'actor-1',
      undefined,
      'UI',
    );
  });

  it('writes nothing for KEEP_EXTERNAL, DISMISSED, a field the document has no cell for, or a conflict with no document side', async () => {
    for (const strategy of ['KEEP_EXTERNAL', 'DISMISSED']) {
      const { service, recordConflictResolution } = setup({
        held: ['task.write'],
        taskStatus: 'ASIGNADA',
        ...titleConflict,
      });
      await service.resolve('p1', 'c1', { strategy } as never, 'actor-1');
      expect(recordConflictResolution).not.toHaveBeenCalled();
    }

    const rawOwner = setup({
      held: [],
      taskStatus: 'ASIGNADA',
      currentTask: { rawOwner: 'mine' },
      localVersion: { rawOwner: 'mine' },
      externalVersion: { rawOwner: 'theirs' },
    });
    await rawOwner.service.resolve(
      'p1',
      'c1',
      { strategy: 'KEEP_LOCAL' } as never,
      'actor-1',
    );
    expect(rawOwner.recordConflictResolution).not.toHaveBeenCalled();
  });

  it.each([
    { strategy: 'KEEP_EXTERNAL', calls: [['p1', 't1']] },
    { strategy: 'KEEP_LOCAL', calls: [] },
    { strategy: 'DISMISSED', calls: [] },
  ])(
    'reports that the document side was taken only for KEEP_EXTERNAL ($strategy, Roadmap BUG-29)',
    async ({ strategy, calls }) => {
      const { service, recordDocumentSideTaken } = setup({
        held: ['task.write'],
        taskStatus: 'ASIGNADA',
        ...titleConflict,
      });

      await service.resolve('p1', 'c1', { strategy } as never, 'actor-1');

      expect(recordDocumentSideTaken.mock.calls).toEqual(calls);
    },
  );

  it('does not fail or undo a resolution because the document could not be written', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { service, conflictUpdate } = setup({
      held: [],
      taskStatus: 'ASIGNADA',
      currentTask: { title: 'Local title' },
      writeBackFails: true,
      ...titleConflict,
    });

    await expect(
      service.resolve(
        'p1',
        'c1',
        { strategy: 'KEEP_LOCAL' } as never,
        'actor-1',
      ),
    ).resolves.toBeDefined();
    expect(conflictUpdate).toHaveBeenCalled();
  });
});

describe('ConflictsService.resolve RESTORE_ROW (Roadmap GAP-46)', () => {
  const disappeared = {
    kind: 'ROADMAP_ROW_DISAPPEARED_NO_TERMINAL_LOG',
    localVersion: {
      externalId: 'T-1',
      status: 'PENDIENTE',
      roadmapTable: 'ACTIVE',
    },
    externalVersion: undefined,
  };
  const restore = { strategy: 'RESTORE_ROW' } as never;

  it('writes the row of the task back, with the origin of the call, and settles the conflict', async () => {
    const { service, recordTaskEvent, conflictUpdate } = setup({
      held: ['task.write'],
      taskStatus: 'PENDIENTE',
      ...disappeared,
    });

    await service.resolve('p1', 'c1', restore, 'actor-1', 'API');

    expect(recordTaskEvent).toHaveBeenCalledWith(
      'p1',
      't1',
      'RESTORED',
      'actor-1',
      undefined,
      'API',
    );
    expect(conflictUpdate).toHaveBeenCalled();
  });

  it('changes nothing on the task itself: it keeps its status, assignee and table', async () => {
    const { service, taskUpdate } = setup({
      held: ['task.write'],
      taskStatus: 'PENDIENTE',
      ...disappeared,
    });

    await service.resolve('p1', 'c1', restore, 'actor-1');

    expect(taskUpdate).not.toHaveBeenCalled();
  });

  it('refuses a person who may resolve conflicts but not write tasks, and writes nothing', async () => {
    const { service, recordTaskEvent, conflictUpdate } = setup({
      held: [],
      taskStatus: 'PENDIENTE',
      ...disappeared,
    });

    await expect(
      service.resolve('p1', 'c1', restore, 'actor-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(recordTaskEvent).not.toHaveBeenCalled();
    expect(conflictUpdate).not.toHaveBeenCalled();
  });

  it('refuses a conflict that is not about a row that left the document', async () => {
    const { service, recordTaskEvent } = setup({
      held: ['task.write'],
      taskStatus: 'PENDIENTE',
    });

    await expect(
      service.resolve('p1', 'c1', restore, 'actor-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(recordTaskEvent).not.toHaveBeenCalled();
  });

  it('leaves the conflict open when the row could not be written', async () => {
    const { service, conflictUpdate } = setup({
      held: ['task.write'],
      taskStatus: 'PENDIENTE',
      restoreFails: true,
      ...disappeared,
    });

    await expect(
      service.resolve('p1', 'c1', restore, 'actor-1'),
    ).rejects.toThrow('EACCES');
    expect(conflictUpdate).not.toHaveBeenCalled();
  });
});

describe('ConflictsService.resolve QA_APPROVAL_REQUIRED (Roadmap GAP-41)', () => {
  const closesQa = {
    kind: 'QA_APPROVAL_REQUIRED',
    localVersion: { status: 'QA' },
    externalVersion: { status: 'TERMINADA' },
  };
  const rowGone = {
    ...closesQa,
    localVersion: { status: 'QA', roadmapTable: 'ACTIVE' },
  };

  it('refuses to close the task for someone who cannot approve QA', async () => {
    const { service, taskUpdate } = setup({
      held: ['task.write'],
      taskStatus: 'QA',
      ...closesQa,
    });

    await expect(
      service.resolve(
        'p1',
        'c1',
        { strategy: 'KEEP_EXTERNAL' } as never,
        'actor-1',
      ),
    ).rejects.toThrow('Missing permission: task.qa.approve');
    expect(taskUpdate).not.toHaveBeenCalled();
  });

  it('closes the task for someone who can', async () => {
    const { service, taskUpdate } = setup({
      held: ['task.qa.approve'],
      taskStatus: 'QA',
      ...closesQa,
    });

    await service.resolve(
      'p1',
      'c1',
      { strategy: 'KEEP_EXTERNAL' } as never,
      'actor-1',
    );

    expect(taskUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'TERMINADA' }),
      }),
    );
  });

  it('leaves the task as it is when PM Hub’s side is kept, and needs no permission to say so', async () => {
    const { service, taskUpdate, conflictUpdate } = setup({
      held: [],
      taskStatus: 'QA',
      ...closesQa,
    });

    await service.resolve(
      'p1',
      'c1',
      { strategy: 'KEEP_LOCAL' } as never,
      'actor-1',
    );

    expect(taskUpdate).not.toHaveBeenCalled();
    expect(conflictUpdate).toHaveBeenCalled();
  });

  it('records that the task has no row when PM Hub’s side is kept and the row had left, so it is not asked again', async () => {
    const { service, taskUpdate } = setup({
      held: [],
      taskStatus: 'QA',
      ...rowGone,
    });

    await service.resolve(
      'p1',
      'c1',
      { strategy: 'KEEP_LOCAL' } as never,
      'actor-1',
    );

    expect(taskUpdate).toHaveBeenCalledWith({
      where: { id: 't1', deletedAt: null },
      data: { roadmapTable: null, blockedSince: null },
    });
  });
});
