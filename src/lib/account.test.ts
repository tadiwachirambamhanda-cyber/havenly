import { describe, expect, it, vi } from 'vitest';
import { STORAGE_BUCKETS } from './account';
import { PHOTO_BUCKET, photoPath } from './community';

// Hoisted above the imports by vitest: the account module never builds a real client here.
vi.mock('@/lib/supabase', () => ({ supabase: {} }));

describe('account deletion storage', () => {
  it('also clears the private community photo store', () => {
    expect(STORAGE_BUCKETS).toContain(PHOTO_BUCKET);
  });
  it('finds community photos in the student\'s own folder, where deletion looks', () => {
    expect(photoPath('user-1', 'jpg', 1, 'abc').split('/')[0]).toBe('user-1');
  });
});
