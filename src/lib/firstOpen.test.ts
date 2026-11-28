import { describe, expect, it } from 'vitest';
import {
  ROOM_KINDS, accountKindKey, accountWrites, budgetCap, budgetChoiceFor, carryOver, cleanAnswers, housingTitle, moveInMonths,
  parseKind, parseStored, presetFrom, presetFromAnswers, presetKey, presetSummary, serializeStored, universityChoices,
} from './firstOpen';
import { UNIVERSITIES } from '../constants/universities';
import { createFixtures } from '../guest/fixtures';

describe('first open: options', () => {
  it('maps each budget choice to a monthly cap', () => {
    expect(budgetCap('under2000')).toBe(2000);
    expect(budgetCap('under3000')).toBe(3000);
    expect(budgetCap('under4000')).toBe(4000);
    expect(budgetCap('none')).toBeNull();
    expect(budgetCap(undefined)).toBeNull();
  });

  it('reads a saved budget back as a choice only when it is one of the four', () => {
    expect(budgetChoiceFor(3000)).toBe('under3000');
    expect(budgetChoiceFor(3200)).toBeUndefined();
    expect(budgetChoiceFor(null)).toBeUndefined();
  });

  it('offers the next six months from the current one, across a year end', () => {
    expect(moveInMonths(new Date(2026, 10, 29))).toEqual(['2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01']);
  });

  it('lists Dubai universities first and searches by name', () => {
    const all = universityChoices();
    expect(all).toHaveLength(UNIVERSITIES.length);
    const firstOther = all.findIndex((u) => u.emirate !== 'Dubai');
    expect(all.slice(0, firstOther).every((u) => u.emirate === 'Dubai')).toBe(true);
    expect(all.slice(firstOther).some((u) => u.emirate === 'Dubai')).toBe(false);
    expect(universityChoices('  murdoch ').map((u) => u.name)).toEqual(['Murdoch University Dubai']);
    expect(universityChoices('zzz')).toEqual([]);
  });

  it('lists every university the sample listings have a commute to, so picking it can move them up', () => {
    const names = new Set(UNIVERSITIES.map((u) => u.name));
    const commuteUnis = (createFixtures().residences ?? []).flatMap((r) => ((r.commutes as { university: string }[]) ?? []).map((c) => c.university));
    expect(commuteUnis.length).toBeGreaterThan(0);
    for (const u of commuteUnis) expect(names.has(u)).toBe(true);
  });

  it('"A room" covers residences, shared rooms and private rooms', () => {
    expect([...ROOM_KINDS].sort()).toEqual(['private_room', 'residence', 'shared_room']);
  });
});

describe('first open: what is kept on the phone', () => {
  it('reads nothing, junk or the wrong shape as not done', () => {
    expect(parseStored(null)).toEqual({ done: false, answers: {} });
    expect(parseStored('not json')).toEqual({ done: false, answers: {} });
    expect(parseStored('42')).toEqual({ done: false, answers: {} });
  });

  it('round-trips valid answers and drops invalid ones', () => {
    const text = serializeStored({ done: true, answers: { university: 'Murdoch University Dubai', budget: 'under3000', moveIn: '2027-01-01', kind: 'room' } });
    expect(parseStored(text)).toEqual({ done: true, answers: { university: 'Murdoch University Dubai', budget: 'under3000', moveIn: '2027-01-01', kind: 'room' } });
    expect(cleanAnswers({ university: 'Made-up University', budget: 'cheap', moveIn: '2027-13-01', kind: 'castle' })).toEqual({});
    expect(cleanAnswers({ moveIn: 'unsure' })).toEqual({ moveIn: 'unsure' });
  });

  it('keeps one kind-of-place key per account', () => {
    expect(accountKindKey('a')).not.toBe(accountKindKey('b'));
    expect(parseKind('studio')).toBe('studio');
    expect(parseKind('castle')).toBeUndefined();
    expect(parseKind(null)).toBeUndefined();
  });
});

