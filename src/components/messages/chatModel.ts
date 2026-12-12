// Runs of chat bubbles (v2 look, 2026-11-30): messages from the same sender within a few minutes of each
// other sit close together, the time shows once under the run, and in a group the sender's name once above it.

export const RUN_GAP_MS = 5 * 60 * 1000;

export interface RunPlace { start: boolean; end: boolean }

export function chatRuns(messages: { sender_id: string; created_at: string }[], gapMs = RUN_GAP_MS): RunPlace[] {
  const joins = (a: { sender_id: string; created_at: string }, b: { sender_id: string; created_at: string }) => {
    if (a.sender_id !== b.sender_id) return false;
    const gap = new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    return Number.isFinite(gap) && gap >= 0 && gap <= gapMs;
  };
  return messages.map((m, i) => ({
    start: i === 0 || !joins(messages[i - 1], m),
    end: i === messages.length - 1 || !joins(m, messages[i + 1]),
  }));
}

// Whether the chat is scrolled to (or within `threshold` px of) the newest message, so a new
// message or a keyboard opening keeps it in view, but someone reading older messages is not pulled down.
export const NEAR_BOTTOM_PX = 80;

export function isNearBottom(
  m: { contentHeight: number; offsetY: number; viewportHeight: number },
  threshold = NEAR_BOTTOM_PX,
): boolean {
  return m.contentHeight - (m.offsetY + m.viewportHeight) <= threshold;
}
