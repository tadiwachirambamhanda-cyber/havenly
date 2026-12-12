# Plan: privacy and moderation fixes (backend review B1, B2, B3, B4, B7, B11)

Written 2026-12-12 by the Chief Architect's backend lane. Source: the read-only backend review of 2026-12-12 (findings B1, B2, B3, B4, B7, B11). The owner approved fixing exactly these six.

Nothing here has been applied to the live database. The migration is written and tested only on paper (no Docker, no local database). The owner approves applying it.

## What each fix does

| Finding | Fix | Where |
|---|---|---|
| B1 group members read the organiser's phone, message, budget and the deal money | `housing_enquiries` SELECT is granted per column: everyone the policy lets in (owner, group, team) reads only `id, user_id, residence_id, room_type_id, kind, move_in_month, duration_months, status, status_updated_at, created_at, group_id`. The owner (own enquiries only) and the team (all) read the full row through `public.enquiry_full(p_id default null)` (SECURITY DEFINER, `search_path = ''`). | migration; MyEnquiries (shared columns), HousingEnquiry + group phone prefill (`lastEnquiryPhone` via `enquiry_full`), ManageHousing and AdminEnquiry (via `enquiry_full`) |
| B2 profiles public to signed-out callers; is_admin readable; usernames from emails | SELECT policy is `to authenticated`; SELECT granted on every column except `is_admin`; `public.am_i_admin()` answers for the caller only. `handle_new_user` builds `student_<first 8 hex of the id>` (longer if taken) and display name from sign-up metadata `display_name` (the app sends none today) else `Student`. Backfill replaces usernames and display names that still exactly equal the old email-derived values. The 8 admin policies on events, brands and offers that read `profiles.is_admin` as the student now use `private.is_admin()`. | migration; AuthContext (`isAdmin` from `am_i_admin`), every `profiles` read names its columns (`PROFILE_COLUMNS`), the 5 team screens use `isAdmin` |
| B3 reports on users and messages reach nobody | `review_queue()` also returns pending `user` and `message` reports (message: text, sender, `conversation_id`; person: name, `username`, bio). `decide_report()` accepts `message` with hide/keep and `user` with reviewed/keep. Hiding a message sets the new `messages.hidden_at` (never deletes); the recipient no longer sees it, the sender still does (same as a hidden post); the chat preview (text and time) moves to the newest visible message. Students can insert only `conversation_id, sender_id, body, shared_post_id`, so nobody sends a pre-hidden message. A person report is "Mark reviewed" (the team acts in the dashboard, e.g. blocks) or "Dismiss". | migration; ReviewQueueScreen + `src/lib/reviewQueue.ts` |
| B4 a declined chat request can be reopened by its sender | BEFORE UPDATE trigger `private.conversation_status_rules`: for app users, only the recipient changes the status, only while it is `pending`, and never back to `pending`. The update policy's WITH CHECK is now just "you are in the chat" (the trigger carries the status rules). This also fixes a side bug: the old check refused the initiator's own `last_message` preview update once a request was accepted. Database functions (leave_group, delete_own_account) run as the owner and are not limited. | migration |
| B7 account deletion leaves community photos | `community-photos` added to `STORAGE_BUCKETS`; paths there are `<userId>/<file>` (`photoPath`), which is what deletion lists. | `src/lib/account.ts` |
| B11 brand contact emails public | `brands` SELECT granted on every column except `contact_email`; `public.admin_brands()` returns full rows to the team; the team's write rights are unchanged. Client selects of `brands(*)` name their columns; ManagePerks reads brands through `admin_brands`. | migration; `communityApi.ts` |

`supabase/schema.sql`: the new migration is appended as a section (as every earlier one was), and a note at the top now says the migrations are the source of truth.

## Risk of the migration

- **Column grants break any `select *`.** After it, `select('*')` on `profiles`, `housing_enquiries` or `brands` (and embeds like `profiles(*)`, `brands(*)`) is refused for students. The new app never does that; an old app does (see compatibility below).
- **Later columns.** A column added to these three tables is not readable by students until a migration grants it. Noted in the migration header.
- **Backfill** changes usernames and display names of existing accounts that never edited them. It touches only exact matches of the old formula, row by row, and keeps usernames unique. Run the count below first.
- **Messages insert grant** is now column-level. The only client insert (ChatScreen) sends `conversation_id, sender_id, body`.
- **Conversations policy relaxed** to "you are in the chat"; the trigger is what stops status abuse. Column grants still limit what can be written (status, last_message, last_message_at, name, icon_url).
- No table or data is dropped. Undo: re-grant table SELECT on the three tables to `authenticated` (and `anon` for profiles/brands), restore the old profiles policy, drop the trigger, and restore the old `handle_new_user`. Changed usernames are not restored (the old ones were the email handle on purpose of this fix).