describe('first open: Housing pre-set', () => {
  it('turns answers into a price cap and a kind', () => {
    expect(presetFromAnswers({ budget: 'under3000', kind: 'room' })).toEqual({ maxMonthly: 3000, kind: null, kindGroup: 'room' });
    expect(presetFromAnswers({ kind: 'studio' })).toEqual({ maxMonthly: null, kind: 'studio', kindGroup: null });
    expect(presetFromAnswers({ kind: 'home', budget: 'none' })).toEqual({ maxMonthly: null, kind: 'home', kindGroup: null });
  });

  it('has no pre-set when nothing narrows the list', () => {
    expect(presetFromAnswers({})).toBeNull();
    expect(presetFromAnswers({ budget: 'none', kind: 'unsure', university: 'Murdoch University Dubai' })).toBeNull();
    expect(presetFrom({ budgetAed: 0, kind: undefined })).toBeNull();
  });

  it('uses any saved account budget as the cap', () => {
    expect(presetFrom({ budgetAed: 3200, kind: undefined })).toEqual({ maxMonthly: 3200, kind: null, kindGroup: null });
  });

  it('names the pre-set and keys it', () => {
    const p = presetFromAnswers({ budget: 'under2000', kind: 'room' })!;
    expect(presetSummary(p)).toBe('Under AED 2,000 · a room');
    expect(presetKey(p)).toBe('2000||room');
    expect(presetKey(null)).toBe('');
  });

  it('titles Housing with the university when there is one', () => {
    expect(housingTitle('Murdoch University Dubai')).toBe('Places near Murdoch University Dubai');
    expect(housingTitle(null)).toBe('Find your place near campus');
  });
});

describe('first open: accounts', () => {
  const months = moveInMonths(new Date(2026, 10, 29));

  it('pre-fills a new account from the visitor answers', () => {
    const visitor = { university: 'Murdoch University Dubai', budget: 'under2000' as const, moveIn: '2027-01-01', kind: 'home' as const };
    expect(carryOver(visitor, { university: null }, undefined, months)).toEqual(visitor);
  });

  it('lets what is already on the profile win', () => {
    const got = carryOver({ university: 'Murdoch University Dubai', budget: 'under2000' }, { university: 'Amity University Dubai', budget_aed: 4000 }, 'studio', months);
    expect(got).toEqual({ university: 'Amity University Dubai', budget: 'under4000', kind: 'studio' });
  });

  it('keeps a saved budget that is not one of the choices instead of pre-filling the visitor answer', () => {
    const got = carryOver({ budget: 'under2000' }, { university: null, budget_aed: 3200 }, undefined, months);
    expect(got.budget).toBeUndefined();
    expect(accountWrites(got).private).toBeNull();
  });

  it('drops a visitor move-in month that has passed', () => {
    expect(carryOver({ moveIn: '2026-01-01' }, { university: null }, undefined, months)).toEqual({});
    expect(carryOver({ moveIn: 'unsure' }, { university: null }, undefined, months)).toEqual({ moveIn: 'unsure' });
  });

  it('writes only the questions answered', () => {
    expect(accountWrites({})).toEqual({ profile: { has_completed_onboarding: true }, private: null, kind: undefined });
    expect(accountWrites({ university: 'Murdoch University Dubai', kind: 'room' })).toEqual({
      profile: { has_completed_onboarding: true, university: 'Murdoch University Dubai' }, private: null, kind: 'room',
    });
    expect(accountWrites({ budget: 'none', moveIn: 'unsure' }).private).toEqual({ budget_aed: null, move_in_month: null });
    expect(accountWrites({ budget: 'under3000', moveIn: '2027-01-01' }).private).toEqual({ budget_aed: 3000, move_in_month: '2027-01-01' });
  });

  it('never writes an answer that is not one of the choices', () => {
    expect(accountWrites({ university: 'Made-up University' } as never).profile).toEqual({ has_completed_onboarding: true });
  });
});
