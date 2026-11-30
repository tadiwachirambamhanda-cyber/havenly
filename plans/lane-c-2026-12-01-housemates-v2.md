# Lane C plan: housemate screens in the v2 look

Date: 2026-12-01. Branch: `feature/lane-c-housemates-v2`. Owner approved; no new design board. Reuses the approved v2 looks in `design/handoff/README.md` (tokens, "Buttons", "A community", the 2026-11-30 Saved / Enquiry / Profile paragraphs and Edit profile).

## Goal

The housemate board, "My housemate card" and the team's card check look like the rest of v2. No logic, wording of states, validation, saving, guest blocking or database calls change.

## Steps

1. `src/lib/housemates.ts`: add `lookingForParts(card)` (pure, tested): budget "AED 2,800 a month", "moving in <Month Year>", the area, then the lifestyle labels; parts with no data are left out. `budgetLine` keeps its words and shares the month formatter.
2. `src/components/community/HousemateCard.tsx` (new, shared by the board, a community's Housemates section and the form preview): white card, radius 22, 1 px `line`; 48 px avatar (photo when given, else initials); first name Schibsted 800 17 px; "gender · university" in `inkSoft` (the board has no year or course data, so none is shown); one " · " text line for what they are looking for (budget in ink bold, the rest `inkSoft`, no chips); the "Needs N more for <home>" link as mint text with a home icon (44 px); bio up to 3 lines; "Message <name>" as the secondary filled button (`coralSoft`, 12 px, 48 px); Report and Block as quiet text buttons. A `preview` mode draws the same card with no actions. `HousemateCardSkeletons` draws loading cards in the same shape. `HousemateCardView.tsx` re-exports it so `CommunityDetailScreen` (not touched) picks up the new look.
3. `HousemateBoardScreen.tsx`: `ScreenTop` header (back, "Housemates", sub line = the home it is for, or my university when that filter is on, otherwise "Students who want to live together"); "My housemate card" as a berry text button; search field; the underlined `FilterRow` / `FilterTab` filters (kept); count; cards inside `Content` (720 px max) with the shared first-load stagger (`useFirstLoadStagger`, Reduce Motion = none); loading skeletons in the card shape; error and empty states with the same words.
4. `MyHousemateCardScreen.tsx`: `FormHeader` (Cancel, "My housemate card"), labelled fields (`FieldLabel`, `formFieldStyles`), status notice, the preview card ("HOW OTHERS SEE IT") updating as you type, one white card of 52 px rows: the show/hide switch (same label and meaning), "Home" and "Housemates I still need" opening `ChoiceSheet`; lifestyle tags as underlined check filters (wrap, no chips, still max 5); note with counter; who-sees-it notice and "Change gender or who I would live with" text button; legal line; "Remove my card" as an `errorText` text button with the same confirm sheet; fixed `FormBar` with any error and `PrimaryButton` "Save" / "Post my card". Same validation (`cardProblem`, missing budget/move-in, guest block) and save/remove calls. Leave guard: `useConfirmDiscard` while the form differs from what was loaded or last saved (the screen had none; the brief asks for one).
5. `HousemateReviewScreen.tsx`: `ScreenTop` "Housemate cards to check" with "N waiting", an intro line, white cards (radius 22) with a small uppercase kind label, 6 px labels ("No budget or move-in month" in error colours, "Switched off" in ink), "Approve" primary and "Hide" as a text button; after a decision a mint line "Approved and on the board" / "Hidden from the board" replaces the buttons (there is no undo in the database for card checks, so no Undo link: said in the PR). Same calls and admin gate.
6. Checks, demo hand check on 8084, Codex review, PR.

## Files

`src/screens/HousemateBoardScreen.tsx`, `src/screens/MyHousemateCardScreen.tsx`, `src/screens/HousemateReviewScreen.tsx`, `src/components/community/HousemateCard.tsx` (new), `src/components/community/HousemateCardView.tsx` (re-export), `src/lib/housemates.ts` and its test, this plan.

## Checks

- `npm run typecheck`, `npm run lint`, `npm test`, `npx expo export --platform web --output-dir /tmp/havenly-housemates-export`.
- Demo on 8084 at 375 wide light and dark and at desktop width: board cards, filters, Message (demo blocks it), the form and its preview (nothing submitted), the review screen if reachable.

## Codex review

Round 1 (codex-cli 0.166.0, `codex exec --profile ci --sandbox read-only`, target `origin/main...HEAD`): `VERDICT: PASS`, no findings. Nothing to fix or dismiss.

## Hand check (demo, port 8084)

- Board at 375 wide, light and dark, and at 1440: v2 header with the sub line, "My housemate card" text link, underlined filters ("My university" turns the sub line into "Murdoch University Dubai" and shows 2 students), white cards with avatar initials, first name, "Woman · Murdoch University Dubai", the " · " looking-for line, mint "Needs 1 more for <home>" link, bio, "Message <name>". No sideways scroll (scrollWidth equals the viewport at 375 and 1440).
- Message in the demo: the demo refuses the write and the toast says "Couldn’t start the conversation. Try again." (unchanged behaviour from `useHousemateActions`).
- My housemate card: preview updates as you type the area and pick tags and a home; the Home row opens the ChoiceSheet; "Post my card" in the demo shows "Demo mode shows this screen only. Make an account to publish a card." in the bottom bar; Cancel with changes asks "Discard changes?" and stays when declined. Nothing was submitted.
- Review screen: not reachable in the demo (the demo student is not on the team, and the row is only in Settings for admins). Checked by typecheck and code only.
