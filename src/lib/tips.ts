// Three one-time tips (owner decision 2026-11-29): each shows once on this phone, then never again.
// Pure: the keys, the words and the decisions. The on-phone storage is in tipsStore.ts.

export type TipId = 'community' | 'saved' | 'split';

export const TIP_IDS: readonly TipId[] = ['community', 'saved', 'split'];

export const TIP_TEXT: Record<TipId, string> = {
  community: 'Ask about an area: tag your post with it and it shows on that area’s listings.',
  saved: 'Saved. We’ll tell you if the price drops (Profile → Alerts).',
  split: 'Sharing with friends? Change the number of people to see each share.',
};

export function tipKey(id: TipId): string {
  return `havenly.tip.${id}.v1`;
}

export const TIP_DONE_VALUE = '1';

// What is stored for a tip -> whether it is done. Nothing stored = not seen yet. Anything else
// (the done marker, or text we do not recognise) counts as done, so a tip never nags twice.
export function parseTipDone(text: string | null | undefined): boolean {
  return text != null;
}

// 'loading' until the phone answered; 'done' also covers a storage error or a slow read.
export type TipStatus = 'loading' | 'new' | 'done';

export function canShowTip(status: TipStatus | undefined): boolean {
  return status === 'new';
}

// The saved tip: only after a save (not an unsave) that really went through, for a signed-in
// student. Demo mode refuses every write, so it never gets the tip, even if a save looked fine.
export function shouldOfferSavedTip(o: { saved: boolean; succeeded: boolean; isGuest: boolean; signedIn: boolean }): boolean {
  return o.saved && o.succeeded && o.signedIn && !o.isGuest;
}
