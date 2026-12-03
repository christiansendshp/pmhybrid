import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { LabelPipe } from '../../shared/label.pipe.js';
import { DOCUMENT, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import {
  DocumentHeading,
  extractHeadings,
  findMatchingLines,
  highlightSegments,
} from '../../core/document-view.js';
import {
  DOCUMENT_KINDS,
  DocumentKind,
  DocumentRevisionSummary,
  DocumentsService,
  LedgerWord,
  ParsedAgentslog,
  ParsedRoadmapRow,
  UntrackedWork,
} from '../../core/documents.service.js';
import { describeHttpError } from '../../core/http-error.js';
import { ProjectContext } from '../../core/project-context.js';

type ViewMode = 'documental' | 'structured';

/** Documents (brief §10): documental + structured read views, search with
 * highlight and section navigation over the raw content, and revision
 * history. No orchestration or write-back here — synchronization.module. */
@Component({
  selector: 'app-documents-viewer',
  imports: [
    LabelPipe,
    DatePipe,
    FormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  templateUrl: './documents-viewer.html',
  styleUrl: './documents-viewer.scss',
})
export class DocumentsViewer implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly documentsService = inject(DocumentsService);
  private readonly context = inject(ProjectContext);

  readonly documentKinds = DOCUMENT_KINDS;
  readonly selectedKind = signal<DocumentKind>('roadmap');
  readonly viewMode = signal<ViewMode>('documental');
  readonly searchQuery = signal('');

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly rawContent = signal<string | null>(null);
  readonly roadmapRows = signal<ParsedRoadmapRow[] | null>(null);
  readonly agentslog = signal<ParsedAgentslog | null>(null);
  /** The status words of the ledger and what PM Hub reads them as (Roadmap TASK-30); null until read or when it could not be. */
  readonly ledgerWords = signal<LedgerWord[] | null>(null);
  readonly unknownWords = computed(() =>
    (this.ledgerWords() ?? []).filter((word) => word.canonicalStatus === 'OTHER'),
  );
  /** The IDs the ledger works on that are no task of the project (Roadmap TASK-33); null until read or when it could not be. */
  readonly untrackedWork = signal<UntrackedWork[] | null>(null);
  readonly untrackedClosed = computed(
    () => (this.untrackedWork() ?? []).filter((work) => work.closed).length,
  );
  /** Importing closed work as done tasks changes the project's numbers, so it takes the permission to write tasks (Roadmap TASK-34). */
  /** The IDs of the closed work, for importing them all. */
  readonly closedUntrackedIds = computed(() =>
    (this.untrackedWork() ?? []).filter((work) => work.closed).map((work) => work.externalId),
  );
  readonly canImport = computed(() => this.context.permissions().includes('task.write'));
  /** The IDs a person asked to import, waiting for them to confirm; null when nothing is asked. */
  readonly confirmingImport = signal<string[] | null>(null);
  readonly importing = signal(false);
  readonly importNote = signal<string | null>(null);
  readonly importError = signal<string | null>(null);
  readonly unknownWordEntries = computed(() =>
    this.unknownWords().reduce((total, word) => total + word.entries, 0),
  );

  readonly revisions = signal<DocumentRevisionSummary[]>([]);
  readonly revisionsLoading = signal(false);
  /** null = viewing the live document; set = viewing one past revision's content instead. */
  readonly viewingRevisionId = signal<string | null>(null);
  readonly revisionContent = signal<string | null>(null);
  readonly revisionError = signal<string | null>(null);

  /** Whichever content is on screen right now — the live document, or a past revision. */
  readonly displayedContent = computed(() =>
    this.viewingRevisionId() ? this.revisionContent() : this.rawContent(),
  );
  readonly contentLines = computed(() => (this.displayedContent() ?? '').split('\n'));
  readonly headings = computed<DocumentHeading[]>(() =>
    extractHeadings(this.displayedContent() ?? ''),
  );
  readonly headingIdByLine = computed(
    () => new Map(this.headings().map((heading) => [heading.lineIndex, heading.id])),
  );

  /**
   * A section link's address: this page plus the heading's anchor. A bare
   * `#doc-line-…` resolves against `<base href="/">` and leaves the project
   * (Roadmap BUG-28); the address is still a real one to copy or open apart.
   */
  sectionHref(headingId: string): string {
    return `${this.router.url.split('#')[0]}#doc-line-${headingId}`;
  }

  /** Goes to the heading inside the page, without navigating: scrolled to and focused, so the keyboard follows. */
  goToSection(event: MouseEvent, headingId: string): void {
    const target = this.document.getElementById(`doc-line-${headingId}`);
    // A click that asks for a new tab or window keeps the link's own address.
    if (!target || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    event.preventDefault();
    target.scrollIntoView({ block: 'start' });
    target.focus({ preventScroll: true });
  }
  readonly matchingLineCount = computed(
    () => findMatchingLines(this.displayedContent() ?? '', this.searchQuery()).length,
  );

  readonly filteredRoadmapRows = computed(() => {
    const rows = this.roadmapRows();
    const query = this.searchQuery().trim().toLowerCase();
    if (!rows || !query) {
      return rows;
    }
    return rows.filter((row) =>
      [row.externalId, row.outcome, row.blocker, row.statusRaw, row.ownerName].some((value) =>
        value?.toLowerCase().includes(query),
      ),
    );
  });

  readonly filteredAgentslogEntries = computed(() => {
    const log = this.agentslog();
    const query = this.searchQuery().trim().toLowerCase();
    if (!log || !query) {
      return log?.entries ?? null;
    }
    return log.entries.filter((entry) =>
      [entry.taskExternalId, entry.statusWord, entry.summary, entry.agentName].some((value) =>
        value?.toLowerCase().includes(query),
      ),
    );
  });

  readonly segmentsFor = (line: string) => highlightSegments(line, this.searchQuery());

  private get projectId(): string {
    return this.route.parent!.snapshot.paramMap.get('projectId')!;
  }

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  async onKindChange(kind: DocumentKind): Promise<void> {
    this.selectedKind.set(kind);
    this.searchQuery.set('');
    await this.reload();
  }

  async onViewModeChange(mode: ViewMode): Promise<void> {
    this.viewMode.set(mode);
    await this.reload();
  }

  async viewRevision(revisionId: string): Promise<void> {
    this.revisionError.set(null);
    this.viewingRevisionId.set(revisionId);
    try {
      const revision = await this.documentsService.getRevision(
        this.projectId,
        this.selectedKind(),
        revisionId,
      );
      this.revisionContent.set(revision.rawContent);
    } catch (error) {
      this.revisionError.set(describeHttpError(error, 'No se pudo cargar esa revisión.'));
      this.viewingRevisionId.set(null);
    }
  }

  /** Asks to import some closed work: nothing is created until the person confirms, with the count in view. */
  askImport(ids: string[]): void {
    this.importNote.set(null);
    this.importError.set(null);
    this.confirmingImport.set(ids);
  }

  cancelImport(): void {
    this.confirmingImport.set(null);
  }

  async confirmImport(): Promise<void> {
    const ids = this.confirmingImport();
    if (!ids || this.importing()) {
      return;
    }
    this.importing.set(true);
    this.importError.set(null);
    try {
      const result = await this.documentsService.importUntracked(this.projectId, ids);
      const made = result.imported.length;
      const left = result.skipped.length;
      this.importNote.set(
        (made === 0
          ? 'No se importó ninguna tarea.'
          : made === 1
            ? 'Se importó 1 tarea terminada.'
            : `Se importaron ${made} tareas terminadas.`) +
          (left > 0
            ? ` No se ${left === 1 ? 'importó 1' : `importaron ${left}`}: ya no están en la lista o siguen abiertas.`
            : ''),
      );
      this.confirmingImport.set(null);
      this.untrackedWork.set(
        await this.documentsService.getUntrackedWork(this.projectId).catch(() => null),
      );
    } catch (error) {
      this.importError.set(describeHttpError(error, 'No se pudo importar.'));
    } finally {
      this.importing.set(false);
    }
  }

  /** Shows the entries of one ID: the search of the list is set to it (Roadmap TASK-33). */
  showEntriesOf(externalId: string): void {
    this.searchQuery.set(externalId);
  }

  viewCurrent(): void {
    this.viewingRevisionId.set(null);
    this.revisionContent.set(null);
    this.revisionError.set(null);
  }

  private async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.rawContent.set(null);
    this.roadmapRows.set(null);
    this.agentslog.set(null);
    this.ledgerWords.set(null);
    this.untrackedWork.set(null);
    this.revisions.set([]);
    this.viewCurrent();
    try {
      const kind = this.selectedKind();
      if (this.viewMode() === 'documental') {
        this.revisionsLoading.set(true);
        const [doc, revisions] = await Promise.all([
          this.documentsService.getRaw(this.projectId, kind),
          this.documentsService.listRevisions(this.projectId, kind),
        ]);
        this.rawContent.set(doc.content);
        this.revisions.set(revisions);
      } else if (kind === 'roadmap') {
        this.roadmapRows.set(await this.documentsService.getStructuredRoadmap(this.projectId));
      } else if (kind === 'agentslog') {
        this.agentslog.set(await this.documentsService.getStructuredAgentslog(this.projectId));
        // The list of words is a help, not the document: without it the entries still show.
        this.ledgerWords.set(
          await this.documentsService.getLedgerWords(this.projectId).catch(() => null),
        );
        this.untrackedWork.set(
          await this.documentsService.getUntrackedWork(this.projectId).catch(() => null),
        );
      }
    } catch (error) {
      this.error.set(describeHttpError(error, 'No se pudo cargar este documento.'));
    } finally {
      this.loading.set(false);
      this.revisionsLoading.set(false);
    }
  }
}
