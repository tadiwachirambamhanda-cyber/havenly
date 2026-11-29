import { describe, expect, it } from 'vitest';
import { TIP_DONE_VALUE, TIP_IDS, TIP_TEXT, canShowTip, parseTipDone, shouldOfferSavedTip, tipKey } from './tips';

describe('one-time tips', () => {
  it('has one distinct storage key per tip', () => {
    const keys = TIP_IDS.map(tipKey);
    expect(keys).toEqual(['havenly.tip.community.v1', 'havenly.tip.saved.v1', 'havenly.tip.split.v1']);
    expect(new Set(keys).size).toBe(TIP_IDS.length);
  });

  it('keeps each tip to one short line', () => {
    for (const id of TIP_IDS) {
      expect(TIP_TEXT[id].length).toBeGreaterThan(10);
      expect(TIP_TEXT[id].length).toBeLessThanOrEqual(90);
    }
    expect(TIP_TEXT.saved).toContain('Profile → Alerts');
  });

  it('reads nothing stored as not seen, and anything stored as done', () => {
    expect(parseTipDone(null)).toBe(false);
    expect(parseTipDone(undefined)).toBe(false);
    expect(parseTipDone(TIP_DONE_VALUE)).toBe(true);
    expect(parseTipDone('something old')).toBe(true);
    expect(parseTipDone('')).toBe(true);
  });

  it('shows a tip only once the phone answered that it is new', () => {
    expect(canShowTip('new')).toBe(true);
    expect(canShowTip('loading')).toBe(false);
    expect(canShowTip('done')).toBe(false);
    expect(canShowTip(undefined)).toBe(false);
  });

  it('offers the saved tip only after a real save by a signed-in student', () => {
    const ok = { saved: true, succeeded: true, isGuest: false, signedIn: true };
    expect(shouldOfferSavedTip(ok)).toBe(true);
    expect(shouldOfferSavedTip({ ...ok, succeeded: false })).toBe(false);
    expect(shouldOfferSavedTip({ ...ok, saved: false })).toBe(false);
    expect(shouldOfferSavedTip({ ...ok, isGuest: true })).toBe(false);
    expect(shouldOfferSavedTip({ ...ok, signedIn: false })).toBe(false);
  });
});
