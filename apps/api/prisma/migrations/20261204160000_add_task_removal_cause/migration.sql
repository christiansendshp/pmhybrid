-- CreateEnum: what removed a task, so only a person's removal is final for sync (Roadmap GAP-77, ADR-041)
CREATE TYPE "TaskRemovalCause" AS ENUM ('APP', 'ROADMAP', 'STRUCTURAL');

-- AlterTable
ALTER TABLE "Task" ADD COLUMN "removalCause" "TaskRemovalCause";

-- Tasks removed before the cause was kept: the sync's retirement of a phase or epic entry says so in
-- the audit trail, and every other removal was a person's.
UPDATE "Task" AS t
SET "removalCause" = (CASE WHEN EXISTS (
    SELECT 1 FROM "AuditEvent" AS a
    WHERE a."entityType" = 'Task'
      AND a."entityId" = t."id"
      AND a."operation" = 'DELETE'
      AND a."newValue" ->> 'reason' = 'the entry is a phase or an epic'
  ) THEN 'STRUCTURAL' ELSE 'APP' END)::"TaskRemovalCause"
WHERE t."deletedAt" IS NOT NULL;

-- An earlier sync linked a "Depends on" cell to a removed task it named: that goes back to the
-- reference the document wrote, as a dependency on a task that is not there.
UPDATE "TaskDependency" AS d
SET "rawExternalRef" = COALESCE(d."rawExternalRef", t."externalId"), "dependsOnTaskId" = NULL
FROM "Task" AS t
WHERE d."dependsOnTaskId" = t."id"
  AND t."deletedAt" IS NOT NULL
  AND COALESCE(d."rawExternalRef", t."externalId") IS NOT NULL;
