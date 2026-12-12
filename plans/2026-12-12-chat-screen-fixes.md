# Plan: chat screen send/accept errors and open at the newest message

Date: 2026-12-12. Branch: `fix/chat-screen-demo-issues`. Owner approved the three fixes.

## Bugs (seen in the demo, web, 375 wide)
1. A refused send shows the screen's own toast "Couldn't send. This conversation may have been closed." on top of the demo banner, and logs `console.error('Failed to send message: ...')`.
2. Accepting a message request ignores the result of the update, so a refused Accept still switches to the composer. Decline has the same pattern (it goes back even when refused).
3. On web, opening a chat lands at the oldest message (measured: `scrollTop` 0 of 1020 px). Cause: `FlatList.scrollToEnd` works out the end from list cell sizes that are not measured yet when `onContentSizeChange` fires, and uses smooth scrolling that can be cut short; the scroll also runs on every size change, even when the reader has scrolled up.

## Fix
- New pure helper `src/components/messages/chatErrors.ts`:
  - `isDemoRefusal(error)`: true when the error has the demo's code (`GUEST_BLOCKED_CODE` from `src/guest/demoClient.ts`, read only, not changed).
  - `chatErrorMessage(error, action)` for `send`, `accept`, `decline`: `null` for the demo refusal (the banner already says it); an offline message for network failures; "can't send in this conversation" only when the database refused on permissions (row-level security, code `42501`); a generic "Couldn't send. Try again." otherwise.
- `send()`: on error, remove the pending bubble, put the typed text back (without overwriting anything typed since), show `chatErrorMessage` if not null, and log only real failures.
- `respondToRequest()`: ask the update to return the changed row (`.select('id')`), treat an error or zero rows as failure, and only then change state / go back. On failure, keep the request bar and show the message (nothing extra for the demo). Ignore double taps while one is in flight.
- Scrolling (keep the normal, non-inverted list so mouse wheel, scrollbar and keyboard scrolling on desktop web stay natural):
  - Scroll with the underlying scroll view's `scrollToEnd` (it uses the real content height on web, a native command on phones), not FlatList's estimate.
  - Track whether the reader is at the bottom (`isNearBottom`, pure, tested) from `onScroll`. Stick to the bottom on open, when a new message arrives while at the bottom, when the list height changes (keyboard) while at the bottom, and always after I send.
  - First scroll is instant; later ones animate on phones and jump on web (smooth scroll on web can be cut short by the next layout).
- `InboxScreen.tsx` has no Accept/Decline, so it is not changed.

## Tests
- `chatErrors.test.ts`: demo refusal gives null; offline messages (web "Failed to fetch", native "Network request failed"); RLS refusal; generic fallback; accept/decline wording; null/undefined error.
- `isNearBottom` cases in `messages.test.ts`.

## Checks
`npm run typecheck`, `npm run lint`, `npm test`, `npx expo export --platform web --output-dir /tmp/havenly-chatfix-export`, then a hand check on port 8083 in the demo (375 light + dark, desktop): Amal opens at the newest message; a send shows only the banner, the text stays, no console error; Omar's Accept stays a request with only the banner; back works.

## Codex review
- Round 1 (codex-cli 0.166.0, `codex exec --profile ci --sandbox read-only`, target `origin/main...HEAD`): `VERDICT: PASS`, no findings. It read `ChatScreen.tsx`, `chatErrors.ts`, the guest client and the conversation/message policies.
- Own check while reviewing: `.select('id')` after the Accept/Decline update needs the row to stay readable after the change. The conversations select policy is `auth.uid() = any(participant_ids)` with no status filter (`supabase/schema.sql:635`), so a successful decline still returns its row and is not mistaken for a failure.

## Hand check (web dev server, port 8083, demo)
- 375 wide, light: Amal's chat opens at "Still good for Thursday?" (scroll 374.5 of 374 px; before the fix it was 0). Sending "Yes, see you Thursday" shows only the banner "Create an account to do this.", the text stays in the field, no console errors.
- 375 wide, dark: Omar's request, Accept: stays a request ("Omar (sample) wants to message you." with Decline/Accept), only the banner, no console errors. Decline: same, stays on the request. Back returns to the inbox.
- Desktop (1024 wide): Amal's chat opens at the newest message (scroll 250.5 of 250 px), no console errors.