## Read-only count to run first (changes nothing)

```sql
with e as (
  select p.id, p.username, p.display_name,
         lower(regexp_replace(split_part(u.email, '@', 1), '[^a-zA-Z0-9_]', '', 'g')) as base
  from public.profiles p join auth.users u on u.id = p.id
  where u.email is not null
)
select
  count(*) filter (where username = base || '_' || substr(id::text, 1, 6)) as usernames_to_change,
  count(*) filter (where base <> '' and display_name = initcap(base))      as display_names_to_change,
  count(*)                                                                as profiles_checked
from e;
```

How many rows the backfill touches is unknown until this runs.

## Apply order and compatibility

The app change in this pull request works against **both** the database before and after the migration:
- It names columns instead of `*` (works on both).
- It calls the new functions (`am_i_admin`, `enquiry_full`, `admin_brands`) and, only when the database answers "no such function" (PGRST202 / 42883), falls back to the old direct read (`src/lib/rpcFallback.ts`).

So, to avoid breaking anyone:
1. Merge this pull request and let Vercel deploy the web app. Any native/dev build in use is rebuilt from this commit.
2. Run the read-only count above and decide.
3. Apply `supabase/migrations/20261212100000_privacy_and_moderation.sql` in one transaction (owner approval).
4. Optionally run `scripts/db-tests/privacy_moderation.sql` (rolls back; best on a branch or copy).
5. Later, in a small follow-up, remove the fallbacks in `rpcFallback.ts` callers.

What breaks if the migration goes first, for an app built before this PR: sign-in hangs on loading (`profiles select *` is refused, AuthContext gets no profile), Chat/Inbox/Blocked/Notifications lose people's names, My enquiries fails to load, Perks fail (`brands(*)`), and the team screens fail. So the web app must be on this commit before step 3. There is no app-store build yet (version 0.1.0, no OTA updates), so the window is only the web deploy.

## Checks

- `npm run typecheck`, `npm run lint`, `npm test` (36 files, 356 tests), `npx expo export --platform web` all pass.
- New unit tests: `src/lib/rpcFallback.test.ts`, `src/lib/reviewQueue.test.ts`, `src/lib/account.test.ts`; guest test for the new RPCs in demo mode.
- Hand check on port 8083 in demo mode (no sign-in): Profile, My enquiries (1 enquiry, progress shown), a listing ("You have enquired: Residence in touch"); no console errors. Review queue is team-only, not reachable in the demo.
- `scripts/db-tests/privacy_moderation.sql`: written, not run (no local database; running it against live needs approval).

## Codex review

### Round 1: FINDINGS(1)
1. MINOR, migration trigger: the recipient could still change an accepted chat to declined (or a declined one back to accepted) by a direct update; the app only answers pending requests. **Fixed**: status changes only from `pending`; db-test asserts accepted -> declined is refused.

### Round 2: FINDINGS(2)
1. MAJOR, review_queue: no app screen reports a single message, and `report_item` does not take `user`/`message`. **Dismissed (with follow-up)**: user and message reports are written by a direct insert that the existing policy "Students report people and messages" allows (Chat and the housemate board report people this way today), not through `report_item`; the queue now shows both. A "Report message" button in Chat is a separate feature, suggested to the owner as a follow-up rather than added here (build only what the brief asks).
2. MINOR, decide_report: hiding the newest message moved the preview text but not its time. **Fixed**: text and time both follow the newest visible message; both are cleared when none is left.

### Round 3: FINDINGS(1)
1. (Codex listed a first item and concluded "No finding" itself: `am_i_admin` uses `search_path = ''` and qualified names.)
2. MINOR, decide_report: a null decision fell through to "dismiss" (user) or "unhide" (content). **Fixed**: null type, id or decision is refused; db-test asserts it.

Stopped after 3 rounds (the skill's limit). Final state: every finding fixed except round 2 #1, dismissed with a follow-up suggestion.
