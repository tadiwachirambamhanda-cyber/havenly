// The database refuses a write that goes over a per-account limit (too many messages, enquiries, reports, posts,
// comments or wrong group codes in a short time) with an error whose message starts with "RATE_LIMIT: " and then
// says, in plain words, what happened and when to try again (supabase/migrations/20261214100000_limits_and_old_surface.sql).
// This turns that into the sentence to show. Anything else returns null, so the caller keeps its own message.

export const RATE_LIMIT_PREFIX = 'RATE_LIMIT:';
const FALLBACK = 'You’re doing that a lot. Try again in a few minutes.';

function messageOf(e: unknown): string {
  return e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message ?? '') : '';
}

export function isRateLimitError(e: unknown): boolean {
  return messageOf(e).trimStart().startsWith(RATE_LIMIT_PREFIX);
}

export function rateLimitMessage(e: unknown): string | null {
  if (!isRateLimitError(e)) return null;
  const words = messageOf(e).trimStart().slice(RATE_LIMIT_PREFIX.length).trim();
  return (words || FALLBACK).replace(/'/g, '’');
}

// Thrown by helpers that turn a limit into a readable error, so a screen can show its message as it is.
export class RateLimitError extends Error {}
