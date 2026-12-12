import { describe, expect, it } from 'vitest';
import { chatErrorMessage, isDemoRefusal, isOfflineError, isPermissionError } from './chatErrors';
import { GUEST_BLOCKED_CODE, GUEST_BLOCKED_MESSAGE } from '../../guest/demoClient';

const demo = { message: GUEST_BLOCKED_MESSAGE, code: GUEST_BLOCKED_CODE };

describe('chatErrorMessage', () => {
  it('adds nothing for the demo refusal, for every action', () => {
    expect(isDemoRefusal(demo)).toBe(true);
    expect(chatErrorMessage(demo, 'send')).toBeNull();
    expect(chatErrorMessage(demo, 'accept')).toBeNull();
    expect(chatErrorMessage(demo, 'decline')).toBeNull();
  });

  it('says offline for network failures on web and phones', () => {
    for (const message of ['TypeError: Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.', 'TypeError: Network request failed']) {
      expect(isOfflineError({ message, code: '' })).toBe(true);
      expect(chatErrorMessage({ message, code: '' }, 'send')).toBe('You’re offline. Check your connection and try again.');
    }
  });

  it('says the conversation is closed only when the database refused on permissions', () => {
    const rls = { message: 'new row violates row-level security policy for table "messages"', code: '42501' };
    expect(isPermissionError(rls)).toBe(true);
    expect(isPermissionError({ message: 'new row violates row-level security policy', code: '' })).toBe(true);
    expect(chatErrorMessage(rls, 'send')).toBe('Couldn’t send. You can’t message in this conversation anymore.');
    expect(chatErrorMessage(rls, 'accept')).toBe('This request is no longer available.');
  });

  it('falls back to a plain try-again message, never "may have been closed"', () => {
    const other = { message: 'duplicate key value', code: '23505' };
    expect(chatErrorMessage(other, 'send')).toBe('Couldn’t send. Try again.');
    expect(chatErrorMessage(other, 'accept')).toBe('Couldn’t accept the request. Try again.');
    expect(chatErrorMessage(other, 'decline')).toBe('Couldn’t decline the request. Try again.');
    expect(chatErrorMessage(null, 'send')).toBe('Couldn’t send. Try again.');
    expect(chatErrorMessage(undefined, 'accept')).toBe('Couldn’t accept the request. Try again.');
    expect(chatErrorMessage({}, 'send')).not.toMatch(/may have been closed/);
  });

  it('does not treat a missing error as the demo refusal', () => {
    expect(isDemoRefusal(null)).toBe(false);
    expect(isDemoRefusal({ code: '42501' })).toBe(false);
  });
});
