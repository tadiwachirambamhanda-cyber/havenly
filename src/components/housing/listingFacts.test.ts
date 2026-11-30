import { describe, expect, it } from 'vitest';
import type { Residence } from '../../types';
import { barPriceNote, heroTags, listingFacts } from './listingModel';

let n = 0;
function make(over: Partial<Residence> = {}): Residence {
  n += 1;
  return {
    id: `r${n}`, name: `Sample listing ${n}`, provider_name: 'Sample', description: null, area: 'Al Barsha', address: null,
    latitude: null, longitude: null, photo_urls: [], amenities: [], nearby_universities: [],
    gender_policy: 'female_only', is_active: true, created_at: '2026-11-10T00:00:00Z',
    listing_type: 'shared_room', bedrooms: null, deposit_aed: null, move_in_fee_aed: null, is_verified: false, verified_at: null,
    permit_number: null, bills_included: null, bills_min_aed: null, bills_max_aed: null, student_deal_types: [],
    student_rate_aed: null, housemates: null, commutes: [],
    room_types: [{ id: `rt${n}`, residence_id: `r${n}`, name: 'Room', price_aed: 2900, billing_period: 'month', occupancy: 2, is_available: true, sort_order: 0, created_at: '' }],
    ...over,
  };
}

const commutes: Residence['commutes'] = [
  { university: 'Heriot-Watt University Dubai', minutes: 9, mode: 'walk' },
  { university: 'Middlesex University Dubai', minutes: 12, mode: 'bus' },
];

describe('listingFacts', () => {
  it('shows the commute to the student’s own university, who it is for and bills in (design example)', () => {
    const facts = listingFacts(make({ commutes, bills_included: true }), 'Middlesex University Dubai');
    expect(facts).toEqual([
      { key: 'commute', value: '12 min', label: 'bus to Middlesex', tone: 'ink' },
      { key: 'who', value: 'Female only', label: 'who it’s for', tone: 'ink' },
      { key: 'bills', value: 'Bills in', label: 'in the rent', tone: 'mint' },
    ]);
  });

  it('falls back to the shortest commute when the university is not listed or unknown', () => {
    expect(listingFacts(make({ commutes }), null)[0]).toMatchObject({ value: '9 min', label: 'walk to Heriot-Watt' });
    expect(listingFacts(make({ commutes }), 'Zayed University')[0]).toMatchObject({ value: '9 min' });
  });

  it('says bills extra with the range, or not in the rent', () => {
    const withRange = listingFacts(make({ bills_included: false, bills_min_aed: 450, bills_max_aed: 700 }), null);
    expect(withRange.find((f) => f.key === 'bills')).toEqual({ key: 'bills', value: 'Bills extra', label: 'about AED 450 to 700', tone: 'ink' });
    const noRange = listingFacts(make({ bills_included: false }), null);
    expect(noRange.find((f) => f.key === 'bills')?.label).toBe('not in the rent');
  });

  it('drops facts that have no data, never an empty cell', () => {
    const facts = listingFacts(make({ commutes: [], bills_included: null }), 'Middlesex University Dubai');
    expect(facts.map((f) => f.key)).toEqual(['who']);
    expect(facts.every((f) => f.value && f.label)).toBe(true);
  });
});

describe('heroTags', () => {
  it('names Verified and Student deal, or Sample instead of Verified', () => {
    expect(heroTags(make({ is_verified: true, student_deal_types: ['student_rate'], student_rate_aed: 2600 }))).toEqual(['VERIFIED', 'STUDENT DEAL']);
    expect(heroTags(make({ is_sample: true, is_verified: true }))).toEqual(['SAMPLE']);
    expect(heroTags(make())).toEqual([]);
  });
});

describe('barPriceNote', () => {
  it('gives the short note under the bar price', () => {
    expect(barPriceNote(make({ bills_included: true }))).toBe('per month · bills in');
    expect(barPriceNote(make({ bills_included: false }))).toBe('per month · bills extra');
    expect(barPriceNote(make())).toBe('per month');
    expect(barPriceNote(make({ listing_type: 'home', bedrooms: 3, bills_included: true }))).toBe('a month for the home · bills in');
  });
});
