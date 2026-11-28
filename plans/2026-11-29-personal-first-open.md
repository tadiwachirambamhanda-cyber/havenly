# Plan: a personal first open

Owner decisions 2026-11-29. Branch `feature/personal-first-open`.

## Goal

The first time anyone opens Havenly they answer four short questions (university, monthly budget, move-in month, kind of place), each skippable. Housing then opens already set to their answers: "Places near <university>", the price cap and kind of place pre-set, closest commute first, and one tap ("Show all places") clears it.

## Feature

Not in `docs/feature-list.md` yet; owner request of 2026-11-29. Done when:
- A fresh signed-out visitor sees the four steps before Housing; answers stay on the phone only (AsyncStorage), never sent anywhere.
- A new account sees the same four steps instead of the one-screen welcome; university is saved to `profiles.university`, budget and move-in month to `profile_private` (via `saveOwnRow`), kind of place on the phone. A visitor's on-phone answers are pre-filled there.
- Demo mode skips the steps (its sample profile has finished onboarding) and never writes to the database.
- Housing uses the answers; Profile → "Edit what I'm looking for" can change all four.

## Steps

1. **Pure logic + tests** (`src/lib/firstOpen.ts`, `src/lib/firstOpen.test.ts`): the answer types and option lists (budget choices → AED cap 2000 / 3000 / 4000 / none; kind choices → listing kinds: "A room" = residence, shared room, private room; "A studio" = studio; "A whole home with friends" = home; "Not sure" = none), the next 6 move-in months plus "Not sure", universities with Dubai first and a search filter, the storage key and a safe parser for stored JSON (bad or old data reads as "not done"), `presetFromAnswers` (answers → filter pre-set), `carryOver` (visitor answers + existing profile → the pre-filled account answers; the profile wins), and `accountWrites` (answers → exactly the `profiles` and `profile_private` fields to write; skipped questions write nothing). Check: `npm test`.
2. **Housing filter support** (`src/components/housing/listingModel.ts` + `housing.test.ts`): add `kindGroup: 'room' | null` to `Filters` (matches any of the three room kinds), add 2000 to `PRICE_CAPS`, and `preferCommute(list, university)`: in the Recommended sort, listings with a commute to that university come first, shortest first, the rest keep their order. Check: `npm test`.
3. **On-phone store** (`src/lib/firstOpenStore.ts`): loads the visitor answers once from AsyncStorage, keeps them in memory with a subscribe hook (`useFirstOpen()`), saves them, and holds the per-account kind of place under a key that includes the user id. Every read/write is wrapped so a storage failure never blocks the app: an error, or a read that takes longer than 2 seconds, counts as "done", so nobody is trapped behind the launch screen. Check: typecheck.
4. **The steps screen** (`src/screens/FirstOpenScreen.tsx`): one step at a time with a progress line ("Step 2 of 4" and four bars), a back control (steps 2 to 4; on step 1 only when editing), one filled berry "Continue" (disabled until an answer is picked) and "Skip" as a text button. Visitor mode saves to the phone and replaces itself with Housing; edit mode (visitor changing answers from Housing) goes back. Check: web at 390 and 1440, light and dark.
5. **Accounts** (`src/screens/OnboardingScreen.tsx`): reuses the same step component, pre-filled through `carryOver`. On finish it writes `profile_private` (only the answered fields, via `saveOwnRow`), then `profiles` (`university` if answered, and `has_completed_onboarding: true`), saves kind of place on the phone, and refreshes the profile. A failed save shows an error with "Try again" and "Continue without saving" (marks onboarding done only), so nobody is trapped. Check: typecheck, and the write list is unit-tested in step 1.
6. **Navigation** (`src/navigation/RootNavigator.tsx`): wait for the on-phone answers to load (behind the launch animation); signed out, start at `FirstOpen` when not done, else `PublicHousing`; `FirstOpen` also registered for edits. Check: fresh visitor (cleared site storage) lands on step 1; a returning visitor lands on Housing.
7. **Housing uses the answers** (`src/screens/HousingScreen.tsx`). Where each answer comes from: signed-out visitor = the on-phone answers; any account (new or existing) = `profile.university` and `profile.budget_aed` (AuthContext already loads `profile_private` into the profile) plus the kind of place saved on this phone for that user id; demo = the sample profile (Murdoch University Dubai, AED 3,000), no kind. University = that source's; title "Places near <university>"; filters start from `presetFromAnswers` once per answer set; a line under the filters "Set from your answers" with "Show all places" (clears the pre-set for this visit); signed-out visitors also get "Change my answers" (opens the steps in edit mode); Recommended uses `preferCommute`. Check: web, pre-set visible, "Show all places" shows all.
8. **Profile edit + privacy line** (`src/screens/EditProfileScreen.tsx`, `src/screens/ProfileScreen.tsx`, `src/constants/legal.ts`): EditProfile gets "Kind of place" (saved on the phone; not in demo); the Profile summary line includes kind of place; the privacy policy gets one line that preferences may be kept on the device. Check: typecheck, lint, tests.

## Files

New: `src/lib/firstOpen.ts`, `src/lib/firstOpen.test.ts`, `src/lib/firstOpenStore.ts`, `src/screens/FirstOpenScreen.tsx`, `src/components/FirstOpenSteps.tsx`.
Changed: `src/components/housing/listingModel.ts`, `src/components/housing/housing.test.ts`, `src/screens/HousingScreen.tsx`, `src/screens/OnboardingScreen.tsx`, `src/navigation/RootNavigator.tsx`, `src/screens/EditProfileScreen.tsx`, `src/screens/ProfileScreen.tsx`, `src/constants/legal.ts`.

## Checks

