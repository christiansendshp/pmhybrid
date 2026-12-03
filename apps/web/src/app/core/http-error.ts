import { HttpErrorResponse } from '@angular/common/http';
import { translateApiMessage } from './api-messages.js';

/**
 * Why a request failed, in Spanish: the API's message(s) (Nest's `{ message }`
 * body) translated where they are known (Roadmap BUG-22), else the fallback.
 */
export function describeHttpError(
  error: unknown,
  fallback = 'No se pudo guardar el cambio.',
): string {
  if (error instanceof HttpErrorResponse) {
    const message: unknown = error.error?.message;
    if (Array.isArray(message)) {
      return message
        .map((part) => translateApiMessage(String(part)))
        .map((part) => (/[.!?]$/.test(part) ? part : `${part}.`))
        .join(' ');
    }
    if (typeof message === 'string' && message.trim() !== '') {
      return translateApiMessage(message);
    }
  }
  return fallback;
}
