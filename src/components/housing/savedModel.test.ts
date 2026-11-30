import { describe, expect, it } from 'vitest';
import type { Residence } from '../../types';
import { effectiveSavedSort, priceDrops, reinsertAt, savedMetaLine, savedSortChoices, sortSaved, type PriceDropNote } from './savedModel';

const UNI = 'Middlesex University Dubai';

function make(id: string, over: Partial<Residence> & { monthly?: number | null } = {}): Residence {
  const { monthly, ...rest } = over;
  const price = monthly === undefined ? 3000 : monthly;
  return {
    id, name: `Sample ${id}`, provider_name: 'Sample', description: null, area: 'Al Barsha', address: null,
    latitude: null, longitude: null, photo_urls: [], amenities: [], nearby_universities: [],
    gender_policy: 'mixed', is_active: true, created_at: '2026-11-10T00:00:00Z',
    listing_type: 'private_room', bedrooms: null, deposit_aed: null, move_in_fee_aed: null, is_verified: false, verified_at: null,
    permit_number: null, bills_included: null, bills_min_aed: null, bills_max_aed: null, student_deal_types: [],
    student_rate_aed: null, housemates: null, commutes: [],
    room_types: price == null ? [] : [{ id: `rt-${id}`, residence_id: id, name: 'Room', price_aed: price, billing_period: 'month', occupancy: 1, is_available: true, sort_order: 0, created_at: '' }],
    ...rest,
  };
}

const ids = (list: Residence[]) => list.map((r) => r.id);

describe('saved sort choices', () => {
  it('offers Closest to campus only with a university', () => {
    expect(savedSortChoices(UNI)).toEqual(['newest', 'cheapest', 'closest']);
    expect(savedSortChoices(null)).toEqual(['newest', 'cheapest']);
  });
  it('falls back to Newest when Closest is chosen without a university', () => {
    expect(effectiveSavedSort('closest', null)).toBe('newest');
    expect(effectiveSavedSort('closest', UNI)).toBe('closest');
    expect(effectiveSavedSort('cheapest', null)).toBe('cheapest');
  });
});

