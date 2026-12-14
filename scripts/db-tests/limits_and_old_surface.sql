-- Rolled-back test for supabase/migrations/20261214100000_limits_and_old_surface.sql (B5, B6, B8, B9, B10, B17).
-- Run it only on a database where that migration IS applied: a copy/branch, or the live one with the owner's
-- approval. Everything happens inside one transaction that ends in ROLLBACK, so it leaves nothing behind.
-- It creates made-up students (emails ...@example.test), then acts as each. Each check sets up its own state and
-- uses its own students, so one check's rows never count towards another check's limit.
--   supabase db query --file scripts/db-tests/limits_and_old_surface.sql   (against the chosen database)
-- Expect: NOTICE  LIMITS_OLD_SURFACE passed=N, then ROLLBACK. Any failed check stops it with ERROR  FAILED: ...

begin;

create function pg_temp.as_user(u uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;

-- A made-up student, created as the database owner. Their profile comes from the sign-up trigger.
create function pg_temp.new_student(label text) returns uuid language plpgsql as $f$
declare
  u uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'limits-' || label || '-' || substr(u::text, 1, 8) || '@example.test', '{}');
  return u;
end $f$;

do $t$
declare
  res_active uuid;     -- a listed whole home
  res_off uuid;        -- an unlisted place
  comm uuid;
  ev uuid;
  convo uuid;
  grp uuid;
  grp_code text;
  full_grp uuid;
  full_code text;
  post_fresh uuid;
  post_old uuid;
  enq_user uuid := pg_temp.new_student('enq');
  msg_user uuid := pg_temp.new_student('msg');
  msg_peer uuid := pg_temp.new_student('peer');
  day_user uuid := pg_temp.new_student('day');
  rep_user uuid := pg_temp.new_student('rep');
  organiser uuid := pg_temp.new_student('org');
  guesser uuid := pg_temp.new_student('guess');
  ninth uuid := pg_temp.new_student('ninth');
  author uuid := pg_temp.new_student('author');
  normal_user uuid := pg_temp.new_student('normal');
  fresh uuid[] := array[pg_temp.new_student('f1'), pg_temp.new_student('f2'), pg_temp.new_student('f3')];
  old uuid[] := array[pg_temp.new_student('o1'), pg_temp.new_student('o2'), pg_temp.new_student('o3')];
  u uuid;
  r uuid;
  i int;
  n int;
  ok int := 0;
  failed boolean;
