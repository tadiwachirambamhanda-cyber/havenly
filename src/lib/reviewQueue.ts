import type { ReviewDecision, ReviewItem, ReviewTargetType } from '@/types';

// How the team's review queue shows each kind of report, and which decisions it offers. Pure, so it is tested.

export const REVIEW_KIND: Record<ReviewTargetType, string> = {
  post: 'Post', comment: 'Comment', event: 'Event', message: 'Chat message', user: 'Person',
};

export interface ReviewChoice { decision: ReviewDecision; label: string; primary: boolean }

// A person cannot be "hidden" from here: the team marks the report reviewed after acting (for example blocking the
// account in the dashboard), or dismisses it. Everything else is hidden or kept.
export function reviewChoices(type: ReviewTargetType): ReviewChoice[] {
  if (type === 'user') {
    return [
      { decision: 'reviewed', label: 'Mark reviewed', primary: true },
      { decision: 'keep', label: 'Dismiss', primary: false },
    ];
  }
  return [
    { decision: 'hide', label: 'Hide', primary: true },
    { decision: 'keep', label: 'Keep', primary: false },
  ];
}

export function decidedText(type: ReviewTargetType, decision: ReviewDecision): string {
  if (type === 'user') return decision === 'reviewed' ? 'Marked reviewed' : 'Report dismissed';
  if (decision === 'hide') return type === 'message' ? 'Hidden from the chat (the sender still sees it)' : 'Hidden for everyone';
  return 'Kept and visible';
}

// "In Murdoch · by Sara · first reported 2h ago", "In a chat · sent by Sara (@student_1a2b3c4d) · ...",
// "Sara (@student_1a2b3c4d) · ...".
export function reviewWhereLine(item: Pick<ReviewItem, 'target_type' | 'community_name' | 'author_name' | 'username'>, reportedAgo: string): string {
  const who = item.author_name ? `${item.author_name}${item.username ? ` (@${item.username})` : ''}` : item.username ? `@${item.username}` : null;
  const first = `first reported ${reportedAgo} ago`;
  if (item.target_type === 'user') return [who ?? 'A student', first].join(' · ');
  if (item.target_type === 'message') return ['In a chat', who ? `sent by ${who}` : null, first].filter(Boolean).join(' · ');
  return [
    item.community_name ? `In ${item.community_name}` : null,
    item.author_name ? `by ${item.author_name}` : item.target_type === 'event' ? 'by the Havenly team' : null,
    first,
  ].filter(Boolean).join(' · ');
}

// What the card shows as the reported text.
export function reviewText(item: Pick<ReviewItem, 'target_type' | 'content'>): string {
  if (item.content) return item.content;
  return item.target_type === 'user' ? '(no bio)' : '(no text)';
}
