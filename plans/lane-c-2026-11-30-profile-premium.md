# Lane C plan: Profile, premium feel ("Option 1 · Student card")

Date: 2026-11-30. Branch: `feature/lane-c-profile-premium`. Design: `design/handoff/ProfilePremium.dc.html` (left column "OPTION 1" and the "In every option" strip), chosen by the owner on 2026-11-30.

## Goal

Profile feels like Community: one berry "student card" with the student on it (photo, name, university, what they are looking for), then calm list rows with counts, then a short Account list. Nothing is removed.

## Feature

Restyle of the Profile tab. One new small screen (Alerts) that holds the existing alert switches. Email moves to Settings as a read-only row.

## Steps

1. `src/components/community/ListRow.tsx` (new): the calm 54 px list row Community already draws inline (small icon, Hanken 700 15 px label, soft `inkSoft` count, optional berry dot, chevron, 1 px `line` dividers) and `ListGroup` (the bottom rule). Community home switches to it so the two tabs share one row.
2. `src/lib/communityProfile.ts` (new, + tests): pure helpers for the row counts: `enquiriesLine(unreadReplies, openCount)` ("1 new reply" / "2 new replies", else "N open", else null), `groupsLine(n)` ("1 group" / "N groups" / null), `savedLine(n)`, `alertsLine(switches)` ("Price drops on", "New places on", "Both on", "Off").
3. `src/screens/ProfileScreen.tsx`:
   - Title "Profile" with the settings button (unchanged).
   - Student card: `BerryGradient` from `campus.tsx` (reused, not copied), radius 24, the campus card shadow; 60 px avatar with a white ring (photo or initials), name Schibsted 800 21 px, university Hanken 600 13 px at 85 % (or "Add your university"), Edit as a white soft rectangle with berry text (radius 12, 44 px) to EditProfile. Under a faint white divider: "LOOKING FOR" and the summary (preferenceSummary + kind of place); empty: "Set your budget and move-in month", tappable to EditProfile. Bio under the card in normal text.
   - Rows: My enquiries (count from unread `enquiry_status` notifications, else open enquiries; berry dot when unread) → MyEnquiries; Saved places (count of `saved_residences`, a head count) → Saved; Enquire with friends ("N groups") opens in place (chevron turns, like Community's Events row) to show the groups and "Join with a code"; Alerts (summary) → Alerts; Notifications (dot when unread) → Notifications.
   - ACCOUNT label: Change password, Log out, Delete account (errorText). Both ActionSheets and the delete logic unchanged.
   - Loading: a skeleton in the card shape and the row shapes.
   - Safety kept: owner-tagged data, the `latestLoad` guard, the guest check on delete.
4. `src/screens/AlertsScreen.tsx` (new): ScreenHeader "Alerts", loads the student's private profile (owner-tagged, latest-load guard) and shows `AlertSettings`. `AlertSettings.tsx`: only its comment changes (it now lives on the Alerts page).
5. Navigation: route `Alerts: undefined` in `RootStackParamList` and its `Stack.Screen` (signed-in stack); add it to the routes test's expected list.
6. `SettingsScreen.tsx`: an "Account" section with a read-only Email row (only when there is an email).
7. Demo (`src/guest/fixtures.ts`): the guest becomes a filled-in sample profile ("Layla (sample)", a bio, Murdoch), budget, move-in month and a housemate preference so "LOOKING FOR" is filled, alert switches set, and one sample enquiry on a sample residence that the residence has answered ("Residence in touch"). `guest.test.ts`: the sample enquiry belongs to the guest and its residence exists; the profile summary is filled.
8. `design/handoff/ProfilePremium.dc.html` (copied) and a "Profile (2026-11-30)" paragraph in `design/handoff/README.md`.
9. Checks, then a look in the demo on port 8084 at 390 and 1440, light and dark.

## Files

Lane C: `src/screens/ProfileScreen.tsx`, `src/screens/CommunityScreen.tsx` (row moved to the shared component), `src/components/community/ListRow.tsx`, `src/lib/communityProfile.ts` and its test, this plan. Chief Architect exception for this PR: `src/components/AlertSettings.tsx`, `src/screens/SettingsScreen.tsx`, `src/screens/AlertsScreen.tsx` (new), `src/navigation/RootNavigator.tsx`, `src/navigation/routes.test.ts`, `src/guest/fixtures.ts`, `src/guest/guest.test.ts`, `design/handoff/ProfilePremium.dc.html`, `design/handoff/README.md`.

## Checks

- `npm run typecheck`, `npm run lint`, `npm test`, `npx expo export --platform web --output-dir /tmp/havenly-lanec-export` pass.
- Demo: Profile shows the berry card with "L", "Layla (sample)", Murdoch, "LOOKING FOR Up to AED 3,000 a month · from <next month> · …"; rows "My enquiries 1 open", "Saved places", "Enquire with friends", "Alerts Price drops on"; Alerts opens its own page with the two switches (a tap shows the demo's "Create an account" banner and puts the switch back). Delete account in the demo shows the toast, never reaches the database.
- 390 and 1440 wide, light and dark: no sideways scroll, every row 44 px or more, every row has an accessibility label.

## What could break

Profile loses a feature by accident (groups list, Join with a code, both alert switches, notifications, email): each one has a row or a place above. The demo fixture change could break guest tests that count rows. Community's rows could shift when moved to the shared component.

## Not doing

No new database tables, columns or functions; no new packages, icons or tokens. "1 new reply" counts unread enquiry updates (`enquiry_status` notifications), the same table the bell reads. Housemates stay in Community (F21).

## Build notes

- The calm row Community drew inline is now `ListRow` / `ListGroup` in `src/components/community/ListRow.tsx`; Community home uses it unchanged in look.
- "Enquire with friends" opens in place (chevron turns, like Community's Events row) instead of a new screen, so the groups list and "Join with a code" stay reachable without another route.
- The demo keeps its sample notifications read (opening Notifications would otherwise try a blocked write and flash the demo banner), so the demo row says "1 open" rather than "1 new reply"; its enquiry is "Residence in touch".
- The row counts are head counts (no rows downloaded). A count that fails to load is left off the row rather than shown as 0.
- Checks: `npm run typecheck` and `npm run lint` clean; `npm test` 23 files, 247 tests passed; `npx expo export --platform web --output-dir /tmp/havenly-lanec-export` exported.
- Looked at in the demo on port 8084: 390 wide dark (card, rows, friends opened, Alerts page; a switch tap shows "Create an account to do this." and the switch stays as saved) and 1440 wide light (page width equals window width, no sideways scroll); Community home rows unchanged.

## Codex review

Round 1 (`main...HEAD`, brief in `.review/codex-brief.md`, codex-cli 0.166.0): `VERDICT: PASS`, no findings. Nothing to fix or dismiss.

## Ideas for later

- Show the newest enquiry's residence and status on the row ("Knowledge Park replied").
- A photo upload straight from the student card.
- Saved count live-updates when a place is saved on another screen without coming back to Profile.
