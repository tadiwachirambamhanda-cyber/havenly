-- Privacy and moderation fixes from the 2026-12-12 backend review (findings B1, B2, B3, B4, B11).
-- Plan, apply order and the app versions this needs: plans/2026-12-12-privacy-and-moderation.md.
-- REVIEW BEFORE APPLYING. Ship the app change first (it works against the database before and after this file).
--
-- Every statement can run again safely (drop ... if exists, create or replace, add column if not exists, a backfill
-- that only touches rows still matching the old email-derived values). Apply the whole file in one transaction.
--
--   B1  housing_enquiries: group members read only the shared columns (place, dates, status), never the organiser's
--       phone, message, budget, viewing time or the deal money. The owner and the team read the full row through
--       public.enquiry_full().
--   B2  profiles: only signed-in users read profiles, and never is_admin (public.am_i_admin() answers "am I on the
--       team?" for the caller only). New usernames and names no longer come from the email address; existing ones
--       that still do are replaced.
--   B3  reports on users and messages reach the team: review_queue() and decide_report() cover them; a message the
--       team hides is hidden from everyone but its sender (messages.hidden_at).
--   B4  conversations: only the person who received a chat request answers it, and nobody can move a chat back to
--       "pending".
--   B11 brands: contact_email is readable by the team only (public.admin_brands()).
--
-- Column grants: when a table's SELECT is granted per column, a column added later is NOT readable by students
-- until it is granted too. Add the grant in the same migration as the column.

-- ==================== Team check without reading profiles.is_admin ====================
-- The policies below used `exists (select 1 from profiles where id = auth.uid() and is_admin = true)`, which runs
-- with the student's own rights and would fail once is_admin is no longer readable. private.is_admin() is
-- SECURITY DEFINER and reads the column as the owner.

drop policy if exists "Admins can create events" on public.events;
create policy "Admins can create events" on public.events for insert with check ((select private.is_admin()));
drop policy if exists "Admins can delete events" on public.events;
create policy "Admins can delete events" on public.events for delete using ((select private.is_admin()));

drop policy if exists "Admins can create brands" on public.brands;
create policy "Admins can create brands" on public.brands for insert with check ((select private.is_admin()));
drop policy if exists "Admins can update brands" on public.brands;
create policy "Admins can update brands" on public.brands for update using ((select private.is_admin()));
drop policy if exists "Admins can delete brands" on public.brands;
create policy "Admins can delete brands" on public.brands for delete using ((select private.is_admin()));

drop policy if exists "Admins can create offers" on public.offers;
create policy "Admins can create offers" on public.offers for insert with check ((select private.is_admin()));
drop policy if exists "Admins can update offers" on public.offers;
create policy "Admins can update offers" on public.offers for update using ((select private.is_admin()));
drop policy if exists "Admins can delete offers" on public.offers;
create policy "Admins can delete offers" on public.offers for delete using ((select private.is_admin()));

-- "Am I on the team?" for the caller only. The app uses this instead of reading profiles.is_admin.
create or replace function public.am_i_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false);
$$;
revoke all on function public.am_i_admin() from public, anon;
grant execute on function public.am_i_admin() to authenticated;

-- ==================== B2: profiles ====================
-- Signed-in users only. Nothing signed-out reads profiles: posts, comments, area posts and chats all need an account.
drop policy if exists "Profiles are viewable by everyone" on public.profiles;
drop policy if exists "Signed-in users can view profiles" on public.profiles;
create policy "Signed-in users can view profiles" on public.profiles for select to authenticated using (true);

-- Every column except is_admin. (Updates keep their own column grant from 20261106100000.)
revoke select on public.profiles from anon, authenticated;
revoke select (is_admin) on public.profiles from anon, authenticated;
grant select (
  id, username, display_name, bio, avatar_url, cover_url, university, interests,
  current_streak, longest_streak, last_active_date, has_completed_onboarding, created_at
) on public.profiles to authenticated;

-- A username that says nothing about the person: "student_" and the start of their account id, longer if taken.
create or replace function private.new_username(uid uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  hex text := replace(uid::text, '-', '');
  len int := 8;
  candidate text;
begin
  loop
    if len <= 32 then
      candidate := 'student_' || substr(hex, 1, len);
    else
      candidate := 'student_' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
    end if;
    exit when not exists (select 1 from public.profiles p where p.username = candidate);
    len := len + 4;
  end loop;
  return candidate;
end;
$$;
revoke all on function private.new_username(uuid) from public, anon, authenticated;

-- New accounts: no part of the email address ends up in the username or the display name. The display name is the
-- one the sign-up form sent (none does today), else "Student"; the student changes it in Edit profile.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username, display_name, has_completed_onboarding)
  values (
    new.id,
    private.new_username(new.id),
    coalesce(left(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), 50), 'Student'),
    false
  );
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Existing accounts: replace a username or display name only while it is still exactly what the old trigger built
-- from the email. Row by row, so each new username sees the ones chosen before it (the username stays unique).
do $backfill$
declare
  r record;
