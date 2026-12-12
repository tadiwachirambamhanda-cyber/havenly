-- Rolled-back test for supabase/migrations/20261212100000_privacy_and_moderation.sql (B1, B2, B3, B4, B11).
-- Run it only on a database where that migration IS applied: a copy/branch, or the live one with the owner's
-- approval. Everything happens inside one transaction that ends in ROLLBACK, so it leaves nothing behind.
-- It creates 2 made-up students and 1 made-up team member (emails ...@example.test), then acts as each.
--   supabase db query --file scripts/db-tests/privacy_moderation.sql   (against the chosen database)
-- Expect: NOTICE  PRIVACY_MODERATION passed=N, then ROLLBACK. Any failed check stops it with ERROR  FAILED: ...

begin;

create function pg_temp.as_user(u uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;

create function pg_temp.as_anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
end $f$;

do $t$
declare
  a uuid := gen_random_uuid();     -- organiser, sends a group enquiry
  b uuid := gen_random_uuid();     -- group member
  adm uuid := gen_random_uuid();   -- team member
  res uuid;
  grp uuid;
  enq uuid;
  convo uuid;
  msg uuid;
  brand uuid;
  n int;
  ok int := 0;
  failed boolean;
begin
  -- ---------- set-up, as the database owner ----------
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'test-a@example.test', '{}'),
    (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'test-b@example.test', '{"display_name":"Test B"}'),
    (adm, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'test-admin@example.test', '{}');
  update public.profiles set is_admin = true where id = adm;

  -- B2: new accounts get a username and name that say nothing about the email.
  if (select username from public.profiles where id = a) not like 'student\_%' then raise exception 'FAILED: new username is not student_...'; end if;
  if (select username from public.profiles where id = a) ilike '%test%' then raise exception 'FAILED: new username contains the email'; end if;
  if (select display_name from public.profiles where id = a) <> 'Student' then raise exception 'FAILED: display name without sign-up name is not Student'; end if;
  if (select display_name from public.profiles where id = b) <> 'Test B' then raise exception 'FAILED: sign-up display name not used'; end if;
  ok := ok + 4;

  insert into public.residences (name, provider_name, area, is_active)
  values ('Privacy test residence', 'Test provider', 'Test area', false) returning id into res;
  insert into public.enquiry_groups (organiser_id, residence_id, invite_code)
  values (a, res, private.new_invite_code()) returning id into grp;
  insert into public.enquiry_group_members (group_id, user_id, contact_phone) values
    (grp, a, '+971 50 000 0001'), (grp, b, '+971 50 000 0002');
  insert into public.housing_enquiries
    (user_id, residence_id, kind, move_in_month, duration_months, budget_aed, contact_phone, message, group_id)
  values (a, res, 'viewing', date_trunc('month', now())::date, 12, 40000, '+971 50 000 0001', 'Private note', grp)
  returning id into enq;
  update public.housing_enquiries set contract_value_aed = 50000, referral_fee_aed = 4500 where id = enq;

  -- ---------- B1: a group member sees place, dates and status, never the private columns ----------
  perform pg_temp.as_user(b);
  select count(*) into n from public.housing_enquiries where id = enq and status = 'new' and residence_id = res;
  if n <> 1 then raise exception 'FAILED: group member cannot see the enquiry status (n=%)', n; end if;
  ok := ok + 1;
  failed := false;
  begin
    perform contact_phone from public.housing_enquiries where id = enq;
  exception when insufficient_privilege then failed := true;
  end;
  if not failed then raise exception 'FAILED: group member can read contact_phone'; end if;
  failed := false;
  begin
    perform referral_fee_aed from public.housing_enquiries where id = enq;
  exception when insufficient_privilege then failed := true;
  end;
  if not failed then raise exception 'FAILED: group member can read referral_fee_aed'; end if;
  failed := false;
  begin
    perform * from public.housing_enquiries where id = enq;
  exception when insufficient_privilege then failed := true;
  end;
  if not failed then raise exception 'FAILED: group member can select * from housing_enquiries'; end if;
  select count(*) into n from public.enquiry_full(enq);
  if n <> 0 then raise exception 'FAILED: group member gets the organiser''s full row from enquiry_full'; end if;
  ok := ok + 4;
  reset role;

  -- The owner reads the whole row through enquiry_full.
  perform pg_temp.as_user(a);
  select count(*) into n from public.enquiry_full(enq) where contact_phone = '+971 50 000 0001' and message = 'Private note' and budget_aed = 40000;
  if n <> 1 then raise exception 'FAILED: owner cannot read their full enquiry through enquiry_full'; end if;
  ok := ok + 1;
  reset role;

  -- The team reads everyone's full row.
  perform pg_temp.as_user(adm);
  select count(*) into n from public.enquiry_full(enq) where referral_fee_aed = 4500;
  if n <> 1 then raise exception 'FAILED: team cannot read the full enquiry'; end if;
  ok := ok + 1;
  reset role;

  -- ---------- B2: profiles ----------
  perform pg_temp.as_anon();
  failed := false;
  begin
    perform id from public.profiles limit 1;
  exception when insufficient_privilege then failed := true;
  end;
  if not failed then raise exception 'FAILED: signed-out (anon) can select profiles'; end if;
  ok := ok + 1;
  reset role;

  perform pg_temp.as_user(a);
  select count(*) into n from public.profiles where id in (a, b, adm);
  if n <> 3 then raise exception 'FAILED: signed-in student cannot read profiles (n=%)', n; end if;
  failed := false;
  begin
    perform is_admin from public.profiles where id = adm;
  exception when insufficient_privilege then failed := true;
  end;
  if not failed then raise exception 'FAILED: signed-in student can select is_admin'; end if;
  if public.am_i_admin() then raise exception 'FAILED: am_i_admin says a student is on the team'; end if;
  -- Editing your own profile still works.
  update public.profiles set bio = 'hello' where id = a;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAILED: student cannot update their own profile'; end if;
  ok := ok + 4;
  reset role;

  perform pg_temp.as_user(adm);
  if not public.am_i_admin() then raise exception 'FAILED: am_i_admin says the team member is not on the team'; end if;
  ok := ok + 1;
  reset role;

  -- ---------- B4: a declined chat request cannot be reopened by its sender ----------
  insert into public.conversations (participant_ids, initiator_id, status)
  values (array[a, b], a, 'declined') returning id into convo;
  perform pg_temp.as_user(a);
  failed := false;
  begin
    update public.conversations set status = 'pending' where id = convo;
  exception when insufficient_privilege then failed := true;
  end;
  if not failed then raise exception 'FAILED: initiator moved a declined request back to pending'; end if;
  failed := false;
  begin
    update public.conversations set status = 'accepted' where id = convo;
  exception when insufficient_privilege then failed := true;
  end;
  if not failed then raise exception 'FAILED: initiator answered their own request'; end if;
  ok := ok + 2;
  reset role;
  -- A fresh, pending request for the recipient's answer (the declined one above stays answered).
  insert into public.conversations (participant_ids, initiator_id, status)
  values (array[a, b], a, 'pending') returning id into convo;
  perform pg_temp.as_user(b);
  update public.conversations set status = 'accepted' where id = convo;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAILED: recipient cannot accept the request'; end if;
  failed := false;
  begin
    update public.conversations set status = 'pending' where id = convo;
  exception when insufficient_privilege then failed := true;
  end;
  if not failed then raise exception 'FAILED: recipient moved a chat back to pending'; end if;
  failed := false;
  begin
    update public.conversations set status = 'declined' where id = convo;
  exception when insufficient_privilege then failed := true;
  end;
  if not failed then raise exception 'FAILED: an accepted chat was changed to declined'; end if;
  ok := ok + 3;
  reset role;
  -- Sending a message (and updating the preview, as the app does) still works for the initiator once accepted.
  perform pg_temp.as_user(a);
  insert into public.messages (conversation_id, sender_id, body) values (convo, a, 'Rude message') returning id into msg;
  update public.conversations set last_message = 'Rude message', last_message_at = now() where id = convo;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAILED: initiator cannot update the chat preview'; end if;
  failed := false;
  begin
    insert into public.messages (conversation_id, sender_id, body, hidden_at) values (convo, a, 'x', now());
  exception when insufficient_privilege then failed := true;
  end;
  if not failed then raise exception 'FAILED: a student can write messages.hidden_at'; end if;
  ok := ok + 2;
  reset role;

  -- ---------- B3: user and message reports reach the team ----------
  perform pg_temp.as_user(b);
  insert into public.reports (reporter_id, target_type, target_id, reason) values (b, 'message', msg, 'harassment');
  insert into public.reports (reporter_id, target_type, target_id, reason) values (b, 'user', a, 'harassment');
  failed := false;
  begin
    perform * from public.review_queue();
  exception when insufficient_privilege then failed := true;
  end;
  if not failed then raise exception 'FAILED: a student can read the review queue'; end if;
  ok := ok + 1;
  reset role;

  perform pg_temp.as_user(adm);
  select count(*) into n from public.review_queue()
  where target_type = 'message' and target_id = msg and content = 'Rude message' and author_id = a and conversation_id = convo;
  if n <> 1 then raise exception 'FAILED: review_queue does not list the message report with text, sender and chat'; end if;
  select count(*) into n from public.review_queue()
  where target_type = 'user' and target_id = a and username = (select username from public.profiles where id = a);
  if n <> 1 then raise exception 'FAILED: review_queue does not list the user report'; end if;
  perform public.decide_report('message', msg, 'hide');
  perform public.decide_report('user', a, 'reviewed');
  failed := false;
  begin
    perform public.decide_report('user', a, 'hide');
  exception when check_violation then failed := true;
  end;
  if not failed then raise exception 'FAILED: decide_report accepted hide for a person'; end if;
  failed := false;
  begin
    perform public.decide_report('message', msg, null);
  exception when check_violation then failed := true;
  end;
  if not failed then raise exception 'FAILED: decide_report accepted a null decision'; end if;
  ok := ok + 4;
  reset role;

  if (select count(*) from public.reports where target_id in (msg, a) and status = 'pending') <> 0 then
    raise exception 'FAILED: decided reports are still pending';
  end if;
  if (select last_message from public.conversations where id = convo) is not distinct from 'Rude message' then
    raise exception 'FAILED: hidden message is still the chat preview';
  end if;
  ok := ok + 2;

  -- The hidden message: gone for the recipient, still there for its sender.
  perform pg_temp.as_user(b);
  select count(*) into n from public.messages where id = msg;
  if n <> 0 then raise exception 'FAILED: recipient still sees the hidden message'; end if;
  reset role;
  perform pg_temp.as_user(a);
  select count(*) into n from public.messages where id = msg;
  if n <> 1 then raise exception 'FAILED: sender no longer sees their own hidden message'; end if;
  ok := ok + 2;
  reset role;

  -- ---------- B11: brand contact emails are for the team only ----------
  insert into public.brands (name, category, contact_email) values ('Privacy test brand', 'Cafes', 'brand@example.test') returning id into brand;
  perform pg_temp.as_user(a);
  select count(*) into n from public.brands where id = brand and name = 'Privacy test brand';
  if n <> 1 then raise exception 'FAILED: student cannot read the brand name'; end if;
  failed := false;
  begin
    perform contact_email from public.brands where id = brand;
  exception when insufficient_privilege then failed := true;
  end;
  if not failed then raise exception 'FAILED: student can read brands.contact_email'; end if;
  failed := false;
  begin
    perform * from public.admin_brands();
  exception when insufficient_privilege then failed := true;
  end;
  if not failed then raise exception 'FAILED: student can call admin_brands'; end if;
  ok := ok + 3;
  reset role;
  perform pg_temp.as_user(adm);
  select count(*) into n from public.admin_brands() where id = brand and contact_email = 'brand@example.test';
  if n <> 1 then raise exception 'FAILED: team cannot read the brand contact email'; end if;
  update public.brands set contact_email = 'new@example.test' where id = brand;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAILED: team cannot edit the brand contact email'; end if;
  ok := ok + 2;
  reset role;

  raise notice 'PRIVACY_MODERATION passed=%', ok;
end
$t$;

rollback;
