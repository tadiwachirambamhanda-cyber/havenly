// What the chat screen says when sending, accepting or declining fails.
// The demo refuses every write with its own banner ("Create an account to do
// this."), so for that refusal the screen adds nothing. For real failures the
// message follows the actual error instead of guessing.
import { GUEST_BLOCKED_CODE } from '../../guest/demoClient';
import { rateLimitMessage } from '../../lib/rateLimit';

export type ChatAction = 'send' | 'accept' | 'decline';

export interface ChatError { message?: string | null; code?: string | null }

export function isDemoRefusal(error: ChatError | null | undefined): boolean {
  return !!error && error.code === GUEST_BLOCKED_CODE;
}

// supabase-js turns a failed fetch into an error whose message carries the
// platform's own wording: "Failed to fetch" (Chrome), "Load failed" (Safari),
// "NetworkError when attempting to fetch resource" (Firefox), "Network request
// failed" (React Native).
const OFFLINE = /failed to fetch|load failed|networkerror|network request failed|fetch failed/i;

export function isOfflineError(error: ChatError | null | undefined): boolean {
  return !!error && OFFLINE.test(error.message ?? '');
}

// The database said no on permissions (row-level security): for a message,
// that means the conversation was declined, you left it, or one of you blocked
// the other.
export function isPermissionError(error: ChatError | null | undefined): boolean {
  return !!error && (error.code === '42501' || /row-level security/i.test(error.message ?? ''));
}

const GENERIC: Record<ChatAction, string> = {
  send: 'Couldn’t send. Try again.',
  accept: 'Couldn’t accept the request. Try again.',
  decline: 'Couldn’t decline the request. Try again.',
};

const NOT_ALLOWED: Record<ChatAction, string> = {
  send: 'Couldn’t send. You can’t message in this conversation anymore.',
  accept: 'This request is no longer available.',
  decline: 'This request is no longer available.',
};

// null means "show nothing" (the demo banner already explained it).
export function chatErrorMessage(error: ChatError | null | undefined, action: ChatAction): string | null {
  if (isDemoRefusal(error)) return null;
  if (isOfflineError(error)) return 'You’re offline. Check your connection and try again.';
  const limited = rateLimitMessage(error);
  if (limited) return limited;
  if (isPermissionError(error)) return NOT_ALLOWED[action];
  return GENERIC[action];
}
