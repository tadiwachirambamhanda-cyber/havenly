import { describe, expect, it } from 'vitest';
import { groupStepA11y, groupSteps } from './groupSteps';

const states = (o: Parameters<typeof groupSteps>[0]) => groupSteps(o)?.map((s) => s.state) ?? null;
const base = { isOrganiser: true, organiserName: 'Karim' };

describe('groupSteps', () => {
  it('open with only the organiser: started done, friends next, send later', () => {
    expect(states({ ...base, status: 'open', members: 1 })).toEqual(['done', 'next', 'later']);
    expect(groupSteps({ ...base, status: 'open', members: 1 })?.map((s) => s.title)).toEqual(['Group started', 'Friends joined', 'Enquiry sent']);
  });

  it('open with friends in: friends done, sending is next', () => {
    expect(states({ ...base, status: 'open', members: 3 })).toEqual(['done', 'done', 'next']);
    expect(groupSteps({ ...base, status: 'open', members: 3 })?.[1].detail).toBe('3 people in the group');
  });

  it('sent: every step done', () => {
    expect(states({ ...base, status: 'sent', members: 2 })).toEqual(['done', 'done', 'done']);
  });

  it('closed: no steps', () => {
    expect(groupSteps({ ...base, status: 'closed', members: 2 })).toBeNull();
  });

  it('names the organiser for a friend, "you" for the organiser', () => {
    expect(groupSteps({ ...base, isOrganiser: false, status: 'open', members: 2 })?.[0].detail).toBe('By Karim');
    expect(groupSteps({ ...base, isOrganiser: false, status: 'open', members: 2 })?.[2].detail).toBe('Karim sends it when everyone is in');
    expect(groupSteps({ ...base, status: 'open', members: 2 })?.[0].detail).toBe('By you');
  });

  it('reads each step with its place and state', () => {
    const s = groupSteps({ ...base, status: 'open', members: 1 })!;
    expect(groupStepA11y(s[0], 0, 3)).toBe('Step 1 of 3, done: Group started. By you');
    expect(groupStepA11y(s[2], 2, 3)).toBe('Step 3 of 3: Enquiry sent. You send it when everyone is in');
  });
});
