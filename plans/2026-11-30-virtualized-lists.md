# Plan: long lists only draw what is on screen

Date: 2026-11-30. Branch: `perf/virtualized-lists`. Asked for by the owner (Chief Architect lane).

## Goal

Lists that can grow draw only the rows near the screen, instead of every row at once, with no visible change.

## What is there today

- `NotificationsScreen.tsx`: up to 100 rows, all drawn with `.map()` inside a `ScrollView`, grouped in white cards (NEW / EARLIER), first-load stagger.
- `InboxScreen.tsx`: every conversation drawn with `.map()` inside a `ScrollView` (requests card, messages card, swipe to delete, search).
- `ManageHousingScreen.tsx`: already uses `FlatList` for both tabs (enquiries and listings). Nothing to convert.

## Steps

1. `src/components/messages/rowCardEdges.ts` (new, + test): `rowCardEdges(index, count)` says whether a row is the first and/or last in its card.
2. `src/components/messages/RowCard.tsx`: `RowCardItem`, one row's slice of the white card. It draws the card's side lines and white fill; the first slice also draws the top line and top corners (radius 22), the last the bottom line and bottom corners. Clipping stays on each slice (swipe and pressed states stay inside the card). The 1 px divider between rows stays on the row's own wrapper as today. The card looks the same as one `RowCard`, but each row can now be drawn on its own.
3. Notifications: a `SectionList` (sections NEW / EARLIER, label with `RowCardLabel` in `renderSectionHeader`, sticky headers off), rows in `RowCardItem`, a memoized row component. Same width limit (720 + gutters, centred), padding, pull-to-refresh, stagger (first load only, capped; rows that appear later by scrolling just appear, as `Stagger.tsx` already says). Loading, error and empty states keep the current `ScrollView` and words exactly. Same tap routing; the mark-as-read logic is untouched.
4. Inbox: a `SectionList` for the requests and messages cards, same label rule (labels only when there are requests, else a 12 px spacer), rows in `RowCardItem` with the swipe action, memoized row, `keyboardShouldPersistTaps="handled"`, pull-to-refresh. Search bar, loading and empty states unchanged.
5. List settings: stable `keyExtractor` (row id), `initialNumToRender` 12, `maxToRenderPerBatch` 10, `windowSize` 7.
6. Checks: typecheck, lint, tests, web export. Hand check on port 8083 in the demo (375 wide, light and dark, desktop). Prove the window: a temporary, uncommitted change feeds 300 fake rows to one list and counts rows in the page; then reverted.

## Other screens checked

| Screen | Today | Decision |
|---|---|---|
| CommunityDetailScreen (posts, cards, events, perks) | `FlatList` | already virtualized |
| HousemateBoardScreen | `FlatList` | already virtualized |
| PostDetailScreen (comments) | `FlatList` | already virtualized |
| ManageEventsScreen | `FlatList` | already virtualized |
| Saved, My enquiries, Housing, Community, Perks, Review queue | `FlatList` | already virtualized |
| ManagePerksScreen | `.map()` in a `ScrollView` | Ideas for later (see below) |

## Ideas for later

- ManagePerksScreen: the team's perks list is drawn with `.map()` inside a `ScrollView` that also holds the brand list. It is admin-only and holds a handful of perks the team adds by hand, so it is not unbounded in practice; converting it means restructuring the page around a list header. Do it if the perks list grows past a few dozen.
- ManageHousingScreen: already a `FlatList`; the row renderers are inline functions. A memoized row would help only with hundreds of enquiries.
- ProfileScreen "Enquire with friends" groups: `.map()` but a student is in very few groups.

- Coming back to Notifications on the web replays the rows' fade (the browser restarts CSS animations when a hidden screen shows again). Checked on main: it does the same there, so it is not new. A fix belongs in `Stagger.tsx`.
- Notifications row memo: passing the stagger function into a memoized row (so unchanged rows skip re-rendering) stopped the first-load fade on the web, so it was undone. Rows still use `memo`, but the `entering` prop is a new object each render, so they re-render when the screen does (rare: load, refresh). Worth another look together with the item above.

## Hand check (web, port 8083, demo)

- Notifications, before (main) and after, measured in the page: label EARLIER at the same place, rows at the same x/y/width/height (375 wide: rows at 21,144.5 and 21,251.5, 333 x 106), card from 143.5 to 358.5 with radius 22 at the outer corners only, 1 px divider between rows. Light and dark checked; desktop: the app column is 480 px wide, card 440 px, the same as before.
- Stagger: rows fade in with 0 s and 0.05 s delays on the first load. Tap opens the listing (ResidenceDetail).
- Inbox: demo shows "No conversations yet." Search with no match shows `No conversations matching "..."`.
- Manage housing: not reachable in the demo (the demo profile is not on the team); unchanged in this branch.
- Virtualization proof (temporary, not committed, reverted): 300 fake notifications put 56 rows in the page at the top and 46 near the bottom, never all 300; scrolling far faster than a finger, median frame 16.7 ms. 300 fake conversations: 27 rows in the page; search, labels and the swipe Delete (demo blocks it: the row comes back with the error toast, as before) all work.

## Codex review

Run on `origin/main...HEAD` with `codex exec --profile ci --sandbox read-only`. Result: `VERDICT: PASS`, no findings. Nothing to triage.
