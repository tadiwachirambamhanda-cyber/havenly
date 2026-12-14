-- Limits, old features off, and report abuse, from the 2026-12-12 backend review (B5, B6, B8, B9, B10, B17's group race).
-- Plan, the read-only pre-check, apply order and risks: plans/2026-12-14-limits-and-old-surface.md.
-- REVIEW BEFORE APPLYING. Ship the app change first (it works against the database before and after this file).
-- Apply the whole file in one transaction. Every statement can run again safely.
--
--   B8  Per-account rate limits (BEFORE INSERT triggers) on enquiries, messages, reports, posts and comments, plus
--       length and format CHECKs, and enquiries only for listed (active) places.
--   B9  Group invite codes: 10 wrong codes an hour per student, then refused; joining locks the group row, so the
--       8-person cap holds under concurrent joins.
--   B17 One open group per organiser and home (partial unique index, plus a lock in create_enquiry_group).
--   B5  Storage: the archived post-images and post-videos stores take no new uploads; avatars, covers and group
--       icons take images up to 5 MB only; nobody can list other people's files.
--   B6  Archived features off: send_ping, toggle_interest, unfollow_both_directions and bump_streak are not
--       callable by students; check_ins, interests and follows take no writes and leave the realtime feed.
--   B10 report_item never auto-hides events (team-made), and counts only reporters whose account is a day old
--       and who finished onboarding.
--
-- Errors the app recognises: a rate limit raises SQLSTATE P0001 with a message that starts with "RATE_LIMIT: ",
-- followed by words a student can read (src/lib/rateLimit.ts shows them).
-- Nothing here drops a table or deletes data.

-- ==================== The limits, in one place ====================
-- Change a number here (and re-run this function's definition) to change a limit.
create or replace function private.rate_limits()
returns table (kind text, max_rows int, per interval, message text)
language sql
immutable
set search_path = ''
as $$
  select v.kind, v.max_rows, v.per, v.message
  from (values
    ('enquiry',    10,  interval '1 hour',   'You''ve sent a lot of enquiries in the last hour. Try again in a little while.'),
    ('message',    30,  interval '1 minute', 'You''ve sent a lot of messages in a short time. Try again in a few minutes.'),
    ('message',    500, interval '1 day',    'You''ve sent a lot of messages today. Try again tomorrow.'),
    ('report',     20,  interval '1 day',    'You''ve sent a lot of reports today. Try again tomorrow.'),
    ('post',       20,  interval '1 day',    'You''ve posted a lot today. Try again tomorrow.'),
    ('comment',    60,  interval '1 hour',   'You''ve commented a lot in the last hour. Try again in a little while.'),
    ('group_code', 10,  interval '1 hour',   'Too many wrong codes. Check the code with your friend and try again in an hour.')
  ) as v(kind, max_rows, per, message)
  order by v.kind, v.per;
$$;
revoke all on function private.rate_limits() from public, anon, authenticated;

-- Wrong group codes, per student. Private: no API role can read or write it; only the functions below do.
create table if not exists private.group_code_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index if not exists group_code_attempts_user_idx on private.group_code_attempts (user_id, attempted_at);
alter table private.group_code_attempts enable row level security;
revoke all on private.group_code_attempts from public, anon, authenticated;

-- Counting the limits fast: each count is "this person's rows in the last minute / hour / day".
create index if not exists housing_enquiries_user_created_idx on public.housing_enquiries (user_id, created_at);
create index if not exists messages_sender_created_idx on public.messages (sender_id, created_at);
create index if not exists reports_reporter_created_idx on public.reports (reporter_id, created_at);
create index if not exists posts_author_created_idx on public.posts (author_id, created_at);
create index if not exists comments_author_created_idx on public.comments (author_id, created_at);

-- Raises RATE_LIMIT when p_uid already has max_rows rows of this kind inside the window. SECURITY DEFINER so it can
-- count rows the student cannot read (reports, wrong codes). Takes a per-person, per-kind lock first, so two
-- requests at the same moment are counted one after the other (the second one's count sees the first's row once
-- the first commits) and cannot both slip under the limit.
create or replace function private.enforce_rate_limit(p_kind text, p_uid uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  l record;
  n int;
  matched boolean := false;
begin
  if p_uid is null then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext('rate_limit:' || p_kind || ':' || p_uid::text));
  for l in select * from private.rate_limits() r where r.kind = p_kind loop
    matched := true;
    if p_kind = 'enquiry' then
      select count(*) into n from public.housing_enquiries x where x.user_id = p_uid and x.created_at > now() - l.per;
    elsif p_kind = 'message' then
      select count(*) into n from public.messages x where x.sender_id = p_uid and x.created_at > now() - l.per;
    elsif p_kind = 'report' then
      select count(*) into n from public.reports x where x.reporter_id = p_uid and x.created_at > now() - l.per;
    elsif p_kind = 'post' then
      select count(*) into n from public.posts x where x.author_id = p_uid and x.created_at > now() - l.per;
    elsif p_kind = 'comment' then
      select count(*) into n from public.comments x where x.author_id = p_uid and x.created_at > now() - l.per;
    elsif p_kind = 'group_code' then
      select count(*) into n from private.group_code_attempts x where x.user_id = p_uid and x.attempted_at > now() - l.per;
    end if;
    if n >= l.max_rows then
      raise exception 'RATE_LIMIT: %', l.message using errcode = 'P0001';
    end if;
  end loop;
  if not matched then
    raise exception 'Unknown limit %.', p_kind using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function private.enforce_rate_limit(text, uuid) from public, anon;
-- The trigger below runs with the student's own rights (so it can tell a student from the database's own functions)
-- and calls this; private is not reachable over the API, so this grant opens no endpoint.
grant execute on function private.enforce_rate_limit(text, uuid) to authenticated;

-- BEFORE INSERT on the five tables; the kind comes from the trigger's argument. Only rows written by a student
-- (current_user = 'authenticated', i.e. straight through the API) are limited. The team's and the database's own
-- functions (SECURITY DEFINER, so current_user is their owner) and the service role are not. Not SECURITY DEFINER
-- on purpose: inside one, current_user would always be the owner.
-- created_at is set to now() for student rows, so nobody can backdate a row to slip outside the window.
create or replace function private.rate_limit_writes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  new.created_at := now();
  perform private.enforce_rate_limit(tg_argv[0], auth.uid());
  return new;
end;
$$;
revoke all on function private.rate_limit_writes() from public, anon, authenticated;

drop trigger if exists rate_limit on public.housing_enquiries;
create trigger rate_limit before insert on public.housing_enquiries
  for each row execute function private.rate_limit_writes('enquiry');
drop trigger if exists rate_limit on public.messages;
create trigger rate_limit before insert on public.messages
  for each row execute function private.rate_limit_writes('message');
drop trigger if exists rate_limit on public.reports;
create trigger rate_limit before insert on public.reports
  for each row execute function private.rate_limit_writes('report');
drop trigger if exists rate_limit on public.posts;
create trigger rate_limit before insert on public.posts
  for each row execute function private.rate_limit_writes('post');
drop trigger if exists rate_limit on public.comments;
create trigger rate_limit before insert on public.comments
  for each row execute function private.rate_limit_writes('comment');

-- ==================== B8: one report per person per target ====================
-- Posts, comments and events already have reports_one_per_student (report_item inserts with ON CONFLICT DO NOTHING
-- against it). People and messages are reported by a direct insert: add the same rule for them. If existing rows
-- already repeat a reporter+target, the rule covers only reports made from now on (a duplicate of an older report
-- is then possible once), and the notice says so. The pre-check in the plan counts these first.
do $dup$
declare
  dupes int;
begin
  if exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'reports_one_per_student_direct') then
    return;
  end if;
  select count(*) into dupes from (
    select 1 from public.reports
    where target_type in ('user', 'message') and reporter_id is not null
    group by reporter_id, target_type, target_id having count(*) > 1
  ) d;
  if dupes = 0 then
    create unique index reports_one_per_student_direct on public.reports (reporter_id, target_type, target_id)
      where target_type in ('user', 'message');
  else
    raise notice 'LIMITS: % reporter+target pairs are already reported more than once; the one-report rule covers reports from now on.', dupes;
    execute format(
      'create unique index reports_one_per_student_direct on public.reports (reporter_id, target_type, target_id) '
      'where target_type in (''user'', ''message'') and created_at >= %L::timestamptz', now());
  end if;
