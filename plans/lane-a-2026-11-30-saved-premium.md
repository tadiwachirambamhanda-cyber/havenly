# Saved: your shortlist

Lane A (housing). Owner decision 2026-11-30, design `SavedPremium.dc.html`, Option 1 "Your shortlist" (left column) plus the "In every option" strip.
Branch `feature/lane-a-saved-premium` from main at 6f34066.

## What changes

`src/screens/SavedScreen.tsx` becomes a shortlist:

- Header as now: back button, "Saved" (31 px) with "N places" on the right.
- Sort row: the existing `FilterRow` / `FilterTab` (underlined words): "Newest" (saved order, default), "Cheapest" (current monthly price, places with no price last), "Closest to campus" (commute minutes to the student's university, places with no commute to it last). The university is the profile's when signed in (and in the demo), else the first-open answer, the same expression Housing uses. With no university the tab is hidden, and a chosen "Closest" falls back to Newest.
- The first place in the current sort is a big card: 150 px photo, round save heart top right, the price-drop line, price, name, "kind · N min bus to <short university>", tags and bills. The rest are compact rows: 110 px photo on the left, the same text smaller. All cards white, radius 22, 1 px `line` border. Tapping opens the listing as now.
- Price drop: one extra query in the existing load, `notifications` where `recipient_id = me`, `type = 'price_drop'`, `residence_id in (saved ids)`, newest first. For each place the newest such row counts; it shows when `old_price_aed > new_price_aed` and the place's current price (`priceInfo(r).now`) is still below `old_price_aed`. Then a `mintText` line with a down arrow, "AED 300 cheaper since you saved it" (old minus current, `formatAed`), and the old price struck through next to the current one. The card's accessibility label includes the drop. If that query fails, no drop lines; the list still shows. It runs inside the same owner-tagged load, so a slow result for another account is never shown.
- Heart: the shared toast has no action button, so "Undo" is not built; the heart keeps today's optimistic unsave (with the put-back on failure). Noted under Ideas for later.
- Loading: skeletons in the shape of one big card and two rows. Error and empty `StateBlock`s keep their words.
- Demo mode: `src/guest/fixtures.ts` (Chief Architect exception for this PR) gets four saved sample places. One of them (the Academic City shared room) already has the read `price_drop` sample alert (1,700 to 1,500), so its drop line shows "AED 200 cheaper since you saved it". No new notification, so Notifications looks the same and nothing tries a blocked write. `guest.test.ts` checks the saved rows and that every one points at a sample place.

## Pure helpers (`src/components/housing/savedModel.ts`, tested)

- `SAVED_SORTS`, `savedSortChoices(university)`: Closest only with a university.
- `sortSaved(rows, sort, university)`: stable; Newest keeps the given order.
- `priceDrops(rows, notes)`: residence id to `{ old, now, saving }` by the rules above.
- `savedMetaLine(r, university)`: "Room in a shared apartment · 12 min bus to Middlesex" (kind only when no commute).

## Not changing

Shared toast, Housing, the listing page, Notifications, types, theme, navigation. No database change: the notifications table and its row-level security already let a student read their own rows.

## Steps

1. Plan, design file and README paragraph. Commit.
2. Helpers and tests. Checks. Commit.
3. Screen. Checks. Commit.
4. Demo fixtures and test. Checks. Commit.
5. Web export; hand check on port 8082 in the demo at 390 px light and dark and 1440 px; no sideways scroll.
6. Codex review, triage below. Push, PR.

## Ideas for later

- "Undo" after unsaving with the heart: needs an action button on the shared toast (`src/lib/ToastContext.tsx`, Chief Architect).

## Review findings
