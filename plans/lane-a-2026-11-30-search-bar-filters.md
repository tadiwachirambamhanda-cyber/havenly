# Housing: one search bar and one filter sheet

Lane A (housing). Owner decision 2026-11-30, canvas board "Filters: three premium options", option 1 "One search bar".
Branch `feature/search-bar-filters` from `origin/main` at 03a75bd.

(The brief asked for `plans/2026-11-30-search-bar-filters.md`; it is saved as `plans/lane-a-...` because `plans/lane-a-*` is the path Lane A owns.)

## What changes

Under the title on Housing, one row replaces the search field, the four filter tabs and the lines under them:

- A search bar: soft white rounded rectangle, 64 px tall (grows if the second line wraps, so nothing is cut off), 18 px radius, subtle shadow, magnifier icon. Two lines:
  - line 1, bold: the typed search text, else "Near <short university name>" (e.g. "Near Middlesex"), else "Anywhere in Dubai".
  - line 2, soft ink: "<price> · <kind> · <who>", e.g. "Under AED 3,000 · Any kind · Anyone"; "Any price" when there is no cap.
- A 64 px square filter button with a sliders icon and a small berry badge with the number of filters on (price, kind, who, bedrooms, bills, student deal, Verified; the search text is not counted).
- Tapping either opens ONE bottom sheet (the app's Modal + slide-up pattern from `ActionSheet`, with `SheetHeader`). From the bar the search field gets focus; from the button it does not.

The sheet holds: search text (university or area, same matching as today), budget (No limit, Under AED 2,000 / 2,500 / 3,000 / 4,000), kind of place (Any kind, A room, the five kinds), who it's for (Anyone, Mixed, Female only, Male only), bedrooms (1 to 3, whole homes), bills included, student deal, Verified by Havenly; for signed-out visitors "Change my answers" (reopens the first open); a "Clear all" text button and one filled berry "Show N places" main button (live count). Options use `FilterTab` with a check and underline (Buttons spec, no pills). Filters apply live, as today, so closing the sheet any way (X, backdrop, Android back / Escape, Show N places, Return in the search field) keeps what was chosen. No one is trapped: every one of those closes it.

Removed: the "Set from your answers" line, "Show all places", "Change my answers" under the filters (moves into the sheet), "Clear filters" next to the count (moves into the sheet as "Clear all"; the empty state keeps "Clear filters"). The first-open pre-set now just shows in the bar summary and the badge.

Count and sort: "3 places · Recommended ▾". With a university set, Recommended is the commute sort (`preferCommute`), so it is shown as "Closest first" (label only; same sort key).

## Not changing

Filtering and sorting (`matchesFilters`, `filterAndSort`), the first-open pre-set logic, the Community area link filling the search, signed-out behaviour, demo mode (nothing here writes). Existing pill helpers and their tests stay.

## Pure helpers (listingModel.ts, tested)

- `shortUniversity(name)`: "Middlesex University Dubai" → "Middlesex"; keeps "American University" style names readable.
- `searchSummary(filters, university)` → `{ title, detail }`.
- `activeFilterCount(filters)`.
- `searchA11yLabel(filters, university)`: "Search and filters, 1 filter on. Near Middlesex. Under AED 3,000 · Any kind · Anyone".
- `sortLabel(sort, university)`: "Closest first" for Recommended with a university.
- `showPlacesLabel(n)`: "Show 1 place" / "Show N places".

## Steps

1. Plan (this file). Commit.
2. Helpers + tests. typecheck, lint, test. Commit.
3. `SearchBarRow` / sheet pieces in `parts.tsx` and the Housing screen rewrite. Checks. Commit.
4. expo-doctor, web export, visual check at 390 and 1440, light and dark, fresh visitor (answered, then skipped), demo mode.
5. Codex review, fix what holds up, record below. PR.

## Review findings

Own checks before the review (built web export at 390 and 1440 px, light and dark; visitor who answered, visitor who skipped, demo mode):
- Fixed: opened from the bar, the search field did not take focus on the web (the Modal moves focus to itself as it opens). Now focused after the sheet settles.
- Fixed: the bar used the "search" landmark role; it is a button that opens the sheet, so it is now `button`.
- Fixed: the dim area behind the sheet was the first keyboard stop ("Close"); it is now tap-only, the labelled X is the keyboard and screen-reader way out.
- Checked: X, tap on the dim area, Escape, Return in the search field and "Show N places" all close the sheet; counts and badge follow the filters; Clear all resets to "Anywhere in Dubai · Any price · Any kind · Anyone"; demo mode shows "Near Murdoch" with the pre-set and no "Change my answers"; no console errors.

Codex review (`codex exec --profile ci`, main...HEAD), `VERDICT: FINDINGS(1)`:
1. Low: "University of Wollongong in Dubai" would read "Near Wollongong in". Does not hold: the regex `\s+(in\s+)?Dubai$` matches from the space before "in", so the result is "Wollongong", and `searchSummary.test.ts` asserts exactly that (passing). No change.
