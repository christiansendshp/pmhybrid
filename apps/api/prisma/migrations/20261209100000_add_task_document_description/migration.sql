-- AlterTable: the Description cell of the row as sync last read it (Roadmap GAP-79)
ALTER TABLE "Task" ADD COLUMN "documentDescription" TEXT;
