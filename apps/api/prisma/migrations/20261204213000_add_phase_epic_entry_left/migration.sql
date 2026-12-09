-- When the sync first found the entry of a phase or an epic gone, so keeping or removing it is decided once (Roadmap GAP-78).
ALTER TABLE "Phase" ADD COLUMN "entryLeftAt" TIMESTAMP(3);
ALTER TABLE "Epic" ADD COLUMN "entryLeftAt" TIMESTAMP(3);