end
$dup$;

-- ==================== B8: lengths and formats ====================
-- Added NOT VALID (new and changed rows are checked at once), then validated only when every existing row passes.
-- A row that fails stays as it is; the notice names the rule, and the pre-check in the plan counts them first.
alter table public.messages drop constraint if exists messages_body_max;
alter table public.messages add constraint messages_body_max check (char_length(body) <= 2000) not valid;

alter table public.housing_enquiries drop constraint if exists housing_enquiries_message_max;
alter table public.housing_enquiries add constraint housing_enquiries_message_max
  check (message is null or char_length(message) <= 1000) not valid;
-- Same rule as the app (src/screens/HousingEnquiryScreen.tsx and src/lib/groupEnquiry.ts: /^\+?[\d\s()-]{8,20}$/
-- on the trimmed number). Null stays allowed: account deletion clears the phone on signed deals.
alter table public.housing_enquiries drop constraint if exists housing_enquiries_phone_format;
alter table public.housing_enquiries add constraint housing_enquiries_phone_format
  check (contact_phone is null or contact_phone ~ '^\+?[0-9[:space:]()-]{8,20}$') not valid;

alter table public.reports drop constraint if exists reports_reason_max;
alter table public.reports add constraint reports_reason_max check (char_length(reason) <= 300) not valid;

