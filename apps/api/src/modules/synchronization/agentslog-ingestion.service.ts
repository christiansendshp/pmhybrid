import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AgentLedgerLinkService } from '../agents/agent-ledger-link.service.js';
import { classifyLedgerWord } from '../roadmap/ledger-status.util.js';
import {
  AgentslogParserService,
  ParsedAgentLogEntry,
} from '../roadmap/agentslog-parser.service.js';
import { PROJECT_REPOSITORY_PROVIDER } from '../git-providers/project-repository-provider.interface.js';
import type { ProjectRepositoryProvider } from '../git-providers/project-repository-provider.interface.js';

/** Extensible, not hardcoded forever (docs/synchronization.md step 6). */
export const TERMINAL_STATUS_WORDS = ['DONE'];

/**
 * The places a `## Previous segment` pointer can name its archive (Roadmap
 * BUG-09): as written, and without a leading `docs/`. The latest skill's rotate
 * writes the path from the repository root (`docs/history/Agentslog-...md`),
 * while the project's files are read relative to its docs folder, where that
 * archive is `history/Agentslog-...md`.
 */
export function archiveCandidates(archivePath: string): string[] {
  const written = archivePath.trim().replaceAll('\\', '/').replace(/^\.\//, '');
  const fromDocs = written.replace(/^docs\//, '');
  return fromDocs === written ? [written] : [written, fromDocs];
}

/**
 * Whether an archive is the one its pointer hashed (Roadmap GAP-51). Git may rewrite the line endings
 * between the hashing and the reading (a Windows checkout, or a rotation of a ledger checked out that
 * way), which changes the bytes and nothing the ledger says: the same text with all its line endings LF,
 * or all CRLF, counts too. Any other difference does not.
 */
export function archiveMatches(content: string, sha256: string): boolean {
  const lf = content.replaceAll('\r\n', '\n');
  return [content, lf, lf.replaceAll('\n', '\r\n')].some(
    (variant) => createHash('sha256').update(variant).digest('hex') === sha256,
  );
}

/**
 * Parses Agentslog.md, following a `## Previous segment` rotation pointer
 * exactly once and verifying its SHA-256 before trusting it (the
 * disappeared-row hazard in docs/synchronization.md step 6 depends on this
 * — a DONE entry that rotated out before its Roadmap row vanished must
 * still be found). Deferred in FASE-06 by design; this is where it lands.
 */
@Injectable()
export class AgentslogIngestionService {
  constructor(
    private readonly parser: AgentslogParserService,
    @Inject(PROJECT_REPOSITORY_PROVIDER)
    private readonly repositoryProvider: ProjectRepositoryProvider,
    private readonly agentLinks: AgentLedgerLinkService,
  ) {}

  async parseWithArchive(
    docsPath: string,
    hotContent: string,
  ): Promise<ParsedAgentLogEntry[]> {
    const hot = this.parser.parse(hotContent);
    if (!hot.previousSegment) {
      return hot.entries;
    }

    const archiveContent = await this.readArchive(
      docsPath,
      hot.previousSegment.archivePath,
    );
    if (archiveContent === null) {
      // Archive referenced but unreadable — proceed with the hot log only
      // rather than failing the whole sync over a missing history file.
      return hot.entries;
    }

    if (!archiveMatches(archiveContent, hot.previousSegment.sha256)) {
      // "verifying its hash before trusting its content" — a mismatch means
      // don't trust it; fall back to hot-log-only rather than ingest
      // possibly-tampered-with or corrupted history.
      return hot.entries;
    }

    const archived = this.parser.parse(archiveContent);
    // Marked, so a reader of "the latest entry of a task" knows the hot ledger's come after these.
    return [
      ...hot.entries,
      ...archived.entries.map((entry) => ({
        ...entry,
        archived: true as const,
      })),
    ];
  }

  /** The archive under whichever of its possible paths is readable, or null. */
  private async readArchive(
    docsPath: string,
    archivePath: string,
  ): Promise<string | null> {
    for (const candidate of archiveCandidates(archivePath)) {
      try {
        return await this.repositoryProvider.readFile(docsPath, candidate);
      } catch {
        // Try the next place it can be.
      }
    }
    return null;
  }

  /**
   * Stores the entries that are not stored yet, one per rawEntryHash. What is stored is the only record of
   * what was read: a write of PM Hub's own leaves the file seen and its entry not (Roadmap BUG-37).
   * `changedRevisionId` is the ledger revision this run recorded, or null when the file had not changed:
   * the new entries then belong to the newest one. Returns how many of them it linked to an agent.
   */
  async ingest(
    tx: Prisma.TransactionClient,
    projectId: string,
    entries: ParsedAgentLogEntry[],
    changedRevisionId: string | null,
  ): Promise<number> {
    const unread = await this.unread(tx, projectId, entries);
    if (unread.length === 0) {
      return 0;
    }
    const sourceDocumentRevisionId =
      changedRevisionId ?? (await this.newestRevisionId(tx, projectId));
    // Which agent each name is (Roadmap TASK-02), decided once for the run.
    const agents = await this.agentLinks.resolve(
      unread.map((entry) => entry.agentName),
      tx,
    );
    let linked = 0;
    for (const entry of unread) {
      const task = await tx.task.findFirst({
        where: { projectId, externalId: entry.taskExternalId },
        select: { id: true },
      });

      const word = classifyLedgerWord(entry.statusWord);
      const agentActorId = agents.get(entry.agentName) ?? null;
      if (agentActorId !== null) {
        linked += 1;
      }
      await tx.agentLogEvent.create({
        data: {
          projectId,
          taskExternalId: entry.taskExternalId,
          taskId: task?.id,
          agentName: entry.agentName,
          agentActorId,
          timestampFromLog: new Date(entry.timestampFromLog),
          statusWord: entry.statusWord,
          canonicalStatus: word.canonicalStatus,
          statusQualifier: word.qualifier,
          handoffTo: entry.handoff ?? null,
          reviewResult: entry.review ?? null,
          summary: entry.summary,
          files: entry.files,
          verify: entry.verify,
          followUp: entry.followUp,
          rawEntryHash: entry.rawEntryHash,
          sourceDocumentRevisionId,
        },
      });
    }
    return linked;
  }

  /** The entries the project has not stored, one of each, in the order given. One query however long the ledger. */
  private async unread(
    tx: Prisma.TransactionClient,
    projectId: string,
    entries: ParsedAgentLogEntry[],
  ): Promise<ParsedAgentLogEntry[]> {
    const stored = await tx.agentLogEvent.findMany({
      where: { projectId },
      select: { rawEntryHash: true },
    });
    const seen = new Set(stored.map((event) => event.rawEntryHash));
    return entries.filter((entry) => {
      if (seen.has(entry.rawEntryHash)) {
        return false;
      }
      seen.add(entry.rawEntryHash);
      return true;
    });
  }

  private async newestRevisionId(
    tx: Prisma.TransactionClient,
    projectId: string,
  ): Promise<string> {
    const revision = await tx.documentRevision.findFirstOrThrow({
      where: { document: { projectId, kind: 'AGENTSLOG' } },
      orderBy: { capturedAt: 'desc' },
      select: { id: true },
    });
    return revision.id;
  }

  /**
   * Takes the Name off the status word of the entries stored with it (Roadmap BUG-18). Until the parser read
   * `DONE | Name` as the word `DONE` (TASK-26) such an entry was stored whole, so BR-003's terminal check,
   * which is the exact word, never saw a task closed with the latest skill's `done`. It looks at each
   * distinct word once and a second run changes nothing. Returns how many entries it set.
   */
  async normalizeStatusWords(
    tx: Prisma.TransactionClient,
    projectId: string,
  ): Promise<number> {
    const named = await tx.agentLogEvent.groupBy({
      by: ['statusWord'],
      where: { projectId, statusWord: { contains: ' | ' } },
    });
    let set = 0;
    for (const { statusWord } of named) {
      const word = statusWord.split(' | ')[0].trim();
      const classified = classifyLedgerWord(word);
      const { count } = await tx.agentLogEvent.updateMany({
        where: { projectId, statusWord },
        data: {
          statusWord: word,
          canonicalStatus: classified.canonicalStatus,
          statusQualifier: classified.qualifier,
        },
      });
      set += count;
    }
    return set;
  }

  /**
   * Gives the entries that were read before their word was classified, or whose word was not known
   * then, the canonical status and qualifier of their word (Roadmap TASK-06). It looks at each
   * distinct word once, so it costs a handful of statements however long the ledger is, and a
   * second run changes nothing; a word the table does not know is `OTHER` (Roadmap TASK-29), so
   * none is left null but an empty one. Returns how many it set.
   */
  async classifyUnclassified(
    tx: Prisma.TransactionClient,
    projectId: string,
  ): Promise<number> {
    const unclassified = await tx.agentLogEvent.groupBy({
      by: ['statusWord'],
      where: { projectId, canonicalStatus: null },
    });
    let set = 0;
    for (const { statusWord } of unclassified) {
      const word = classifyLedgerWord(statusWord);
      if (word.canonicalStatus === null) {
        continue;
      }
      const { count } = await tx.agentLogEvent.updateMany({
        where: { projectId, statusWord, canonicalStatus: null },
        data: {
          canonicalStatus: word.canonicalStatus,
          statusQualifier: word.qualifier,
        },
      });
      set += count;
    }
    return set;
  }

  async hasTerminalEntry(
    tx: Prisma.TransactionClient,
    projectId: string,
    taskExternalId: string,
  ): Promise<boolean> {
    const count = await tx.agentLogEvent.count({
      where: {
        projectId,
        taskExternalId,
        statusWord: { in: TERMINAL_STATUS_WORDS },
      },
    });
    return count > 0;
  }

  /** Which of these Roadmap IDs the ledger closes: one read for all of them. */
  async terminalTaskIds(
    tx: Prisma.TransactionClient,
    projectId: string,
    taskExternalIds: readonly string[],
  ): Promise<Set<string>> {
    if (taskExternalIds.length === 0) {
      return new Set();
    }
    const closed = await tx.agentLogEvent.findMany({
      where: {
        projectId,
        taskExternalId: { in: [...taskExternalIds] },
        statusWord: { in: TERMINAL_STATUS_WORDS },
      },
      distinct: ['taskExternalId'],
      select: { taskExternalId: true },
    });
    return new Set(closed.map((event) => event.taskExternalId!));
  }
}
