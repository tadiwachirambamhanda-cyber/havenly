import { describe, expect, it, vi } from 'vitest';
import { isMissingFunction, withOldDbFallback } from './rpcFallback';
import { BRAND_COLUMNS, ENQUIRY_SHARED_COLUMNS, PROFILE_COLUMNS } from './dbColumns';

type R = { data: string | null; error: { code: string } | null };

describe('isMissingFunction', () => {
  it('knows the two "no such function" codes', () => {
    expect(isMissingFunction({ code: 'PGRST202' })).toBe(true);
    expect(isMissingFunction({ code: '42883' })).toBe(true);
  });
  it('treats every other error, and no error, as not missing', () => {
    expect(isMissingFunction(null)).toBe(false);
    expect(isMissingFunction(undefined)).toBe(false);
    expect(isMissingFunction({ code: '42501' })).toBe(false);
    expect(isMissingFunction({ code: 'PGRST116' })).toBe(false);
  });
});

describe('withOldDbFallback', () => {
  it('uses the new function when the database has it', async () => {
    const fallback = vi.fn(async (): Promise<R> => ({ data: 'old', error: null }));
    const res = await withOldDbFallback<R>(async () => ({ data: 'new', error: null }), fallback);
    expect(res.data).toBe('new');
    expect(fallback).not.toHaveBeenCalled();
  });
  it('falls back only when the function is missing', async () => {
    const res = await withOldDbFallback<R>(async () => ({ data: null, error: { code: 'PGRST202' } }), async () => ({ data: 'old', error: null }));
    expect(res.data).toBe('old');
  });
  it('passes any other error through without falling back', async () => {
    const fallback = vi.fn(async (): Promise<R> => ({ data: 'old', error: null }));
    const res = await withOldDbFallback<R>(async () => ({ data: null, error: { code: '42501' } }), fallback);
    expect(res.error).toEqual({ code: '42501' });
    expect(fallback).not.toHaveBeenCalled();
  });
});

describe('column lists', () => {
  const cols = (s: string) => s.split(',').map((c) => c.trim());
  it('never ask for is_admin, private enquiry fields or brand emails', () => {
    expect(cols(PROFILE_COLUMNS)).not.toContain('is_admin');
    for (const c of ['contact_phone', 'message', 'budget_aed', 'preferred_viewing', 'contract_value_aed', 'referral_fee_aed', 'fee_paid_at']) {
      expect(cols(ENQUIRY_SHARED_COLUMNS)).not.toContain(c);
    }
    expect(cols(BRAND_COLUMNS)).not.toContain('contact_email');
  });
  it('have no wildcard and no duplicates', () => {
    for (const s of [PROFILE_COLUMNS, ENQUIRY_SHARED_COLUMNS, BRAND_COLUMNS]) {
      expect(s).not.toContain('*');
      expect(new Set(cols(s)).size).toBe(cols(s).length);
    }
  });
});