alter table public.profiles drop constraint if exists profiles_display_name_max;
alter table public.profiles add constraint profiles_display_name_max check (char_length(display_name) <= 50) not valid;
alter table public.profiles drop constraint if exists profiles_bio_max;
alter table public.profiles add constraint profiles_bio_max check (bio is null or char_length(bio) <= 300) not valid;
alter table public.profiles drop constraint if exists profiles_username_max;
alter table public.profiles add constraint profiles_username_max check (char_length(username) <= 40) not valid;

do $validate$
declare
  c record;
  bad boolean;
begin
  for c in select * from (values
    ('messages', 'messages_body_max', 'char_length(body) > 2000'),
    ('housing_enquiries', 'housing_enquiries_message_max', 'char_length(message) > 1000'),
    ('housing_enquiries', 'housing_enquiries_phone_format', 'contact_phone !~ ''^\+?[0-9[:space:]()-]{8,20}$'''),
    ('reports', 'reports_reason_max', 'char_length(reason) > 300'),
    ('profiles', 'profiles_display_name_max', 'char_length(display_name) > 50'),
    ('profiles', 'profiles_bio_max', 'char_length(bio) > 300'),
    ('profiles', 'profiles_username_max', 'char_length(username) > 40')
  ) as v(tbl, con, failing) loop
    execute format('select exists (select 1 from public.%I where %s)', c.tbl, c.failing) into bad;
    if bad then
      raise notice 'LIMITS: % has rows that break %; it stays NOT VALID (new and edited rows are still checked).', c.tbl, c.con;
    else
      execute format('alter table public.%I validate constraint %I', c.tbl, c.con);
    end if;
  end loop;
end
$validate$;

-- ==================== B8: enquiries only for listed places ====================
-- Final definition before this: 20261123100000_group_enquiry.sql. Same rules plus "the place is listed".
drop policy if exists "Users can create their own enquiries" on public.housing_enquiries;
create policy "Users can create their own enquiries" on public.housing_enquiries for insert with check (
  auth.uid() = user_id and status = 'new' and contract_value_aed is null
  and referral_fee_aed is null and fee_paid_at is null
  and exists (select 1 from public.residences r where r.id = housing_enquiries.residence_id and r.is_active)
  and (
    group_id is null
    or exists (
      select 1 from public.enquiry_groups g
      where g.id = housing_enquiries.group_id
        and g.organiser_id = auth.uid() and g.status = 'open'
        and g.residence_id = housing_enquiries.residence_id
    )
  )
);

