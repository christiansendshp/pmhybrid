import { IsIn, IsObject, IsOptional } from 'class-validator';
import { ConflictResolutionKind } from '@prisma/client';

/** RESTORE_ROW is only history: a vanished row is restored from the removed task now (Roadmap GAP-77). */
const STRATEGIES = Object.values(ConflictResolutionKind).filter(
  (strategy) => strategy !== ConflictResolutionKind.RESTORE_ROW,
);

export class ResolveConflictDto {
  @IsIn(STRATEGIES)
  strategy!: ConflictResolutionKind;

  /** Required for MANUAL_EDIT — the fields to apply onto the Task. */
  @IsObject()
  @IsOptional()
  manualValue?: Record<string, unknown>;
}
