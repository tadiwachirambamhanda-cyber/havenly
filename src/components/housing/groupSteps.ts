import { GROUP_MIN, type GroupStatus } from '../../lib/groupEnquiry';

// The three-step progress on "Your group", in the look of the Enquiry sent timeline:
// Group started → Friends joined → Enquiry sent. A closed group shows no steps.

export type GroupStepState = 'done' | 'next' | 'later';
export interface GroupStep { title: string; detail?: string; state: GroupStepState }

export function groupSteps(o: {
  status: GroupStatus; members: number; isOrganiser: boolean; organiserName: string;
}): GroupStep[] | null {
  if (o.status === 'closed') return null;
  const sent = o.status === 'sent';
  const joined = sent || o.members >= GROUP_MIN;
  const people = o.members === 1 ? '1 person' : `${o.members} people`;
  return [
    { title: 'Group started', detail: o.isOrganiser ? 'By you' : `By ${o.organiserName}`, state: 'done' },
    {
      title: 'Friends joined',
      detail: joined ? `${people} in the group` : 'Waiting for friends to join with the code',
      state: joined ? 'done' : 'next',
    },
    {
      title: 'Enquiry sent',
      detail: sent
        ? 'Sent to the Havenly team. Updates show in My enquiries'
        : o.isOrganiser ? 'You send it when everyone is in' : `${o.organiserName} sends it when everyone is in`,
      state: sent ? 'done' : joined ? 'next' : 'later',
    },
  ];
}

// One line a screen reader hears for a step.
export function groupStepA11y(step: GroupStep, index: number, total: number): string {
  const state = step.state === 'done' ? ', done' : step.state === 'next' ? ', next' : '';
  return `Step ${index + 1} of ${total}${state}: ${step.title}${step.detail ? `. ${step.detail}` : ''}`;
}
