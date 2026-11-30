# Lane A: My enquiries with a progress timeline (2026-11-30)

Owner asked: make My enquiries premium, matching the approved "Enquiry sent" page (`EnquiryPremium.dc.html`) and the Saved shortlist cards. No new design board.

## What changes

- `src/components/housing/enquiryProgress.ts` (new, pure): `enquiryProgress(status)` maps every `EnquiryStatus` to either three steps or one final line, plus `enquiryKindLabel`, `enquiriesCountLabel` and `enquiryProgressA11y`.
  - `new`: 1 Sent done, 2 "Passed to the residence" current, 3 "In touch" upcoming.
  - `contacted`: all three done, step 3 "In touch".
  - `viewing_booked`: all three done, step 3 "Viewing booked".
  - `signed`: one mint line "Signed".
  - `lost`: one `inkSoft` line "Closed" (the student label; "lost" is never shown).
  - Anything unknown: step 1 done, step 2 current (safe default).
- `enquiryProgress.test.ts`: every status, counts, labels.
- `src/screens/MyEnquiriesScreen.tsx`:
  - Header like Saved: back button, "My enquiries", "N enquiries" on the right once loaded.
  - White card (radius 22, 1 px `line`): 56 px thumbnail (radius 14, or the placeholder), name in Schibsted 800 16 px, "Viewing request" / "Question" · time ago, the price line ("AED 2,600 per month · bills in" via `priceInfo` + `barPriceNote`) when known, the status label pill (`ENQUIRY_STATUS_LABEL`) and the Group chip; under it the compact horizontal three steps (done `mintFill` + white tick, current `coralSoft` + coral number, upcoming `tintBg`), or the single final line.
  - Price: one extra read of the enquired residences with `room_types` (the same read Saved does). It is extra only: if it fails, cards show without a price.
  - Tap still opens the listing; group enquiries still included; loading, error and empty states keep their words (empty action becomes "Find a place", as asked).
  - The loaded list is tagged with the account it was loaded for, and only the newest load may write, so a slow load never shows one person's enquiries to another.
  - Loading shows three skeleton cards in the card shape.
  - Accessibility: each card is one button whose label has the name, kind, time, price, "Status: <label>", group and the progress in words; 44 px+ targets; colours from tokens (dark mode).

## Checks

`npm run typecheck`, `npm run lint`, `npm test`, `npx expo export --platform web`, hand check in the demo on port 8082 at 390 light/dark and 1440.

## Not doing

No new data, no new tables, no changes outside Lane A files.

## Results

- `npm run typecheck`, `npm run lint`: clean. `npm test`: 26 files, 278 tests pass (7 new in `enquiryProgress.test.ts`).
- `npx expo export --platform web`: exported.
- Hand check in the demo on port 8082: the sample enquiry ("Residence in touch") shows the photo, "Question · 3d ago", "AED 2,000 per month · bills in", the status pill and all three steps done, with "1 enquiry" in the header, at 390 light and dark and at 1440 (no sideways scroll). Tapping the card opens the listing. With a temporary local change (not committed) the other states were checked too: new (step 2 coral, Group chip), viewing booked, signed (mint line) and closed (inkSoft line), light and dark.

## Codex review

Round 1 (`codex exec --profile ci --sandbox read-only`, diff `origin/main...HEAD`): `VERDICT: PASS`, no findings. Nothing to fix or dismiss.
