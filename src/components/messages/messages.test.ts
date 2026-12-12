import { describe, expect, it } from 'vitest';
import { groupNotifications, notificationParts, notificationTone, partsText } from './notificationModel';
import { chatRuns, isNearBottom } from './chatModel';
import { GONE_ALERT_MESSAGE } from '../../lib/alerts';

const bold = (parts: { text: string; bold?: boolean }[]) => parts.filter((p) => p.bold).map((p) => p.text);

describe('notificationParts', () => {
  it('says how much cheaper a place got, in bold', () => {
    const parts = notificationParts({ type: 'price_drop', is_read: false, residence: { name: 'Sample Studio' }, old_price_aed: 2900, new_price_aed: 2600 });
    expect(partsText(parts)).toBe('Sample Studio is AED 300 cheaper: now AED 2,600 a month');
    expect(bold(parts)).toEqual(['Sample Studio', 'AED 300 cheaper: now AED 2,600']);
  });

  it('falls back when a price drop has no prices', () => {
    expect(partsText(notificationParts({ type: 'price_drop', is_read: true, residence: { name: 'X' } }))).toBe('X dropped its price');
  });

  it('shows the gone message for a hidden listing', () => {
    expect(partsText(notificationParts({ type: 'new_place', is_read: true, residence: null, new_price_aed: 2000 }))).toBe(GONE_ALERT_MESSAGE);
  });

  it('bolds the new place and its price', () => {
    const parts = notificationParts({ type: 'new_place', is_read: true, residence: { name: 'Sample Room' }, new_price_aed: 2000 });
    expect(partsText(parts)).toBe('New place that fits you: Sample Room, from AED 2,000 a month');
    expect(bold(parts)).toEqual(['Sample Room', 'AED 2,000']);
  });

  it('bolds the residence on an enquiry update', () => {
    const parts = notificationParts({ type: 'enquiry_status', is_read: false, enquiry_status: 'contacted', enquiry: { kind: 'question', residence: { name: 'Sample Hall' } } });
    expect(partsText(parts)).toBe('Sample Hall is getting in touch with you');
    expect(bold(parts)).toEqual(['Sample Hall']);
  });

  it('words a new enquiry for the team', () => {
    const parts = notificationParts({ type: 'enquiry_new', is_read: false, actor: { display_name: 'Sam' }, enquiry: { kind: 'viewing', residence: { name: 'Sample Hall' } } });
    expect(partsText(parts)).toBe('Sam sent a viewing request for Sample Hall');
  });
});

describe('notificationTone', () => {
  it('maps each type to its icon colour', () => {
    expect(notificationTone('enquiry_status')).toBe('enquiry');
    expect(notificationTone('enquiry_new')).toBe('enquiry');
    expect(notificationTone('price_drop')).toBe('priceDrop');
    expect(notificationTone('new_place')).toBe('newPlace');
    expect(notificationTone('comment')).toBe('community');
  });
});

describe('groupNotifications', () => {
  it('puts unread under NEW and leaves out empty groups', () => {
    expect(groupNotifications([{ id: 1, is_read: false }, { id: 2, is_read: true }]).map((g) => [g.title, g.data.length])).toEqual([['NEW', 1], ['EARLIER', 1]]);
    expect(groupNotifications([{ is_read: true }]).map((g) => g.title)).toEqual(['EARLIER']);
    expect(groupNotifications([])).toEqual([]);
  });
});

describe('chatRuns', () => {
  const at = (min: number) => new Date(Date.UTC(2026, 10, 30, 10, min)).toISOString();
  it('joins close messages from the same sender', () => {
    const runs = chatRuns([
      { sender_id: 'a', created_at: at(0) },
      { sender_id: 'a', created_at: at(2) },
      { sender_id: 'b', created_at: at(3) },
      { sender_id: 'b', created_at: at(20) },
    ]);
    expect(runs).toEqual([
      { start: true, end: false },
      { start: false, end: true },
      { start: true, end: true },
      { start: true, end: true },
    ]);
  });
  it('handles an empty list', () => { expect(chatRuns([])).toEqual([]); });
});

describe('isNearBottom', () => {
  it('is true at the very bottom and within the threshold', () => {
    expect(isNearBottom({ contentHeight: 1000, offsetY: 400, viewportHeight: 600 })).toBe(true);
    expect(isNearBottom({ contentHeight: 1000, offsetY: 330, viewportHeight: 600 })).toBe(true);
  });

  it('is false when the reader has scrolled up to older messages', () => {
    expect(isNearBottom({ contentHeight: 1000, offsetY: 0, viewportHeight: 600 })).toBe(false);
    expect(isNearBottom({ contentHeight: 1000, offsetY: 300, viewportHeight: 600 })).toBe(false);
  });

  it('is true when everything fits on screen', () => {
    expect(isNearBottom({ contentHeight: 300, offsetY: 0, viewportHeight: 600 })).toBe(true);
  });
});