- `npm run typecheck`, `npm run lint`, `npm test`: all pass (new tests for mapping, storage parsing, carry-over, write list, commute preference, room group).
- `npx expo-doctor` passes; `npx expo export --platform all --output-dir /tmp/firstopen-dist` succeeds.
- Web, fresh visitor (site storage cleared), 390 and 1440, light and dark: step 1 shows a searchable list with Dubai universities first; Skip moves on; Back works on steps 2 to 4; after step 4, Housing shows "Places near <university>", the pre-set price and kind, and "Show all places" clears them. Reload: no steps again.
- Network tab during the visitor steps: no request carries the answers (only the usual listings read).
- Demo mode ("Explore without signing up"): no steps; Housing reads "Places near Murdoch University Dubai" with "Under AED 3,000" pre-set (the sample profile's values); no write leaves the phone (demo client).
- Signed-in student with a budget saved in Profile: Housing opens with that price cap pre-set and their university in the title.
- Unit test: every university in the sample listings' commutes is a name in `UNIVERSITIES`, so picking it moves those listings up.
- Unit test: `accountWrites` for a skipped question writes nothing for it; carry-over keeps an existing profile university.

## What could break

- The signed-out start screen changes: a bug in loading the on-phone answers could hide Housing. Mitigated by treating any storage error as "done" and by the launch animation covering the load.
- Housing's filters start non-empty: the empty state and "Clear filters" must still work; existing filter tests must stay green.

## Not doing

- No new database columns or migration; kind of place is not stored in the database.
- No change to the sign-up sheet, demo fixtures or alerts.
- No analytics on answers. No "skip all" button (each step has Skip).

## Plan check

Fresh-reviewer (dimension plan), FINDINGS(5):
1. MAJOR, where an account's budget and kind come from: fixed. Step 7 now names the source for visitor, account and demo (`profile.budget_aed` is already loaded from `profile_private` by AuthContext); added a signed-in check.
2. MAJOR, university names must match commute data: fixed. The list is `UNIVERSITIES` (the same list the profile picker and the team's commute form use); added a unit test that every sample-listing commute university is in it. A university with no commutes simply leaves the order unchanged.
3. MINOR, demo has no budget: dismissed in part. The sample profile does have `budget_aed: 3000` (`src/guest/fixtures.ts`); reworded the demo check to say exactly what shows (university and AED 3,000, no kind).
4. MINOR, a storage read that never returns: fixed. Step 3 adds a 2 second timeout that counts as "done".
5. MINOR, Lane A / Lane C files: noted. The Chief Architect assigned this lane these files; the ProfileScreen change stays to the summary line, and the PR description names the touched Lane A files so the Chief Architect can order merges.

## Changes from the plan

- `HousingScreen` also hides "Clear filters" while only the pre-set is on ("Show all places" does the same), so there are not two clear buttons side by side.
- Housing shows "Change my answers" for signed-out visitors even when every question was skipped, so a visitor can always come back to the steps.

## Verification

- `npm run typecheck`, `npm run lint`: pass. `npm test`: 217 passed (19 new in `firstOpen.test.ts`, 3 new in `housing.test.ts`).
- `npx expo export --platform all --output-dir /tmp/firstopen-dist`: exported (web, iOS, Android).
- `npx expo-doctor`: 1 check failed, SDK patch versions (expo ~58.1.0, expo-image, expo-location, expo-splash-screen). Not caused by this branch (no package changes); main had the same packages. Handled in CI per the brief if it fails there.
- Web (static export served on 127.0.0.1:8088), fresh visitor after clearing site storage, 390 light: step 1 lists Dubai universities first; search "murd" narrows to Murdoch; Continue disabled until a pick; Back from step 4 returns to step 3; Skip on step 3 moves on; after "Show my places" Housing reads "Places near Murdoch University Dubai", "Under AED 4,000" and "A room" pre-set, "Set from your answers" line, 3 places, Murdoch commute first. "Show all places" clears to 6 places.
- 390 dark, reload: no steps again; the pre-set comes back from the phone.
- 1440 dark, cleared storage: steps show centred; skipping all four lands on "Find your place near campus" with no pre-set; "Change my answers" opens the steps with "Close" on step 1, which returns to Housing.
- Network list during the visitor steps: only the page, script and fonts from the local server; no request carries an answer.
- Demo mode (Log in, "Explore Havenly without signing up"): no steps; "Places near Murdoch University Dubai" with "Under AED 3,000" pre-set; the demo client blocks all writes and the onboarding/edit code also skips writes when `isGuest`.
- Not checked live: the new-account steps against the real database (that would create a real account). Covered by the `accountWrites` / `carryOver` unit tests and typecheck.

## Codex review

Round 1, `VERDICT: FINDINGS(2)`:
1. MAJOR, `HousingScreen.tsx`: after a visitor changes the answers so nothing narrows the list (budget and kind skipped), the old pre-set stayed on. Fixed: the previous pre-set's values are taken off when the new answers give no pre-set (`fix: ... (codex #1)`).
2. MAJOR, `OnboardingScreen.tsx` / `carryOver`: a saved budget that is not one of the four choices (for example 3,200 typed in Profile) could be replaced by the visitor's on-phone answer. Fixed: such a budget is kept, the question starts empty and skipping writes nothing; unit test added (`fix: ... (codex #2)`).

Round 2, `VERDICT: FINDINGS(1)`:
1. MINOR, `OnboardingScreen.tsx`: if the budget saved but the `profiles` update then failed, "Continue without saving" did not describe what happened. Fixed in wording: the message says not all answers were saved and that they can be changed in Profile; the button reads "Carry on to Housing". Not re-run (wording only, the brief allows one re-run).

## Questions

None: the owner decided the details on 2026-11-29.
