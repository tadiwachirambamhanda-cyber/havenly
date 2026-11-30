// Pure timing maths for the motion moments (no React, no Reanimated), so it can be unit-tested.

// Ease-out cubic: fast start, gentle stop, never past 1.
export function easeOutCubic(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - c, 3);
}

// A whole AED amount part-way (t from 0 to 1) between two values. Ends exactly on `to`.
export function rollValue(from: number, to: number, t: number): number {
  if (t >= 1) return to;
  return Math.round(from + (to - from) * easeOutCubic(t));
}

// The same for several amounts at once (a range: min and max). A missing start value starts at its target.
export function rollValues(from: readonly number[], to: readonly number[], t: number): number[] {
  return to.map((v, i) => rollValue(from[i] ?? v, v, t));
}

export function sameValues(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

// How long the n-th card waits before it comes in. From the `cap`-th card on, they all come in together.
export function staggerDelay(index: number, step: number, cap: number): number {
  return Math.max(0, Math.min(index, cap - 1)) * step;
}

// How long after the first load cards may still animate in: the last capped card's delay, its own move, and
// a little room for a list that renders its rows in two batches.
export function staggerWindow(step: number, cap: number, item: number): number {
  return staggerDelay(cap - 1, step, cap) + item + 150;
}

export interface Slot { at: number; duration: number }

// The "Enquiry sent" timeline: when each part starts and how long it takes.
export function sentSchedule(
  badge: Slot,
  text: { at: number; gap: number; duration: number },
  steps: { at: number; gap: number; duration: number },
  stepCount: number,
): { badge: Slot; title: Slot; summary: Slot; steps: Slot[]; end: number } {
  const title = { at: text.at, duration: text.duration };
  const summary = { at: text.at + text.gap, duration: text.duration };
  const stepSlots = Array.from({ length: stepCount }, (_, i) => ({ at: steps.at + i * steps.gap, duration: steps.duration }));
  const end = Math.max(badge.at + badge.duration, summary.at + summary.duration, ...stepSlots.map((s) => s.at + s.duration));
  return { badge, title, summary, steps: stepSlots, end };
}

// Progress (0 to 1, eased) of one slot at time `now` on the timeline.
export function slotProgress(slot: Slot, now: number): number {
  'worklet';
  const t = (now - slot.at) / slot.duration;
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return 1 - (1 - c) * (1 - c) * (1 - c);
}

// Whether a number should roll, and from where: null means show the target straight away
// (Reduce Motion is on, or nothing changed).
export function rollFrom(shown: readonly number[], target: readonly number[], reduced: boolean): readonly number[] | null {
  if (reduced || sameValues(shown, target)) return null;
  return shown;
}

// Whether a list card animates in: only while the first-load window is open, and never with Reduce Motion on.
export function shouldStagger(reduced: boolean, windowOpen: boolean): boolean {
  return !reduced && windowOpen;
}
