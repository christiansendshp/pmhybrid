import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import { missingPermissionText, translateApiMessage } from './api-messages.js';
import { describeHttpError } from './http-error.js';

describe('translateApiMessage (Roadmap BUG-22)', () => {
  it('says the API sentences the UI meets in Spanish', () => {
    expect(
      translateApiMessage('This change would leave no actor able to manage roles; refused'),
    ).toBe('No se guardó: con este cambio nadie podría gestionar los roles (roles.manage).');
    expect(translateApiMessage('This dependency would create a cycle')).toContain('ciclo');
    expect(translateApiMessage('This project requires a reviewer to move a task to QA')).toContain(
      'exige un revisor',
    );
    expect(translateApiMessage('Assignee is inactive')).toContain('desactivado');
  });

  it('keeps the permission key in a missing-permission message, and says what it allows', () => {
    expect(translateApiMessage('Missing permission: task.reopen')).toBe(
      'Tu rol no permite reabrir una tarea terminada (falta el permiso task.reopen).',
    );
    expect(missingPermissionText('custom.key')).toBe('Tu rol no tiene el permiso custom.key.');
  });

  it('fills in the values of the messages that carry one', () => {
    expect(translateApiMessage('Cannot transition from PENDIENTE to EN_DESARROLLO')).toBe(
      'No se puede pasar una tarea de PENDIENTE a EN DESARROLLO.',
    );
    expect(translateApiMessage("'externalId' cannot be manually edited")).toBe(
      'ID del Roadmap no se puede editar a mano.',
    );
    expect(translateApiMessage('ledgerName is longer than 80 characters')).toBe(
      'El nombre en el registro tiene más de 80 caracteres.',
    );
    expect(translateApiMessage('alias number 2 is empty')).toBe('El alias número 2 está vacío.');
  });

  it("translates the frame of a document problem and keeps the parser's own detail", () => {
    expect(translateApiMessage('Not saved: Roadmap.md line 4: bad indentation')).toBe(
      'No se guardó: Roadmap.md line 4: bad indentation',
    );
    expect(
      translateApiMessage(
        "Could not read Roadmap.md or Agentslog.md from the project's docs folder (ENOENT) — check that the folder exists and holds them",
      ),
    ).toContain('No se pudo leer Roadmap.md o Agentslog.md');
  });

  it("says the framework's own answers in Spanish too", () => {
    expect(translateApiMessage('ThrottlerException: Too Many Requests')).toContain(
      'Demasiadas solicitudes',
    );
    expect(translateApiMessage('Internal server error')).toContain('Error interno');
  });

  it('shows a message it does not know as it came, rather than hiding the reason', () => {
    expect(translateApiMessage('title must be shorter than or equal to 200 characters')).toBe(
      'title must be shorter than or equal to 200 characters',
    );
  });
});

describe('describeHttpError', () => {
  const failure = (body: unknown, status = 400) => new HttpErrorResponse({ status, error: body });

  it('translates the message of a failed request', () => {
    expect(describeHttpError(failure({ message: 'Missing permission: task.assign' }, 403))).toBe(
      'Tu rol no permite asignar tareas (falta el permiso task.assign).',
    );
  });

  it('translates each message of a validation failure', () => {
    expect(
      describeHttpError(failure({ message: ['A task cannot depend on itself', 'Task not found'] })),
    ).toBe('Una tarea no puede depender de sí misma. La tarea no existe.');
  });

  it('falls back to a Spanish sentence when the failure carries no message', () => {
    expect(describeHttpError(failure({}))).toBe('No se pudo guardar el cambio.');
    expect(describeHttpError(new Error('boom'), 'No se pudo mover la tarea.')).toBe(
      'No se pudo mover la tarea.',
    );
  });
});
