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

Own checks before the review (web dev server on port 8082, demo mode, 390 px light and dark, 1440 px):
- Checked: four saved sample places, "4 places"; Newest puts the Academic City room first as the big card with "AED 200 cheaper since you saved it" and 1,700 struck through; Cheapest orders 1,500 / 2,000 / 3,300 / 9,000; Closest to campus (demo university Murdoch) puts Knowledge Park (8 min) then JLT (22 min), places without a Murdoch commute after. The card's label reads "..., AED 1,500 a month, AED 200 cheaper since you saved it, was AED 1,700". The heart in the demo is refused, the place is put back and the error toast shows. No sideways scroll at 390 or 1440 (scrollWidth equals the window width). Notifications is unchanged: no sample notification was added (the existing read price-drop alert is reused).
- Fixed: compact rows cut the commute off ("8 min wa..."); the kind and commute line may now wrap to two lines, and the bills line in rows is one line.
- Seen, not from this change: the dev console logs a react-native-svg `WebShape` error from the Housing logo (`src/components/Brand.tsx`), Chief Architect's file.

Codex review round 1 (`codex exec --profile ci`, main...HEAD), `VERDICT: FINDINGS(1)`:
1. MAJOR, the heart is a pressable inside the card's pressable, so a tap could also open the listing, and screen readers may not reach it. Partly holds. Tapping the heart on the web stays on Saved (checked in the running app: the inner pressable takes the touch, as on Housing). But on iOS and Android a labelled card hides the heart from screen readers. Fixed: each card offers "Remove from saved" as an accessibility action (02a8e06).

Codex review round 2, `VERDICT: FINDINGS(2)`:
1. MAJOR, a signed-in student with no profile university loses the first-open university. Dismissed: Saved uses exactly Housing's expression (`myId ? profile?.university ?? null : firstOpen.visitor.answers.university ?? null`, HousingScreen.tsx line 62), which the brief asks for ("as Housing does"); signed in, the first-open answer is carried into the profile on sign-up.
2. MINOR, the count is hidden while loading or after an error. Dismissed on purpose: today's screen showed "0 places" while loading and on error, which is wrong; the count now shows only once the list is known.
