import { switchesOf, type SavedSwitches } from './alerts';

// The soft counts on the Profile rows (design/handoff/ProfilePremium.dc.html, Option 1). Each returns null when
// there is nothing worth saying, so the row shows only its label and chevron.

// My enquiries: unread updates from a residence first ("1 new reply"), else how many are still open.
export function enquiriesLine(unreadReplies: number, openCount: number): string | null {
  if (unreadReplies > 0) return unreadReplies === 1 ? '1 new reply' : `${unreadReplies} new replies`;
  if (openCount > 0) return `${openCount} open`;
  return null;
}

// Enquire with friends: how many groups I am in.
export function groupsLine(n: number): string | null {
  if (n <= 0) return null;
  return n === 1 ? '1 group' : `${n} groups`;
}

// Saved places: the number, or nothing when none are saved (or the count is unknown).
export function savedLine(n: number | null | undefined): string | null {
  return n && n > 0 ? String(n) : null;
}

// Alerts: which of the two switches are on, with the app's defaults when a switch was never set.
export function alertsLine(saved: SavedSwitches | null | undefined): string {
  const s = switchesOf(saved);
  if (s.alert_price_drops && s.alert_new_places) return 'Both on';
  if (s.alert_price_drops) return 'Price drops on';
  if (s.alert_new_places) return 'New places on';
  return 'Off';
}
