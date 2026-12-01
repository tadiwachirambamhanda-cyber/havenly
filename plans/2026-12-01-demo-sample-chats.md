# Plan: sample chats in the demo

Date: 2026-12-01. Owner approved. Branch `feature/demo-sample-chats`.

## Goal
In demo mode, Messages shows three made-up conversations and each opens with real-looking bubbles, so a visitor can see the chat screens. Demo mode still never reaches the database and every write stays blocked (`docs/guest-mode-brief.md`).

## How the screens read data (checked in code)
- Inbox (`src/screens/InboxScreen.tsx`): `conversations` where `participant_ids` contains the guest and `status != declined`, ordered by `last_message_at`; `conversation_reads` and `conversation_hidden_for` for the guest; `profiles` `.in('id', ...)`. Unread = no read row, or `last_read_at` before `last_message_at`. Pending + someone else started it = "Message requests" section.
- Chat (`src/screens/ChatScreen.tsx`): `conversations` `.eq(id).single()`, the other `profiles` row, `messages` `.eq(conversation_id).order(created_at)` with a `shared_post:posts(...)` embed (resolves to null, fine). On open it calls `markConversationRead`, an upsert on `conversation_reads`.
- Unread dot (`src/lib/useUnreadMessages.ts`): the same conversations and reads queries.
- The demo client already supports every filter used (`contains`, `neq`, `in`, `eq`, `order`, `single`); no new query feature is needed.

## The three chats (all names and words made up, people marked "(sample)")
1. **Amal (sample)**, a Murdoch student (the guest's university, an existing sample profile): sharing a 2 bed near campus, 10 messages over two days. The last one is from Amal and is the only unread message in the demo.
2. **Karim (sample)**, from the housemate board (card `sample-card-2`): 3 messages about the JLT room, all read. Karim gets a sample profile with the card's id, so "Message" on his board card opens this same chat.
3. **Omar (sample)**: a pending message request he started (the app has requests), 2 messages, already read so only chat 1 shows the dot.

Every conversation and message row has `is_sample: true` and a `sample-` id. Bubbles stay plain text (no "(Sample)" in each bubble), the people are marked by name.

## Blocked writes
- Opening a chat tries to mark it read (upsert on `conversation_reads`). It stays refused, but quietly, the same way as the streak counter, so simply opening a chat does not flash the demo banner. Change in `src/guest/demoClient.ts`: writes to `conversation_reads` are refused without telling the banner. The unread dot therefore stays until the demo is left (no write happens).
- Sending: the insert on `messages` is refused with the usual blocked error and the banner; ChatScreen puts the text back in the field (existing behaviour).

## Files
`src/guest/fixtures.ts`, `src/guest/demoClient.ts`, `src/guest/guest.test.ts`, this plan. Nothing else.

## Tests (`src/guest/guest.test.ts`)
- The guest has 3 conversations: 2 accepted, 1 pending request started by someone else; every other participant is a sample profile.
- Messages of each chat come back in time order, the first chat has 6 to 10 over two days, `last_message` matches the newest message.
- Every conversation and message is marked `is_sample`, every person is "(sample)".
- Exactly one conversation is unread, using the same rule as the unread dot.
- Sending a message, marking read and accepting a request stay blocked; marking read is refused quietly, sending tells the banner.

## Checks
`npm run typecheck`, `npm run lint`, `npm test`, `npx expo export --platform web`, hand check on port 8083 (375 wide light and dark, desktop), Codex review.

## Hand check (2026-12-01, web, port 8083)
- 375 wide light and dark, and 1280 desktop: Messages shows "Message requests" (Omar) and "Messages" (Amal with the unread dot, Karim). Each chat opens with its bubbles in order, runs from one sender grouped with one time under them. Opening a chat did not flash the banner.
- Sending in Amal's chat: refused, the banner says "Create an account to do this.", the text stays in the field, no bubble added.
- Accept on Omar's request: refused with the banner; Inbox still lists it as a request afterwards.
- Leaving a chat, leaving the demo from Profile and leaving it from the banner while a chat was open: no "Uncaught (in promise)". The only console error is ChatScreen's own `console.error('Failed to send message: ...')` after the refused send.
- Seen but not changed (outside this branch's files): the avatar initials read "A(" because the initials take "(sample)" as a second word; ChatScreen's send toast says "This conversation may have been closed"; ChatScreen shows the message box after a refused Accept (it ignores the error, the data is unchanged).

## Codex review
Round 1, `VERDICT: FINDINGS(1)`.
1. MINOR, `src/guest/fixtures.ts:215`: "`sample-murdoch-2` is Kofi, not Amal". **Dismissed**: wrong. Murdoch is the third campus community (index 2), so its second student's name is FIRST_NAMES[(2*7 + 1*6) % 18] = FIRST_NAMES[2] = "Amal". The test "gives the guest two chats and one message request from sample people" asserts "Amal (sample)" is a chat partner and passes, and the live Inbox showed "Amal (sample)".