-- ==================== B9 + B17: group codes and the group cap ====================
-- One open group per organiser and home. If existing data already has two, the index is not created (the notice
-- says so) and the lock in create_enquiry_group still stops new doubles; the pre-check counts them first.
do $grp$
declare
  dupes int;
begin
  if exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'enquiry_groups_one_open_per_home') then
    return;
  end if;
  select count(*) into dupes from (
    select 1 from public.enquiry_groups where status = 'open'
    group by organiser_id, residence_id having count(*) > 1
  ) d;
  if dupes = 0 then
    create unique index enquiry_groups_one_open_per_home on public.enquiry_groups (organiser_id, residence_id)
      where status = 'open';
  else
    raise notice 'LIMITS: % organiser+home pairs have more than one open group; enquiry_groups_one_open_per_home was NOT created. Close the extra groups, then create it.', dupes;
  end if;
end
$grp$;

-- Start a group for a whole home. Returns the existing open group if this student already started one for the home.
-- Final definition before this: 20261123100000_group_enquiry.sql. Now locked per organiser and home, so a double
-- tap cannot create two open groups.
create or replace function public.create_enquiry_group(p_residence uuid, p_phone text)
returns table (group_id uuid, invite_code text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  g public.enquiry_groups%rowtype;
begin
  if uid is null then raise exception 'Sign in to start a group.' using errcode = 'insufficient_privilege'; end if;
  if p_phone is null or p_phone !~ '^\+?[0-9 ()-]{8,20}$' then
    raise exception 'Add a phone or WhatsApp number so the team can reach you.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.residences r where r.id = p_residence and r.is_active and r.listing_type = 'home') then
    raise exception 'Group enquiries are for whole homes that are listed.' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtext('enquiry_group:' || uid::text || ':' || p_residence::text));
  select * into g from public.enquiry_groups x where x.organiser_id = uid and x.residence_id = p_residence and x.status = 'open';
  if found then
    group_id := g.id; invite_code := g.invite_code; return next; return;
  end if;

  insert into public.enquiry_groups (organiser_id, residence_id, invite_code)
    values (uid, p_residence, private.new_invite_code()) returning * into g;
  insert into public.enquiry_group_members (group_id, user_id, contact_phone) values (g.id, uid, p_phone);
  group_id := g.id; invite_code := g.invite_code; return next;
end;
$$;

