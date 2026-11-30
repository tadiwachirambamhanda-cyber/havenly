# Notifications and messages in the v2 look (2026-11-30)

Owner asked the Chief Architect. No new design board: reuse the approved looks (Profile and Community list rows in `src/components/community/ListRow.tsx`, Saved and My enquiries cards, `design/handoff/README.md` tokens and Buttons).

## Scope

Change only `src/screens/NotificationsScreen.tsx`, `src/screens/InboxScreen.tsx`, `src/screens/ChatScreen.tsx`, new files under `src/components/messages/` and their tests, and this plan. Shared components are imported, not edited.

## Steps

1. **Models with tests** (`src/components/messages/`):
   - `notificationModel.ts`: the message for each notification as parts with the key words bold (residence name; price drop "AED 300 cheaper" and "now AED 2,600"), its icon tone (enquiry = coralSoft/coral, price drop = mintBg/mintText with a down arrow, new place = coralSoft, community = mintBg), and splitting rows into "NEW" (unread when the screen loaded) and "EARLIER" (empty groups left out). The plain text of the parts is the row's accessibility label.
   - `chatModel.ts`: which messages start and end a run from the same sender (within 5 minutes), so the time shows once under each run and a group's sender name once above it.
2. **Notifications**: title "Notifications"; "NEW" / "EARLIER" small uppercase labels; one white card per group (radius 22, 1 px line, 1 px dividers inside); rows 64 px+ with a 40 px round icon, one or two lines with bold key words, time ago in inkSoft, a berry dot for unread. Navigation, mark-as-read (the snapshot rule), pull to refresh, the error and empty words stay. Loading shows skeleton rows in the same card.
3. **Messages list**: title "Messages"; search kept; rows in one white card per section with dividers; 48 px avatar (photo, initials or group icon); name Hanken 700 15; last message one line inkSoft (bold ink when unread); time on the right; berry dot when unread. Swipe to delete, realtime, requests section, empty and loading states stay.
4. **Chat**: header with back, avatar and name (and more options); bubbles radius 18 with a 6 px corner on the sender's side at the bottom, mine coralFill/white, theirs white with line border/ink, 15 px text; time once under each run in inkSoft 12 px; composer: white bar with a 1 px top line, a field with a fieldLine border radius 14, a round 44 px coralFill send button, dimmed and disabled when the field is empty. All logic (send, pending bubble, realtime, accept/decline, block/report, leave group, members sheet, read receipts, keyboard) unchanged.
5. Dark mode from tokens only, 44 px tap targets, labels and roles, centred at most 720 px on wide windows, no sideways scroll.

## Checks

`npm run typecheck`, `npm run lint`, `npm test`, `npx expo export --platform web --output-dir /tmp/havenly-notif-export`; hand check on web (port 8083) in the demo at phone width light and dark, and desktop width. The demo has two read sample alerts (EARLIER only) and no conversations, so Messages shows its empty state there; nothing is written.

## Risks

- Demo: the sample alerts are already read, so opening the bell writes nothing (no blocked-write flash). Kept.
- Never send real messages to the live database while checking.

## Results

- `npm run typecheck`, `npm run lint`: clean. `npm test`: 26 files, 281 tests pass (10 new in `src/components/messages/messages.test.ts`). Web export to `/tmp/havenly-notif-export`: done.
- Hand check (web, port 8083, demo): Notifications at phone width in light and dark and at desktop width: "EARLIER" label, one white card with a divider, mint down-arrow for the price drop, berry house for the new place, bold key words, time in inkSoft; tapping the price drop opened the listing; no blocked-write message. First pass cut the new price off at two lines, so rows now allow three. Messages showed its empty state ("No conversations yet.") in light, dark and desktop; no sideways scroll. The demo has no conversations, so the Messages rows and Chat were not seen with data (adding sample chats would mean changing `src/guest/`, which this task does not own); they are covered by typecheck and the run model tests only.
- The dev server log shows react-native-svg errors from `src/components/Brand.tsx` on Housing; they come from main, not this change.

## Codex review

Round 1 (`codex exec --profile ci --sandbox read-only`, target `origin/main...HEAD`): VERDICT: PASS. No findings.
