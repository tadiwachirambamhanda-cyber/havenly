import { describe, expect, it } from 'vitest';
import { decidedText, REVIEW_KIND, reviewChoices, reviewText, reviewWhereLine } from './reviewQueue';

describe('review queue', () => {
  it('names every kind of report', () => {
    expect(REVIEW_KIND.message).toBe('Chat message');
    expect(REVIEW_KIND.user).toBe('Person');
    expect(REVIEW_KIND.post).toBe('Post');
  });

  it('offers Hide/Keep for content and Mark reviewed/Dismiss for a person', () => {
    expect(reviewChoices('message').map((c) => c.decision)).toEqual(['hide', 'keep']);
    expect(reviewChoices('post').map((c) => c.decision)).toEqual(['hide', 'keep']);
    expect(reviewChoices('user').map((c) => c.decision)).toEqual(['reviewed', 'keep']);
    expect(reviewChoices('user').some((c) => c.decision === 'hide')).toBe(false);
  });

  it('says what each decision did', () => {
    expect(decidedText('message', 'hide')).toContain('Hidden from the chat');
    expect(decidedText('post', 'hide')).toBe('Hidden for everyone');
    expect(decidedText('comment', 'keep')).toBe('Kept and visible');
    expect(decidedText('user', 'reviewed')).toBe('Marked reviewed');
    expect(decidedText('user', 'keep')).toBe('Report dismissed');
  });

  it('says where a report comes from', () => {
    expect(reviewWhereLine({ target_type: 'message', community_name: null, author_name: 'Sara', username: 'student_1a2b3c4d' }, '2h'))
      .toBe('In a chat · sent by Sara (@student_1a2b3c4d) · first reported 2h ago');
    expect(reviewWhereLine({ target_type: 'user', community_name: null, author_name: 'Sara', username: 'student_1a2b3c4d' }, '1d'))
      .toBe('Sara (@student_1a2b3c4d) · first reported 1d ago');
    expect(reviewWhereLine({ target_type: 'post', community_name: 'Murdoch', author_name: 'Sara', username: null }, '5m'))
      .toBe('In Murdoch · by Sara · first reported 5m ago');
    expect(reviewWhereLine({ target_type: 'event', community_name: null, author_name: null, username: null }, '5m'))
      .toBe('by the Havenly team · first reported 5m ago');
  });

  it('shows a placeholder when there is no text', () => {
    expect(reviewText({ target_type: 'user', content: null })).toBe('(no bio)');
    expect(reviewText({ target_type: 'message', content: null })).toBe('(no text)');
    expect(reviewText({ target_type: 'message', content: 'hi' })).toBe('hi');
  });
});