describe('sortSaved', () => {
  const a = make('a', { monthly: 3400, commutes: [{ university: UNI, minutes: 20, mode: 'metro' }] });
  const b = make('b', { monthly: null, commutes: [{ university: UNI, minutes: 8, mode: 'walk' }] });
  const c = make('c', { monthly: 2600, commutes: [{ university: 'Other University', minutes: 3, mode: 'bus' }] });
  const d = make('d', { monthly: 2600 });
  const saved = [a, b, c, d];

  it('Newest keeps the saved order and does not change the input', () => {
    expect(ids(sortSaved(saved, 'newest', UNI))).toEqual(['a', 'b', 'c', 'd']);
    sortSaved(saved, 'cheapest', UNI);
    expect(ids(saved)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('Cheapest puts the lowest price first, ties in saved order, no price last', () => {
    expect(ids(sortSaved(saved, 'cheapest', UNI))).toEqual(['c', 'd', 'a', 'b']);
  });
  it('Cheapest uses the student rate when there is one', () => {
    const deal = make('deal', { monthly: 3600, student_deal_types: ['student_rate'], student_rate_aed: 2000 });
    expect(ids(sortSaved([a, deal], 'cheapest', null))).toEqual(['deal', 'a']);
  });
  it('Closest puts the shortest commute to the university first, places without one last', () => {
    expect(ids(sortSaved(saved, 'closest', UNI))).toEqual(['b', 'a', 'c', 'd']);
  });
  it('Closest without a university keeps the saved order', () => {
    expect(ids(sortSaved(saved, 'closest', null))).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('priceDrops', () => {
  const note = (residence_id: string | null, old_price_aed: number | null, new_price_aed: number | null, created_at = '2026-11-20T00:00:00Z'): PriceDropNote =>
    ({ residence_id, old_price_aed, new_price_aed, created_at });

  it('shows how much cheaper the place is now than before the drop', () => {
    const r = make('r', { monthly: 2600 });
    expect(priceDrops([r], [note('r', 2900, 2600)])).toEqual({ r: { old: 2900, now: 2600, saving: 300 } });
  });
  it('measures from the current price, not the alert’s new price', () => {
    const r = make('r', { monthly: 2700 });
    expect(priceDrops([r], [note('r', 2900, 2600)]).r.saving).toBe(200);
  });
  it('shows nothing once the price is back at or above the old price', () => {
    expect(priceDrops([make('r', { monthly: 2900 })], [note('r', 2900, 2600)])).toEqual({});
    expect(priceDrops([make('r', { monthly: 3100 })], [note('r', 2900, 2600)])).toEqual({});
  });
  it('shows nothing when the alert was not a drop or misses a price', () => {
    const r = make('r', { monthly: 2000 });
    expect(priceDrops([r], [note('r', 2600, 2900)])).toEqual({});
    expect(priceDrops([r], [note('r', 2600, 2600)])).toEqual({});
    expect(priceDrops([r], [note('r', null, 2600)])).toEqual({});
    expect(priceDrops([r], [note('r', 2900, null)])).toEqual({});
  });
  it('shows nothing for a place with no price', () => {
    expect(priceDrops([make('r', { monthly: null })], [note('r', 2900, 2600)])).toEqual({});
  });
  it('uses only the newest alert for each place', () => {
    const r = make('r', { monthly: 2600 });
    const older = note('r', 3500, 3000, '2026-11-01T00:00:00Z');
    const newer = note('r', 2900, 2600, '2026-11-25T00:00:00Z');
    expect(priceDrops([r], [newer, older]).r).toEqual({ old: 2900, now: 2600, saving: 300 });
    expect(priceDrops([r], [older, newer]).r).toEqual({ old: 2900, now: 2600, saving: 300 });
  });
  it('ignores alerts for other places and alerts without a place', () => {
    const r = make('r', { monthly: 2600 });
    expect(priceDrops([r], [note('other', 2900, 2600), note(null, 2900, 2600)])).toEqual({});
  });
});

describe('savedMetaLine', () => {
  it('names the kind and the commute to the student’s university, shortened', () => {
    const r = make('r', { listing_type: 'shared_room', commutes: [{ university: UNI, minutes: 12, mode: 'bus' }, { university: 'Other University', minutes: 5, mode: 'walk' }] });
    expect(savedMetaLine(r, UNI)).toBe('Room in a shared apartment · 12 min bus to Middlesex');
  });
  it('uses the shortest commute without a university, and the bedrooms for a whole home', () => {
    const r = make('r', { listing_type: 'home', bedrooms: 3, commutes: [{ university: 'Murdoch University Dubai', minutes: 22, mode: 'bus' }, { university: 'American University in Dubai', minutes: 18, mode: 'metro' }] });
    expect(savedMetaLine(r, null)).toBe('Whole 3 bedroom home · 18 min metro to American University');
  });
  it('is just the kind when there is no commute', () => {
    expect(savedMetaLine(make('r', { listing_type: 'studio' }), UNI)).toBe('Studio');
  });
});

describe('reinsertAt', () => {
  const ids = (list: { id: string }[]) => list.map((r) => r.id);
  it('puts the place back at its old position', () => {
    expect(ids(reinsertAt([{ id: 'a' }, { id: 'c' }], { id: 'b' }, 1))).toEqual(['a', 'b', 'c']);
  });
  it('puts it first or last at the ends', () => {
    expect(ids(reinsertAt([{ id: 'b' }], { id: 'a' }, 0))).toEqual(['a', 'b']);
    expect(ids(reinsertAt([{ id: 'a' }], { id: 'b' }, 1))).toEqual(['a', 'b']);
  });
  it('clamps an index past the end or below zero (other places were removed meanwhile)', () => {
    expect(ids(reinsertAt([{ id: 'a' }], { id: 'z' }, 5))).toEqual(['a', 'z']);
    expect(ids(reinsertAt([{ id: 'a' }], { id: 'z' }, -1))).toEqual(['z', 'a']);
    expect(ids(reinsertAt([], { id: 'z' }, 3))).toEqual(['z']);
  });
  it('never adds the place twice', () => {
    expect(ids(reinsertAt([{ id: 'a' }, { id: 'b' }], { id: 'b' }, 0))).toEqual(['a', 'b']);
  });
  it('does not change the list it was given', () => {
    const list = [{ id: 'a' }];
    reinsertAt(list, { id: 'b' }, 0);
    expect(ids(list)).toEqual(['a']);
  });
});
