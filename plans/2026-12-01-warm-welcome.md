# Plan: warm welcome and clearer sign-in (2026-12-01)

Owner chose "Option 1 · Warm welcome" (`design/handoff/WelcomePremium.dc.html`, left column, plus the "In every option" strip).

## What changes
1. **Welcome** (`src/components/Welcome.tsx`, new): berry gradient (`BerryGradient`), white RoofH + wordmark (coralSoft full stop), "Student homes near your campus" (Schibsted 800, 30 px), one supporting line, then on sand: "Get started" (PrimaryButton) and "I already have an account" (TextButton, opens SignInToContinue with reason `login`). Shown as a step inside `FirstOpenScreen` only when not editing and the visitor has not finished the questions (`visitor.done` false), so returning visitors and "Change my answers" never see it. No navigation change. Back on question 1 returns to the welcome.
2. **Questions** (`src/components/FirstOpenSteps.tsx`): 4-segment progress line (coralFill reached, line upcoming) with the screen-reader label "Step N of 4"; title 24 px; answer cards 54 px, white with a 1 px line border, chosen = ink fill, light text and a check; bottom bar with Skip (text button) and Next (PrimaryButton; "Show my places" on the last step). Answers, defaults, university search, skip and saving unchanged. OnboardingScreen uses the same component, so new accounts get the same look.
3. **Sign-in** (`src/screens/SignInToContinueScreen.tsx`): title by reason (save, enquire, housemates, community, default "Sign in to Havenly"), one sub line, Sign in / Create account as `FilterRow` / `FilterTab`, Show/Hide inside the password field (44 px), rule line in create mode, errors, PrimaryButton, "Not now", demo link (same condition as today), Terms/Privacy. Auth calls, validation, pending return and guest entry unchanged. No change to `requireAccount.ts` (it already passes the reason).
4. Motion: only a short fade on the welcome text (STAGGER_ITEM timing), off with Reduce Motion.

## Copy check
"Checked places, honest prices, and students who've lived there." Verified listings and move-in totals exist; there are no reviews from past residents, only area posts from students. Softened to "Checked places, honest prices, and students who know the area."

## Checks
typecheck, lint, test, web export; hand check on port 8083 (welcome, 4 questions with one skip, Housing; "I already have an account"; heart → "Sign in to save this place"; Show/Hide; demo).

## Results
- typecheck, lint, test (311 passed), web export to /tmp/havenly-welcome-export: all pass.
- Hand check on port 8083 (fresh visitor, local storage cleared), 375 px light and dark and desktop: welcome; "I already have an account" opens the sheet in Sign in mode with the demo link; Show/Hide switches the field (fake value, not submitted; 56 x 44 target); Create account shows the rule line; Get started, 4 questions with the budget skipped, Housing shows "Places near Middlesex University Dubai · A room"; heart opens "Sign in to save this place"; demo entry works; a reload lands on Housing (no welcome); "Change my answers" skips the welcome and keeps "Close"; Back on question 1 returns to the welcome. No console errors.
- `src/navigation/routes.test.ts` checked the old sign-in copy word for word; it now checks that the sheet uses `signInTitle(reason)` and the community title (same intent: the community reason has its own text).

## Codex review
Round 1 (`codex exec`, diff `origin/main...HEAD`): `VERDICT: PASS`, no findings.

Own notes, not changed: going Back from question 1 to the welcome and pressing Get started again starts the questions from the saved answers (picks made in that visit before going back are dropped; nothing was saved yet). The demo link still shows only when the sheet opened to log in or join, as before.