-- What a friend sees before joining: only reachable with the code. A code that matches nothing (or a group whose
-- organiser and this student have blocked each other) counts as a wrong code; after 10 in an hour every lookup is
-- refused with RATE_LIMIT until the hour has passed. Right codes never count.
-- Final definition before this: 20261123100000_group_enquiry.sql (it was a read-only SQL function; it now writes
-- the wrong-code row, so it is plpgsql and volatile, with the same arguments and result).
create or replace function public.enquiry_group_preview(p_code text)
returns table (group_id uuid, residence_id uuid, residence_name text, organiser_name text, members int, status text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    return;
  end if;
  perform private.enforce_rate_limit('group_code', uid);
  return query
  select g.id, g.residence_id, r.name, p.display_name,
         (select count(*)::int from public.enquiry_group_members m where m.group_id = g.id),
         g.status
  from public.enquiry_groups g
  join public.residences r on r.id = g.residence_id
  join public.profiles p on p.id = g.organiser_id
  where g.invite_code = upper(trim(p_code))
    and not private.is_blocked_between(uid, g.organiser_id);
  if not found then
    insert into private.group_code_attempts (user_id) values (uid);
  end if;
end;
$$;

-- Join with a code. A wrong code is recorded and the function returns NULL (an error would undo the record); the
-- app shows "That code does not match a group." The group row is locked before the members are counted, so two
-- people joining at the same moment cannot take a group past 8.
-- Final definition before this: 20261123100000_group_enquiry.sql.
create or replace function public.join_enquiry_group(p_code text, p_phone text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  g public.enquiry_groups%rowtype;
begin
  if uid is null then raise exception 'Sign in to join a group.' using errcode = 'insufficient_privilege'; end if;
  if p_phone is null or p_phone !~ '^\+?[0-9 ()-]{8,20}$' then
    raise exception 'Add a phone or WhatsApp number so the team can reach you.' using errcode = 'check_violation';
  end if;
  perform private.enforce_rate_limit('group_code', uid);
  select * into g from public.enquiry_groups x where x.invite_code = upper(trim(p_code)) for update;
  if not found or private.is_blocked_between(uid, g.organiser_id) then
    insert into private.group_code_attempts (user_id) values (uid);
    return null;
  end if;
  if g.status <> 'open' then
    raise exception 'This group is no longer open.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.residences r where r.id = g.residence_id and r.is_active and r.listing_type = 'home') then
    raise exception 'This home is no longer listed.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.enquiry_group_members m where m.group_id = g.id and m.user_id = uid) then
    update public.enquiry_group_members set contact_phone = p_phone where group_id = g.id and user_id = uid;
    return g.id;
  end if;
  if (select count(*) from public.enquiry_group_members m where m.group_id = g.id) >= 8 then
    raise exception 'This group is full (8 people).' using errcode = 'check_violation';
  end if;
  insert into public.enquiry_group_members (group_id, user_id, contact_phone) values (g.id, uid, p_phone);
  return g.id;
end;
$$;

revoke all on function public.create_enquiry_group(uuid, text) from public, anon;
revoke all on function public.enquiry_group_preview(text) from public, anon;
revoke all on function public.join_enquiry_group(text, text) from public, anon;
grant execute on function public.create_enquiry_group(uuid, text) to authenticated;
grant execute on function public.enquiry_group_preview(text) to authenticated;
grant execute on function public.join_enquiry_group(text, text) to authenticated;

-- ==================== B10: report abuse ====================
-- Final definition before this: 20261125220000_report_item_lock.sql. Same checks, same per-item lock, plus:
--   * the reporter's daily report limit (report_item runs as the owner, so the insert trigger does not limit it);
--   * events are never hidden automatically (the team makes them; the team still sees the reports);
--   * a report counts towards hiding only if the reporter's account was a day old when they reported AND they have
--     finished onboarding.
create or replace function public.report_item(p_type text, p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  owner uuid;
  found boolean;
  counted int;
begin
  if uid is null then
    raise exception 'Sign in to report something.' using errcode = 'insufficient_privilege';
  end if;
  if p_reason is null or p_reason not in ('spam', 'harassment', 'hate', 'inappropriate', 'scam', 'not_student_life', 'other') then
    raise exception 'Choose a reason for the report.' using errcode = 'check_violation';
  end if;

  if p_type = 'post' then
    select true, x.author_id into found, owner from public.posts x where x.id = p_id;
  elsif p_type = 'comment' then
    select true, x.author_id into found, owner from public.comments x where x.id = p_id;
  elsif p_type = 'event' then
    select true, null::uuid into found, owner from public.events x where x.id = p_id;
  else
    raise exception 'This cannot be reported here.' using errcode = 'check_violation';
  end if;
  if not coalesce(found, false) then
    raise exception 'This is no longer available.' using errcode = 'no_data_found';
  end if;
  if owner = uid then
    raise exception 'You cannot report your own post or comment.' using errcode = 'check_violation';
  end if;

  perform private.enforce_rate_limit('report', uid);

  -- Reports on the same item wait for each other, so the count below always sees the earlier ones.
  perform pg_advisory_xact_lock(hashtext('report:' || p_type || ':' || p_id::text));

  insert into public.reports (reporter_id, target_type, target_id, reason)
  values (uid, p_type, p_id, p_reason)
  on conflict (reporter_id, target_type, target_id) where target_type in ('post', 'comment', 'event') do nothing;

  if p_type = 'event' then
    return;
  end if;

  select count(distinct r.reporter_id) into counted
  from public.reports r join public.profiles pr on pr.id = r.reporter_id
  where r.target_type = p_type and r.target_id = p_id and r.status = 'pending'
    and pr.created_at <= r.created_at - interval '1 day'
    and pr.has_completed_onboarding;
  if counted >= 3 then
    if p_type = 'post' then
      update public.posts set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    else
      update public.comments set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    end if;
  end if;
end;
$$;
revoke all on function public.report_item(text, uuid, text) from public, anon;
grant execute on function public.report_item(text, uuid, text) to authenticated;

-- ==================== B6: archived features off ====================
-- The v2 app calls none of these (the client wrappers are removed in the same pull request). The functions stay,
-- so nothing that refers to them breaks; only students lose the right to call them.
revoke all on function public.send_ping(uuid) from public, anon, authenticated;
revoke all on function public.toggle_interest(text, uuid) from public, anon, authenticated;
revoke all on function public.unfollow_both_directions(uuid, uuid) from public, anon, authenticated;
revoke all on function public.bump_streak() from public, anon, authenticated;

-- check_ins, interests and follows: no more writes from the app, and signed-out visitors read none of them.
-- follows also stops here: the v2 app has no follow button and no way to start a group chat (the only thing
-- follows still gated), so nothing needs new follows. Existing rows stay.
do $old$
declare
  p record;
begin
  for p in
    select pol.tablename, pol.policyname from pg_policies pol
    where pol.schemaname = 'public' and pol.tablename in ('check_ins', 'interests', 'follows')
      and pol.cmd in ('INSERT', 'UPDATE', 'DELETE')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end
$old$;
revoke insert, update, delete on public.check_ins, public.interests, public.follows from anon, authenticated;
revoke select on public.check_ins, public.interests, public.follows from anon;

do $realtime$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'check_ins') then
    alter publication supabase_realtime drop table public.check_ins;
  end if;
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'interests') then
    alter publication supabase_realtime drop table public.interests;
  end if;
end
$realtime$;

-- ==================== B5: storage ====================
-- The archived stores take no new files (v2 posts use the private community-photos store). Delete stays, so
-- account deletion can still remove old files.
drop policy if exists "Users can upload their own post images" on storage.objects;
drop policy if exists "Users can upload their own post videos" on storage.objects;

-- Profile photos, covers and group icons: images only, 5 MB at most (the same types the community store takes;
-- the app sends JPEG, PNG, WebP or HEIC and names the type from the picked file).
update storage.buckets
set file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic']
where id in ('avatars', 'covers', 'group-icons');

-- Public stores do not need a SELECT policy for their public links to work; the broad ones only let anyone list
-- every file (and so every user id). The app lists one folder only: your own, when you delete your account
-- (src/lib/account.ts), which also needs SELECT to remove files. So each person may list their own folder.
drop policy if exists "Avatars are publicly viewable" on storage.objects;
drop policy if exists "Covers are publicly viewable" on storage.objects;
drop policy if exists "Post images are publicly viewable" on storage.objects;
drop policy if exists "Post videos are publicly viewable" on storage.objects;
drop policy if exists "Group icons are publicly viewable" on storage.objects;
drop policy if exists "Residence photos are publicly viewable" on storage.objects;

drop policy if exists "Students see the files in their own folder" on storage.objects;
create policy "Students see the files in their own folder" on storage.objects for select to authenticated using (
  bucket_id in ('avatars', 'covers', 'post-images', 'post-videos')
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
drop policy if exists "Group members see their group's icon files" on storage.objects;
create policy "Group members see their group's icon files" on storage.objects for select to authenticated using (
  bucket_id = 'group-icons' and exists (
    select 1 from public.conversations c where c.id::text = (storage.foldername(storage.objects.name))[1]
      and c.is_group and (select auth.uid()) = any(c.participant_ids)
  )
);
