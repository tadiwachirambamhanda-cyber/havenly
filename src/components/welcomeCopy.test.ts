import { describe, expect, it } from 'vitest';
import { showWelcome, signInTitle } from './welcomeCopy';

describe('signInTitle', () => {
  it('says why the sign-in sheet opened', () => {
    expect(signInTitle('save')).toBe('Sign in to save this place');
    expect(signInTitle('enquire')).toBe('Sign in to send your enquiry');
    expect(signInTitle('housemates')).toBe('Sign in to find housemates');
    expect(signInTitle('community')).toBe('Sign in to join the conversation');
  });

  it('falls back to a plain title when there is no action behind it', () => {
    expect(signInTitle('login')).toBe('Sign in to Havenly');
    expect(signInTitle('join')).toBe('Sign in to Havenly');
  });
});

describe('showWelcome', () => {
  it('shows only on the very first open', () => {
    expect(showWelcome(false, false)).toBe(true);
  });

  it('never shows when changing answers or after answering', () => {
    expect(showWelcome(true, false)).toBe(false);
    expect(showWelcome(false, true)).toBe(false);
    expect(showWelcome(true, true)).toBe(false);
  });
});
