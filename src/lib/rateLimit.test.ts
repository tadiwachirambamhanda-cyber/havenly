import { describe, expect, it } from 'vitest';
import { isRateLimitError, rateLimitMessage } from './rateLimit';
import { chatErrorMessage } from '../components/messages/chatErrors';
import { friendlyError } from './community';
import { groupErrorMessage } from './groupEnquiry';

const limited = { code: 'P0001', message: 'RATE_LIMIT: You\'ve sent a lot of messages in a short time. Try again in a few minutes.' };

describe('rateLimitMessage', () => {
  it('shows the database\'s words without the prefix', () => {
    expect(isRateLimitError(limited)).toBe(true);
    expect(rateLimitMessage(limited)).toBe('You’ve sent a lot of messages in a short time. Try again in a few minutes.');
  });
  it('has a plain fallback when the words are missing', () => {
    expect(rateLimitMessage({ message: 'RATE_LIMIT:' })).toBe('You’re doing that a lot. Try again in a few minutes.');
  });
  it('leaves every other error to the caller', () => {
    expect(rateLimitMessage({ message: 'new row violates row-level security policy' })).toBeNull();
    expect(rateLimitMessage(null)).toBeNull();
    expect(rateLimitMessage(new Error('Failed to fetch'))).toBeNull();
  });
  it('reaches chat, community and group error messages', () => {
    const text = 'You’ve sent a lot of messages in a short time. Try again in a few minutes.';
    expect(chatErrorMessage(limited, 'send')).toBe(text);
    expect(friendlyError(limited, 'x')).toBe(text);
    expect(groupErrorMessage(limited, 'x')).toBe(text);
  });
});
