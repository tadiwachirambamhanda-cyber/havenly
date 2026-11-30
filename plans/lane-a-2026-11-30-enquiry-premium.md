# Enquiry: "Booking summary"

Lane A (housing). Owner decision 2026-11-30, design `design/handoff/EnquiryPremium.dc.html`, Option 1 "Booking summary" (left column: "THE FORM" and "AFTER SENDING"), plus the "In every option" strip: nothing is removed, answers start from the profile, a half-filled form still asks before leaving, the sent page keeps both actions, group enquiries say who will be told.
Branch `feature/lane-a-enquiry-premium` from main at a541882.

## The form (src/screens/HousingEnquiryScreen.tsx)

1. **Header**: Cancel (berry text, 44 px), title "Book a viewing" / "Ask a question" (follows the kind tabs), a spacer as wide as Cancel so the title stays centred.
2. **Place summary**: 56 px photo thumbnail, radius 14 (first photo, or `PhotoPlaceholder`), the name in Schibsted Grotesk 800 16 px, and the price line `formatAed(priceInfo(r).now) + barPriceNote(r)` ("AED 2,600 per month · bills in", "AED 9,000 a month for the home · bills extra"); "Price on request" when there is no price. Reuses `priceInfo` and `barPriceNote` from `listingModel.ts`. The existing query (`*, room_types(*)`) already loads every field needed. While loading: the name is a skeleton-free "Loading…" line; on a load error the existing "We could not load this place" notice stays.
3. **Group notice**: unchanged text, under the summary.
4. **Kind tabs**: the existing `FilterRow` / `FilterTab`.
5. **One card of rows** (white, radius 20, 1 px line, 52 px rows, 1 px dividers): Room (only when rooms are available; "Not sure yet" allowed), Moving in, Staying for, Free for a viewing (viewing only). Label `inkSoft` left, value bold right, chevron. "Free for a viewing" shows "Choose" in berry until picked (it is required, as today).
   Tapping a row opens `ChoiceSheet` (new, `src/components/housing/ChoiceSheet.tsx`, built on the existing `BottomSheet` in `parts.tsx`): the same options as today, a check on the chosen one, 52 px rows, closes on choose, rows are `radio` with `checked` state, the X and Escape / Android back close it.
6. **Fields**: small uppercase labels "PHONE OR WHATSAPP", "BUDGET PER YEAR (OPTIONAL)", "YOUR QUESTION" / "ANYTHING ELSE (OPTIONAL)" and the same fields, placeholders, keyboards and limits.
7. **Consent line** stays in the page, same words.
8. **Bottom bar** outside the scroll, inside the KeyboardAvoidingView (so it rides above the keyboard on iOS): white, 1 px top line, the error notice (moved here so it is seen next to the button), the main button "Send viewing request" / "Send question" (loading as today), and the note "Havenly passes your name, phone and these details to the residence." Safe-area bottom padding.
9. **Logic kept exactly**: validation and messages, profile prefill (budget, move-in), last phone prefill, group size and notice, `useConfirmDiscard` with the same dirty test, haptics (tap on a choice, success on send), the insert, `groupErrorMessage`, `navigation.replace('HousingEnquirySent', …)`.

## After sending (src/screens/HousingEnquirySentScreen.tsx)

- 52 px `mintBg` circle with a `mintText` check; title Schibsted 800 24 px ("Group enquiry sent" / "Viewing request sent" / "Question sent"); summary "<residence> · move-in <month>" for viewings.
- Timeline of three steps (24 px dots): 1 `mintFill` dot with a `mintOn` tick, "Sent to Havenly" / "Just now"; 2 `coralSoft` dot with a berry "2", "We pass it to the residence" (group: "We pass your group's details (N people) to <residence>"); 3 `tintBg` dot with "3", "They get in touch" (+ " or book your viewing" for viewings) / "You'll see it in Notifications" (group: "Everyone in the group will see it in Notifications"). Each step is one accessible element ("Step 1 of 3, done: …").
- `PrimaryButton` "See my enquiries" (replace to MyEnquiries) and `TextButton` "Keep browsing" (goBack), centred.

## Width

`App.tsx` already caps the app at 480 px on the web, so no extra cap; the sheet uses `BottomSheet` (640 max, inside the 480 frame).

## Steps

1. Plan (this file). Commit.
2. `ChoiceSheet`. Commit.
3. Form screen. Checks. Commit.
4. Sent screen. Checks. Commit.
5. Design copy and README paragraph (Chief Architect exception for this PR). Commit.
6. Web export; hand check on 8082 at 390 and 1440, light and dark (a temporary, uncommitted change to reach the form, since every listing is a sample); no sideways scroll; no enquiry sent.
7. Codex review, triage below. Push, PR.

## Ideas for later

- A connecting line between the timeline dots on the sent page (the design has none, so it was left out).
- Remember the last "Free for a viewing" choice like the phone number, so a second viewing request is one tap shorter.
- Clear the error notice in the bottom bar when the student changes the field it is about.

## Review findings

Own checks (web dev server on 8082, 375 and 1440 wide, light and dark, in the read-only demo, which blocks every write):
- Form: header follows the kind ("Book a viewing" / "Ask a question"); place summary shows the photo, name and "AED 2,000 per month · bills in"; the Room, Moving in and Free for a viewing sheets open, show the check on the chosen row, and close on choose with the row updated; "Free for a viewing" goes away on "Ask a question"; budget prefilled from the demo profile; the validation message shows in the bottom bar above the button; Cancel on a changed form asks before leaving (the pane answers its confirm with Cancel, so the form stayed). No sideways scroll (scrollWidth = clientWidth at 375 and 1440).
- Sent page, group variant: mint check, "Group enquiry sent", "· move-in September 2027", the three steps with the group wording, both buttons; light and dark; no sideways scroll.
- Fixed: the group step used a straight apostrophe; now "group’s" like the rest of the app.
- Every listing is a sample, so the form was reached with a temporary, uncommitted local change in `ResidenceDetailScreen.tsx` (button shown for samples, sign-in step skipped), and the sent page with a temporary jump to it with made-up params. Both were reverted with `git checkout` before the checks and commits. No enquiry was sent: the send was pressed only with an empty phone number (validation stops it before any write), and the demo client blocks writes anyway.

Checks: `npm run typecheck`, `npm run lint`, `npm test` (24 files, 253 tests) and `npx expo export --platform web` all pass.

### Codex review

Round 1 (`codex exec --profile ci`, main...HEAD): `VERDICT: PASS`. No findings: it confirmed validation, both prefills, the leave guard, the group notice and the insert payload are unchanged, and found no tap target under 44 px or layout failure at 390 px.
