# Listing page: "Price you can trust"

Lane A (housing). Owner decision 2026-11-30, design `design/handoff/ListingPremium.dc.html`, Option 1 "Price you can trust" (left column), plus the "In every option" strip: nothing is removed.
Branch `feature/lane-a-listing-premium` from main at dfa08e4.

## What changes (src/screens/ResidenceDetailScreen.tsx)

1. **Hero photo**: 300 px (was 320), still a swipeable pager; tap opens the photo viewer; "1 / 8" count bottom right; back and save buttons as now. A soft dark gradient (expo-linear-gradient, ink 0 to 78 %) along the bottom carries the tag line (Verified / Student deal / Sample, white, uppercase 12 px 700), the name (Schibsted Grotesk 800 24 px, white) and "kind · area" (white at 85 %). The Verified tag on the photo is a button that opens the Verified explainer. The sheet no longer overlaps the photo (the name sits on it).
   - No photos: the placeholder stays and the tag line, name and "kind · area" stay in the page in dark text, as today.
   - Under the photo: the trust line ("Verified on <date>. What does Verified mean?" / the not-yet-checked line), as today.
2. **Three-fact strip** under the photo, 1 px `line` rules top, bottom and between:
   - commute to the student's own university if listed, else the shortest: "12 min" / "bus to Middlesex";
   - who it's for: "Female only" / "who it's for";
   - bills: "Bills in" (mintText) / "in the rent", or "Bills extra" / "about AED 450 to 700" (or "not in the rent").
   A fact with no data is dropped (no commutes; bills not confirmed). Who it's for always has data.
3. **One money card** (white, radius 22, 1 px line): price Schibsted 800 26 px, "per month" or "per month for the home", the struck-through normal price for deals, the bills line, the rent split panel for whole homes (unchanged: stepper, one-time tip), "TO MOVE IN" small label, cost rows, total row with the total in `coral` 16 px. "Price on request" when there is no price (with today's note).
4. **Sections** keep their order (renting guide text button, housemates buttons, Getting to campus, Students talking about this area, Rooms, The place with amenities, description, provider and permit number); headings stay Schibsted 19 px, with more space above each section (28 px gap between sections instead of 18).
5. **Bottom bar**: white with a 1 px top line. Row: left the price (Schibsted 800 17 px) with a short note under it ("per month · bills in" / "per month · bills extra" / "per month", "for the home · ..." for whole homes); right the main button "Enquire or book" (filled coralFill, 54 px). No price: the button takes the full width. Kept: "You have enquired: <status>" row above, "Currently full" disabled button, the sample notice instead of the button (price stays left of it only when there is room: the notice takes the full row), "Enquire with friends" text button just above the bar row for whole homes, "You make a free account when you send this." for signed-out visitors.
6. **Loading**: skeleton in the new layout: photo (300), fact strip (three cells), money card. Name skeleton sits on the photo area.

## Not changing

Data loading, guards, `requireAccount`, save toggle, tips, photo viewer, scroll title strip, area posts, the unavailable notice, the Verified sheet, navigation targets.

## Pure helpers (src/components/housing/listingModel.ts, tested)

- `listingFacts(r, university)` → up to 3 `{ key, value, label, tone }`, dropping facts without data.
- `barPriceNote(r)` → "per month · bills in" etc.
- `heroTags(r, deal)` → uppercase tag words for the photo ("VERIFIED", "STUDENT DEAL", "SAMPLE").

New test file `src/components/housing/listingFacts.test.ts`.

## Steps

1. Plan (this file). Commit.
2. Helpers + tests. Checks. Commit.
3. Screen rewrite. Checks. Commit.
4. Design copy and README paragraph (Chief Architect exception for this PR). Commit.
5. Web export, hand check on port 8082 at 390 and 1440, light and dark, demo mode; no sideways scroll.
6. Codex review, triage below. Push, PR.

## Ideas for later

- A "what bills cover" field (DEWA, wifi, cooling) on residences so the bills fact can say "DEWA, wifi" like the design; today the data has only included / range.
- Show the commute fact as a tap target that scrolls to "Getting to campus".

## Review findings

Own checks (web dev server on 8082, 390 and 1440 wide, light and dark; signed-out visitor who answered Middlesex):
- Fixed: the commute fact measured to the first listed university for signed-out visitors (Murdoch); it now uses the visitor's first-open university, as Housing does ("10 min / walk to Middlesex").
- Fixed: the bar price rendered "AED 9 ,000" on the web (tabular figures in Schibsted); dropped tabular figures there.
- Fixed: the whole-home bar note now says "a month for the home · bills extra" so the price cannot read as a one-off.
- Checked: Verified tag on the photo opens the explainer; tapping the photo opens the viewer; split stepper and one-time tip unchanged; sample listings show the notice in the bar; no sideways scroll (scrollWidth = clientWidth at 390 and 1440).
- Every listing in the live data and in the demo is a sample, so the price-and-button bar was viewed with a temporary, uncommitted local change that treated samples as real; it was reverted before the checks.
- Console: only warnings that are already on main (nested buttons on Housing result cards; `importantForAccessibility` on web separators).

### Codex review

Round 1 (`codex exec --profile ci`, main...HEAD), `VERDICT: FINDINGS(1)`:
1. MINOR, ResidenceDetailScreen hero text: a 3-line name plus a 2-line area can rise above the 150 px fade and lose contrast on a bright photo. Holds (worst case about 160 px). Fixed: the fade is 210 px with a mid stop, and the white text has a soft shadow.

Round 2: `VERDICT: PASS`.