begin
  -- ---------- set-up, as the database owner ----------
  insert into public.residences (name, provider_name, area, is_active, listing_type, bedrooms)
  values ('Limits test home', 'Test provider', 'Test area', true, 'home', 3) returning id into res_active;
  insert into public.residences (name, provider_name, area, is_active)
  values ('Limits test unlisted', 'Test provider', 'Test area', false) returning id into res_off;
  insert into public.communities (name, emoji, category) values ('Limits test community', '🧪', 'interest') returning id into comm;
  insert into public.events (title, location, tag, event_date) values ('Limits test event', 'Test place', 'Community', now() + interval '7 days')
  returning id into ev;
  insert into public.community_members (community_id, user_id) values (comm, author), (comm, normal_user);
  insert into public.posts (author_id, body, community_id) values (author, 'Limits test post (fresh reports)', comm) returning id into post_fresh;
  insert into public.posts (author_id, body, community_id) values (author, 'Limits test post (old reports)', comm) returning id into post_old;
  -- Day-old, onboarded reporters (set as the owner) and same-day ones (as they come from sign-up).
  update public.profiles set created_at = now() - interval '2 days', has_completed_onboarding = true where id = any(old);
  update public.profiles set has_completed_onboarding = true where id = any(fresh);

  -- ---------- B8: enquiries ----------
  perform pg_temp.as_user(enq_user);
  for i in 1..10 loop
    insert into public.housing_enquiries (user_id, residence_id, kind, move_in_month, duration_months, contact_phone)
    values (enq_user, res_active, 'question', date_trunc('month', now())::date, 12, '+971 50 000 0001');
  end loop;
  failed := false;
  begin
    insert into public.housing_enquiries (user_id, residence_id, kind, move_in_month, duration_months, contact_phone)
    values (enq_user, res_active, 'question', date_trunc('month', now())::date, 12, '+971 50 000 0001');
  exception when raise_exception then
    if sqlerrm like 'RATE_LIMIT:%' then failed := true; else raise; end if;
  end;
  if not failed then raise exception 'FAILED: 11th enquiry in an hour was accepted'; end if;
  ok := ok + 2;
  reset role;

  -- An enquiry on an unlisted place is refused; a normal one on a listed place works.
  perform pg_temp.as_user(normal_user);
  failed := false;
  begin
    insert into public.housing_enquiries (user_id, residence_id, kind, move_in_month, duration_months, contact_phone)
    values (normal_user, res_off, 'question', date_trunc('month', now())::date, 12, '+971 50 000 0002');
  exception when insufficient_privilege then failed := true;
  end;
  if not failed then raise exception 'FAILED: enquiry on an inactive residence was accepted'; end if;
  insert into public.housing_enquiries (user_id, residence_id, kind, move_in_month, duration_months, contact_phone, message)
  values (normal_user, res_active, 'question', date_trunc('month', now())::date, 12, '+971 50 000 0002', 'Is it near the metro?');
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAILED: normal enquiry on a listed place did not save'; end if;
  failed := false;
  begin
    insert into public.housing_enquiries (user_id, residence_id, kind, move_in_month, duration_months, contact_phone)
    values (normal_user, res_active, 'question', date_trunc('month', now())::date, 12, 'call me maybe');
  exception when check_violation then failed := true;
  end;
  if not failed then raise exception 'FAILED: enquiry with a malformed phone was accepted'; end if;
  ok := ok + 3;
  reset role;

  -- ---------- B8: messages ----------
  insert into public.conversations (participant_ids, initiator_id, status)
  values (array[msg_user, msg_peer], msg_user, 'accepted') returning id into convo;
  perform pg_temp.as_user(msg_user);
  failed := false;
  begin
    insert into public.messages (conversation_id, sender_id, body) values (convo, msg_user, repeat('x', 2001));
  exception when check_violation then failed := true;
  end;
  if not failed then raise exception 'FAILED: message over 2000 characters was accepted'; end if;
  insert into public.messages (conversation_id, sender_id, body) values (convo, msg_user, 'Hi! Is the room still free?');
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAILED: a normal message did not send'; end if;
  for i in 2..30 loop
    insert into public.messages (conversation_id, sender_id, body) values (convo, msg_user, 'message ' || i);
  end loop;
  failed := false;
  begin
    insert into public.messages (conversation_id, sender_id, body) values (convo, msg_user, 'message 31');
  exception when raise_exception then
    if sqlerrm like 'RATE_LIMIT:%' then failed := true; else raise; end if;
  end;
  if not failed then raise exception 'FAILED: 31st message in a minute was accepted'; end if;
  ok := ok + 3;
  reset role;

  -- The daily limit: 499 earlier today (written by the owner, which is not limited), then 1 more is fine, then no.
  insert into public.conversations (participant_ids, initiator_id, status)
  values (array[day_user, msg_peer], day_user, 'accepted') returning id into convo;
  insert into public.messages (conversation_id, sender_id, body, created_at)
  select convo, day_user, 'earlier ' || g, now() - interval '2 hours' from generate_series(1, 499) g;
  perform pg_temp.as_user(day_user);
  insert into public.messages (conversation_id, sender_id, body) values (convo, day_user, 'number 500');
  failed := false;
  begin
    insert into public.messages (conversation_id, sender_id, body) values (convo, day_user, 'number 501');
  exception when raise_exception then
    if sqlerrm like 'RATE_LIMIT:%today%' then failed := true; else raise; end if;
  end;
  if not failed then raise exception 'FAILED: 501st message in a day was accepted'; end if;
  ok := ok + 1;
  reset role;

  -- ---------- B8: reports ----------
  perform pg_temp.as_user(rep_user);
  insert into public.reports (reporter_id, target_type, target_id, reason) values (rep_user, 'user', msg_peer, 'harassment');
  failed := false;
  begin
    insert into public.reports (reporter_id, target_type, target_id, reason) values (rep_user, 'user', msg_peer, 'spam');
  exception when unique_violation then failed := true;
  end;
  if not failed then raise exception 'FAILED: a second report on the same person was accepted'; end if;
  failed := false;
  begin
    insert into public.reports (reporter_id, target_type, target_id, reason) values (rep_user, 'user', gen_random_uuid(), repeat('x', 301));
  exception when check_violation then failed := true;
  end;
  if not failed then raise exception 'FAILED: a report reason over 300 characters was accepted'; end if;
  for i in 2..20 loop
    insert into public.reports (reporter_id, target_type, target_id, reason) values (rep_user, 'user', gen_random_uuid(), 'spam');
  end loop;
  failed := false;
  begin
    insert into public.reports (reporter_id, target_type, target_id, reason) values (rep_user, 'user', gen_random_uuid(), 'spam');
  exception when raise_exception then
    if sqlerrm like 'RATE_LIMIT:%' then failed := true; else raise; end if;
  end;
  if not failed then raise exception 'FAILED: 21st report in a day was accepted'; end if;
  -- report_item is limited too (it runs as the owner, so it checks the limit itself).
  failed := false;
  begin
    perform public.report_item('post', post_fresh, 'spam');
  exception when raise_exception then
    if sqlerrm like 'RATE_LIMIT:%' then failed := true; else raise; end if;
  end;
  if not failed then raise exception 'FAILED: report_item accepted a 21st report in a day'; end if;
  ok := ok + 4;
  reset role;

  -- A normal report works; reporting the same post again through report_item adds nothing.
  perform pg_temp.as_user(normal_user);
  perform public.report_item('post', post_fresh, 'spam');
  perform public.report_item('post', post_fresh, 'spam');
  reset role;
  select count(*) into n from public.reports where reporter_id = normal_user and target_id = post_fresh;
  if n <> 1 then raise exception 'FAILED: normal report_item gave % rows, expected 1', n; end if;
  ok := ok + 1;

  -- ---------- B8: a normal post and comment still work ----------
  perform pg_temp.as_user(normal_user);
  insert into public.posts (author_id, body, community_id, created_at)
  values (normal_user, 'Anyone near Academic City?', comm, now() - interval '30 days') returning id into r;
  if (select created_at from public.posts where id = r) <> now() then
    raise exception 'FAILED: a student could backdate a post';
  end if;
  insert into public.comments (post_id, author_id, body) values (r, normal_user, 'Me too!');
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAILED: a normal comment did not save'; end if;
  ok := ok + 2;
  reset role;

  -- ---------- B9: group codes ----------
  perform pg_temp.as_user(organiser);
  select g.group_id, g.invite_code into grp, grp_code from public.create_enquiry_group(res_active, '+971 50 000 0003') g;
  -- B17: a second start for the same home returns the same open group.
  select g.group_id into r from public.create_enquiry_group(res_active, '+971 50 000 0003') g;
  if r is distinct from grp then raise exception 'FAILED: a second create_enquiry_group made another group'; end if;
  reset role;
  failed := false;
  begin
    insert into public.enquiry_groups (organiser_id, residence_id, invite_code) values (organiser, res_active, private.new_invite_code());
  exception when unique_violation then failed := true;
  end;
  if not failed then raise exception 'FAILED: a second open group for the same organiser and home was accepted'; end if;
  ok := ok + 2;

  -- 'WRONG1' etc. contain O and 1, which invite codes never use, so they can never match a real group.
  perform pg_temp.as_user(guesser);
  for i in 1..9 loop
    select count(*) into n from public.enquiry_group_preview('WRONG' || i);
    if n <> 0 then raise exception 'FAILED: a wrong code matched a group'; end if;
  end loop;
  select count(*) into n from public.enquiry_group_preview(grp_code);
  if n <> 1 then raise exception 'FAILED: the right code did not work after 9 wrong ones'; end if;
  if public.join_enquiry_group('WRONG0', '+971 50 000 0004') is not null then
    raise exception 'FAILED: join with a wrong code returned a group';
  end if;
  failed := false;
  begin
    perform * from public.enquiry_group_preview(grp_code);
  exception when raise_exception then
    if sqlerrm like 'RATE_LIMIT:%' then failed := true; else raise; end if;
  end;
  if not failed then raise exception 'FAILED: a lookup after 10 wrong codes in an hour was accepted'; end if;
  failed := false;
  begin
    perform public.join_enquiry_group(grp_code, '+971 50 000 0004');
  exception when raise_exception then
    if sqlerrm like 'RATE_LIMIT:%' then failed := true; else raise; end if;
  end;
  if not failed then raise exception 'FAILED: a join after 10 wrong codes in an hour was accepted'; end if;
  ok := ok + 4;
  reset role;

  -- The 8-person cap: a group with 8 people (organiser + 7, added by the owner), then a 9th tries to join.
  -- A second home, so the organiser above is not reused.
  insert into public.residences (name, provider_name, area, is_active, listing_type, bedrooms)
  values ('Limits test home 2', 'Test provider', 'Test area', true, 'home', 3) returning id into r;
  u := pg_temp.new_student('cap0');
  insert into public.enquiry_groups (organiser_id, residence_id, invite_code)
  values (u, r, private.new_invite_code()) returning id, invite_code into full_grp, full_code;
  insert into public.enquiry_group_members (group_id, user_id, contact_phone) values (full_grp, u, '+971 50 000 0010');
  for i in 1..7 loop
    insert into public.enquiry_group_members (group_id, user_id, contact_phone)
    values (full_grp, pg_temp.new_student('cap' || i), '+971 50 000 001' || i);
  end loop;
  perform pg_temp.as_user(ninth);
  failed := false;
  begin
    perform public.join_enquiry_group(full_code, '+971 50 000 0019');
  exception when check_violation then
    if sqlerrm like '%full%' then failed := true; else raise; end if;
  end;
  if not failed then raise exception 'FAILED: a 9th person joined a group'; end if;
  ok := ok + 1;
  reset role;
  select count(*) into n from public.enquiry_group_members where group_id = full_grp;
  if n <> 8 then raise exception 'FAILED: the full group has % members', n; end if;
  ok := ok + 1;

  -- ---------- B6: archived features ----------
  perform pg_temp.as_user(normal_user);
  failed := false;
  begin perform public.send_ping(gen_random_uuid()); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAILED: send_ping is callable by a student'; end if;
  failed := false;
  begin perform public.toggle_interest('event', ev); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAILED: toggle_interest is callable by a student'; end if;
  failed := false;
  begin perform public.unfollow_both_directions(normal_user, author); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAILED: unfollow_both_directions is callable by a student'; end if;
  failed := false;
  begin perform public.bump_streak(); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAILED: bump_streak is callable by a student'; end if;
  failed := false;
  begin
    insert into public.check_ins (user_id, place_type, place_id) values (normal_user, 'event', ev);
  exception when insufficient_privilege then failed := true;
  end;
  if not failed then raise exception 'FAILED: a student can insert into check_ins'; end if;
  failed := false;
  begin
    insert into public.interests (user_id, place_type, place_id) values (normal_user, 'event', ev);
  exception when insufficient_privilege then failed := true;
  end;
  if not failed then raise exception 'FAILED: a student can insert into interests'; end if;
  failed := false;
  begin
    insert into public.follows (follower_id, following_id) values (normal_user, author);
  exception when insufficient_privilege then failed := true;
  end;
  if not failed then raise exception 'FAILED: a student can insert into follows'; end if;
  ok := ok + 7;
  reset role;
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('check_ins', 'interests')) then
    raise exception 'FAILED: check_ins or interests is still in the realtime publication';
  end if;
  ok := ok + 1;

  -- ---------- B10: report abuse ----------
  -- 3 reports from day-old, onboarded accounts on an event: the event stays visible.
  foreach u in array old loop
    perform pg_temp.as_user(u);
    perform public.report_item('event', ev, 'spam');
    reset role;
  end loop;
  if (select hidden_at from public.events where id = ev) is not null then raise exception 'FAILED: reports hid a team event'; end if;
  ok := ok + 1;

  -- 3 reports from same-day accounts on a post: it stays visible.
  foreach u in array fresh loop
    perform pg_temp.as_user(u);
    perform public.report_item('post', post_fresh, 'spam');
    reset role;
  end loop;
  if (select hidden_at from public.posts where id = post_fresh) is not null then raise exception 'FAILED: same-day accounts hid a post'; end if;
  ok := ok + 1;

  -- 3 day-old accounts that never finished onboarding: still visible.
  update public.profiles set has_completed_onboarding = false where id = any(old);
  foreach u in array old loop
    perform pg_temp.as_user(u);
    perform public.report_item('post', post_old, 'spam');
    reset role;
  end loop;
  if (select hidden_at from public.posts where id = post_old) is not null then raise exception 'FAILED: accounts without onboarding hid a post'; end if;
  ok := ok + 1;

  -- The same 3 once onboarded: their (new) reports on a new post hide it.
  update public.profiles set has_completed_onboarding = true where id = any(old);
  insert into public.posts (author_id, body, community_id) values (author, 'Limits test post (hidden)', comm) returning id into r;
  foreach u in array old loop
    perform pg_temp.as_user(u);
    perform public.report_item('post', r, 'spam');
    reset role;
  end loop;
  if (select hidden_at from public.posts where id = r) is null then raise exception 'FAILED: 3 day-old onboarded accounts did not hide a post'; end if;
  ok := ok + 1;

  -- ---------- B5: storage ----------
  if exists (
    select 1 from storage.buckets
    where id in ('avatars', 'covers', 'group-icons')
      and (file_size_limit is distinct from 5242880 or not (allowed_mime_types @> array['image/jpeg', 'image/png', 'image/webp', 'image/heic']))
  ) then raise exception 'FAILED: avatars, covers or group-icons have no size or type limit'; end if;
  if exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
      and policyname in ('Users can upload their own post images', 'Users can upload their own post videos',
                         'Avatars are publicly viewable', 'Covers are publicly viewable', 'Group icons are publicly viewable')
  ) then raise exception 'FAILED: an old storage policy is still there'; end if;
  ok := ok + 2;

  raise notice 'LIMITS_OLD_SURFACE passed=%', ok;
end
$t$;

rollback;
