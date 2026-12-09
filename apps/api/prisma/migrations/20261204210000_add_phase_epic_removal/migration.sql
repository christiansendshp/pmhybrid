-- A phase or an epic whose Roadmap entry leaves unfinished is soft deleted (Roadmap GAP-78).
ALTER TABLE "Phase" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "Epic" ADD COLUMN "deletedAt" TIMESTAMP(3);
