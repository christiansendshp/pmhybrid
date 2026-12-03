import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatSelectHarness } from '@angular/material/select/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReviewerDialog, ReviewerDialogData } from './reviewer-dialog.js';

const ANA = { id: 'ana', displayName: 'Ana García', kind: 'HUMAN' as const };
const CLAUDE = { id: 'claude', displayName: 'Claude', kind: 'AI_AGENT' as const };

describe('ReviewerDialog (Roadmap BUG-23)', () => {
  let close: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    close = vi.fn();
  });

  async function render(data: Partial<ReviewerDialogData> = {}) {
    TestBed.configureTestingModule({
      imports: [ReviewerDialog],
      providers: [
        {
          provide: MAT_DIALOG_DATA,
          useValue: { task: 'Build API', reviewers: [ANA, CLAUDE], previous: null, ...data },
        },
        { provide: MatDialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(ReviewerDialog);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const button = (label: string) =>
      Array.from(root.querySelectorAll('button')).find((candidate) =>
        candidate.textContent?.includes(label),
      )!;
    const select = () => TestbedHarnessEnvironment.loader(fixture).getHarness(MatSelectHarness);
    return { fixture, root, button, select };
  }

  it('says which task is going to QA', async () => {
    const { root } = await render();

    expect(root.textContent).toContain('Build API');
  });

  it('offers each member who may approve, saying whether they are a person or an agent', async () => {
    const { select } = await render();
    const field = await select();

    await field.open();
    const offered = await Promise.all((await field.getOptions()).map((option) => option.getText()));

    expect(offered).toEqual(['Ana García (Humano)', 'Claude (Agente IA)']);
  });

  it('does not let the move be confirmed before somebody is chosen', async () => {
    const { button } = await render();

    expect(button('Pasar a QA').disabled).toBe(true);
  });

  it('closes with the id of the reviewer chosen', async () => {
    const { select, button, fixture } = await render();
    const field = await select();

    await field.open();
    await field.clickOptions({ text: 'Claude (Agente IA)' });
    fixture.detectChanges();
    button('Pasar a QA').click();

    expect(close).toHaveBeenCalledWith('claude');
  });

  it('starts with the only candidate chosen', async () => {
    const { button } = await render({ reviewers: [ANA] });

    button('Pasar a QA').click();

    expect(close).toHaveBeenCalledWith('ana');
  });

  it('starts with the reviewer the task had before, when they may still approve', async () => {
    const { button } = await render({ previous: 'claude' });

    button('Pasar a QA').click();

    expect(close).toHaveBeenCalledWith('claude');
  });

  it('chooses nobody when the reviewer the task had before is no longer a candidate', async () => {
    const { button } = await render({ previous: 'gone' });

    expect(button('Pasar a QA').disabled).toBe(true);
  });

  it('closes with nothing when the person cancels', async () => {
    const { button } = await render({ reviewers: [ANA] });

    button('Cancelar').click();

    expect(close).toHaveBeenCalledWith(undefined);
  });
});