begin
  for r in
    select p.id,
      p.username = lower(regexp_replace(split_part(u.email, '@', 1), '[^a-zA-Z0-9_]', '', 'g')) || '_' || substr(p.id::text, 1, 6)
        as old_username,
      p.display_name = initcap(lower(regexp_replace(split_part(u.email, '@', 1), '[^a-zA-Z0-9_]', '', 'g')))
        and lower(regexp_replace(split_part(u.email, '@', 1), '[^a-zA-Z0-9_]', '', 'g')) <> ''
        as old_name
    from public.profiles p
    join auth.users u on u.id = p.id
    where u.email is not null
  loop
    if r.old_username then
      update public.profiles set username = private.new_username(r.id) where id = r.id;
    end if;
    if r.old_name then
      update public.profiles set display_name = 'Student' where id = r.id;
    end if;
  end loop;
end
$backfill$;

-- ==================== B1: housing_enquiries ====================
-- Students read only the shared columns. The policy still decides WHICH rows (yours, your group's); these grants
-- decide which COLUMNS. Inserts keep the table-level grant and the insert policy.
revoke select on public.housing_enquiries from anon, authenticated;
revoke select (
  budget_aed, contact_phone, message, preferred_viewing, contract_value_aed, referral_fee_aed, fee_paid_at
) on public.housing_enquiries from anon, authenticated;
grant select (
  id, user_id, residence_id, room_type_id, kind, move_in_month, duration_months, status, status_updated_at,
  created_at, group_id
) on public.housing_enquiries to authenticated;

-- The full row, for its owner (their own enquiries only, never a group's) and for the team (every enquiry).
-- p_id narrows it to one enquiry. Returns the table type, so the app can embed residences and profiles.
create or replace function public.enquiry_full(p_id uuid default null)
returns setof public.housing_enquiries
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Sign in to see your enquiries.' using errcode = 'insufficient_privilege';
  end if;
  if private.is_admin() then
    return query select e.* from public.housing_enquiries e where p_id is null or e.id = p_id;
  else
    return query select e.* from public.housing_enquiries e where e.user_id = uid and (p_id is null or e.id = p_id);
  end if;
end;
$$;
revoke all on function public.enquiry_full(uuid) from public, anon;
grant execute on function public.enquiry_full(uuid) to authenticated;

-- ==================== B11: brands ====================
revoke select on public.brands from anon, authenticated;
revoke select (contact_email) on public.brands from anon, authenticated;
grant select (id, name, logo_url, category, description, is_active, created_at) on public.brands to anon, authenticated;

-- The team reads every brand with its contact email. (Writing contact_email is unchanged: admins only, by policy.)
create or replace function public.admin_brands()
returns setof public.brands
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Only the Havenly team can read brand contacts.' using errcode = 'insufficient_privilege';
  end if;
  return query select b.* from public.brands b order by b.name;
end;
$$;
revoke all on function public.admin_brands() from public, anon;
grant execute on function public.admin_brands() to authenticated;

-- ==================== B4: chat requests ====================
-- Only the person who received a request accepts or declines it, once, while it is pending; no chat goes back to
-- "pending" (which would let a declined sender message again). Checked for app users only: the team's and the database's own functions
-- (leave_group, delete_own_account) run as the owner and are not limited here.
create or replace function private.conversation_status_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status and current_user in ('authenticated', 'anon') then
    if new.status = 'pending' then
      raise exception 'A chat request cannot be reopened.' using errcode = 'insufficient_privilege';
    end if;
    if old.initiator_id is not null and old.initiator_id = auth.uid() then
      raise exception 'Only the person who received the request can answer it.' using errcode = 'insufficient_privilege';
    end if;
    if old.status <> 'pending' then
      raise exception 'This chat request has already been answered.' using errcode = 'insufficient_privilege';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.conversation_status_rules() from public, anon, authenticated;
drop trigger if exists conversation_status_rules on public.conversations;
create trigger conversation_status_rules
  before update on public.conversations
  for each row execute function private.conversation_status_rules();

-- The trigger now carries the status rules, so the policy only checks that you are in the chat. The old check
-- (`status = 'pending' or auth.uid() <> initiator_id`) let the initiator write "pending" at any time (B4), and also
-- refused the initiator's own chat-preview update (last_message) once the request was accepted.
drop policy if exists "Participants can update conversation status" on public.conversations;
create policy "Participants can update conversation status" on public.conversations for update
  using (auth.uid() = any(participant_ids))
  with check (auth.uid() = any(participant_ids));

-- ==================== B3: reports on users and messages ====================
-- A message the team hides: its sender still sees it (like a hidden post), everyone else does not.
alter table public.messages add column if not exists hidden_at timestamptz;

-- Students write only these columns when they send a message, so nobody can send one already "hidden" or
-- backdated.
revoke insert on public.messages from anon, authenticated;
grant insert (conversation_id, sender_id, body, shared_post_id) on public.messages to authenticated;

drop policy if exists "Users can view messages in their conversations" on public.messages;
create policy "Users can view messages in their conversations" on public.messages for select using (
  exists (
    select 1 from public.conversations c
    where c.id = messages.conversation_id and auth.uid() = any(c.participant_ids)
  )
  and (hidden_at is null or sender_id = auth.uid())
);

-- The team's queue now also lists reported people and messages. Never names the reporters.
-- For a message: its text, its sender (author_*) and its chat (conversation_id).
-- For a person: their name and username (author_*, username) and their bio as the text.
drop function if exists public.review_queue();
create function public.review_queue()
returns table (
  target_type text, target_id uuid, reports int, reasons text[], hidden_at timestamptz,
  author_id uuid, author_name text, content text, community_name text, first_reported timestamptz,
  conversation_id uuid, username text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Only the Havenly team can review reports.' using errcode = 'insufficient_privilege';
  end if;
  return query
  with pending_items as (
    select r.target_type t, r.target_id i, count(distinct r.reporter_id)::int n,
           array_agg(distinct r.reason) rs, min(r.created_at) first_at
    from public.reports r
    where r.status = 'pending' and r.target_type in ('post', 'comment', 'event', 'message', 'user')
    group by r.target_type, r.target_id
  )
  select o.t, o.i, o.n, o.rs,
    coalesce(p.hidden_at, c.hidden_at, e.hidden_at, m.hidden_at),
    coalesce(p.author_id, c.author_id, m.sender_id, u.id),
    pr.display_name,
    coalesce(p.body, p.title, c.body, e.title, m.body, u.bio),
    coalesce(pc.name, cpc.name, ec.name),
    o.first_at,
    m.conversation_id,
    pr.username
  from pending_items o
  left join public.posts p on o.t = 'post' and p.id = o.i
  left join public.comments c on o.t = 'comment' and c.id = o.i
  left join public.posts cp on c.post_id = cp.id
  left join public.events e on o.t = 'event' and e.id = o.i
  left join public.messages m on o.t = 'message' and m.id = o.i
  left join public.profiles u on o.t = 'user' and u.id = o.i
  left join public.profiles pr on pr.id = coalesce(p.author_id, c.author_id, m.sender_id, u.id)
  left join public.communities pc on pc.id = p.community_id
  left join public.communities cpc on cpc.id = cp.community_id
  left join public.communities ec on ec.id = e.community_id
  where coalesce(p.id, c.id, e.id, m.id, u.id) is not null
  order by (coalesce(p.hidden_at, c.hidden_at, e.hidden_at, m.hidden_at) is not null) desc, o.n desc, o.first_at;
end;
$$;
revoke all on function public.review_queue() from public, anon;
grant execute on function public.review_queue() to authenticated;

-- The team decides.
--   post, comment, event, message: 'hide' (hidden, reports actioned) or 'keep' (visible, reports dismissed).
--     Hiding a message never deletes it; the chat preview (text and time) moves to the newest visible message.
--   user: 'reviewed' (the team acted, for example blocked them in the dashboard) or 'keep' (reports dismissed).
create or replace function public.decide_report(p_type text, p_id uuid, p_decision text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  convo uuid;
begin
  if not private.is_admin() then
    raise exception 'Only the Havenly team can review reports.' using errcode = 'insufficient_privilege';
  end if;
  -- A missing value must never fall through to "dismiss" or "unhide".
  if p_type is null or p_id is null or p_decision is null then
    raise exception 'Unknown decision.' using errcode = 'check_violation';
  end if;
  if p_type = 'user' then
    if p_decision not in ('reviewed', 'keep') then
      raise exception 'Unknown decision.' using errcode = 'check_violation';
    end if;
    update public.reports set status = case when p_decision = 'reviewed' then 'reviewed' else 'dismissed' end
    where target_type = 'user' and target_id = p_id and status = 'pending';
    return;
  end if;
  if p_decision not in ('hide', 'keep') or p_type not in ('post', 'comment', 'event', 'message') then
    raise exception 'Unknown decision.' using errcode = 'check_violation';
  end if;
  if p_type = 'post' then
    update public.posts set hidden_at = case when p_decision = 'hide' then coalesce(hidden_at, now()) end where id = p_id;
  elsif p_type = 'comment' then
    update public.comments set hidden_at = case when p_decision = 'hide' then coalesce(hidden_at, now()) end where id = p_id;
  elsif p_type = 'event' then
    update public.events set hidden_at = case when p_decision = 'hide' then coalesce(hidden_at, now()) end where id = p_id;
  else
    update public.messages set hidden_at = case when p_decision = 'hide' then coalesce(hidden_at, now()) end
    where id = p_id
    returning conversation_id into convo;
    if convo is not null then
      -- The preview (text and time) follows the newest message still visible; none left clears both.
      update public.conversations c set (last_message, last_message_at) = (
        select v.body, v.created_at
        from (select 1) one
        left join lateral (
          select m.body, m.created_at from public.messages m
          where m.conversation_id = c.id and m.hidden_at is null
          order by m.created_at desc limit 1
        ) v on true
      )
      where c.id = convo;
    end if;
  end if;
  update public.reports set status = case when p_decision = 'hide' then 'actioned' else 'dismissed' end
  where target_type = p_type and target_id = p_id and status = 'pending';
end;
$$;
revoke all on function public.decide_report(text, uuid, text) from public, anon;
grant execute on function public.decide_report(text, uuid, text) to authenticated;
