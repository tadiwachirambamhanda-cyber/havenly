// Pure helpers for Saved as a shortlist (design/handoff/SavedPremium.dc.html, Option 1): the sort, the
// price drops since saving and the short kind line. No React Native imports, so they run in the unit tests.
import type { Residence } from '../../types';
import { LISTING_TYPE_LABEL } from '../../lib/listing';
import { MODE_NOUN, pickCommute, priceInfo, shortUniversity } from './listingModel';

export type SavedSort = 'newest' | 'cheapest' | 'closest';

export const SAVED_SORT_LABEL: Record<SavedSort, string> = {
  newest: 'Newest',
  cheapest: 'Cheapest',
  closest: 'Closest to campus',
};

// "Closest to campus" needs a university to measure from; without one the tab is hidden.
export function savedSortChoices(university: string | null): SavedSort[] {
  return university ? ['newest', 'cheapest', 'closest'] : ['newest', 'cheapest'];
}

// The sort actually used: a chosen "Closest" falls back to Newest when no university is known.
export const effectiveSavedSort = (sort: SavedSort, university: string | null): SavedSort =>
  sort === 'closest' && !university ? 'newest' : sort;

// Sorts the saved places. `rows` comes in saved order (newest save first), which Newest keeps.
// Cheapest: current monthly price, places with no price last. Closest: commute minutes to
// `university`, places with no commute to it last. Ties keep the saved order (Array sort is stable).
export function sortSaved<T extends Residence>(rows: readonly T[], sort: SavedSort, university: string | null): T[] {
  const list = [...rows];
  const by = (key: (r: T) => number | null) => {
    const value = new Map(list.map((r) => [r.id, key(r)]));
    return list.sort((a, b) => {
      const x = value.get(a.id) ?? null;
      const y = value.get(b.id) ?? null;
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      return x - y;
    });
  };
  switch (effectiveSavedSort(sort, university)) {
    case 'cheapest': return by((r) => priceInfo(r).now);
    case 'closest': return by((r) => (r.commutes ?? []).find((c) => c.university === university)?.minutes ?? null);
    default: return list;
  }
}

// A price-drop alert as the screen loads it from `notifications`.
export interface PriceDropNote {
  residence_id: string | null;
  old_price_aed: number | null;
  new_price_aed: number | null;
  created_at: string;
}

export interface PriceDrop {
  // The price before the drop (shown struck through).
  old: number;
  // The place's price now.
  now: number;
  // old - now: "AED 300 cheaper since you saved it".
  saving: number;
}

// For each saved place, the newest price-drop alert for it counts. It shows when that alert really was a
// drop (old above new) and the place's current price is still below the old price.
export function priceDrops(rows: readonly Residence[], notes: readonly PriceDropNote[]): Record<string, PriceDrop> {
  const newest = new Map<string, PriceDropNote>();
  for (const n of notes) {
    if (!n.residence_id) continue;
    const seen = newest.get(n.residence_id);
    if (!seen || n.created_at > seen.created_at) newest.set(n.residence_id, n);
  }
  const out: Record<string, PriceDrop> = {};
  for (const r of rows) {
    const n = newest.get(r.id);
    if (!n || n.old_price_aed == null || n.new_price_aed == null) continue;
    if (!(n.old_price_aed > n.new_price_aed)) continue;
    const now = priceInfo(r).now;
    if (now == null || !(now < n.old_price_aed)) continue;
    out[r.id] = { old: n.old_price_aed, now, saving: n.old_price_aed - now };
  }
  return out;
}

// "Room in a shared apartment · 12 min bus to Middlesex"; just the kind when there is no commute.
export function savedMetaLine(r: Residence, university: string | null): string {
  const kind = r.listing_type === 'home' && r.bedrooms ? `Whole ${r.bedrooms} bedroom home` : LISTING_TYPE_LABEL[r.listing_type];
  const c = pickCommute(r, university);
  return c ? `${kind} · ${c.minutes} min ${MODE_NOUN[c.mode]} to ${shortUniversity(c.university)}` : kind;
}

// Puts `item` back into `list` at `index` (clamped to the list), for a failed remove or an Undo.
// If the place is already in the list (another action put it back first), the list is returned as is,
// so it never shows twice.
export function reinsertAt<T extends { id: string }>(list: readonly T[], item: T, index: number): T[] {
  if (list.some((x) => x.id === item.id)) return [...list];
  const next = [...list];
  const at = Number.isFinite(index) ? Math.min(Math.max(Math.trunc(index), 0), next.length) : next.length;
  next.splice(at, 0, item);
  return next;
}
