# Three motion moments (sent timeline, rolling split, list stagger)

Owner asked for this on 2026-11-30. Inspired by Anime.js timelines, number rolls and stagger, built with
Reanimated 4.7 (already installed). No new dependency. Branch `feature/motion-moments`.

## Rules for all three
- Timed moves only, no springs, nothing overshoots (`src/theme/motion.ts`, guarded by `motion.test.ts`).
- Never block a tap, never hold content behind an animation, no layout jumps.
- Reduce Motion on: everything shows at once, no movement, numbers jump to the final value
  (Reanimated `useReducedMotion`).
- Web must still work; if a layout animation misbehaves on web, no animation on web.

## Steps
1. `src/theme/motion.ts`: named constants `STAGGER_STEP` (50ms), `STAGGER_CAP` (6), `STAGGER_ITEM` (220ms,
   ease-out), `STAGGER_RISE` (8px), `ROLL` (300ms), `SENT_*` (badge 240ms, text, steps 100ms apart).
2. `src/components/motionPlan.ts` (pure, tested): ease-out curve, rolling a whole-number amount between two
   values (ends exactly on the target), stagger delay with the cap, the Sent timeline schedule (under 900ms).
3. `src/components/Stagger.tsx`: `useFirstLoadStagger(ready)` + `<StaggerItem>`. Rows that mount in a short
   window after the first load fade in and rise 8px, 50ms apart, capped at the 6th. Pull-to-refresh, focus and
   later re-renders keep the same rows mounted (no animation); rows that mount after the window do not animate.
   Used by Saved, My enquiries and Notifications.
4. `src/components/RollingAed.tsx`: rolls one or more AED amounts from the old to the new value in 300ms
   (ease-out, JS frames), formatted by the caller with the existing AED formatters, same text style.
   Screen readers get only the final value (native: label; web: the moving text is hidden, a hidden final
   text is read). Used for the rent split amount and the Saved "AED N cheaper" line (rolls up from 0 on the
   first load only).
5. `HousingEnquirySentScreen`: one timeline clock; badge scales/fades in, title and summary fade up, the three
   steps follow 100ms apart, step 1's mint tick fills as it appears. Buttons are never animated.
6. `listingModel.splitPanel` gains the raw min/max so the panel can roll them.
7. Checks, web hand check on port 8083 (normal and with reduced motion forced temporarily), Codex review, PR.

## Codex review
(filled in after the review)
