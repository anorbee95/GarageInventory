import { t } from './texts';

export type ErrorCode = keyof typeof t.errors;
export class DomainError extends Error {
  constructor(
    public readonly code: ErrorCode,
    public readonly detail: Record<string, unknown> = {},
  ) {
    super(code);
    this.name = 'DomainError';
  }
}
export function errorText(code: string | undefined): string {
  return (code && (t.errors as Record<string, string>)[code]) || t.errors.unknown;
}
/** Tetszőleges hibából felhasználónak mutatható magyar szöveg. */
export function toMessage(e: unknown): string {
  if (e instanceof DomainError) return errorText(e.code);
  if (e && typeof e === 'object' && 'message' in e) {
    const m = String((e as { message: unknown }).message);
    if (m in t.errors) return errorText(m);
    if (/fetch|network|load failed/i.test(m)) return t.errors.network;
  }
  return t.errors.unknown;
}
