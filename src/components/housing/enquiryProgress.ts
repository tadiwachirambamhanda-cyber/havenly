// Where an enquiry is, in the same three steps the "Enquiry sent" page promises: sent, passed to the
// residence, in touch (or viewing booked). A finished enquiry (signed or closed) shows one plain line instead.
// Pure, so it runs in the unit tests.
import type { EnquiryKind, EnquiryStatus } from '../../types';

export type StepState = 'done' | 'current' | 'upcoming';

export interface ProgressStep {
  label: string;
  state: StepState;
}

export type EnquiryProgress =
  | { kind: 'steps'; steps: ProgressStep[] }
  | { kind: 'final'; tone: 'good' | 'closed'; text: string };

const STEP_SENT = 'Sent';
const STEP_PASSED = 'Passed to the residence';
const STEP_IN_TOUCH = 'In touch';
const STEP_VIEWING = 'Viewing booked';

export function enquiryProgress(status: EnquiryStatus | string | null | undefined): EnquiryProgress {
  switch (status) {
    case 'new':
      return { kind: 'steps', steps: [
        { label: STEP_SENT, state: 'done' },
        { label: STEP_PASSED, state: 'current' },
        { label: STEP_IN_TOUCH, state: 'upcoming' },
      ] };
    case 'contacted':
      return { kind: 'steps', steps: [
        { label: STEP_SENT, state: 'done' },
        { label: STEP_PASSED, state: 'done' },
        { label: STEP_IN_TOUCH, state: 'done' },
      ] };
    case 'viewing_booked':
      return { kind: 'steps', steps: [
        { label: STEP_SENT, state: 'done' },
        { label: STEP_PASSED, state: 'done' },
        { label: STEP_VIEWING, state: 'done' },
      ] };
    case 'signed':
      return { kind: 'final', tone: 'good', text: 'Signed with the residence' };
    case 'lost':
      return { kind: 'final', tone: 'closed', text: 'Closed, not going ahead' };
    default:
      // A status this version of the app does not know yet: it exists, so it was sent, and we say no more.
      return { kind: 'steps', steps: [
        { label: STEP_SENT, state: 'done' },
        { label: STEP_PASSED, state: 'current' },
        { label: STEP_IN_TOUCH, state: 'upcoming' },
      ] };
  }
}

// The progress in words for screen readers: "Step 2 of 3, Passed to the residence".
export function enquiryProgressA11y(p: EnquiryProgress): string {
  if (p.kind === 'final') return p.text;
  const current = p.steps.findIndex((s) => s.state === 'current');
  if (current === -1) return `All ${p.steps.length} steps done, ${p.steps[p.steps.length - 1].label}`;
  return `Step ${current + 1} of ${p.steps.length}, ${p.steps[current].label}`;
}

export const enquiryKindLabel = (kind: EnquiryKind) => (kind === 'viewing' ? 'Viewing request' : 'Question');

export const enquiriesCountLabel = (n: number) => (n === 1 ? '1 enquiry' : `${n} enquiries`);
