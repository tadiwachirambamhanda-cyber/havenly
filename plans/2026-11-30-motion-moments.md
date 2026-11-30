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

## What changed during the build
- Web: Reanimated maps `Easing.out(Easing.cubic)` to linear on web, so the stagger uses the same curve written
  as `Easing.bezier(0.33, 1, 0.68, 1)` (never passes 1, no overshoot).
- Web: an entering animation with a custom start (`withInitialValues`, the 8px rise) is pinned with
  `position: absolute` by Reanimated's web cleanup about a second after it ends; the Notifications rows vanished
  inside their clipped card. The web now gets the same stagger as a plain fade (built-in `FadeIn`); iOS and
  Android keep the 8px rise.
- The number roll's clock starts on its first drawn frame, not when the effect runs (right after a screen push
  the first frame can be ~300ms later and the roll was over before it was seen).

## Hand check (web, port 8083, demo)
- Saved: cards stagger 0/50/100/150ms, 220ms each, ease-out bezier; "AED 200 cheaper" rolls 0 to 200 in ~300ms.
  Coming back from a listing (which reloads the list, like pull-to-refresh) and changing the sort start no
  animation.
- My enquiries (1 card in the demo) and Notifications (2 rows, 0 and 50ms) fade in once; rows stay in place.
- Listing (Sample Home, JLT): 2 to 3 people rolls "About AED 4,725 to 4,850" down to "3,150 to 3,233" in ~350ms,
  only downward, ends exactly on the target; the screen-reader copy holds the final value from the first frame;
  the panel keeps `aria-live="polite"`.
- Enquiry sent (reached through a temporary, uncommitted shortcut, since reverted): badge 0-240ms, title, summary,
  steps at 360/460/560ms, all done by ~800ms; buttons fully visible from the first frame.
- Reduce Motion forced on (temporary, reverted): no animation starts on Saved, the split jumps, the Sent page is
  fully there from the first frame, the Saved amount shows its final value.
- Not checked on a device: iOS and Android (rise, roll and the label-only screen-reader path).

## Codex review
Round 1 (codex-cli 0.166.0): VERDICT FINDINGS(1).
1. MINOR, `HousingEnquirySentScreen.tsx` steps: steps are in the accessibility tree while still at opacity 0, so
   a screen reader can reach a step before it is visible. **Dismissed**: the steps are real, final content and
   are only faded for under 800ms; hiding them from screen readers until they appear would delay content behind
   the animation, which the brief rules out. Screen-reader users lose nothing by reaching them early.
