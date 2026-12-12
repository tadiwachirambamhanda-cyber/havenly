import { describe, it, expect } from 'vitest';
import { initialsFor } from './initials';

describe('initialsFor', () => {
  it('uses the first and last word', () => {
    expect(initialsFor('Layla Haddad')).toBe('LH');
  });
  it('leaves out a bracketed part, such as the demo’s "(sample)"', () => {
    expect(initialsFor('Layla (sample)')).toBe('L');
    expect(initialsFor('Karim Saleh (sample)')).toBe('KS');
  });
  it('leaves out words that start with no letter', () => {
    expect(initialsFor('Amal - 2nd year')).toBe('AY');
  });
  it('handles one word, empty and missing names', () => {
    expect(initialsFor('amal')).toBe('A');
    expect(initialsFor('')).toBe('');
    expect(initialsFor(null)).toBe('');
  });
});
