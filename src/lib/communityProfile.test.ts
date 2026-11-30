import { describe, expect, it } from 'vitest';
import { alertsLine, enquiriesLine, groupsLine, savedLine } from './communityProfile';

describe('Profile row counts', () => {
  it('puts new replies before open enquiries', () => {
    expect(enquiriesLine(1, 3)).toBe('1 new reply');
    expect(enquiriesLine(2, 0)).toBe('2 new replies');
    expect(enquiriesLine(0, 2)).toBe('2 open');
    expect(enquiriesLine(0, 0)).toBeNull();
  });

  it('counts groups and saved places, and says nothing for none', () => {
    expect(groupsLine(1)).toBe('1 group');
    expect(groupsLine(3)).toBe('3 groups');
    expect(groupsLine(0)).toBeNull();
    expect(savedLine(4)).toBe('4');
    expect(savedLine(0)).toBeNull();
    expect(savedLine(null)).toBeNull();
  });

  it('sums up the two alert switches, with the defaults when never set', () => {
    expect(alertsLine(null)).toBe('Price drops on');
    expect(alertsLine({ alert_price_drops: true, alert_new_places: true })).toBe('Both on');
    expect(alertsLine({ alert_price_drops: false, alert_new_places: true })).toBe('New places on');
    expect(alertsLine({ alert_price_drops: false, alert_new_places: false })).toBe('Off');
  });
});
