import { describe, expect, it } from 'vitest';
import { UNIVERSITIES } from '../../constants/universities';
import {
  EMPTY_FILTERS, activeFilterCount, filterButtonA11yLabel, placesCountLabel, searchA11yLabel, searchSummary, shortUniversity,
  showPlacesLabel, sortLabel,
} from './listingModel';

describe('shortUniversity', () => {
  it('drops "University" and "Dubai" where the name still reads', () => {
    expect(shortUniversity('Middlesex University Dubai')).toBe('Middlesex');
    expect(shortUniversity('Heriot-Watt University Dubai')).toBe('Heriot-Watt');
    expect(shortUniversity('University of Wollongong in Dubai')).toBe('Wollongong');
    expect(shortUniversity('Zayed University')).toBe('Zayed');
  });

  it('keeps "University" after an adjective', () => {
    expect(shortUniversity('American University in Dubai')).toBe('American University');
    expect(shortUniversity('Canadian University Dubai')).toBe('Canadian University');
    expect(shortUniversity('The British University in Dubai')).toBe('British University');
  });

  it('every Dubai university fits the bar ("Near " + name, 26 characters at most)', () => {
    for (const u of UNIVERSITIES.filter((x) => x.emirate === 'Dubai')) {
      expect(`Near ${shortUniversity(u.name)}`.length, u.name).toBeLessThanOrEqual(26);
    }
  });
});

describe('searchSummary', () => {
  it('nothing set', () => {
    expect(searchSummary(EMPTY_FILTERS, null)).toEqual({ title: 'Anywhere in Dubai', detail: 'Any price · Any kind · Anyone' });
  });

  it('university and the first-open price', () => {
    expect(searchSummary({ ...EMPTY_FILTERS, maxMonthly: 3000 }, 'Middlesex University Dubai'))
      .toEqual({ title: 'Near Middlesex', detail: 'Under AED 3,000 · Any kind · Anyone' });
  });

  it('typed search wins over the university', () => {
    expect(searchSummary({ ...EMPTY_FILTERS, query: '  JLT ' }, 'Middlesex University Dubai').title).toBe('JLT');
  });

  it('kind, room group, bedrooms and who', () => {
    expect(searchSummary({ ...EMPTY_FILTERS, kind: 'studio', gender: 'female_only' }, null).detail).toBe('Any price · Studio · Female only');
    expect(searchSummary({ ...EMPTY_FILTERS, kindGroup: 'room' }, null).detail).toBe('Any price · A room · Anyone');
    expect(searchSummary({ ...EMPTY_FILTERS, kind: 'home', bedrooms: 2, maxMonthly: 2000 }, null).detail).toBe('Under AED 2,000 · 2 bedroom home · Anyone');
  });
});

describe('filter count and labels', () => {
  it('counts each filter once; search text and kind + bedrooms do not double count', () => {
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0);
    expect(activeFilterCount({ ...EMPTY_FILTERS, query: 'Al Barsha' })).toBe(0);
    expect(activeFilterCount({ ...EMPTY_FILTERS, kind: 'home', bedrooms: 3 })).toBe(1);
    expect(activeFilterCount({ ...EMPTY_FILTERS, kindGroup: 'room' })).toBe(1);
    expect(activeFilterCount({
      ...EMPTY_FILTERS, maxMonthly: 2500, kind: 'studio', gender: 'mixed', billsIncluded: true, studentDeal: true, verified: true,
    })).toBe(6);
  });

  it('accessible labels', () => {
    const f = { ...EMPTY_FILTERS, maxMonthly: 3000 };
    expect(searchA11yLabel(f, 'Middlesex University Dubai')).toBe('Search and filters, 1 filter on. Near Middlesex. Under AED 3,000 · Any kind · Anyone');
    expect(searchA11yLabel(EMPTY_FILTERS, null)).toBe('Search and filters, no filters on. Anywhere in Dubai. Any price · Any kind · Anyone');
    expect(filterButtonA11yLabel({ ...f, verified: true })).toBe('Filters, 2 filters on');
  });

  it('sort label: Recommended reads "Closest first" with a university', () => {
    expect(sortLabel('recommended', 'Middlesex University Dubai')).toBe('Closest first');
    expect(sortLabel('recommended', null)).toBe('Recommended');
    expect(sortLabel('price_low', 'Middlesex University Dubai')).toBe('Lowest price first');
  });

  it('counts', () => {
    expect(showPlacesLabel(1)).toBe('Show 1 place');
    expect(showPlacesLabel(0)).toBe('Show 0 places');
    expect(placesCountLabel(3)).toBe('3 places');
  });
});
