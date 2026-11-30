import { describe, expect, it } from 'vitest';
import type { EnquiryStatus } from '../../types';
import { enquiriesCountLabel, enquiryKindLabel, enquiryProgress, enquiryProgressA11y } from './enquiryProgress';

const states = (s: EnquiryStatus) => {
  const p = enquiryProgress(s);
  return p.kind === 'steps' ? p.steps.map((x) => x.state) : null;
};

describe('enquiryProgress', () => {
  it('new: sent is done, passing it on is current, in touch is to come', () => {
    expect(states('new')).toEqual(['done', 'current', 'upcoming']);
    const p = enquiryProgress('new');
    expect(p.kind === 'steps' && p.steps.map((s) => s.label)).toEqual(['Sent', 'Passed to the residence', 'In touch']);
  });

  it('contacted: all three done, the last one "In touch"', () => {
    expect(states('contacted')).toEqual(['done', 'done', 'done']);
    const p = enquiryProgress('contacted');
    expect(p.kind === 'steps' && p.steps[2].label).toBe('In touch');
  });

  it('viewing booked: all three done, the last one "Viewing booked"', () => {
    expect(states('viewing_booked')).toEqual(['done', 'done', 'done']);
    const p = enquiryProgress('viewing_booked');
    expect(p.kind === 'steps' && p.steps[2].label).toBe('Viewing booked');
  });

  it('signed is one good final line, lost one closed line that never says "lost"', () => {
    expect(enquiryProgress('signed')).toEqual({ kind: 'final', tone: 'good', text: 'Signed with the residence' });
    const lost = enquiryProgress('lost');
    expect(lost.kind === 'final' && lost.tone).toBe('closed');
    expect(lost.kind === 'final' && lost.text.toLowerCase()).not.toContain('lost');
  });

  it('every known status maps to something, and an unknown one falls back to "sent"', () => {
    for (const s of ['new', 'contacted', 'viewing_booked', 'signed', 'lost'] as EnquiryStatus[]) {
      expect(enquiryProgress(s)).toBeTruthy();
    }
    expect(states('something_new' as EnquiryStatus)).toEqual(['done', 'current', 'upcoming']);
    expect(states(null as unknown as EnquiryStatus)).toEqual(['done', 'current', 'upcoming']);
  });
});

describe('enquiryProgressA11y', () => {
  it('names the current step, all-done, or the final line', () => {
    expect(enquiryProgressA11y(enquiryProgress('new'))).toBe('Step 2 of 3, Passed to the residence');
    expect(enquiryProgressA11y(enquiryProgress('viewing_booked'))).toBe('All 3 steps done, Viewing booked');
    expect(enquiryProgressA11y(enquiryProgress('lost'))).toBe('Closed, not going ahead');
  });
});

describe('labels', () => {
  it('kind and count', () => {
    expect(enquiryKindLabel('viewing')).toBe('Viewing request');
    expect(enquiryKindLabel('question')).toBe('Question');
    expect(enquiriesCountLabel(1)).toBe('1 enquiry');
    expect(enquiriesCountLabel(0)).toBe('0 enquiries');
    expect(enquiriesCountLabel(4)).toBe('4 enquiries');
  });
});
