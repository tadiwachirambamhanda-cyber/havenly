# Saved places: Undo after removing (2026-11-30)

Asked for by the owner, built by the Chief Architect.

## Goal
Removing a place from Saved shows "Removed from saved" with an Undo button. Undo saves it again and puts it back where it was.

## Steps
1. `src/lib/ToastContext.tsx`: `showToast(message, type?, action?)`. With an action the toast lasts about 5 s, only the action button takes taps (`pointerEvents="box-none"`), the button is 44 px tall, role button, label = action label, runs once and hides the toast. Toasts are announced to screen readers. Existing calls are unchanged.
2. `src/components/housing/savedModel.ts`: a pure `reinsertAt(list, item, index)` (clamped, never a duplicate), with unit tests. Used by both the failed-remove rollback and Undo.
3. `src/screens/SavedScreen.tsx`: after a successful remove, the toast with Undo. Undo calls `setResidenceSaved(myId, id, true)` (the same save the listing page and Housing use) and puts the place back at its old index; if that save fails, the normal error toast. A failed remove (for example the demo, which blocks writes) shows only the error toast, no Undo.

## Checks
typecheck, lint, test, web export, hand check on port 8083.

## Notes
- After a reload, a place saved again by Undo is the newest save, so in "Newest" it moves to the top. Undo restores its position for this visit only.
