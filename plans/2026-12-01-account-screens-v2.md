# Plan: account screens in the v2 look

Date: 2026-12-01. Owner approved; no new design board. Reuse the approved v2 looks: Profile (`ProfileScreen`, `ListRow`), the enquiry form (`HousingEnquiryScreen`, `ChoiceSheet`, bottom bar with `PrimaryButton`) and the sign-in sheet (`SignInToContinueScreen`: visible labels, Show / Hide).

## Scope (only these files)
- `src/screens/EditProfileScreen.tsx`, `SettingsScreen.tsx`, `ChangePasswordScreen.tsx`, `BlockedUsersScreen.tsx`, `LegalScreen.tsx`.
- One small shared file `src/components/FormParts.tsx` (form header, labelled field label, bottom bar, password field) used by Edit profile and Change password. No existing component changes.

## Steps
1. Edit profile: Cancel / "Edit profile" / spacer header (safe-area top). 88 px photo centred with a "Change photo" text button. Labelled fields: Display name, Username, Bio (character count, 300 max), University (opens the existing picker). "WHAT I'M LOOKING FOR": one white card of 52 px rows: Monthly budget (typed in the row, AED), Move in from, Kind of place, My gender, I would live with (each opens `ChoiceSheet` with a "Not set" choice, which is what tapping a chosen chip did before). The two notes (kind kept on this phone; how gender is used) stay under the card. Fixed bottom bar: error, then `PrimaryButton` "Save" (loading while saving). Validation, saving to `profiles` and `profile_private`, the partial-save message, photo upload, the demo rule for the kind of place and the leave-without-saving guard are unchanged.
2. Settings: small uppercase section labels, each with one white card of 54 px rows. Appearance is three radio rows (icon, label, check on the chosen one) in a radiogroup: no pill segment. Account: read-only email row. Privacy & safety, Legal, Havenly team keep their rows and order (the existing group is "Legal", kept as is rather than renamed "About").
3. Change password: Cancel header, labelled fields with Show / Hide inside each (44 px, "Show new password" / "Hide ..."), the rule line under the first field, error and `PrimaryButton` in a bottom bar. Same checks and messages.
4. Blocked accounts: rows inside one white card with dividers, "Unblock" as a berry text button; swipe to unblock kept.
5. Legal: text column max 680 px centred on wide screens, 16 px body with 24 px line height.

## Checks
`npm run typecheck`, `npm run lint`, `npm test`, `npx expo export --platform web`. Hand check on port 8083 in the demo at 375 px light and dark and desktop.

## Codex review
Round 1 (codex-cli 0.166.0, `origin/main...HEAD`): VERDICT: FINDINGS(1).
1. MAJOR, `ChangePasswordScreen.tsx`: Done on the keyboard calls `save` in demo mode, and a thrown auth call is not caught. **Fixed**: `save` returns at once in demo mode; a thrown call shows the usual "We could not change your password..." message and the spinner stops. (Done-to-save existed before this change too.)

Round 2: VERDICT: PASS.

## Hand check (web, port 8083, demo)
375 px light and dark, and desktop: Edit profile (each row opened and closed, university picker opened and closed, Cancel), Settings (Dark, Light, System), Change password (made-up value, Show / Hide, not submitted), Blocked accounts (empty state only: the demo has no blocked accounts), Terms and Privacy. No sideways scroll at 375 px.
