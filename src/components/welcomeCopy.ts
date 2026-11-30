import type { AccountReason } from '@/navigation/RootNavigator';

// Words for the first-open welcome and the sign-in sheet (design/handoff/WelcomePremium.dc.html, Option 1).

export const WELCOME_TITLE = 'Student homes near your campus';
// Every claim must be true in the app today: Verified listings, prices with move-in totals, and students
// talking about each area in Community. There are no reviews from past residents, so it says "know the area".
export const WELCOME_LINE = 'Checked places, honest prices, and students who know the area.';

// The sign-in sheet's title says why it opened, from what the student tapped (useRequireAccount passes it).
export function signInTitle(reason: AccountReason): string {
  switch (reason) {
    case 'save': return 'Sign in to save this place';
    case 'enquire': return 'Sign in to send your enquiry';
    case 'housemates': return 'Sign in to find housemates';
    case 'community': return 'Sign in to join the conversation';
    default: return 'Sign in to Havenly';
  }
}

export const SIGN_IN_LINE = 'Your saved places and enquiries follow you to any phone.';

// The welcome comes before the questions only on a signed-out visitor's very first open: never when they
// reopen the questions with "Change my answers", and never once they have answered or skipped them.
export function showWelcome(editing: boolean, answered: boolean): boolean {
  return !editing && !answered;
}
