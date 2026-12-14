# Plan: limits, old features off, and report abuse (backend review B5, B6, B8, B9, B10, B17 group race)

Written 2026-12-14 by the Chief Architect's backend lane. Source: the read-only backend review of 2026-12-12. The owner approved three items: limits (B8, B9 and the group race in B17), turning the old surface off (B5, B6), and report abuse (B10).

Nothing here has been applied to the live database. The migration and its rolled-back test are written, not run (no Docker, no local database). The owner approves applying it.

Files: `supabase/migrations/20261214100000_limits_and_old_surface.sql`, `scripts/db-tests/limits_and_old_surface.sql`, `supabase/schema.sql` (section appended), app changes listed below.

## What each fix does

| Finding | Fix |
|---|---|
| B8 rate limits | `private.rate_limits()` holds every number in one place: enquiries 10 an hour, messages 30 a minute and 500 a day, reports 20 a day, posts 20 a day, comments 60 an hour, wrong group codes 10 an hour. A BEFORE INSERT trigger (`rate_limit`, function `private.rate_limit_writes`) on `housing_enquiries`, `messages`, `reports`, `posts`, `comments` calls `private.enforce_rate_limit(kind, auth.uid())` (SECURITY DEFINER, `search_path = ''`), which takes a per-person, per-kind advisory lock, counts that person's rows in the window and raises `P0001` with `RATE_LIMIT: <plain words>`. The trigger only acts when `current_user = 'authenticated'` (a student writing through the API); the team's and the database's own SECURITY DEFINER functions and the service role are not limited. It is deliberately not SECURITY DEFINER itself, because inside one `current_user` is always the owner. For student rows it also sets `created_at = now()`, so a row cannot be backdated out of the window. `report_item` runs as the owner, so it calls the report limit itself. Five `(owner, created_at)` indexes keep the counts fast. |
| B8 one report per target | Posts, comments and events already had `reports_one_per_student`. People and messages (direct insert) get `reports_one_per_student_direct` (partial unique index). If live data already repeats a reporter+target, the index covers only reports made from the time the migration runs (a dedupe-safe partial index) and a notice says so. The app treats "already reported" (23505) as done. |
| B8 sizes and formats | NOT VALID CHECKs, then VALIDATE only when no existing row fails (otherwise a notice and it stays NOT VALID, still checking new and edited rows): `messages.body <= 2000`, `housing_enquiries.message <= 1000`, `housing_enquiries.contact_phone` null or `^\+?[0-9[:space:]()-]{8,20}$` (the app's `/^\+?[\d\s()-]{8,20}$/` on the trimmed number), `reports.reason <= 300`, `profiles.display_name <= 50`, `bio <= 300`, `username <= 40`. |
| B8 listed places only | The enquiry insert policy (last defined in 20261123100000_group_enquiry.sql) also requires `residences.is_active`. |
| B9 code guessing | `private.group_code_attempts` (RLS on, no grants) records each wrong code. `enquiry_group_preview` (now plpgsql, volatile, same arguments and result) and `join_enquiry_group` refuse with `RATE_LIMIT` after 10 wrong codes in an hour; right codes never count; a blocked organiser counts as wrong (no oracle). A wrong code in `join_enquiry_group` now returns NULL instead of raising, because raising would undo the recorded attempt; the app turns NULL into "That code does not match a group." |
| B9 8-person cap | `join_enquiry_group` locks the group row (`for update`) before counting members. |
| B17 two open groups | Partial unique index `enquiry_groups_one_open_per_home (organiser_id, residence_id) where status = 'open'`, created only if live data has no doubles (else a notice; see pre-check). `create_enquiry_group` also takes an advisory lock per organiser and home, so a double tap returns the same group either way. |
| B6 old RPCs | EXECUTE revoked from public, anon and authenticated on `send_ping`, `toggle_interest`, `unfollow_both_directions`, `bump_streak`. The functions stay. |
| B6 old tables | Every INSERT/UPDATE/DELETE policy on `check_ins`, `interests` and `follows` is dropped, those privileges are revoked from anon and authenticated, and anon loses SELECT. `check_ins` and `interests` leave `supabase_realtime` (guarded). No table or row is dropped. |
| B5 storage | Upload policies on `post-images` and `post-videos` dropped (v2 uses private `community-photos`; delete kept for account deletion). `avatars`, `covers`, `group-icons`: 5 MB, `image/jpeg, image/png, image/webp, image/heic`. The broad public SELECT policies on avatars, covers, post-images, post-videos, group-icons and residence-photos are dropped (public links keep working without them). Replaced by "your own folder" SELECT on avatars, covers, post-images and post-videos (account deletion lists and removes your own folder, `src/lib/account.ts`, and storage `remove` needs SELECT) and "your group's icons" for group members. |
| B10 report abuse | `report_item` (last defined in 20261125220000_report_item_lock.sql) keeps its checks and per-item advisory lock, adds the report limit, never auto-hides events, and counts a report only if the reporter's account was a day old when they reported AND `has_completed_onboarding`. |

### Why follows writes are off too

The only thing that still used `follows` is the group-chat insert policy (`can_add_to_group` needs a mutual follow). The v2 app has no way to start a group chat: `createGroupConversation` in `src/lib/conversations.ts` has no caller and the `NewGroup` route is gone (`src/navigation/routes.test.ts`). So follows needs no new rows. Existing group chats keep working (renaming, icons, leaving). `createGroupConversation` is dead code; removing it is a small follow-up.

## App changes (this pull request)

- `src/lib/rateLimit.ts` (+ test): `rateLimitMessage(error)` turns `RATE_LIMIT: ...` into the sentence to show; `RateLimitError`.
- Shown for: sending a message (`chatErrors.ts`), posts, comments and reports through `report_item` (`friendlyError` in `community.ts`), enquiries (`HousingEnquiryScreen`), group start/preview/join and group enquiries (`groupErrorMessage`), reporting a person (`safety.ts` → Chat and the housemate board).
- `joinGroup` treats a NULL answer as "That code does not match a group."
- `submitReport`: a second report on the same person is treated as done (23505); the unfollow call on block is gone (`unfollow_both_directions`).
- Removed dead modules `src/lib/checkIns.ts` and `src/lib/interests.ts` (no callers). The demo's own blocks for `bump_streak`/`follows` stay untouched (demo behaviour unchanged).
- Uploads name their real type: the avatar (`EditProfileScreen`) and the group icon (`conversations.ts`) used the file extension of the URI, which on the web is a `data:` link with no extension, so the content type was nonsense; with the new allowed types it would be refused. They now use `photoType(mimeType, uri)` and the 5 MB check from `community.ts`, like community photos. HEIC is accepted; iPhone picks with `allowsEditing` come back as JPEG anyway.
- Input limits match the database: chat message 2000, display name 50, username 40 (bio was already 300, enquiry message 600).

## Risks

- **Limits hit real people.** The numbers are generous for a student app; a busy group chat could hit 30 messages a minute only with a script. Change `private.rate_limits()` to tune.
- **join_enquiry_group returns NULL for a wrong code** instead of an error. An app built before this PR would treat NULL as success and open an empty group screen. Hence app first.
- **NOT VALID checks on rows that fail.** If the pre-check finds rows over a limit, those rows stay, but any later edit of such a row must fit (e.g. a profile with a 400-character bio cannot be saved until the bio is shortened; the bio box already caps at 300).
- **Storage SELECT removed.** Anything that lists or downloads through the API from those buckets, other than your own folder, stops working. The app does neither (`grep .list(` finds only account deletion; images load by public URL). `residence-photos` is uploaded by the team without upsert, so needs no SELECT.
- **Indexes are built in the migration's transaction** (not concurrently). The tables are small; writes to them wait a moment.
- **Advisory locks** are per person and kind, held to the end of each request's transaction; one person's parallel writes run one after another.
- Not tested here: two joins at the same moment (needs two sessions). The lock is the standard pattern; the db-test covers the single-session cap.

## Read-only pre-check (run first, changes nothing)

```sql
select
  (select count(*) from public.messages where char_length(body) > 2000)                          as messages_over_2000,
  (select count(*) from public.housing_enquiries where char_length(message) > 1000)               as enquiry_messages_over_1000,
  (select count(*) from public.housing_enquiries
     where contact_phone is not null and contact_phone !~ '^\+?[0-9[:space:]()-]{8,20}$')          as enquiry_phones_bad_format,
  (select count(*) from public.reports where char_length(reason) > 300)                           as report_reasons_over_300,
  (select count(*) from public.profiles where char_length(display_name) > 50)                     as display_names_over_50,
  (select count(*) from public.profiles where char_length(bio) > 300)                             as bios_over_300,
  (select count(*) from public.profiles where char_length(username) > 40)                         as usernames_over_40,
  (select count(*) from (select 1 from public.reports where target_type in ('user', 'message')
     group by reporter_id, target_type, target_id having count(*) > 1) d)                        as duplicate_direct_reports,
  (select count(*) from (select 1 from public.enquiry_groups where status = 'open'
     group by organiser_id, residence_id having count(*) > 1) d)                                 as duplicate_open_groups,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
     and p.proname in ('send_ping', 'toggle_interest', 'unfollow_both_directions', 'bump_streak')) as old_functions_found;
```

Expect every count 0 except `old_functions_found = 4`. A non-zero count is not a blocker (the migration handles it and prints a `LIMITS:` notice), but decide first: for duplicate open groups, close the extra ones so the unique index is created.

## Apply order

1. Merge this pull request and let Vercel deploy the web app (it works against the database before and after the migration: the RATE_LIMIT handling is inert until the database sends one, and a NULL from join is only sent after the migration).
2. Run the read-only pre-check above and decide on any non-zero count.
3. Dry run: apply `supabase/migrations/20261214100000_limits_and_old_surface.sql` inside `begin; ... rollback;`, then `scripts/db-tests/limits_and_old_surface.sql` (also rolls back; best on a branch or copy). Expect `NOTICE LIMITS_OLD_SURFACE passed=38`.
4. Apply the migration in one transaction (owner approval). Watch for `LIMITS:` notices.

## Checks

- `npm run typecheck`, `npm run lint`, `npm test` (37 files, 360 tests), `npx expo export --platform web` pass.
- Demo hand check on port 8083 (no sign-in): see the PR.
- `scripts/db-tests/limits_and_old_surface.sql`: written, not run.

## Codex review

Brief: correctness of the migration (trigger bypass, SECURITY DEFINER safety, races, existing-data violations), the app and the db-test. Diff `origin/main...HEAD`.

### Round 1: FINDINGS(2)
1. MAJOR, report_item: `has_completed_onboarding` is in the students' profile UPDATE grant (20261106100000), so a day-old account can set it itself through the API and its reports then count. **Dismissed (with follow-up)**: true, but onboarding is set by the app itself (`OnboardingScreen`, `firstOpen.ts`), so any server-side version would be the same API call a script can make; the flag only adds a step, as the owner intended ("completed onboarding" was the owner's chosen signal). The real cost for an attacker stays the day-old account. Stronger signals (confirmed email, B22: turn on email confirmation and CAPTCHA in Auth settings) are a separate owner decision, suggested as a follow-up.
2. MINOR, reports: direct reports on people and messages can carry any reason text up to 300 characters. **Dismissed**: the app sends its own fixed labels (`ReportModal`: "Spam", "Harassment or bullying", ...) that differ from report_item's codes, and older rows may hold other values, so an allowlist CHECK needs an app and data change; the text is shown only to the team, and the 300-character cap (what was asked) removes the abuse risk. Follow-up if wanted: one shared list of reason codes for both paths.

Stopped after round 1: nothing was fixed, only dismissed findings remain (the skill's stop rule). Final verdict FINDINGS(2), both dismissed with reasons for the Chief Architect to confirm.
