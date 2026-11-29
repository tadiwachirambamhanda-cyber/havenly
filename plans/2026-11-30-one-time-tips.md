# Plan: three one-time tips

Owner decision 2026-11-29: instead of a full walkthrough, three one-time tips. Branch `feature/one-time-tips`.

## Goal

Three small cards, each shown once on this phone and then never again:

1. **Community** (first time the Community tab is shown): "Ask about an area: tag your post with it and it shows on that area's listings."
2. **Saved** (right after the first successful save of a listing, signed in, not demo): "Saved. We'll tell you if the price drops (Profile → Alerts)."
3. **Split** (first time a whole-home listing page with the split panel is opened): "Sharing with friends? Change the number of people to see each share."

## Rules

- Each card: a short line and a ✕ (44 px tap target, accessibility label "Dismiss tip"). Seeing it marks it done on the phone (AsyncStorage, one key per tip); ✕ hides it now. A reload never brings it back.
- Storage fails or a read takes longer than 2 seconds: the tip is simply not shown (same timeout pattern as `src/lib/firstOpenStore.ts`).
- Never blocks anything, never covers the main button: every card sits in the page flow (Community: under the title row; Saved: under the saved card on Housing, and under the save heart on the listing page, which is at the top, far from the fixed bottom bar; Split: right under the split panel).
- Respects reduced motion (a short fade-in only when reduced motion is off), works in light and dark with existing tokens: `mintBg` / `mintText`, radius 22. Next to the mint split panel the card uses a quieter style (`tintBg` / `tintText`) so it does not merge with the panel.
- Saved tip only after `setResidenceSaved` resolved, never after a failed or refused save; demo mode is excluded explicitly (its writes are refused by the demo client anyway). No database change and no new network request; the tips touch only AsyncStorage.

## Steps

1. **Pure helper + tests** (`src/lib/tips.ts`, `src/lib/tips.test.ts`): tip ids, storage keys (`havenly.tip.<id>.v1`), the texts, `parseTipDone` (stored text → done; anything unreadable counts as done so nothing nags), `canShowTip(status)` (only when loaded and not done), and `shouldOfferSavedTip({ saved, succeeded, isGuest, signedIn })`. Check: `npm test`.
2. **On-phone store + component** (`src/lib/tipsStore.ts`, `src/components/OneTimeTip.tsx`): loads all three keys once (multiGet with a 2 s timeout; a failure or timeout = all done), `claimTip(id)` returns true once per phone and writes done immediately, `useTipClaim(id, when)` for the "shown on open" tips, and the card component with the ✕. Check: typecheck, lint.
3. **Wire the tips** (`src/screens/CommunityScreen.tsx`, `src/screens/HousingScreen.tsx`, `src/screens/ResidenceDetailScreen.tsx`). Check: typecheck, lint, tests.
4. **Checks**: `npx expo-doctor`, `npx expo export --platform web --output-dir /tmp/tips-dist`, visual check on web at 390 and 1440, light and dark, as a fresh visitor and in demo mode: each tip shows once, ✕ works, a reload does not bring it back; in demo mode the saved tip never appears.
5. **Codex review**, fix what holds up, record findings below. Pull request.

## Files

New: `src/lib/tips.ts`, `src/lib/tips.test.ts`, `src/lib/tipsStore.ts`, `src/components/OneTimeTip.tsx`.
Changed: `src/screens/CommunityScreen.tsx`, `src/screens/HousingScreen.tsx`, `src/screens/ResidenceDetailScreen.tsx`.

## Review findings

(Filled in after the Codex review.)
