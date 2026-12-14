-- Havenly database schema for Supabase (Postgres)
--
-- SOURCE OF TRUTH: supabase/migrations/. This file is a running copy of those migrations, appended section by
-- section for reading; it is not guaranteed to rebuild the database on its own (see the 2026-12-12 backend review).
-- When this file and a migration disagree, the migration wins. Newest section: LIMITS AND OLD SURFACE (2026-12-14).

-- ==================== PROFILES ====================
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  display_name text not null,
  bio text,
  avatar_url text,
  -- Shown behind the avatar on the profile header; falls back to a fixed
  -- gradient when null, same fallback pattern as a missing avatar_url.
  cover_url text,
  university text,
  interests text[] default '{}',
  -- Daily activity streak — see bump_streak() below for how these advance.
  -- last_active_date is the UTC date it was last extended, matching the
  -- daily-pick feature's own day-boundary convention.
  current_streak int not null default 0,
  longest_streak int not null default 0,
  last_active_date date,
  has_completed_onboarding boolean not null default false,
  -- Lets a small set of trusted accounts manage events (create/delete) from
  -- inside the app. Defaults false; nobody has it except an explicit grant
  -- (see README.md's "Getting started" for how to set the first one).
  is_admin boolean not null default false,
  created_at timestamptz default now()
);
alter table profiles enable row level security;
create policy "Profiles are viewable by everyone" on profiles for select using (true);
create policy "Users can update their own profile" on profiles for update using (auth.uid() = id);
-- Row policy alone lets a user edit every column of their own row (including
-- is_admin and streaks), so updates are limited to editable columns and
-- direct inserts are closed (see 20261106100000_lock_down_profile_columns.sql).
revoke update on profiles from authenticated, anon;
grant update (username, display_name, bio, avatar_url, cover_url, university, interests, has_completed_onboarding) on profiles to authenticated;
revoke insert on profiles from authenticated, anon;
create policy "Users can insert their own profile" on profiles for insert with check (auth.uid() = id);

-- Called once per app session (see RootNavigator). security definer so a
-- client can't just set current_streak directly to whatever it wants via a
-- plain update — this is the only path that actually advances it, and the
-- day-by-day comparison here is what keeps it honest.
create or replace function public.bump_streak()
returns table (current_streak int, longest_streak int, is_new_day boolean)
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  today date := current_date;
  last_date date;
  streak int;
  longest int;
  new_day boolean := false;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select last_active_date, profiles.current_streak, profiles.longest_streak
    into last_date, streak, longest
    from profiles where id = uid;

  if last_date is null or last_date < today - 1 then
    -- First-ever activity, or a day (or more) was missed — restart at 1.
    streak := 1;
    new_day := true;
  elsif last_date = today - 1 then
    -- Picked up again the very next day — extend it.
    streak := streak + 1;
    new_day := true;
  elsif last_date = today then
    -- Already counted today; leave everything as-is.
    new_day := false;
  end if;

  if new_day then
    longest := greatest(longest, streak);
    update profiles set current_streak = streak, longest_streak = longest, last_active_date = today where id = uid;
  end if;

  return query select streak, longest, new_day;
end;
$$;

grant execute on function public.bump_streak() to authenticated;

-- Auto-create a profile row the moment someone signs up, so the app never has
-- an authenticated user with no matching profiles row. Runs as the table
-- owner (security definer) so it isn't blocked by the RLS policies above.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  base_username text;
  final_username text;
begin
  base_username := lower(regexp_replace(split_part(new.email, '@', 1), '[^a-zA-Z0-9_]', '', 'g'));
  if base_username = '' then
    base_username := 'user';
  end if;
  final_username := base_username || '_' || substr(new.id::text, 1, 6);

  insert into public.profiles (id, username, display_name, has_completed_onboarding)
  values (new.id, final_username, initcap(base_username), false);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Lets a signed-in user permanently delete their own account from Settings.
-- Runs as the table owner (security definer) because deleting from
-- auth.users needs privileges the authenticated role doesn't have — same
-- reason handle_new_user() needs it, just in reverse. Deleting the
-- auth.users row cascades to profiles and, from there, to every table that
-- references profiles(id) on delete cascade (posts, comments, likes, saved
-- posts, follows, blocks, community memberships, messages, read state).
-- Storage files (avatar, post images/videos) aren't touched by cascade —
-- the client removes those first, while its session can still write to
-- storage, before calling this.
-- Also clears the user's chat traces (messages, group membership, last_message):
-- see 20261106170000_account_deletion_cleans_chats.sql.
-- Also clears the user's chat traces (messages, group membership, last_message):
-- see 20261106170000_account_deletion_cleans_chats.sql and
-- 20261106180000_account_deletion_group_preview.sql.
create or replace function public.delete_own_account()
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  affected uuid[];
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  affected := array(select id from conversations where uid = any(participant_ids) or initiator_id = uid);

  delete from messages where sender_id = uid;

  update conversations
    set participant_ids = array_remove(participant_ids, uid),
        initiator_id = case when initiator_id = uid then null else initiator_id end
    where is_group and uid = any(participant_ids);
  delete from conversations where is_group and coalesce(array_length(participant_ids, 1), 0) < 2;

  update conversations c set
    last_message = (select m.body from messages m where m.conversation_id = c.id order by m.created_at desc limit 1),
    last_message_at = (select m.created_at from messages m where m.conversation_id = c.id order by m.created_at desc limit 1)
  where c.id = any(affected);

  delete from conversations c
    where not c.is_group and c.id = any(affected)
      and not exists (select 1 from messages m where m.conversation_id = c.id);

  delete from auth.users where id = uid;
end;
$$;
grant execute on function public.delete_own_account() to authenticated;

-- ==================== SAFETY: BLOCKING ====================
create table blocked_users (
  blocker_id uuid references profiles(id) on delete cascade,
  blocked_id uuid references profiles(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (blocker_id, blocked_id)
);
alter table blocked_users enable row level security;
create policy "Users can view their own blocks" on blocked_users for select using (auth.uid() = blocker_id);
create policy "Users can block others" on blocked_users for insert with check (auth.uid() = blocker_id);
create policy "Users can unblock others" on blocked_users for delete using (auth.uid() = blocker_id);

-- security definer because "Users can view their own blocks" only lets a
-- user see rows where they're the blocker — correct for privacy (you can't
-- casually query who's blocked you), but it means a plain RLS subquery
-- elsewhere couldn't see the other direction. This checks both directions
-- without needing to loosen blocked_users' own visibility.
create or replace function public.is_blocked_between(user_a uuid, user_b uuid)
returns boolean
language sql
security definer set search_path = public
stable
as $$
  select exists (
    select 1 from blocked_users
    where (blocker_id = user_a and blocked_id = user_b)
       or (blocker_id = user_b and blocked_id = user_a)
  );
$$;

grant execute on function public.is_blocked_between(uuid, uuid) to authenticated;

-- ==================== FOLLOWS ====================
-- Backs Profile's followers/following stats and (later) the PostDetail Follow
-- button and mutual-follow DM gating (PROJECT_BRIEF.md section 2, Messages).
create table follows (
  follower_id uuid references profiles(id) on delete cascade not null,
  following_id uuid references profiles(id) on delete cascade not null,
  created_at timestamptz default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);
alter table follows enable row level security;
create policy "Follows are viewable by everyone" on follows for select using (true);
create policy "Users can follow others" on follows for insert with check (auth.uid() = follower_id);
create policy "Users can unfollow" on follows for delete using (auth.uid() = follower_id);

-- "Users can unfollow" only lets a user delete rows where they're the
-- follower — correct for normal unfollowing, but it means blockUser()'s
-- plain client-side deletes can't remove the *other* direction (them
-- following you) when you block someone. security definer lets a block
-- cleanly remove both sides in one call, same pattern as is_blocked_between.
create or replace function public.unfollow_both_directions(user_a uuid, user_b uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is distinct from user_a and auth.uid() is distinct from user_b then
    raise exception 'Not authorized';
  end if;
  delete from follows
  where (follower_id = user_a and following_id = user_b)
     or (follower_id = user_b and following_id = user_a);
end;
$$;

grant execute on function public.unfollow_both_directions(uuid, uuid) to authenticated;

-- ==================== POSTS ====================
create table posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references profiles(id) on delete cascade not null,
  title text not null,
  body text,
  -- For a video post, image_url holds the generated poster/thumbnail frame
  -- (used anywhere a thumbnail already renders — Feed grid, Profile grid,
  -- Discover) and video_url holds the actual clip, played only from
  -- PostDetail. Client enforces a 60s cap at pick time.
  image_url text,
  video_url text,
  tag text not null,
  is_editorial boolean default false,
  like_count int default 0,
  comment_count int not null default 0,
  created_at timestamptz default now()
);
alter table posts enable row level security;
create policy "Posts are viewable unless blocked" on posts for select using (
  not public.is_blocked_between(auth.uid(), author_id)
);
create policy "Users can create their own posts" on posts for insert with check (auth.uid() = author_id);
create policy "Users can delete their own posts" on posts for delete using (auth.uid() = author_id);

-- No "update posts" policy: no screen ever edits a post after it's created
-- (likes go through toggle_post_like(), comment_count through a trigger,
-- both security definer). Leaving an unused, unscoped update policy around
-- would let any user set like_count/comment_count/is_editorial to whatever
-- they want on their own posts, since a plain "using (auth.uid() =
-- author_id)" doesn't restrict which columns change.

create table post_likes (
  post_id uuid references posts(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (post_id, user_id)
);
alter table post_likes enable row level security;
create policy "Likes are viewable by everyone" on post_likes for select using (true);
-- No client insert/delete policies: likes are written only by
-- toggle_post_like, and posts.like_count is kept by a trigger on this table
-- (see 20261106120000_like_count_by_trigger.sql).
revoke insert, update, delete on post_likes from authenticated, anon;

-- Atomically toggles a like: inserts/deletes the post_likes row and keeps
-- posts.like_count in sync in one transaction. security definer because the
-- "Users can update their own posts" RLS policy would otherwise block anyone
-- but the post's author from touching like_count.
create or replace function public.toggle_post_like(post_id_input uuid)
returns table (liked boolean, like_count int)
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  already_liked boolean;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select exists(select 1 from post_likes where post_id = post_id_input and user_id = uid) into already_liked;

  if already_liked then
    delete from post_likes where post_id = post_id_input and user_id = uid;
  else
    insert into post_likes (post_id, user_id) values (post_id_input, uid);
  end if;

  return query select not already_liked, posts.like_count from posts where posts.id = post_id_input;
end;
$$;

grant execute on function public.toggle_post_like(uuid) to authenticated;

-- posts.like_count follows the post_likes rows by trigger, so cascades
-- (account deletion) and every other write adjust it exactly once.
create or replace function public.sync_post_like_count()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    update posts set like_count = like_count + 1 where id = new.post_id;
  else
    update posts set like_count = greatest(like_count - 1, 0) where id = old.post_id;
  end if;
  return null;
end;
$$;

create trigger sync_post_like_count
  after insert or delete on post_likes
  for each row execute procedure public.sync_post_like_count();

-- ==================== COMMENTS ====================
create table comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid references posts(id) on delete cascade not null,
  author_id uuid references profiles(id) on delete cascade not null,
  body text not null,
  created_at timestamptz default now()
);
alter table comments enable row level security;
create policy "Comments are viewable unless blocked" on comments for select using (
  not public.is_blocked_between(auth.uid(), author_id)
);
create policy "Users can add comments" on comments for insert with check (auth.uid() = author_id);
create policy "Users can delete their own comments" on comments for delete using (auth.uid() = author_id);

-- Keeps posts.comment_count in sync regardless of insert/delete path.
-- security definer because "Users can update their own posts" would
-- otherwise block anyone but the post's author from touching this count.
create or replace function public.sync_post_comment_count()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    update posts set comment_count = comment_count + 1 where id = new.post_id;
  elsif tg_op = 'DELETE' then
    update posts set comment_count = greatest(comment_count - 1, 0) where id = old.post_id;
  end if;
  return null;
end;
$$;

create trigger on_comment_change
  after insert or delete on comments
  for each row execute procedure public.sync_post_comment_count();

-- ==================== NOTIFICATIONS ====================
-- No insert/update-by-authenticated policy for the general case: rows are
-- only ever created by the security-definer triggers below (never directly
-- by a client), so nobody can spoof a notification as coming from someone
-- else. The one client-writable path is marking your own read.
create table notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid references profiles(id) on delete cascade not null,
  actor_id uuid references profiles(id) on delete cascade not null,
  type text not null check (type in ('follow', 'like', 'comment', 'ping')),
  post_id uuid references posts(id) on delete cascade,
  comment_id uuid references comments(id) on delete cascade,
  -- Only set for type='ping' — see send_ping() further down, in the
  -- LOCATION section (check_ins has to exist first).
  check_in_id uuid,
  is_read boolean not null default false,
  created_at timestamptz default now()
);
alter table notifications enable row level security;
create policy "Users can view their own notifications" on notifications for select using (auth.uid() = recipient_id);
create policy "Users can mark their own notifications read" on notifications for update
  using (auth.uid() = recipient_id) with check (auth.uid() = recipient_id);
create index notifications_recipient_idx on notifications (recipient_id, created_at desc);

-- New follower. security definer because there's no insert policy letting
-- one user write a notifications row addressed to someone else.
create or replace function public.notify_on_follow()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into notifications (recipient_id, actor_id, type)
  values (new.following_id, new.follower_id, 'follow');
  return new;
end;
$$;

create trigger on_follow_notify
  after insert on follows
  for each row execute procedure public.notify_on_follow();

-- Unfollowing removes the earlier "started following you" notification
-- rather than leaving a stale one behind.
create or replace function public.remove_follow_notification()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  delete from notifications
  where type = 'follow' and recipient_id = old.following_id and actor_id = old.follower_id;
  return old;
end;
$$;

create trigger on_unfollow_notify
  after delete on follows
  for each row execute procedure public.remove_follow_notification();

-- Post like — skips self-likes, which would otherwise notify you every time
-- you like your own post.
create or replace function public.notify_on_like()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  author uuid;
begin
  select author_id into author from posts where id = new.post_id;
  if author is not null and author <> new.user_id then
    insert into notifications (recipient_id, actor_id, type, post_id)
    values (author, new.user_id, 'like', new.post_id);
  end if;
  return new;
end;
$$;

create trigger on_like_notify
  after insert on post_likes
  for each row execute procedure public.notify_on_like();

-- Unliking removes the earlier "liked your post" notification.
create or replace function public.remove_like_notification()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  delete from notifications
  where type = 'like' and post_id = old.post_id and actor_id = old.user_id;
  return old;
end;
$$;

create trigger on_unlike_notify
  after delete on post_likes
  for each row execute procedure public.remove_like_notification();

-- New comment — skips self-comments. No matching delete-cleanup trigger
-- needed: notifications.comment_id references comments(id) on delete
-- cascade, so deleting the comment removes the notification automatically.
create or replace function public.notify_on_comment()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  author uuid;
begin
  select author_id into author from posts where id = new.post_id;
  if author is not null and author <> new.author_id then
    insert into notifications (recipient_id, actor_id, type, post_id, comment_id)
    values (author, new.author_id, 'comment', new.post_id, new.id);
  end if;
  return new;
end;
$$;

create trigger on_comment_notify
  after insert on comments
  for each row execute procedure public.notify_on_comment();

-- ==================== SAVED POSTS ====================
create table saved_posts (
  user_id uuid references profiles(id) on delete cascade,
  post_id uuid references posts(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (user_id, post_id)
);
alter table saved_posts enable row level security;
create policy "Users can view their own saved posts" on saved_posts for select using (auth.uid() = user_id);
create policy "Users can save posts" on saved_posts for insert with check (auth.uid() = user_id);
create policy "Users can unsave posts" on saved_posts for delete using (auth.uid() = user_id);

-- ==================== COMMUNITIES ====================
create table communities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  emoji text not null,
  description text,
  category text not null check (category in ('interest', 'campus')),
  -- Only set for category='interest' communities — lets the Communities screen surface
  -- ones matching the interests a user picked in onboarding.
  related_interest text check (related_interest in (
    'cafes','fashion','nightlife','fitness','beach','study','travel','events','padel','beauty',
    'football','running','art','gaming'
  )),
  -- Only set for category='campus' communities — same personalization
  -- pattern as related_interest, matched against profiles.university.
  related_university text,
  member_count int default 0,
  created_at timestamptz default now()
);
alter table communities enable row level security;
create policy "Communities are viewable by everyone" on communities for select using (true);

create table community_members (
  community_id uuid references communities(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  joined_at timestamptz default now(),
  primary key (community_id, user_id)
);
alter table community_members enable row level security;
create policy "Memberships are viewable by everyone" on community_members for select using (true);
-- Campus communities are meant to be an authentic space for that specific
-- university's students, not open to anyone — you can still browse/see
-- every campus community, but can only join the one matching your own
-- profile.university. Interest communities (Padel, Cafés, etc.) stay open
-- to everyone.
create policy "Users can join communities" on community_members for insert with check (
  auth.uid() = user_id
  and (
    (select category from communities where id = community_id) = 'interest'
    or (select related_university from communities where id = community_id) = (select university from profiles where id = auth.uid())
  )
);
create policy "Users can leave communities" on community_members for delete using (auth.uid() = user_id);

-- Keeps communities.member_count in sync with actual joins/leaves. Existing
-- counts start from real joins (see 20261019120000_real_engagement_counts.sql,
-- which replaced invented seed numbers) and grow/shrink from there.
create or replace function public.sync_community_member_count()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    update communities set member_count = member_count + 1 where id = new.community_id;
  elsif tg_op = 'DELETE' then
    update communities set member_count = greatest(member_count - 1, 0) where id = old.community_id;
  end if;
  return null;
end;
$$;

create trigger on_community_member_change
  after insert or delete on community_members
  for each row execute procedure public.sync_community_member_count();

-- Lets a post optionally belong to a community, reusing the existing
-- post/comment/like system instead of building separate community
-- infrastructure. Nullable: most posts (editorial, general feed) belong to
-- no community. Posting into a community requires membership, enforced here
-- rather than just in the UI. (Column added here, after communities exists,
-- even though posts itself is defined earlier in this file.)
alter table posts add column community_id uuid references communities(id) on delete set null;

-- Optional place a post is about; the app links it to Maps (see 20261110100000_post_location.sql).
alter table posts add column location text check (location is null or char_length(location) <= 120);
create index posts_community_idx on posts (community_id, created_at);

-- is_editorial = false because editorial posts are only ever inserted
-- directly in the database (the original demo set from
-- 20260912160509_seed_editorial_posts.sql was removed in
-- 20261019140000_remove_demo_editorial_posts.sql),
-- never through the app — this closes the self-publish-as-editorial gap the
-- original comment on the first version of this policy above flagged as a
-- TODO but never enforced.
drop policy "Users can create their own posts" on posts;
create policy "Users can create their own posts" on posts for insert with check (
  auth.uid() = author_id
  and is_editorial = false
  and (
    community_id is null
    or exists (select 1 from community_members where community_id = posts.community_id and user_id = auth.uid())
  )
);

-- ==================== MESSAGING ====================
-- Message requests: a new conversation starts 'pending' and the recipient
-- must accept before a real back-and-forth chat opens. The initiator can
-- send their opening message(s) while pending (that's the "request"
-- content the recipient previews); the recipient cannot send anything
-- until they accept — enforced below at the RLS level, not just in the UI.
create table conversations (
  id uuid primary key default gen_random_uuid(),
  participant_ids uuid[] not null,
  last_message text,
  last_message_at timestamptz,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  -- on delete set null (not cascade): if the initiator later deletes their
  -- account, the conversation and the other participant's messages should
  -- survive — only this pointer needs to go null, same pattern as
  -- posts.community_id when a community disappears.
  initiator_id uuid references profiles(id) on delete set null,
  -- A group has no request/accept step the way an unsolicited 1:1 DM does
  -- (you're just added), so it's created directly at status='accepted' and
  -- stays there for its whole lifetime in this first version — no
  -- leave/kick yet, though any member can rename it or change its icon.
  -- name/icon_url are only ever set for groups; a 1:1's display name and
  -- photo are always just the other participant's.
  is_group boolean not null default false,
  name text,
  icon_url text,
  check (not is_group or status = 'accepted'),
  created_at timestamptz default now()
);
alter table conversations enable row level security;
create policy "Users can view their own conversations" on conversations for select using (auth.uid() = any(participant_ids));
-- Tightened in 20261106110000_harden_conversation_creation.sql: must be a
-- non-group, 'pending', exactly two distinct real people, no block, and no
-- existing 1:1 between them (a declined request can't be restarted).
create policy "Users can create conversations they're part of" on conversations for insert with check (
  not is_group
  and status = 'pending'
  and auth.uid() = initiator_id
  and array_length(participant_ids, 1) = 2
  and auth.uid() = any(participant_ids)
  and participant_ids[1] <> participant_ids[2]
  and (select count(*) from profiles p where p.id = any(participant_ids)) = 2
  and not public.is_blocked_between(participant_ids[1], participant_ids[2])
  and not exists (
    select 1 from conversations c
    where not c.is_group and c.participant_ids @> participant_ids and c.participant_ids <@ participant_ids
  )
);
-- Additive, not a replacement for the policy above: its is_blocked_between
-- check only makes sense for a 2-person DM and would misfire against
-- arbitrary array positions in a group, so groups get their own policy
-- instead of trying to make one expression cover both shapes. Blocking
-- isn't enforced for groups at all here — same as most chat apps, being
-- blocked by someone doesn't remove you from a group you're both in, it
-- only affects 1:1 DMs and post/comment visibility.
-- Consent: you can only add people you follow and who follow you back, and
-- neither side may have blocked the other (20261106150000_group_chat_consent.sql).
create or replace function public.can_add_to_group(adder uuid, member uuid)
returns boolean
language sql
security definer set search_path = public
stable
as $$
  select not public.is_blocked_between(adder, member)
    and exists (select 1 from follows where follower_id = adder and following_id = member)
    and exists (select 1 from follows where follower_id = member and following_id = adder);
$$;
grant execute on function public.can_add_to_group(uuid, uuid) to authenticated;

create policy "Users can create groups they're part of" on conversations for insert with check (
  is_group
  and auth.uid() = any(participant_ids)
  and auth.uid() = initiator_id
  and status = 'accepted'
  and array_length(participant_ids, 1) >= 3
  and (select count(distinct m) from unnest(participant_ids) m) = array_length(participant_ids, 1)
  and (select count(*) from profiles p where p.id = any(participant_ids)) = array_length(participant_ids, 1)
  and not exists (
    select 1 from unnest(participant_ids) m
    where m <> auth.uid() and not public.can_add_to_group(auth.uid(), m)
  )
);
-- Column-scoped: ChatScreen only ever updates status, last_message and
-- last_message_at, never participant_ids or initiator_id. Without this
-- grant, either participant could add an uninvited third person into
-- participant_ids and hand them live read access to the whole message
-- history via the select policy above. The with check also stops the
-- initiator from self-accepting/declining their own pending request — only
-- the recipient should be able to move status off 'pending', matching what
-- the UI already only shows them (ChatScreen's isPending && !isInitiator).
revoke update on conversations from authenticated;
grant update (status, last_message, last_message_at) on conversations to authenticated;
create policy "Participants can update conversation status" on conversations for update
  using (auth.uid() = any(participant_ids))
  with check (
    auth.uid() = any(participant_ids)
    and (status = 'pending' or auth.uid() <> initiator_id)
  );
-- Also additive. The policy above has a with-check of (status = 'pending'
-- or auth.uid() <> initiator_id) — for a group, status is permanently
-- 'accepted' and the creator (who IS the initiator) needs to update
-- last_message/last_message_at when they send, which that expression would
-- otherwise block. Scoping a second policy to is_group sidesteps that
-- without touching the 1:1 policy at all.
create policy "Group participants can update conversation" on conversations for update
  using (is_group and auth.uid() = any(participant_ids))
  with check (is_group and auth.uid() = any(participant_ids) and status = 'accepted');
-- icon_url/name weren't in the column-scoped grant above — needed so a
-- group member can actually rename a group or set its icon from the
-- client. The policy above already allows any current member to write
-- these once granted; it doesn't restrict which columns, only the GRANT
-- does that.
grant update (icon_url, name) on conversations to authenticated;

create table messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references conversations(id) on delete cascade not null,
  sender_id uuid references profiles(id) on delete cascade not null,
  body text not null,
  created_at timestamptz default now()
);
alter table messages enable row level security;
create policy "Users can view messages in their conversations" on messages for select using (
  exists (select 1 from conversations where conversations.id = messages.conversation_id and auth.uid() = any(conversations.participant_ids))
);
create policy "Users can send messages in their conversations" on messages for insert with check (
  auth.uid() = sender_id and exists (
    select 1 from conversations c where c.id = messages.conversation_id
      and auth.uid() = any(c.participant_ids)
      and (c.status = 'accepted' or (c.status = 'pending' and c.initiator_id = auth.uid()))
      and not public.is_blocked_between(c.participant_ids[1], c.participant_ids[2])
  )
);
-- Same reasoning as the conversations insert policy above — the policy
-- above's is_blocked_between check only makes sense for 2-person
-- participant_ids, so groups get their own additive policy.
create policy "Group participants can send messages" on messages for insert with check (
  auth.uid() = sender_id and exists (
    select 1 from conversations c where c.id = messages.conversation_id and c.is_group and auth.uid() = any(c.participant_ids)
  )
);

-- Lets a message carry a post alongside (or instead of) its own text, so
-- "Send to" can drop a post into a DM as a tappable preview card rather
-- than just a plain-text link. on delete set null (not cascade): if the
-- shared post is later deleted, the message itself should survive — it
-- just falls back to reading as a plain-text message, same reasoning as
-- conversations.initiator_id.
alter table messages add column shared_post_id uuid references posts(id) on delete set null;

-- Tracks the last time each user viewed each conversation, so Inbox can show
-- a real per-thread unread indicator (and the nav bar a real unread dot).
create table conversation_reads (
  conversation_id uuid references conversations(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
alter table conversation_reads enable row level security;
create policy "Users can view their own read state" on conversation_reads for select using (auth.uid() = user_id);
create policy "Users can set their own read state" on conversation_reads for insert with check (auth.uid() = user_id);
create policy "Users can update their own read state" on conversation_reads for update using (auth.uid() = user_id);

-- Lets someone remove a conversation from just their own Inbox without
-- deleting it for the other participant(s) — the same "delete conversation"
-- behavior WhatsApp/iMessage use: it disappears from your list, but a new
-- message reappears it, since that's activity you'd want to see again.
-- Mirrors conversation_reads' shape (a small per-user marker table) rather
-- than adding a column to conversations, since conversations has no
-- per-user row to attach one to (participant_ids is a plain array).
create table conversation_hidden_for (
  conversation_id uuid references conversations(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  hidden_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
alter table conversation_hidden_for enable row level security;
create policy "Users can view their own hidden conversations" on conversation_hidden_for for select using (auth.uid() = user_id);
create policy "Users can hide their own conversations" on conversation_hidden_for for insert with check (auth.uid() = user_id);
create policy "Users can update their own hide marker" on conversation_hidden_for for update using (auth.uid() = user_id);
-- Un-hiding (e.g. if this is ever exposed as an explicit "undo") just
-- deletes the row — no separate policy needed beyond owning the row.
create policy "Users can un-hide their own conversations" on conversation_hidden_for for delete using (auth.uid() = user_id);

-- Postgres tables are NOT broadcast to Supabase Realtime unless explicitly
-- added here — required for ChatScreen's live message/status subscriptions
-- and the Inbox/nav-bar unread indicators to actually receive events.
alter publication supabase_realtime add table messages;
alter publication supabase_realtime add table conversations;
alter publication supabase_realtime add table conversation_reads;
-- Same reasoning as above — needed for the nav bar's notifications badge to
-- update live.
alter publication supabase_realtime add table notifications;

-- ==================== EVENTS ====================
-- Editorial-only, same reasoning as posts.is_editorial: there's no insert
-- policy for authenticated users at all, so the only way a row gets in is a
-- migration seeding it server-side.
create table events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  location text not null,
  tag text not null,
  event_date timestamptz not null,
  -- Nullable — lets an event be pinned on the map, but doesn't require it
  -- (older/editorial rows just don't appear there).
  latitude double precision,
  longitude double precision,
  created_at timestamptz default now()
);
alter table events enable row level security;
create policy "Events are viewable by everyone" on events for select using (true);
create policy "Admins can create events" on events for insert with check (
  exists (select 1 from profiles where id = auth.uid() and is_admin = true)
);
create policy "Admins can delete events" on events for delete using (
  exists (select 1 from profiles where id = auth.uid() and is_admin = true)
);

-- ==================== BRAND OFFERS ====================
-- Phase one of monetization: brands are invoiced manually outside the app
-- (no Stripe yet), so there's no brand login or self-serve posting — an
-- admin creates the brand and its offers, same admin-only pattern already
-- used for events. Streak-gated: an offer only becomes claimable once a
-- user's current_streak meets min_streak.

create table brands (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  logo_url text,
  category text not null,
  description text,
  contact_email text,
  is_active boolean not null default true,
  created_at timestamptz default now()
);
alter table brands enable row level security;
create policy "Brands are viewable by everyone" on brands for select using (true);
create policy "Admins can create brands" on brands for insert with check (
  exists (select 1 from profiles where id = auth.uid() and is_admin = true)
);
create policy "Admins can update brands" on brands for update using (
  exists (select 1 from profiles where id = auth.uid() and is_admin = true)
);
create policy "Admins can delete brands" on brands for delete using (
  exists (select 1 from profiles where id = auth.uid() and is_admin = true)
);

create table offers (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid references brands(id) on delete cascade not null,
  title text not null,
  description text,
  image_url text,
  -- Free text ("20% off", "Free drink with any meal") rather than a
  -- structured discount type — simpler for a manually-curated v1, and
  -- brands' real offers rarely fit one clean shape anyway.
  discount_label text not null,
  -- 0 = open to everyone; a real streak requirement gates it behind
  -- current_streak, checked server-side in claim_offer() below.
  min_streak int not null default 0,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  is_active boolean not null default true,
  -- Nullable — lets an offer be pinned on the map and sorted by distance,
  -- but doesn't require it (an app-wide/online offer just has none).
  latitude double precision,
  longitude double precision,
  address text,
  created_at timestamptz default now()
);
alter table offers enable row level security;
create policy "Offers are viewable by everyone" on offers for select using (true);
create policy "Admins can create offers" on offers for insert with check (
  exists (select 1 from profiles where id = auth.uid() and is_admin = true)
);
create policy "Admins can update offers" on offers for update using (
  exists (select 1 from profiles where id = auth.uid() and is_admin = true)
);
create policy "Admins can delete offers" on offers for delete using (
  exists (select 1 from profiles where id = auth.uid() and is_admin = true)
);

-- One claim per user per offer — claiming again just returns the same
-- code (see claim_offer()) rather than erroring, so a retry after a flaky
-- request doesn't need special-casing on the client.
create table offer_claims (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid references offers(id) on delete cascade not null,
  user_id uuid references profiles(id) on delete cascade not null,
  code text not null,
  claimed_at timestamptz default now(),
  -- Not written from the client anywhere yet — a place for a future
  -- "mark as redeemed" reconciliation step once brands have any way to
  -- report back, manual or otherwise.
  redeemed_at timestamptz,
  unique (offer_id, user_id)
);
alter table offer_claims enable row level security;
create policy "Users can view their own claims" on offer_claims for select using (auth.uid() = user_id);
-- No insert policy for authenticated — claim_offer() is the only path in,
-- since eligibility (streak, active window) needs server-side
-- verification, not just a client-side check before the insert.

-- Verifies eligibility and returns a redemption code — generates a new one
-- on first claim, or returns the existing one on a repeat call so this is
-- safe to retry.
create or replace function public.claim_offer(offer_id_input uuid)
returns table (code text, already_claimed boolean)
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  offer_row offers%rowtype;
  user_streak int;
  existing_code text;
  new_code text;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into offer_row from offers where id = offer_id_input;
  if offer_row.id is null or not offer_row.is_active then
    raise exception 'This offer is not available.';
  end if;
  if offer_row.starts_at > now() then
    raise exception 'This offer isn''t live yet.';
  end if;
  if offer_row.ends_at is not null and offer_row.ends_at < now() then
    raise exception 'This offer has expired.';
  end if;

  select current_streak into user_streak from profiles where id = uid;
  if coalesce(user_streak, 0) < offer_row.min_streak then
    raise exception 'You need a %-day streak to unlock this.', offer_row.min_streak;
  end if;

  select oc.code into existing_code from offer_claims oc where oc.offer_id = offer_id_input and oc.user_id = uid;
  if existing_code is not null then
    return query select existing_code, true;
    return;
  end if;

  -- Short, human-typeable code — a staff member reads it off the user's
  -- screen for a manual reconciliation with the brand, no scanner needed.
  new_code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
  insert into offer_claims (offer_id, user_id, code) values (offer_id_input, uid, new_code);

  return query select new_code, false;
end;
$$;

grant execute on function public.claim_offer(uuid) to authenticated;

-- ==================== LOCATION ====================
-- A check-in is a deliberate, expiring "I'm here right now" — never
-- continuous/ambient GPS tracking. Defaults to a 4-hour lifetime so stale
-- check-ins don't linger; a user can also delete their own early.
create table check_ins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete cascade not null,
  place_type text not null check (place_type in ('offer', 'event')),
  place_id uuid not null,
  created_at timestamptz default now(),
  expires_at timestamptz not null default (now() + interval '4 hours')
);

-- Who's allowed to see whose check-ins — deliberately tighter than
-- "followers", since following here is one-directional and doesn't imply
-- any real-world trust (anyone can follow anyone). Visible only to: the
-- user themself, a mutual follow (both sides follow each other), a fellow
-- member of a group chat they're both in, or a fellow member of the same
-- community. security definer + stable, same reasoning and shape as
-- is_blocked_between — the RLS policy below needs this to read
-- follows/conversations/community_members regardless of whose row it's
-- evaluating.
create or replace function public.can_see_checkin(viewer uuid, target uuid)
returns boolean
language sql
security definer set search_path = public
stable
as $$
  select
    viewer = target
    or (
      exists (select 1 from follows where follower_id = viewer and following_id = target)
      and exists (select 1 from follows where follower_id = target and following_id = viewer)
    )
    or exists (
      select 1 from conversations c
      where c.is_group and viewer = any(c.participant_ids) and target = any(c.participant_ids)
    )
    or exists (
      select 1 from community_members cm1 join community_members cm2 on cm1.community_id = cm2.community_id
      where cm1.user_id = viewer and cm2.user_id = target
    );
$$;
grant execute on function public.can_see_checkin(uuid, uuid) to authenticated;

alter table check_ins enable row level security;
create policy "Users can view check-ins they're allowed to see" on check_ins for select using (
  expires_at > now() and public.can_see_checkin(auth.uid(), user_id)
);
create policy "Users can create their own check-ins" on check_ins for insert with check (auth.uid() = user_id);
create policy "Users can delete their own check-ins" on check_ins for delete using (auth.uid() = user_id);
create index check_ins_place_idx on check_ins (place_type, place_id);

-- notifications.check_in_id couldn't reference this table until now, since
-- check_ins didn't exist yet when notifications was created above.
alter table notifications add constraint notifications_check_in_id_fkey
  foreign key (check_in_id) references check_ins(id) on delete cascade;

-- A ping is a deliberate nudge ("come join me"), not automatic like
-- follow/like/comment notifications — there's no trigger here, just an RPC
-- a user calls directly. It reuses the notifications table (a new type)
-- rather than a parallel one, so it shows up in the same list with the
-- same read-state handling. Re-verifies visibility server-side rather than
-- trusting that the client only shows a Ping button where it should —
-- same reasoning as claim_offer() re-checking streak eligibility itself.
create or replace function public.send_ping(check_in_id_input uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  target_id uuid;
  checkin_expires timestamptz;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select user_id, expires_at into target_id, checkin_expires from check_ins where id = check_in_id_input;
  if target_id is null then
    raise exception 'This check-in no longer exists.';
  end if;
  if checkin_expires < now() then
    raise exception 'This check-in has expired.';
  end if;
  if target_id = uid then
    raise exception 'You can''t ping yourself.';
  end if;
  if not public.can_see_checkin(uid, target_id) then
    raise exception 'You can''t ping this person.';
  end if;

  insert into notifications (recipient_id, actor_id, type, check_in_id) values (target_id, uid, 'ping', check_in_id_input);
end;
$$;

grant execute on function public.send_ping(uuid) to authenticated;

-- "I'm down to go" — a lighter-weight, forward-looking signal than a
-- check-in: you haven't arrived yet, you're just saying you'd go. Same
-- visibility rule as check-ins (mutual follows + shared groups/communities),
-- reusing can_see_checkin() since the trust relationship is identical.
create table interests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete cascade not null,
  place_type text not null check (place_type in ('offer', 'event')),
  place_id uuid not null,
  created_at timestamptz default now(),
  unique (user_id, place_type, place_id)
);

alter table interests enable row level security;
-- Public, not can_see_checkin()-restricted: events' pre-existing "interested"
-- count (Discover's heart button, e.g. "42 interested") shares this table
-- and has always been visible to everyone, not just the viewer's own
-- network. "I'm down to go" is a forward-looking intent, not a real-time
-- location, so treating it like a check-in's tighter visibility isn't
-- warranted here.
create policy "Interest is viewable by everyone" on interests for select using (true);
create policy "Users can mark their own interest" on interests for insert with check (auth.uid() = user_id);
create policy "Users can remove their own interest" on interests for delete using (auth.uid() = user_id);
create index interests_place_idx on interests (place_type, place_id);

-- Lets the Map screen react to new/removed check-ins and interest toggles
-- live instead of only on reopen — same reasoning as the messages/
-- conversations/notifications publication statements above (search doesn't
-- find them grouped there since check_ins/interests aren't defined until
-- here).
alter publication supabase_realtime add table check_ins;
alter publication supabase_realtime add table interests;
-- A DELETE's "old record" only carries primary-key columns by default —
-- check_ins.id is the primary key, so its deletes are fine as-is, but
-- interests.place_type/place_id aren't part of its primary key (just id
-- is), and the map needs both to know which pin's count to recompute.
alter table interests replica identity full;

-- Atomically toggles a user's interest in an offer or event — replaces the
-- old event-only toggle_event_interest() now that offers and events share
-- one interests table. security definer since a plain client-side
-- delete-then-insert (the original client-side toggleInterest()) has a
-- real, if small, race window between two rapid taps.
create or replace function public.toggle_interest(place_type_input text, place_id_input uuid)
returns table (interested boolean)
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  already_interested boolean;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select exists(
    select 1 from interests where place_type = place_type_input and place_id = place_id_input and user_id = uid
  ) into already_interested;

  if already_interested then
    delete from interests where place_type = place_type_input and place_id = place_id_input and user_id = uid;
  else
    insert into interests (user_id, place_type, place_id) values (uid, place_type_input, place_id_input);
  end if;

  return query select not already_interested;
end;
$$;
grant execute on function public.toggle_interest(text, uuid) to authenticated;

-- ==================== SAFETY: REPORTING ====================
create table reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references profiles(id) on delete cascade,
  target_type text not null check (target_type in ('post','user','message','community')),
  target_id uuid not null,
  reason text not null,
  status text default 'pending' check (status in ('pending','reviewed','actioned','dismissed')),
  created_at timestamptz default now()
);
alter table reports enable row level security;
create policy "Users can create reports" on reports for insert with check (auth.uid() = reporter_id);
create policy "Users can view their own reports" on reports for select using (auth.uid() = reporter_id);

-- ==================== INDEXES ====================
create index posts_created_at_idx on posts (created_at desc);
create index posts_author_idx on posts (author_id);
create index messages_conversation_idx on messages (conversation_id, created_at);
create index follows_follower_idx on follows (follower_id);
create index follows_following_idx on follows (following_id);
create index comments_post_idx on comments (post_id, created_at);
create index saved_posts_user_idx on saved_posts (user_id);
create index events_date_idx on events (event_date);
create index event_interests_user_idx on event_interests (user_id);
create index event_interests_event_idx on event_interests (event_id);

-- ==================== STORAGE ====================
-- Path convention for both buckets: <user_id>/<filename>, checked against
-- auth.uid() via storage.foldername(name)[1].
insert into storage.buckets (id, name, public) values ('post-images', 'post-images', true)
on conflict (id) do nothing;
create policy "Post images are publicly viewable" on storage.objects for select using (bucket_id = 'post-images');
create policy "Users can upload their own post images" on storage.objects for insert with check (
  bucket_id = 'post-images' and auth.uid()::text = (storage.foldername(name))[1]
);
create policy "Users can delete their own post images" on storage.objects for delete using (
  bucket_id = 'post-images' and auth.uid()::text = (storage.foldername(name))[1]
);

-- file_size_limit is a backstop against an unexpectedly high-bitrate file
-- slipping past the client's 60s duration cap, not the primary cost control.
insert into storage.buckets (id, name, public, file_size_limit) values ('post-videos', 'post-videos', true, 104857600)
on conflict (id) do nothing;
create policy "Post videos are publicly viewable" on storage.objects for select using (bucket_id = 'post-videos');
create policy "Users can upload their own post videos" on storage.objects for insert with check (
  bucket_id = 'post-videos' and auth.uid()::text = (storage.foldername(name))[1]
);
create policy "Users can delete their own post videos" on storage.objects for delete using (
  bucket_id = 'post-videos' and auth.uid()::text = (storage.foldername(name))[1]
);

-- Separate from post-images (one profile photo per user vs. many post
-- photos) even though the RLS pattern is identical.
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true)
on conflict (id) do nothing;
create policy "Avatars are publicly viewable" on storage.objects for select using (bucket_id = 'avatars');
create policy "Users can upload their own avatar" on storage.objects for insert with check (
  bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]
);
create policy "Users can update their own avatar" on storage.objects for update using (
  bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]
);
create policy "Users can delete their own avatar" on storage.objects for delete using (
  bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]
);

-- Same bucket/RLS shape as avatars — one cover photo per user, folder-scoped
-- to their own uid so the insert/update/delete policies can check it.
insert into storage.buckets (id, name, public) values ('covers', 'covers', true)
on conflict (id) do nothing;
create policy "Covers are publicly viewable" on storage.objects for select using (bucket_id = 'covers');
create policy "Users can upload their own cover" on storage.objects for insert with check (
  bucket_id = 'covers' and auth.uid()::text = (storage.foldername(name))[1]
);
create policy "Users can update their own cover" on storage.objects for update using (
  bucket_id = 'covers' and auth.uid()::text = (storage.foldername(name))[1]
);
create policy "Users can delete their own cover" on storage.objects for delete using (
  bucket_id = 'covers' and auth.uid()::text = (storage.foldername(name))[1]
);

-- Different shape from avatars/covers: those are folder-scoped by the
-- owning user's own uid, but a group icon has no single owner — any
-- current member should be able to set it. Objects are stored at
-- "<conversation_id>/<file>", so the check is membership in that specific
-- group rather than auth.uid() matching the folder name.
--
-- storage.objects.name is schema-qualified below rather than bare `name` —
-- conversations also has its own `name` column (the group's display name),
-- and inside this subquery a bare `name` resolves to the nearer c.name
-- instead of the file path, silently rejecting every upload.
insert into storage.buckets (id, name, public) values ('group-icons', 'group-icons', true)
on conflict (id) do nothing;
create policy "Group icons are publicly viewable" on storage.objects for select using (bucket_id = 'group-icons');
create policy "Group members can upload a group icon" on storage.objects for insert with check (
  bucket_id = 'group-icons' and exists (
    select 1 from conversations c where c.id::text = (storage.foldername(storage.objects.name))[1]
      and c.is_group and auth.uid() = any(c.participant_ids)
  )
);
create policy "Group members can update a group icon" on storage.objects for update using (
  bucket_id = 'group-icons' and exists (
    select 1 from conversations c where c.id::text = (storage.foldername(storage.objects.name))[1]
      and c.is_group and auth.uid() = any(c.participant_ids)
  )
);
create policy "Group members can delete a group icon" on storage.objects for delete using (
  bucket_id = 'group-icons' and exists (
    select 1 from conversations c where c.id::text = (storage.foldername(storage.objects.name))[1]
      and c.is_group and auth.uid() = any(c.participant_ids)
  )
);

-- ==================== STUDENT HOUSING ====================
-- Havenly refers students to partner student residences, which pay a
-- referral fee per student who signs. Havenly never signs the tenancy
-- itself — the residence contracts directly with the student — so the app
-- only needs listings, enquiries, and a pipeline to track what each
-- residence owes. Listings are added by the Havenly team (admin-only
-- writes, same pattern as brands/offers); there's no provider login yet.

create or replace function public.is_admin()
returns boolean
language sql
security definer set search_path = public
stable
as $$
  select exists (select 1 from profiles where id = auth.uid() and is_admin = true);
$$;
grant execute on function public.is_admin() to authenticated;

create table residences (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  -- The operator or licensed agency the student actually contracts with.
  provider_name text not null,
  description text,
  -- Neighbourhood students search by, e.g. "Dubai International Academic City".
  area text not null,
  address text,
  latitude double precision,
  longitude double precision,
  photo_urls text[] not null default '{}',
  amenities text[] not null default '{}',
  -- Names from the app's UNIVERSITIES list, curated by the team rather
  -- than computed from coordinates — "near" for a student means a short
  -- commute or a shuttle, which straight-line distance doesn't capture.
  nearby_universities text[] not null default '{}',
  gender_policy text not null default 'mixed' check (gender_policy in ('mixed', 'female_only', 'male_only')),
  is_active boolean not null default true,
  created_at timestamptz default now(),
  -- What kind of place this is. Only a whole home has a bedroom count (1 to 3).
  listing_type text not null default 'residence'
    check (listing_type in ('residence', 'shared_room', 'private_room', 'studio', 'home')),
  bedrooms int,
  -- Costs on top of rent, whole AED. Null means none.
  deposit_aed int check (deposit_aed is null or deposit_aed >= 0),
  move_in_fee_aed int check (move_in_fee_aed is null or move_in_fee_aed >= 0),
  -- Set by the Havenly team after checking the place.
  is_verified boolean not null default false,
  verified_at timestamptz,
  permit_number text check (permit_number is null or char_length(permit_number) <= 40),
  -- Bills: true = in the rent, false = not, null = not stated. The estimate is monthly, for the whole listing.
  bills_included boolean,
  bills_min_aed int check (bills_min_aed is null or bills_min_aed >= 0),
  bills_max_aed int check (bills_max_aed is null or bills_max_aed >= 0),
  -- Student offers on the listing; student_rate_aed is the discounted rent per MONTH.
  student_deal_types text[] not null default '{}'
    check (student_deal_types <@ array['student_rate', 'deposit_waived', 'fees_waived', 'free_first_month', 'group_discount']::text[]),
  student_rate_aed int check (student_rate_aed is null or student_rate_aed > 0),
  -- Other students already living there (rooms); null when unknown.
  housemates int check (housemates is null or housemates between 0 and 10),
  -- [{"university": "...", "minutes": 18, "mode": "bus"}], curated by the team.
  commutes jsonb not null default '[]'::jsonb check (jsonb_typeof(commutes) = 'array'),
  constraint residences_bills_range check (
    (bills_min_aed is null) = (bills_max_aed is null)
    and (bills_min_aed is null or bills_max_aed >= bills_min_aed)
  ),
  constraint residences_bedrooms_match_type check (
    (listing_type = 'home' and bedrooms is not null and bedrooms between 1 and 3)
    or (listing_type <> 'home' and bedrooms is null)
  )
);
alter table residences enable row level security;
create policy "Active residences are viewable by everyone" on residences for select using (is_active or public.is_admin());
create policy "Admins can create residences" on residences for insert with check (public.is_admin());
create policy "Admins can update residences" on residences for update using (public.is_admin());
create policy "Admins can delete residences" on residences for delete using (public.is_admin());

create table room_types (
  id uuid primary key default gen_random_uuid(),
  residence_id uuid references residences(id) on delete cascade not null,
  name text not null,
  price_aed integer not null check (price_aed > 0),
  billing_period text not null check (billing_period in ('year', 'semester', 'month')),
  occupancy int not null default 1 check (occupancy between 1 and 6),
  is_available boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz default now()
);
alter table room_types enable row level security;
-- A room is visible only when its listing is (the residences policy shows active listings, and admins all).
create policy "Room types follow their listing's visibility" on room_types for select using (
  exists (select 1 from residences r where r.id = room_types.residence_id)
);
create policy "Admins can create room types" on room_types for insert with check (public.is_admin());
create policy "Admins can update room types" on room_types for update using (public.is_admin());
create policy "Admins can delete room types" on room_types for delete using (public.is_admin());
create index room_types_residence_idx on room_types (residence_id);

-- Commercial terms live apart from residences so students (who can read
-- every residence row) never see the fee or the partner's contacts.
create table residence_partner_terms (
  residence_id uuid primary key references residences(id) on delete cascade,
  referral_fee_percent numeric(5, 2) not null check (referral_fee_percent >= 0 and referral_fee_percent <= 100),
  contact_name text,
  contact_email text,
  contact_phone text,
  notes text,
  updated_at timestamptz default now()
);
alter table residence_partner_terms enable row level security;
create policy "Admins can view partner terms" on residence_partner_terms for select using (public.is_admin());
create policy "Admins can create partner terms" on residence_partner_terms for insert with check (public.is_admin());
create policy "Admins can update partner terms" on residence_partner_terms for update using (public.is_admin());
create policy "Admins can delete partner terms" on residence_partner_terms for delete using (public.is_admin());

create table saved_residences (
  user_id uuid references profiles(id) on delete cascade,
  residence_id uuid references residences(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (user_id, residence_id)
);
alter table saved_residences enable row level security;
create policy "Users can view their saved residences" on saved_residences for select using (auth.uid() = user_id);
create policy "Users can save residences" on saved_residences for insert with check (auth.uid() = user_id);
create policy "Users can unsave residences" on saved_residences for delete using (auth.uid() = user_id);

create table housing_enquiries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete cascade not null,
  residence_id uuid references residences(id) on delete cascade not null,
  room_type_id uuid references room_types(id) on delete set null,
  kind text not null check (kind in ('question', 'viewing')),
  -- Always the first of a month — students plan around a term start, not
  -- an exact day.
  move_in_month date not null,
  duration_months int not null check (duration_months between 1 and 24),
  budget_aed int check (budget_aed > 0),
  -- The residence needs a way to reach the student, and Supabase auth
  -- emails aren't readable from the client — so the student gives one here.
  contact_phone text not null,
  message text,
  preferred_viewing text,
  status text not null default 'new' check (status in ('new', 'contacted', 'viewing_booked', 'signed', 'lost')),
  contract_value_aed numeric(12, 2) check (contract_value_aed > 0),
  -- Snapshotted when the enquiry is marked signed, so a later change to a
  -- residence's fee % never rewrites what an existing deal is owed.
  referral_fee_aed numeric(12, 2),
  fee_paid_at timestamptz,
  status_updated_at timestamptz default now(),
  created_at timestamptz default now()
);
alter table housing_enquiries enable row level security;
create policy "Users can view their own enquiries, admins all" on housing_enquiries for select using (
  auth.uid() = user_id or public.is_admin()
);
-- A student can only ever create a fresh enquiry — status and money fields
-- are set exclusively through the admin RPCs below.
create policy "Users can create their own enquiries" on housing_enquiries for insert with check (
  auth.uid() = user_id and status = 'new' and contract_value_aed is null
  and referral_fee_aed is null and fee_paid_at is null
);
create index housing_enquiries_user_idx on housing_enquiries (user_id);
create index housing_enquiries_status_idx on housing_enquiries (status);

-- Moves an enquiry through the pipeline. Marking it signed requires the
-- contract value and computes the referral fee from the residence's
-- current terms; moving it off 'signed' clears both so the totals stay true.
-- Signed deals keep their money record: see 20261106140000_protect_signed_deal_money.sql.
create or replace function public.set_enquiry_status(
  enquiry_id_input uuid,
  status_input text,
  contract_value_input numeric default null
)
returns housing_enquiries
language plpgsql
security definer set search_path = public
as $$
declare
  enquiry housing_enquiries%rowtype;
  fee_percent numeric;
  new_fee numeric;
begin
  if not public.is_admin() then
    raise exception 'Only the Havenly team can update enquiries.';
  end if;
  if status_input not in ('new', 'contacted', 'viewing_booked', 'signed', 'lost') then
    raise exception 'Unknown status: %', status_input;
  end if;

  select * into enquiry from housing_enquiries where id = enquiry_id_input;
  if enquiry.id is null then
    raise exception 'This enquiry no longer exists.';
  end if;

  if status_input = 'signed' then
    if contract_value_input is null or contract_value_input <= 0 then
      raise exception 'Enter the contract value to mark this as signed.';
    end if;

    if enquiry.status = 'signed' and enquiry.referral_fee_aed is not null and enquiry.contract_value_aed is not null then
      -- Already signed: keep the fee as snapshotted unless the contract
      -- value itself changed, and then only at the rate it was signed at.
      if contract_value_input = enquiry.contract_value_aed then
        new_fee := enquiry.referral_fee_aed;
      else
        if enquiry.fee_paid_at is not null then
          raise exception 'This deal''s fee is marked as paid, so its contract value can''t be changed. Mark the fee as unpaid first.';
        end if;
        new_fee := round(contract_value_input * enquiry.referral_fee_aed / enquiry.contract_value_aed, 2);
      end if;
    else
      select referral_fee_percent into fee_percent from residence_partner_terms where residence_id = enquiry.residence_id;
      if fee_percent is null then
        raise exception 'Set this residence''s referral fee percentage first.';
      end if;
      new_fee := round(contract_value_input * fee_percent / 100, 2);
    end if;

    update housing_enquiries set
      status = 'signed',
      contract_value_aed = contract_value_input,
      referral_fee_aed = new_fee,
      status_updated_at = now()
    where id = enquiry_id_input
    returning * into enquiry;
  else
    if enquiry.status = 'signed' and enquiry.fee_paid_at is not null then
      raise exception 'This deal is signed and its fee is marked as paid. Mark the fee as unpaid before changing the status.';
    end if;
    update housing_enquiries set
      status = status_input,
      contract_value_aed = null,
      referral_fee_aed = null,
      fee_paid_at = null,
      status_updated_at = now()
    where id = enquiry_id_input
    returning * into enquiry;
  end if;

  return enquiry;
end;
$$;
grant execute on function public.set_enquiry_status(uuid, text, numeric) to authenticated;

create or replace function public.set_referral_fee_paid(enquiry_id_input uuid, paid boolean)
returns housing_enquiries
language plpgsql
security definer set search_path = public
as $$
declare
  enquiry housing_enquiries%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Only the Havenly team can update enquiries.';
  end if;
  update housing_enquiries set fee_paid_at = case when paid then now() else null end
  where id = enquiry_id_input and status = 'signed'
  returning * into enquiry;
  if enquiry.id is null then
    raise exception 'Only a signed enquiry can be marked as paid.';
  end if;
  return enquiry;
end;
$$;
grant execute on function public.set_referral_fee_paid(uuid, boolean) to authenticated;

insert into storage.buckets (id, name, public) values ('residence-photos', 'residence-photos', true)
on conflict (id) do nothing;
create policy "Residence photos are publicly viewable" on storage.objects for select using (bucket_id = 'residence-photos');
create policy "Admins can upload residence photos" on storage.objects for insert with check (
  bucket_id = 'residence-photos' and public.is_admin()
);
create policy "Admins can update residence photos" on storage.objects for update using (
  bucket_id = 'residence-photos' and public.is_admin()
);
create policy "Admins can delete residence photos" on storage.objects for delete using (
  bucket_id = 'residence-photos' and public.is_admin()
);

-- Saving a residence touches three tables (the listing, its room types,
-- and the private partner terms). Done as separate client writes, a
-- failure partway through left a half-saved listing behind, and retrying
-- the form then inserted a duplicate residence. One function means one
-- transaction: it all saves, or nothing does.
create or replace function public.save_residence(
  residence_id_input uuid,
  residence jsonb,
  rooms jsonb,
  terms jsonb
)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  rid uuid := residence_id_input;
  room jsonb;
  kept_ids uuid[];
  idx int := 0;
begin
  if not public.is_admin() then
    raise exception 'Only the Havenly team can edit residences.';
  end if;

  if rid is null then
    insert into residences (
      name, provider_name, area, address, latitude, longitude, description,
      gender_policy, amenities, nearby_universities, photo_urls, is_active,
      listing_type, bedrooms, deposit_aed, move_in_fee_aed, is_verified, verified_at, permit_number,
      bills_included, bills_min_aed, bills_max_aed, student_deal_types, student_rate_aed, housemates, commutes
    ) values (
      residence->>'name', residence->>'provider_name', residence->>'area', residence->>'address',
      (residence->>'latitude')::double precision, (residence->>'longitude')::double precision,
      residence->>'description', coalesce(residence->>'gender_policy', 'mixed'),
      array(select jsonb_array_elements_text(coalesce(residence->'amenities', '[]'::jsonb))),
      array(select jsonb_array_elements_text(coalesce(residence->'nearby_universities', '[]'::jsonb))),
      array(select jsonb_array_elements_text(coalesce(residence->'photo_urls', '[]'::jsonb))),
      coalesce((residence->>'is_active')::boolean, true),
      coalesce(residence->>'listing_type', 'residence'),
      (residence->>'bedrooms')::int,
      (residence->>'deposit_aed')::int,
      (residence->>'move_in_fee_aed')::int,
      coalesce((residence->>'is_verified')::boolean, false),
      case when coalesce((residence->>'is_verified')::boolean, false) then now() else null end,
      nullif(trim(residence->>'permit_number'), ''),
      (residence->>'bills_included')::boolean,
      (residence->>'bills_min_aed')::int,
      (residence->>'bills_max_aed')::int,
      array(select jsonb_array_elements_text(coalesce(residence->'student_deal_types', '[]'::jsonb))),
      (residence->>'student_rate_aed')::int,
      (residence->>'housemates')::int,
      coalesce(residence->'commutes', '[]'::jsonb)
    )
    returning id into rid;
  else
    update residences set
      name = residence->>'name',
      provider_name = residence->>'provider_name',
      area = residence->>'area',
      address = residence->>'address',
      latitude = (residence->>'latitude')::double precision,
      longitude = (residence->>'longitude')::double precision,
      description = residence->>'description',
      gender_policy = coalesce(residence->>'gender_policy', 'mixed'),
      amenities = array(select jsonb_array_elements_text(coalesce(residence->'amenities', '[]'::jsonb))),
      nearby_universities = array(select jsonb_array_elements_text(coalesce(residence->'nearby_universities', '[]'::jsonb))),
      photo_urls = array(select jsonb_array_elements_text(coalesce(residence->'photo_urls', '[]'::jsonb))),
      is_active = coalesce((residence->>'is_active')::boolean, true),
      listing_type = coalesce(residence->>'listing_type', listing_type),
      bedrooms = case when residence ? 'bedrooms' then (residence->>'bedrooms')::int else bedrooms end,
      deposit_aed = case when residence ? 'deposit_aed' then (residence->>'deposit_aed')::int else deposit_aed end,
      move_in_fee_aed = case when residence ? 'move_in_fee_aed' then (residence->>'move_in_fee_aed')::int else move_in_fee_aed end,
      permit_number = case when residence ? 'permit_number' then nullif(trim(residence->>'permit_number'), '') else permit_number end,
      bills_included = case when residence ? 'bills_included' then (residence->>'bills_included')::boolean else bills_included end,
      bills_min_aed = case when residence ? 'bills_min_aed' then (residence->>'bills_min_aed')::int else bills_min_aed end,
      bills_max_aed = case when residence ? 'bills_max_aed' then (residence->>'bills_max_aed')::int else bills_max_aed end,
      student_deal_types = case when residence ? 'student_deal_types'
        then array(select jsonb_array_elements_text(coalesce(residence->'student_deal_types', '[]'::jsonb)))
        else student_deal_types end,
      student_rate_aed = case when residence ? 'student_rate_aed' then (residence->>'student_rate_aed')::int else student_rate_aed end,
      housemates = case when residence ? 'housemates' then (residence->>'housemates')::int else housemates end,
      commutes = case when residence ? 'commutes' then coalesce(residence->'commutes', '[]'::jsonb) else commutes end,
      -- Stamp the time the first time it becomes verified; clear it when it stops.
      is_verified = coalesce((residence->>'is_verified')::boolean, is_verified),
      verified_at = case
        when coalesce((residence->>'is_verified')::boolean, is_verified)
          then coalesce(verified_at, now())
        else null
      end
    where id = rid;
    if not found then
      raise exception 'This residence no longer exists.';
    end if;
  end if;

  select coalesce(array_agg((r->>'id')::uuid), '{}') into kept_ids
  from jsonb_array_elements(coalesce(rooms, '[]'::jsonb)) r
  where r->>'id' is not null;
  delete from room_types where residence_id = rid and not (id = any(kept_ids));

  for room in select value from jsonb_array_elements(coalesce(rooms, '[]'::jsonb)) loop
    if room->>'id' is not null then
      update room_types set
        name = room->>'name',
        price_aed = (room->>'price_aed')::int,
        billing_period = room->>'billing_period',
        occupancy = (room->>'occupancy')::int,
        is_available = (room->>'is_available')::boolean,
        sort_order = idx
      where id = (room->>'id')::uuid and residence_id = rid;
    else
      insert into room_types (residence_id, name, price_aed, billing_period, occupancy, is_available, sort_order)
      values (
        rid, room->>'name', (room->>'price_aed')::int, room->>'billing_period',
        (room->>'occupancy')::int, (room->>'is_available')::boolean, idx
      );
    end if;
    idx := idx + 1;
  end loop;

  insert into residence_partner_terms (residence_id, referral_fee_percent, contact_name, contact_email, contact_phone, notes, updated_at)
  values (
    rid, (terms->>'referral_fee_percent')::numeric, terms->>'contact_name', terms->>'contact_email',
    terms->>'contact_phone', terms->>'notes', now()
  )
  on conflict (residence_id) do update set
    referral_fee_percent = excluded.referral_fee_percent,
    contact_name = excluded.contact_name,
    contact_email = excluded.contact_email,
    contact_phone = excluded.contact_phone,
    notes = excluded.notes,
    updated_at = now();

  return rid;
end;
$$;
revoke execute on function public.save_residence(uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_residence(uuid, jsonb, jsonb, jsonb) to authenticated;

-- ==================== HOUSING NOTIFICATIONS ====================
-- A lead goes cold fast: the team hears about a new enquiry the moment
-- it's sent, and the student hears back whenever it moves forward. Same
-- trigger-only pattern as follow/like/comment notifications, so neither
-- kind can be created or spoofed from the client.
alter table notifications drop constraint notifications_type_check;
alter table notifications add constraint notifications_type_check
  check (type in ('follow', 'like', 'comment', 'ping', 'enquiry_new', 'enquiry_status'));
alter table notifications add column enquiry_id uuid references housing_enquiries(id) on delete cascade;
-- What the enquiry moved to at the time, so the notification still reads
-- correctly after it moves on again ("Viewing booked", later "Signed").
alter table notifications add column enquiry_status text;

create or replace function public.notify_admins_on_enquiry()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into notifications (recipient_id, actor_id, type, enquiry_id)
  select p.id, new.user_id, 'enquiry_new', new.id
  from profiles p
  where p.is_admin = true and p.id <> new.user_id;
  return new;
end;
$$;

create trigger on_enquiry_notify_admins
  after insert on housing_enquiries
  for each row execute procedure public.notify_admins_on_enquiry();

-- Only the steps a student actually wants to hear about. 'lost' is left
-- out on purpose — the team can follow up personally instead of the app
-- announcing it.
create or replace function public.notify_student_on_enquiry_status()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.status is distinct from old.status and new.status in ('contacted', 'viewing_booked', 'signed') then
    insert into notifications (recipient_id, actor_id, type, enquiry_id, enquiry_status)
    values (new.user_id, coalesce(auth.uid(), new.user_id), 'enquiry_status', new.id, new.status);
  end if;
  return new;
end;
$$;

create trigger on_enquiry_status_notify_student
  after update of status on housing_enquiries
  for each row execute procedure public.notify_student_on_enquiry_status();

-- ==================== KEEP SIGNED REFERRALS ON ACCOUNT DELETION ====================
-- Deleting an account used to cascade away every housing enquiry the
-- student made, including signed ones — which are Havenly's only record of
-- what a residence owes. Now unsigned enquiries are still deleted with the
-- account, but a signed one is kept with everything that identifies the
-- student removed: the residence, room, dates, contract value and fee stay
-- so the referral fee can still be invoiced.
alter table housing_enquiries drop constraint housing_enquiries_user_id_fkey;
alter table housing_enquiries alter column user_id drop not null;
alter table housing_enquiries add constraint housing_enquiries_user_id_fkey
  foreign key (user_id) references profiles(id) on delete set null;
alter table housing_enquiries alter column contact_phone drop not null;

create or replace function public.anonymise_enquiries_on_profile_delete()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  delete from housing_enquiries where user_id = old.id and status <> 'signed';
  update housing_enquiries set
    contact_phone = null,
    message = null,
    preferred_viewing = null,
    budget_aed = null
  where user_id = old.id and status = 'signed';
  -- user_id itself is cleared by the foreign key's ON DELETE SET NULL.
  return old;
end;
$$;

create trigger on_profile_delete_anonymise_enquiries
  before delete on profiles
  for each row execute procedure public.anonymise_enquiries_on_profile_delete();

-- An anonymised enquiry has no student to tell, and a notification with no
-- recipient would fail the insert — which would block the team from ever
-- changing that enquiry's status again.
create or replace function public.notify_student_on_enquiry_status()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.user_id is not null
     and new.status is distinct from old.status
     and new.status in ('contacted', 'viewing_booked', 'signed') then
    insert into notifications (recipient_id, actor_id, type, enquiry_id, enquiry_status)
    values (new.user_id, coalesce(auth.uid(), new.user_id), 'enquiry_status', new.id, new.status);
  end if;
  return new;
end;
$$;

-- A residence with signed deals can't be deleted (they're the only record of
-- what it owes); set it inactive instead. See
-- 20261106130000_protect_signed_deals_from_residence_delete.sql.
create or replace function public.block_delete_residence_with_signed_deals()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if exists (select 1 from housing_enquiries where residence_id = old.id and status = 'signed') then
    raise exception 'This residence has signed deals, so it can''t be deleted. Set it to inactive instead.';
  end if;
  return old;
end;
$$;

create trigger block_delete_residence_with_signed_deals
  before delete on residences
  for each row execute procedure public.block_delete_residence_with_signed_deals();

-- A member can leave a group (20261106160000_leave_group.sql). Their earlier
-- messages stay; fewer than two members left deletes the group.
create or replace function public.leave_group(conversation_id_input uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  convo conversations%rowtype;
  remaining uuid[];
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into convo from conversations where id = conversation_id_input;
  if convo.id is null or not convo.is_group or not (uid = any(convo.participant_ids)) then
    raise exception 'You''re not in this group.';
  end if;

  remaining := array_remove(convo.participant_ids, uid);
  delete from conversation_reads where conversation_id = convo.id and user_id = uid;
  delete from conversation_hidden_for where conversation_id = convo.id and user_id = uid;

  if coalesce(array_length(remaining, 1), 0) < 2 then
    delete from conversations where id = convo.id;
  else
    update conversations set
      participant_ids = remaining,
      initiator_id = case when initiator_id = uid then null else initiator_id end
    where id = convo.id;
  end if;
end;
$$;
grant execute on function public.leave_group(uuid) to authenticated;

-- ==================== HOUSEMATES ====================
-- Private profile fields (gender, budget, move-in month, housemate preference) are in their own table because
-- profiles are readable by everyone (20261118520000_profile_private.sql).
create table public.profile_private (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  budget_aed int check (budget_aed between 1 and 100000),
  move_in_month date check (move_in_month = date_trunc('month', move_in_month)::date),
  housemate_pref text check (housemate_pref in ('any', 'female_only', 'male_only')),
  gender text check (gender in ('female', 'male')),
  updated_at timestamptz not null default now()
);
alter table public.profile_private enable row level security;
create policy "Students read their own private profile" on public.profile_private
  for select using (auth.uid() = user_id);
create policy "Students create their own private profile" on public.profile_private
  for insert with check (auth.uid() = user_id);
create policy "Students edit their own private profile" on public.profile_private
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.profile_private from anon, authenticated;
grant select on public.profile_private to authenticated;
grant insert (user_id, budget_aed, move_in_month, housemate_pref, gender) on public.profile_private to authenticated;
grant update (budget_aed, move_in_month, housemate_pref, gender) on public.profile_private to authenticated;


-- 2. One card per student.
create table public.housemate_cards (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  -- Set by the team (approve or hide), never by the student.
  status text not null default 'pending' check (status in ('pending', 'approved', 'hidden')),
  review_note text,
  active boolean not null default true,
  area text check (char_length(area) between 1 and 80),
  lifestyle text[] not null default '{}'
    check (cardinality(lifestyle) <= 5
      and lifestyle <@ array['early_riser', 'night_owl', 'studies_at_home', 'studies_out', 'non_smoker',
                             'smoker_ok', 'quiet', 'social', 'guests_ok', 'few_guests']::text[]),
  note text check (char_length(note) <= 280),
  -- Optional: the whole home this student is looking for housemates for.
  residence_id uuid references public.residences(id) on delete set null,
  spots_needed int check (spots_needed between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.housemate_cards enable row level security;

-- Students read and edit only their own card. The team reads all of them to review.
create policy "Students read their own housemate card" on public.housemate_cards
  for select using (auth.uid() = user_id or private.is_admin());
create policy "Students create their own housemate card" on public.housemate_cards
  for insert with check (auth.uid() = user_id);
create policy "Students edit their own housemate card" on public.housemate_cards
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Students delete their own housemate card" on public.housemate_cards
  for delete using (auth.uid() = user_id);

-- Column limits: a student can never set status or review_note.
revoke all on public.housemate_cards from anon, authenticated;
grant select on public.housemate_cards to authenticated;
grant insert (user_id, active, area, lifestyle, note, residence_id, spots_needed) on public.housemate_cards to authenticated;
grant update (active, area, lifestyle, note, residence_id, spots_needed) on public.housemate_cards to authenticated;
grant delete on public.housemate_cards to authenticated;

-- Rules that need other tables, the matching rule, the board and the team queue (final versions).
-- The matching rule, now reading the private table. A student with no row has no gender and no preference:
-- only "anyone" matches.
create or replace function private.housemate_compatible(viewer uuid, owner uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(
    (o.housemate_pref is null or o.housemate_pref = 'any'
      or (o.housemate_pref = 'female_only' and v.gender = 'female')
      or (o.housemate_pref = 'male_only' and v.gender = 'male'))
    and
    (v.housemate_pref is null or v.housemate_pref = 'any'
      or (v.housemate_pref = 'female_only' and o.gender = 'female')
      or (v.housemate_pref = 'male_only' and o.gender = 'male')),
    false)
  from profiles vp
  left join profile_private v on v.user_id = vp.id
  cross join profiles op
  left join profile_private o on o.user_id = op.id
  where vp.id = viewer and op.id = owner;
$$;

create or replace function private.housemate_card_rules()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  b int;
  m date;
  home_ok boolean;
begin
  new.updated_at := now();

  if new.residence_id is not null then
    select (listing_type = 'home' and is_active) into home_ok from residences where id = new.residence_id;
    if home_ok is distinct from true then
      raise exception 'A housemate card can only be tied to a whole home that is listed.' using errcode = 'check_violation';
    end if;
  end if;

  if new.active and (tg_op = 'INSERT' or old.active is distinct from new.active or not private.is_admin()) then
    select budget_aed, move_in_month into b, m from profile_private where user_id = new.user_id;
    if b is null or m is null then
      raise exception 'Set your monthly budget and move-in month in Edit profile first.' using errcode = 'check_violation';
    end if;
  end if;

  if tg_op = 'UPDATE' and old.status = 'approved' and not private.is_admin()
     and (new.area is distinct from old.area or new.lifestyle is distinct from old.lifestyle
          or new.note is distinct from old.note or new.residence_id is distinct from old.residence_id
          or new.spots_needed is distinct from old.spots_needed) then
    new.status := 'pending';
  end if;
  return new;
end;
$$;

create or replace function public.housemate_board(
  p_university text default null,
  p_max_budget int default null,
  p_move_in date default null,
  p_area text default null,
  p_residence uuid default null
)
returns table (
  user_id uuid, display_name text, university text, gender text, budget_aed int, move_in_month date,
  area text, lifestyle text[], note text, residence_id uuid, residence_name text, spots_needed int, updated_at timestamptz
)
language sql
stable
security definer
set search_path to 'public'
as $$
  select c.user_id, p.display_name, p.university, pp.gender, pp.budget_aed, pp.move_in_month,
         c.area, c.lifestyle, c.note,
         case when r.is_active and r.listing_type = 'home' then c.residence_id end,
         case when r.is_active and r.listing_type = 'home' then r.name end,
         case when r.is_active and r.listing_type = 'home' then c.spots_needed end,
         c.updated_at
  from housemate_cards c
  join profiles p on p.id = c.user_id
  join profile_private pp on pp.user_id = c.user_id
  left join residences r on r.id = c.residence_id
  where auth.uid() is not null
    and c.status = 'approved' and c.active
    and c.user_id <> auth.uid()
    and pp.budget_aed is not null and pp.move_in_month is not null
    and not private.is_blocked_between(auth.uid(), c.user_id)
    and private.housemate_compatible(auth.uid(), c.user_id)
    and (p_university is null or p.university = p_university)
    and (p_max_budget is null or pp.budget_aed <= p_max_budget)
    and (p_move_in is null or pp.move_in_month = p_move_in)
    and (p_area is null or c.area ilike '%' || p_area || '%')
    and (p_residence is null or (c.residence_id = p_residence and r.is_active and r.listing_type = 'home'))
  order by c.updated_at desc
  limit 100;
$$;

-- The team's queue: pending cards with the fields needed to check them. Admins only.
create or replace function public.pending_housemate_cards()
returns table (
  user_id uuid, display_name text, university text, gender text, budget_aed int, move_in_month date,
  area text, lifestyle text[], note text, active boolean, residence_name text, spots_needed int
)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if not private.is_admin() then
    raise exception 'Only the Havenly team can review housemate cards.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select c.user_id, p.display_name, p.university, pp.gender, pp.budget_aed, pp.move_in_month,
         c.area, c.lifestyle, c.note, c.active, r.name, c.spots_needed
  from housemate_cards c
  join profiles p on p.id = c.user_id
  left join profile_private pp on pp.user_id = c.user_id
  left join residences r on r.id = c.residence_id
  where c.status = 'pending'
  order by c.updated_at asc;
end;
$$;
revoke all on function public.pending_housemate_cards() from public, anon;
grant execute on function public.pending_housemate_cards() to authenticated;


create or replace function public.housemates_for_home(p_residence uuid)
returns int
language sql
stable
security definer
set search_path to 'public'
as $$
  select count(*)::int
  from housemate_cards c
  join residences r on r.id = c.residence_id and r.is_active and r.listing_type = 'home'
  where auth.uid() is not null
    and c.residence_id = p_residence and c.status = 'approved' and c.active
    and c.user_id <> auth.uid()
    and not private.is_blocked_between(auth.uid(), c.user_id)
    and private.housemate_compatible(auth.uid(), c.user_id);
$$;

-- 6. The team approves or hides a card.
create or replace function public.review_housemate_card(p_user uuid, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not private.is_admin() then
    raise exception 'Only the Havenly team can review housemate cards.' using errcode = 'insufficient_privilege';
  end if;
  if p_status not in ('approved', 'hidden') then
    raise exception 'Status must be approved or hidden.' using errcode = 'check_violation';
  end if;
  update housemate_cards set status = p_status, review_note = left(p_note, 500) where user_id = p_user;
end;
$$;

revoke all on function public.housemate_board(text, int, date, text, uuid) from public, anon;
revoke all on function public.housemates_for_home(uuid) from public, anon;
revoke all on function public.review_housemate_card(uuid, text, text) from public, anon;
grant execute on function public.housemate_board(text, int, date, text, uuid) to authenticated;
grant execute on function public.housemates_for_home(uuid) to authenticated;
grant execute on function public.review_housemate_card(uuid, text, text) to authenticated;

-- ==================== GROUP ENQUIRY ====================
-- Group enquiry: friends enquire about a whole home together.
--
-- One student starts a group (they become its organiser) and gets a 6-character invite code; friends join with
-- the code and give their phone number; the organiser sends ONE enquiry that carries the group; the team sees the
-- whole group; everyone in the group follows the enquiry's status.
--
-- Nobody writes to these tables directly: every change goes through the functions below, which check the rules.
-- Members see the group and each other's NAMES; phone numbers are never readable by students (only the team, through
-- admin_enquiry_group).

create table public.enquiry_groups (
  id uuid primary key default gen_random_uuid(),
  organiser_id uuid not null references public.profiles(id) on delete cascade,
  residence_id uuid not null references public.residences(id) on delete cascade,
  -- 32 characters (no I, O, 0, 1) x 6 = about a billion codes.
  invite_code text not null unique check (invite_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  status text not null default 'open' check (status in ('open', 'sent', 'closed')),
  created_at timestamptz not null default now()
);

create table public.enquiry_group_members (
  group_id uuid not null references public.enquiry_groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  contact_phone text not null check (contact_phone ~ '^\+?[0-9 ()-]{8,20}$'),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index enquiry_group_members_user_idx on public.enquiry_group_members (user_id);

alter table public.enquiry_groups enable row level security;
alter table public.enquiry_group_members enable row level security;

-- Membership check used by the policies (security definer so a policy on the members table can ask about itself).
create or replace function private.is_group_member(g uuid, u uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (select 1 from enquiry_group_members where group_id = g and user_id = u);
$$;

create policy "Members read their group, the team reads all" on public.enquiry_groups
  for select using (private.is_group_member(id, auth.uid()) or private.is_admin());
create policy "Members read who is in their group, the team reads all" on public.enquiry_group_members
  for select using (private.is_group_member(group_id, auth.uid()) or private.is_admin());

-- Read only, and never the phone column. All writes go through the functions.
revoke all on public.enquiry_groups from anon, authenticated;
revoke all on public.enquiry_group_members from anon, authenticated;
grant select on public.enquiry_groups to authenticated;
grant select (group_id, user_id, joined_at) on public.enquiry_group_members to authenticated;

create or replace function private.new_invite_code()
returns text
language plpgsql
as $$
declare
  chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea;
  code text;
  i int;
begin
  loop
    bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    code := '';
    for i in 0..5 loop
      code := code || substr(chars, 1 + (get_byte(bytes, i) % 32), 1);
    end loop;
    exit when not exists (select 1 from public.enquiry_groups where invite_code = code);
  end loop;
  return code;
end;
$$;

-- Start a group for a whole home. Returns the existing open group if this student already started one for the home.
create or replace function public.create_enquiry_group(p_residence uuid, p_phone text)
returns table (group_id uuid, invite_code text)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  uid uuid := auth.uid();
  g enquiry_groups%rowtype;
begin
  if uid is null then raise exception 'Sign in to start a group.' using errcode = 'insufficient_privilege'; end if;
  if p_phone is null or p_phone !~ '^\+?[0-9 ()-]{8,20}$' then
    raise exception 'Add a phone or WhatsApp number so the team can reach you.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from residences r where r.id = p_residence and r.is_active and r.listing_type = 'home') then
    raise exception 'Group enquiries are for whole homes that are listed.' using errcode = 'check_violation';
  end if;

  select * into g from enquiry_groups x where x.organiser_id = uid and x.residence_id = p_residence and x.status = 'open';
  if found then
    group_id := g.id; invite_code := g.invite_code; return next; return;
  end if;

  insert into enquiry_groups (organiser_id, residence_id, invite_code)
    values (uid, p_residence, private.new_invite_code()) returning * into g;
  insert into enquiry_group_members (group_id, user_id, contact_phone) values (g.id, uid, p_phone);
  group_id := g.id; invite_code := g.invite_code; return next;
end;
$$;

-- What a friend sees before joining: only reachable with the code.
create or replace function public.enquiry_group_preview(p_code text)
returns table (group_id uuid, residence_id uuid, residence_name text, organiser_name text, members int, status text)
language sql
stable
security definer
set search_path to 'public'
as $$
  select g.id, g.residence_id, r.name, p.display_name,
         (select count(*)::int from enquiry_group_members m where m.group_id = g.id),
         g.status
  from enquiry_groups g
  join residences r on r.id = g.residence_id
  join profiles p on p.id = g.organiser_id
  where auth.uid() is not null
    and g.invite_code = upper(trim(p_code))
    and not private.is_blocked_between(auth.uid(), g.organiser_id);
$$;

create or replace function public.join_enquiry_group(p_code text, p_phone text)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  uid uuid := auth.uid();
  g enquiry_groups%rowtype;
begin
  if uid is null then raise exception 'Sign in to join a group.' using errcode = 'insufficient_privilege'; end if;
  if p_phone is null or p_phone !~ '^\+?[0-9 ()-]{8,20}$' then
    raise exception 'Add a phone or WhatsApp number so the team can reach you.' using errcode = 'check_violation';
  end if;
  select * into g from enquiry_groups x where x.invite_code = upper(trim(p_code));
  if not found or private.is_blocked_between(uid, g.organiser_id) then
    raise exception 'That code does not match a group.' using errcode = 'check_violation';
  end if;
  if g.status <> 'open' then
    raise exception 'This group is no longer open.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from residences r where r.id = g.residence_id and r.is_active and r.listing_type = 'home') then
    raise exception 'This home is no longer listed.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from enquiry_group_members m where m.group_id = g.id and m.user_id = uid) then
    update enquiry_group_members set contact_phone = p_phone where group_id = g.id and user_id = uid;
    return g.id;
  end if;
  if (select count(*) from enquiry_group_members m where m.group_id = g.id) >= 8 then
    raise exception 'This group is full (8 people).' using errcode = 'check_violation';
  end if;
  insert into enquiry_group_members (group_id, user_id, contact_phone) values (g.id, uid, p_phone);
  return g.id;
end;
$$;

-- A member leaves an open group. The organiser leaving closes it.
create or replace function public.leave_enquiry_group(p_group uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  uid uuid := auth.uid();
  g enquiry_groups%rowtype;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = 'insufficient_privilege'; end if;
  select * into g from enquiry_groups x where x.id = p_group;
  if not found or not private.is_group_member(p_group, uid) then return; end if;
  if g.status <> 'open' then
    raise exception 'This group has already sent its enquiry.' using errcode = 'check_violation';
  end if;
  if g.organiser_id = uid then
    update enquiry_groups set status = 'closed' where id = p_group;
  else
    delete from enquiry_group_members where group_id = p_group and user_id = uid;
  end if;
end;
$$;

-- The team reads the group behind an enquiry, with phone numbers.
create or replace function public.admin_enquiry_group(p_enquiry uuid)
returns table (user_id uuid, display_name text, university text, contact_phone text, is_organiser boolean)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if not private.is_admin() then
    raise exception 'Only the Havenly team can read a group.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select m.user_id, p.display_name, p.university, m.contact_phone, (m.user_id = g.organiser_id)
  from housing_enquiries e
  join enquiry_groups g on g.id = e.group_id
  join enquiry_group_members m on m.group_id = g.id
  join profiles p on p.id = m.user_id
  where e.id = p_enquiry
  order by (m.user_id = g.organiser_id) desc, m.joined_at;
end;
$$;

revoke all on function public.create_enquiry_group(uuid, text) from public, anon;
revoke all on function public.enquiry_group_preview(text) from public, anon;
revoke all on function public.join_enquiry_group(text, text) from public, anon;
revoke all on function public.leave_enquiry_group(uuid) from public, anon;
revoke all on function public.admin_enquiry_group(uuid) from public, anon;
grant execute on function public.create_enquiry_group(uuid, text) to authenticated;
grant execute on function public.enquiry_group_preview(text) to authenticated;
grant execute on function public.join_enquiry_group(text, text) to authenticated;
grant execute on function public.leave_enquiry_group(uuid) to authenticated;
grant execute on function public.admin_enquiry_group(uuid) to authenticated;

-- The enquiry carries the group. Only the organiser can attach an open group for the same home, and only with at
-- least two people. When the enquiry is created the group becomes "sent" (so a group sends once).
alter table public.housing_enquiries
  add column group_id uuid references public.enquiry_groups(id) on delete set null;
create index housing_enquiries_group_idx on public.housing_enquiries (group_id);

drop policy "Users can create their own enquiries" on public.housing_enquiries;
create policy "Users can create their own enquiries" on public.housing_enquiries for insert with check (
  auth.uid() = user_id and status = 'new' and contract_value_aed is null
  and referral_fee_aed is null and fee_paid_at is null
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

drop policy "Users can view their own enquiries, admins all" on public.housing_enquiries;
create policy "Users and their group can view an enquiry, admins all" on public.housing_enquiries for select using (
  auth.uid() = user_id
  or private.is_admin()
  or (group_id is not null and private.is_group_member(group_id, auth.uid()))
);

create or replace function private.group_enquiry_rules()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.group_id is not null then
    if (select count(*) from enquiry_group_members where group_id = new.group_id) < 2 then
      raise exception 'A group needs at least 2 people before it can send an enquiry.' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;
create trigger group_enquiry_rules
  before insert on public.housing_enquiries
  for each row execute function private.group_enquiry_rules();

create or replace function private.mark_group_sent()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.group_id is not null then
    update enquiry_groups set status = 'sent' where id = new.group_id and status = 'open';
  end if;
  return new;
end;
$$;
create trigger mark_group_sent
  after insert on public.housing_enquiries
  for each row execute function private.mark_group_sent();

-- A status change reaches everyone in the group, not just the organiser.
create or replace function public.notify_student_on_enquiry_status()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.status is distinct from old.status and new.status in ('contacted', 'viewing_booked', 'signed') then
    insert into notifications (recipient_id, actor_id, type, enquiry_id, enquiry_status)
    select r.recipient, coalesce(auth.uid(), r.recipient), 'enquiry_status', new.id, new.status
    from (
      select new.user_id as recipient where new.user_id is not null
      union
      select m.user_id from enquiry_group_members m where new.group_id is not null and m.group_id = new.group_id
    ) r;
  end if;
  return new;
end;
$$;

-- ==================== ALERTS ====================
-- Alerts for students: a real price cut on a saved place, and a new place that fits them.
-- Both are decided in one place, at the end of save_residence (the only way the team changes a listing).

alter table public.profile_private
  add column alert_new_places boolean not null default false,
  add column alert_price_drops boolean not null default true;
grant insert (alert_new_places, alert_price_drops) on public.profile_private to authenticated;
grant update (alert_new_places, alert_price_drops) on public.profile_private to authenticated;

-- Set the first time a listing can be booked. New-place alerts match for 7 days from then.
alter table public.residences add column first_announced_at timestamptz;
-- Listings students can already book are not news. Eight days back, so none of them matches again.
update public.residences r set first_announced_at = now() - interval '8 days'
where r.is_active and exists (
  select 1 from public.room_types t where t.residence_id = r.id and t.is_available and t.price_aed > 0);

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('follow', 'like', 'comment', 'ping', 'enquiry_new', 'enquiry_status', 'new_place', 'price_drop'));
alter table public.notifications
  add column residence_id uuid references public.residences(id) on delete cascade,
  add column old_price_aed int,
  add column new_price_aed int;
-- A listing alert comes from the system, not from a person. Every other kind still needs a person.
alter table public.notifications alter column actor_id drop not null;
alter table public.notifications add constraint notifications_actor_or_listing check (
  case when type in ('new_place', 'price_drop')
    then actor_id is null and residence_id is not null and new_price_aed is not null
    else actor_id is not null end
);
-- At most one unread price alert per student and place, and one new-place alert ever.
create unique index notifications_one_unread_price_drop on public.notifications (recipient_id, residence_id)
  where type = 'price_drop' and not is_read;
create unique index notifications_one_new_place on public.notifications (recipient_id, residence_id)
  where type = 'new_place';
create index notifications_residence_idx on public.notifications (residence_id) where residence_id is not null;
-- Students may only mark their alerts read, not rewrite them.
revoke update on public.notifications from anon, authenticated;
grant update (is_read) on public.notifications to authenticated;

-- A room price as a monthly figure, rounded the way the app rounds it (monthlyEquivalent).
create function private.room_monthly_aed(price int, period text)
returns int
language sql
immutable
as $$
  select round(price::numeric / case period when 'month' then 1 when 'semester' then 6 else 12 end)::int;
$$;

-- The "from" price on the cards (priceInfo): the cheapest available room, or the student rate when lower.
-- Null when no room can be booked, even if there is a student rate: a full place is never announced.
create function private.listing_from_aed(rid uuid)
returns int
language sql
stable
security definer
set search_path to 'public'
as $$
  select case when m.low is null then null
              when r.student_rate_aed is null or r.student_rate_aed <= 0 then m.low
              else least(m.low, r.student_rate_aed) end
  from residences r
  cross join lateral (
    select min(nullif(private.room_monthly_aed(t.price_aed, t.billing_period), 0)) as low
    from room_types t where t.residence_id = r.id and t.is_available and t.price_aed > 0
  ) m
  where r.id = rid;
$$;

create function private.alert_snapshot(rid uuid)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select jsonb_build_object(
    'active', r.is_active,
    'from', private.listing_from_aed(r.id),
    'rate', r.student_rate_aed,
    'rooms', coalesce((select jsonb_object_agg(t.id, private.room_monthly_aed(t.price_aed, t.billing_period))
                       from room_types t where t.residence_id = r.id), '{}'::jsonb))
  from residences r where r.id = rid;
$$;

-- Who a newly listed place fits. A student must have asked for these alerts and saved a budget.
-- For a whole home the budget is compared with one person's share of the rent.
create function private.new_place_matches(rid uuid, from_aed int)
returns table (student uuid)
language sql
stable
security definer
set search_path to 'public'
as $$
  select p.id
  from residences r
  join profile_private pp on pp.alert_new_places and pp.budget_aed is not null
  join profiles p on p.id = pp.user_id
  where r.id = rid
    and pp.budget_aed >= case when r.listing_type = 'home'
          then round(from_aed::numeric / least(10, greatest(1, coalesce(r.bedrooms, 2))))::int
          else from_aed end
    and (p.university is null or p.university = any (r.nearby_universities))
    and (r.gender_policy = 'mixed'
      or (r.gender_policy = 'female_only' and pp.gender = 'female')
      or (r.gender_policy = 'male_only' and pp.gender = 'male'));
$$;

create function private.send_listing_alerts(rid uuid, before_state jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  listing residences%rowtype;
  now_from int;
  old_from int := (before_state->>'from')::int;
  bookable boolean;
  real_cut boolean := false;
begin
  select * into listing from residences where id = rid;
  now_from := private.listing_from_aed(rid);
  bookable := listing.is_active and now_from is not null;

  -- Keep unread alerts true. Removed ones were never seen.
  delete from notifications n
  where n.residence_id = rid and n.type = 'price_drop' and not n.is_read
    and (not bookable or now_from >= n.old_price_aed);
  delete from notifications n
  where n.residence_id = rid and n.type = 'new_place' and not n.is_read
    and (not bookable or n.recipient_id not in (select m.student from private.new_place_matches(rid, now_from) m));
  update notifications n set new_price_aed = now_from
  where bookable and n.residence_id = rid and n.type in ('price_drop', 'new_place') and not n.is_read;

  if not bookable then
    return;
  end if;

  -- A real cut: the listing was already visible, the from price fell, and what now sets it was made cheaper.
  -- A room becoming free again, or a newly added room, is not a cut.
  if coalesce((before_state->>'active')::boolean, false) and old_from is not null and now_from < old_from then
    real_cut :=
      (listing.student_rate_aed = now_from
        and coalesce((before_state->>'rate')::int > listing.student_rate_aed, true))
      or exists (
        select 1 from room_types t
        where t.residence_id = rid and t.is_available
          and private.room_monthly_aed(t.price_aed, t.billing_period) = now_from
          and (before_state->'rooms'->>(t.id::text))::int > now_from);
  end if;

  if coalesce(real_cut, false) then
    insert into notifications (recipient_id, type, residence_id, old_price_aed, new_price_aed)
    select s.user_id, 'price_drop', rid, old_from, now_from
    from saved_residences s
    left join profile_private pp on pp.user_id = s.user_id
    where s.residence_id = rid and coalesce(pp.alert_price_drops, true)
    on conflict do nothing;
  end if;

  if listing.first_announced_at is null then
    update residences set first_announced_at = now() where id = rid;
    listing.first_announced_at := now();
  end if;
  if listing.first_announced_at > now() - interval '7 days' then
    insert into notifications (recipient_id, type, residence_id, new_price_aed)
    select m.student, 'new_place', rid, now_from
    from private.new_place_matches(rid, now_from) m
    -- Someone already told about a price cut on it in this same save does not also need "new".
    where not exists (select 1 from notifications n where n.recipient_id = m.student and n.residence_id = rid and not n.is_read)
    on conflict do nothing;
  end if;
end;
$$;

revoke all on function private.room_monthly_aed(int, text) from public, anon, authenticated;
revoke all on function private.listing_from_aed(uuid) from public, anon, authenticated;
revoke all on function private.alert_snapshot(uuid) from public, anon, authenticated;
revoke all on function private.new_place_matches(uuid, int) from public, anon, authenticated;
revoke all on function private.send_listing_alerts(uuid, jsonb) from public, anon, authenticated;

create or replace function public.save_residence(
  residence_id_input uuid,
  residence jsonb,
  rooms jsonb,
  terms jsonb
)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  rid uuid := residence_id_input;
  room jsonb;
  kept_ids uuid[];
  idx int := 0;
  alert_before jsonb;
begin
  if not private.is_admin() then
    raise exception 'Only the Havenly team can edit residences.';
  end if;

  -- How the listing looked before this save, for the alerts below. The row stays locked until the save ends,
  -- so two team members saving at once cannot send the same alert twice.
  if rid is not null then
    perform 1 from residences where id = rid for update;
  end if;
  alert_before := private.alert_snapshot(rid);

  if rid is null then
    insert into residences (
      name, provider_name, area, address, latitude, longitude, description,
      gender_policy, amenities, nearby_universities, photo_urls, is_active,
      listing_type, bedrooms, deposit_aed, move_in_fee_aed, is_verified, verified_at, permit_number,
      bills_included, bills_min_aed, bills_max_aed, student_deal_types, student_rate_aed, housemates, commutes
    ) values (
      residence->>'name', residence->>'provider_name', residence->>'area', residence->>'address',
      (residence->>'latitude')::double precision, (residence->>'longitude')::double precision,
      residence->>'description', coalesce(residence->>'gender_policy', 'mixed'),
      array(select jsonb_array_elements_text(coalesce(residence->'amenities', '[]'::jsonb))),
      array(select jsonb_array_elements_text(coalesce(residence->'nearby_universities', '[]'::jsonb))),
      array(select jsonb_array_elements_text(coalesce(residence->'photo_urls', '[]'::jsonb))),
      coalesce((residence->>'is_active')::boolean, true),
      coalesce(residence->>'listing_type', 'residence'),
      (residence->>'bedrooms')::int,
      (residence->>'deposit_aed')::int,
      (residence->>'move_in_fee_aed')::int,
      coalesce((residence->>'is_verified')::boolean, false),
      case when coalesce((residence->>'is_verified')::boolean, false) then now() else null end,
      nullif(trim(residence->>'permit_number'), ''),
      (residence->>'bills_included')::boolean,
      (residence->>'bills_min_aed')::int,
      (residence->>'bills_max_aed')::int,
      array(select jsonb_array_elements_text(coalesce(residence->'student_deal_types', '[]'::jsonb))),
      (residence->>'student_rate_aed')::int,
      (residence->>'housemates')::int,
      coalesce(residence->'commutes', '[]'::jsonb)
    )
    returning id into rid;
  else
    update residences set
      name = residence->>'name',
      provider_name = residence->>'provider_name',
      area = residence->>'area',
      address = residence->>'address',
      latitude = (residence->>'latitude')::double precision,
      longitude = (residence->>'longitude')::double precision,
      description = residence->>'description',
      gender_policy = coalesce(residence->>'gender_policy', 'mixed'),
      amenities = array(select jsonb_array_elements_text(coalesce(residence->'amenities', '[]'::jsonb))),
      nearby_universities = array(select jsonb_array_elements_text(coalesce(residence->'nearby_universities', '[]'::jsonb))),
      photo_urls = array(select jsonb_array_elements_text(coalesce(residence->'photo_urls', '[]'::jsonb))),
      is_active = coalesce((residence->>'is_active')::boolean, true),
      listing_type = coalesce(residence->>'listing_type', listing_type),
      bedrooms = case when residence ? 'bedrooms' then (residence->>'bedrooms')::int else bedrooms end,
      deposit_aed = case when residence ? 'deposit_aed' then (residence->>'deposit_aed')::int else deposit_aed end,
      move_in_fee_aed = case when residence ? 'move_in_fee_aed' then (residence->>'move_in_fee_aed')::int else move_in_fee_aed end,
      permit_number = case when residence ? 'permit_number' then nullif(trim(residence->>'permit_number'), '') else permit_number end,
      bills_included = case when residence ? 'bills_included' then (residence->>'bills_included')::boolean else bills_included end,
      bills_min_aed = case when residence ? 'bills_min_aed' then (residence->>'bills_min_aed')::int else bills_min_aed end,
      bills_max_aed = case when residence ? 'bills_max_aed' then (residence->>'bills_max_aed')::int else bills_max_aed end,
      student_deal_types = case when residence ? 'student_deal_types'
        then array(select jsonb_array_elements_text(coalesce(residence->'student_deal_types', '[]'::jsonb)))
        else student_deal_types end,
      student_rate_aed = case when residence ? 'student_rate_aed' then (residence->>'student_rate_aed')::int else student_rate_aed end,
      housemates = case when residence ? 'housemates' then (residence->>'housemates')::int else housemates end,
      commutes = case when residence ? 'commutes' then coalesce(residence->'commutes', '[]'::jsonb) else commutes end,
      -- Stamp the time the first time it becomes verified; clear it when it stops.
      is_verified = coalesce((residence->>'is_verified')::boolean, is_verified),
      verified_at = case
        when coalesce((residence->>'is_verified')::boolean, is_verified)
          then coalesce(verified_at, now())
        else null
      end
    where id = rid;
    if not found then
      raise exception 'This residence no longer exists.';
    end if;
  end if;

  select coalesce(array_agg((r->>'id')::uuid), '{}') into kept_ids
  from jsonb_array_elements(coalesce(rooms, '[]'::jsonb)) r
  where r->>'id' is not null;
  delete from room_types where residence_id = rid and not (id = any(kept_ids));

  for room in select value from jsonb_array_elements(coalesce(rooms, '[]'::jsonb)) loop
    if room->>'id' is not null then
      update room_types set
        name = room->>'name',
        price_aed = (room->>'price_aed')::int,
        billing_period = room->>'billing_period',
        occupancy = (room->>'occupancy')::int,
        is_available = (room->>'is_available')::boolean,
        sort_order = idx
      where id = (room->>'id')::uuid and residence_id = rid;
    else
      insert into room_types (residence_id, name, price_aed, billing_period, occupancy, is_available, sort_order)
      values (
        rid, room->>'name', (room->>'price_aed')::int, room->>'billing_period',
        (room->>'occupancy')::int, (room->>'is_available')::boolean, idx
      );
    end if;
    idx := idx + 1;
  end loop;

  insert into residence_partner_terms (residence_id, referral_fee_percent, contact_name, contact_email, contact_phone, notes, updated_at)
  values (
    rid, (terms->>'referral_fee_percent')::numeric, terms->>'contact_name', terms->>'contact_email',
    terms->>'contact_phone', terms->>'notes', now()
  )
  on conflict (residence_id) do update set
    referral_fee_percent = excluded.referral_fee_percent,
    contact_name = excluded.contact_name,
    contact_email = excluded.contact_email,
    contact_phone = excluded.contact_phone,
    notes = excluded.notes,
    updated_at = now();

  perform private.send_listing_alerts(rid, alert_before);

  return rid;
end;
$$;

revoke execute on function public.save_residence(uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_residence(uuid, jsonb, jsonb, jsonb) to authenticated;

-- ==================== COMMUNITY V2 ====================
-- Havenly v2 community (plans/2026-11-25-v2-foundation.md): communities anyone can join, posts inside
-- communities with photos and area tags, reports with auto-hide and a team review queue, events with
-- Going, and perk codes without streaks. Old rows are kept as they are.

-- ===== Joining and reading =====
-- Anyone signed in may join any community, up to 20 at once (the old rule allowed only your own
-- university's campus community).
create function private.membership_count(uid uuid)
returns int
language sql
stable
security definer
set search_path to 'public'
as $$
  select count(*)::int from community_members where user_id = uid;
$$;
revoke all on function private.membership_count(uuid) from public, anon, authenticated;
grant execute on function private.membership_count(uuid) to authenticated;

drop policy "Users can join communities" on public.community_members;
create policy "Students can join any community, up to 20" on public.community_members
  for insert to authenticated with check (auth.uid() = user_id and private.membership_count(auth.uid()) < 20);

drop policy "Memberships are viewable by everyone" on public.community_members;
create policy "Signed-in students see memberships" on public.community_members
  for select to authenticated using (true);

-- ===== Posts =====
alter table public.posts
  add column image_paths text[],
  add column area text check (area is null or char_length(area) between 2 and 60),
  add column residence_id uuid references public.residences(id) on delete set null,
  add column hidden_at timestamptz;
-- v2 posts are text and photos, with no title or tag (old posts keep theirs).
alter table public.posts alter column title drop not null;
alter table public.posts alter column tag set default 'community';
alter table public.posts add constraint posts_body_length check (body is not null and char_length(body) between 1 and 2000) not valid;

-- Photos are object paths in the post-images store, each inside the author's own folder, 4 at most.
create function private.post_images_ok(paths text[], author uuid)
returns boolean
language sql
immutable
as $$
  select paths is null or (
    cardinality(paths) <= 4
    and not exists (
      select 1 from unnest(paths) p
      where p not like author::text || '/%' or p like '%..%' or char_length(p) > 200
    )
  );
$$;
revoke all on function private.post_images_ok(text[], uuid) from public, anon;
grant execute on function private.post_images_ok(text[], uuid) to authenticated;
alter table public.posts add constraint posts_image_paths_ok check (private.post_images_ok(image_paths, author_id));
create index if not exists posts_community_created_idx on public.posts (community_id, created_at desc);
create index posts_area_idx on public.posts (lower(area)) where area is not null;
create index posts_residence_idx on public.posts (residence_id) where residence_id is not null;

-- Seen by signed-in students only; a hidden post only by its author and the team.
drop policy "Posts are viewable unless blocked" on public.posts;
create policy "Signed-in students see posts that are not hidden" on public.posts
  for select to authenticated using (
    not private.is_blocked_between(auth.uid(), author_id)
    and (hidden_at is null or author_id = auth.uid() or private.is_admin())
  );

-- New posts only inside a community you have joined. Old posts without a community stay as they are.
drop policy "Users can create their own posts" on public.posts;
create policy "Members post in their communities" on public.posts
  for insert to authenticated with check (
    auth.uid() = author_id
    and is_editorial = false
    and hidden_at is null
    and community_id is not null
    and exists (select 1 from community_members m where m.community_id = posts.community_id and m.user_id = auth.uid())
  );

-- ===== Comments and likes =====
alter table public.comments add column hidden_at timestamptz;
alter table public.comments add constraint comments_body_length check (char_length(body) between 1 and 1000) not valid;

drop policy "Comments are viewable unless blocked" on public.comments;
create policy "Signed-in students see comments that are not hidden" on public.comments
  for select to authenticated using (
    not private.is_blocked_between(auth.uid(), author_id)
    and (hidden_at is null or author_id = auth.uid() or private.is_admin())
  );

drop policy "Users can add comments" on public.comments;
create policy "Students comment on posts they can see" on public.comments
  for insert to authenticated with check (
    auth.uid() = author_id
    and hidden_at is null
    and exists (select 1 from posts p where p.id = comments.post_id and p.hidden_at is null)
  );

drop policy "Likes are viewable by everyone" on public.post_likes;
create policy "Signed-in students see likes" on public.post_likes
  for select to authenticated using (true);

-- The like function skips row security, so it checks itself that the post can be seen.
create or replace function public.toggle_post_like(post_id_input uuid)
returns table(liked boolean, like_count integer)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  uid uuid := auth.uid();
  already_liked boolean;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  if not exists (
    select 1 from posts p
    where p.id = post_id_input and p.hidden_at is null and not private.is_blocked_between(uid, p.author_id)
  ) then
    raise exception 'This post is no longer available.';
  end if;

  select exists(select 1 from post_likes where post_id = post_id_input and user_id = uid) into already_liked;
  if already_liked then
    delete from post_likes where post_id = post_id_input and user_id = uid;
  else
    insert into post_likes (post_id, user_id) values (post_id_input, uid);
  end if;

  return query select not already_liked, posts.like_count from posts where posts.id = post_id_input;
end;
$$;

-- Posts for a listing page: tagged with the listing or its area, newest first. Runs with the caller's
-- rights, so row security still applies (signed-out visitors get nothing; hidden and blocked are left out).
create function public.area_posts(p_residence uuid, p_limit int default 3)
returns setof public.posts
language sql
stable
set search_path to 'public'
as $$
  select p.* from posts p
  join residences r on r.id = p_residence
  where (p.residence_id = r.id or (p.area is not null and lower(p.area) = lower(r.area)))
    and p.hidden_at is null
  order by p.created_at desc
  limit least(greatest(coalesce(p_limit, 3), 1), 20);
$$;
revoke all on function public.area_posts(uuid, int) from public, anon;
grant execute on function public.area_posts(uuid, int) to authenticated;

-- ===== Events =====
alter table public.events
  add column community_id uuid references public.communities(id) on delete cascade,
  add column hidden_at timestamptz,
  add column going_count int not null default 0;

drop policy "Events are viewable by everyone" on public.events;
create policy "Signed-in students see events that are not hidden" on public.events
  for select to authenticated using (hidden_at is null or private.is_admin());
create policy "Admins can update events" on public.events
  for update to authenticated using (private.is_admin()) with check (private.is_admin());

-- Going: one row per student per event. Each student sees only their own rows; the count is on the event.
create table public.event_going (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
alter table public.event_going enable row level security;
create policy "Students see their own Going" on public.event_going
  for select to authenticated using (auth.uid() = user_id);
create policy "Students say they are going to a visible event" on public.event_going
  for insert to authenticated with check (
    auth.uid() = user_id
    and exists (select 1 from events e where e.id = event_going.event_id and e.hidden_at is null)
  );
create policy "Students take back their Going" on public.event_going
  for delete to authenticated using (auth.uid() = user_id);
revoke all on public.event_going from anon;

create function private.sync_event_going_count()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if tg_op = 'INSERT' then
    update events set going_count = going_count + 1 where id = new.event_id;
  else
    update events set going_count = greatest(going_count - 1, 0) where id = old.event_id;
  end if;
  return null;
end;
$$;
create trigger event_going_count after insert or delete on public.event_going
  for each row execute function private.sync_event_going_count();

-- ===== Perks =====
-- Same function name and result as before; the activity-streak rule is gone.
create or replace function public.claim_offer(offer_id_input uuid)
returns table(code text, already_claimed boolean)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  uid uuid := auth.uid();
  offer_row offers%rowtype;
  existing_code text;
  new_code text;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into offer_row from offers where id = offer_id_input;
  if offer_row.id is null or not offer_row.is_active then
    raise exception 'This offer is not available.';
  end if;
  if offer_row.starts_at > now() then
    raise exception 'This offer isn''t live yet.';
  end if;
  if offer_row.ends_at is not null and offer_row.ends_at < now() then
    raise exception 'This offer has expired.';
  end if;

  select oc.code into existing_code from offer_claims oc where oc.offer_id = offer_id_input and oc.user_id = uid;
  if existing_code is not null then
    return query select existing_code, true;
    return;
  end if;

  -- Short, human-typeable code that staff read off the student's screen.
  new_code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
  insert into offer_claims (offer_id, user_id, code) values (offer_id_input, uid, new_code)
  on conflict (offer_id, user_id) do nothing;
  return query select oc.code, oc.code <> new_code from offer_claims oc where oc.offer_id = offer_id_input and oc.user_id = uid;
end;
$$;

-- ===== Reports =====
alter table public.reports drop constraint if exists reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('post', 'user', 'message', 'community', 'comment', 'event'));
create unique index reports_one_per_student on public.reports (reporter_id, target_type, target_id)
  where target_type in ('post', 'comment', 'event');

-- Users and messages are still reported directly (Chat, housemates). Posts, comments and events go
-- through report_item below, which checks them.
drop policy "Users can create reports" on public.reports;
create policy "Students report people and messages" on public.reports
  for insert to authenticated with check (auth.uid() = reporter_id and target_type in ('user', 'message'));

create function public.report_item(p_type text, p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path to 'public'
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
  if p_reason not in ('spam', 'harassment', 'hate', 'inappropriate', 'scam', 'not_student_life', 'other') then
    raise exception 'Choose a reason for the report.' using errcode = 'check_violation';
  end if;

  if p_type = 'post' then
    select true, author_id into found, owner from posts where id = p_id;
  elsif p_type = 'comment' then
    select true, author_id into found, owner from comments where id = p_id;
  elsif p_type = 'event' then
    select true, null::uuid into found, owner from events where id = p_id;
  else
    raise exception 'This cannot be reported here.' using errcode = 'check_violation';
  end if;
  if not coalesce(found, false) then
    raise exception 'This is no longer available.' using errcode = 'no_data_found';
  end if;
  if owner = uid then
    raise exception 'You cannot report your own post or comment.' using errcode = 'check_violation';
  end if;

  insert into reports (reporter_id, target_type, target_id, reason)
  values (uid, p_type, p_id, p_reason)
  on conflict (reporter_id, target_type, target_id) where target_type in ('post', 'comment', 'event') do nothing;

  -- Three different students with accounts older than a day: hide it until the team decides.
  select count(distinct r.reporter_id) into counted
  from reports r join profiles pr on pr.id = r.reporter_id
  where r.target_type = p_type and r.target_id = p_id and r.status = 'pending'
    and pr.created_at < now() - interval '1 day';
  if counted >= 3 then
    if p_type = 'post' then
      update posts set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    elsif p_type = 'comment' then
      update comments set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    else
      update events set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    end if;
  end if;
end;
$$;
revoke all on function public.report_item(text, uuid, text) from public, anon;
grant execute on function public.report_item(text, uuid, text) to authenticated;

-- The team's queue: each reported post, comment or event with open reports. Never names the reporters.
create function public.review_queue()
returns table (
  target_type text, target_id uuid, reports int, reasons text[], hidden_at timestamptz,
  author_id uuid, author_name text, content text, community_name text, first_reported timestamptz
)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if not private.is_admin() then
    raise exception 'Only the Havenly team can review reports.' using errcode = 'insufficient_privilege';
  end if;
  return query
  with pending_items as (
    select r.target_type t, r.target_id i, count(distinct r.reporter_id)::int n,
           array_agg(distinct r.reason) rs, min(r.created_at) first_at
    from reports r
    where r.status = 'pending' and r.target_type in ('post', 'comment', 'event')
    group by r.target_type, r.target_id
  )
  select o.t, o.i, o.n, o.rs,
    coalesce(p.hidden_at, c.hidden_at, e.hidden_at),
    coalesce(p.author_id, c.author_id),
    pr.display_name,
    coalesce(p.body, p.title, c.body, e.title),
    coalesce(pc.name, cpc.name, ec.name),
    o.first_at
  from pending_items o
  left join posts p on o.t = 'post' and p.id = o.i
  left join comments c on o.t = 'comment' and c.id = o.i
  left join posts cp on c.post_id = cp.id
  left join events e on o.t = 'event' and e.id = o.i
  left join profiles pr on pr.id = coalesce(p.author_id, c.author_id)
  left join communities pc on pc.id = p.community_id
  left join communities cpc on cpc.id = cp.community_id
  left join communities ec on ec.id = e.community_id
  where coalesce(p.id, c.id, e.id) is not null
  order by (coalesce(p.hidden_at, c.hidden_at, e.hidden_at) is not null) desc, o.n desc, o.first_at;
end;
$$;
revoke all on function public.review_queue() from public, anon;
grant execute on function public.review_queue() to authenticated;

-- The team decides: hide (stays hidden, reports closed as actioned) or keep (visible, reports dismissed).
create function public.decide_report(p_type text, p_id uuid, p_decision text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not private.is_admin() then
    raise exception 'Only the Havenly team can review reports.' using errcode = 'insufficient_privilege';
  end if;
  if p_decision not in ('hide', 'keep') or p_type not in ('post', 'comment', 'event') then
    raise exception 'Unknown decision.' using errcode = 'check_violation';
  end if;
  if p_type = 'post' then
    update posts set hidden_at = case when p_decision = 'hide' then coalesce(hidden_at, now()) end where id = p_id;
  elsif p_type = 'comment' then
    update comments set hidden_at = case when p_decision = 'hide' then coalesce(hidden_at, now()) end where id = p_id;
  else
    update events set hidden_at = case when p_decision = 'hide' then coalesce(hidden_at, now()) end where id = p_id;
  end if;
  update reports set status = case when p_decision = 'hide' then 'actioned' else 'dismissed' end
  where target_type = p_type and target_id = p_id and status = 'pending';
end;
$$;
revoke all on function public.decide_report(text, uuid, text) from public, anon;
grant execute on function public.decide_report(text, uuid, text) to authenticated;

-- ==================== COMMUNITY V2 FIXES ====================
-- Fixes from the Codex review of the v2 community migration (plans/2026-11-25-v2-foundation.md, "Codex review").

-- 1. Memberships are private: a student sees only their own (member counts come from communities.member_count).
drop policy "Signed-in students see memberships" on public.community_members;
create policy "Students see their own memberships, the team all" on public.community_members
  for select to authenticated using (auth.uid() = user_id or private.is_admin());

-- 2. A comment is visible only while its post is (row security on posts applies inside the check:
--    hidden and blocked posts take their comments with them).
drop policy "Signed-in students see comments that are not hidden" on public.comments;
create policy "Signed-in students see comments that are not hidden" on public.comments
  for select to authenticated using (
    not private.is_blocked_between(auth.uid(), author_id)
    and (hidden_at is null or author_id = auth.uid() or private.is_admin())
    and exists (select 1 from posts p where p.id = comments.post_id)
  );

-- 3. The 20-community limit holds even when two joins arrive at once: joins by the same student wait for
--    each other, then count.
create function private.membership_limit()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  perform pg_advisory_xact_lock(hashtext('community_members:' || new.user_id::text));
  if (select count(*) from community_members where user_id = new.user_id) >= 20 then
    raise exception 'You can be in up to 20 communities. Leave one to join another.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger community_members_limit before insert on public.community_members
  for each row execute function private.membership_limit();

-- 4. A report counts towards hiding only if the reporter's account was at least a day old WHEN they reported,
--    so reports from fresh accounts never start counting later.
create or replace function public.report_item(p_type text, p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path to 'public'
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
  if p_reason not in ('spam', 'harassment', 'hate', 'inappropriate', 'scam', 'not_student_life', 'other') then
    raise exception 'Choose a reason for the report.' using errcode = 'check_violation';
  end if;

  if p_type = 'post' then
    select true, author_id into found, owner from posts where id = p_id;
  elsif p_type = 'comment' then
    select true, author_id into found, owner from comments where id = p_id;
  elsif p_type = 'event' then
    select true, null::uuid into found, owner from events where id = p_id;
  else
    raise exception 'This cannot be reported here.' using errcode = 'check_violation';
  end if;
  if not coalesce(found, false) then
    raise exception 'This is no longer available.' using errcode = 'no_data_found';
  end if;
  if owner = uid then
    raise exception 'You cannot report your own post or comment.' using errcode = 'check_violation';
  end if;

  insert into reports (reporter_id, target_type, target_id, reason)
  values (uid, p_type, p_id, p_reason)
  on conflict (reporter_id, target_type, target_id) where target_type in ('post', 'comment', 'event') do nothing;

  select count(distinct r.reporter_id) into counted
  from reports r join profiles pr on pr.id = r.reporter_id
  where r.target_type = p_type and r.target_id = p_id and r.status = 'pending'
    and pr.created_at <= r.created_at - interval '1 day';
  if counted >= 3 then
    if p_type = 'post' then
      update posts set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    elsif p_type = 'comment' then
      update comments set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    else
      update events set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    end if;
  end if;
end;
$$;
revoke all on function public.report_item(text, uuid, text) from public, anon;
grant execute on function public.report_item(text, uuid, text) to authenticated;

-- ==================== REPORT ITEM LOCK ====================
-- Codex review round 2 (plans/2026-11-25-v2-foundation.md): reports on the same item arriving at the same
-- moment could each count before seeing the others, so a third report might not hide it. They now wait for
-- each other per item.

create or replace function public.report_item(p_type text, p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path to 'public'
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
  if p_reason not in ('spam', 'harassment', 'hate', 'inappropriate', 'scam', 'not_student_life', 'other') then
    raise exception 'Choose a reason for the report.' using errcode = 'check_violation';
  end if;

  if p_type = 'post' then
    select true, author_id into found, owner from posts where id = p_id;
  elsif p_type = 'comment' then
    select true, author_id into found, owner from comments where id = p_id;
  elsif p_type = 'event' then
    select true, null::uuid into found, owner from events where id = p_id;
  else
    raise exception 'This cannot be reported here.' using errcode = 'check_violation';
  end if;
  if not coalesce(found, false) then
    raise exception 'This is no longer available.' using errcode = 'no_data_found';
  end if;
  if owner = uid then
    raise exception 'You cannot report your own post or comment.' using errcode = 'check_violation';
  end if;

  -- Reports on the same item wait for each other, so the count below always sees the earlier ones.
  perform pg_advisory_xact_lock(hashtext('report:' || p_type || ':' || p_id::text));

  insert into reports (reporter_id, target_type, target_id, reason)
  values (uid, p_type, p_id, p_reason)
  on conflict (reporter_id, target_type, target_id) where target_type in ('post', 'comment', 'event') do nothing;

  select count(distinct r.reporter_id) into counted
  from reports r join profiles pr on pr.id = r.reporter_id
  where r.target_type = p_type and r.target_id = p_id and r.status = 'pending'
    and pr.created_at <= r.created_at - interval '1 day';
  if counted >= 3 then
    if p_type = 'post' then
      update posts set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    elsif p_type = 'comment' then
      update comments set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    else
      update events set hidden_at = coalesce(hidden_at, now()) where id = p_id;
    end if;
  end if;
end;
$$;
revoke all on function public.report_item(text, uuid, text) from public, anon;
grant execute on function public.report_item(text, uuid, text) to authenticated;

-- ==================== OLD POSTS HIDDEN ====================
-- Codex review round 3 (plans/2026-11-25-v2-foundation.md): posts outside any community (the 4 old posts from the
-- archived social app) were still readable by signed-in students if asked for directly. In v2 every post lives in a
-- community, so the old ones are now seen only by their author and the team (a Chat message that shared one reads
-- "Shared a post (no longer available)").
drop policy "Signed-in students see posts that are not hidden" on public.posts;
create policy "Signed-in students see posts that are not hidden" on public.posts
  for select to authenticated using (
    not private.is_blocked_between(auth.uid(), author_id)
    and ((hidden_at is null and community_id is not null) or author_id = auth.uid() or private.is_admin())
  );

-- ==================== COMMUNITY PHOTOS (private store) ====================
-- A private photo store for community posts (owner decision 2026-11-25). The old public post-images store keeps
-- the archived posts' photos as they are. Community photos live in community-photos, private: the app asks for a
-- short-lived link, and gets one only for a photo the student is allowed to see. A photo belongs to a post through
-- posts.image_paths, so when a post is hidden (or its author blocked) its photos stop opening for everyone else.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('community-photos', 'community-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

-- Upload and delete only inside your own folder (<your id>/<file>).
create policy "Students upload community photos to their own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'community-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Students delete their own community photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'community-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- See a photo when it is yours, or when it belongs to a post you can see. The check on posts runs with the
-- student's own rights, so hidden posts, blocked people and old community-less posts are left out by the posts rules.
create policy "Students see photos of posts they can see" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'community-photos'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (select 1 from public.posts p where p.image_paths @> array[storage.objects.name])
    )
  );

create index if not exists posts_image_paths_idx on public.posts using gin (image_paths);

-- ==================== SAMPLE LISTINGS ====================
-- Sample listings (owner decision 2026-11-27): clearly labelled made-up places so the live app is not empty
-- before real listings arrive. They can be saved and browsed, but nobody can enquire about them, start a group
-- enquiry on them, or get alerts about them. Remove them all with scripts/sample-listings/remove.sql.

alter table public.residences add column is_sample boolean not null default false;

create function private.refuse_sample_listing()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if exists (select 1 from residences where id = new.residence_id and is_sample) then
    raise exception 'This is a sample listing, so enquiries are off.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function private.refuse_sample_listing() from public, anon, authenticated;

create trigger housing_enquiries_not_sample before insert on public.housing_enquiries
  for each row execute function private.refuse_sample_listing();
create trigger enquiry_groups_not_sample before insert on public.enquiry_groups
  for each row execute function private.refuse_sample_listing();

create or replace function private.send_listing_alerts(rid uuid, before_state jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  listing residences%rowtype;
  now_from int;
  old_from int := (before_state->>'from')::int;
  bookable boolean;
  real_cut boolean := false;
begin
  select * into listing from residences where id = rid;
  -- Sample listings never send alerts (and an unread alert on one is removed below as if it were hidden).
  if listing.is_sample then
    delete from notifications where residence_id = rid and type in ('price_drop', 'new_place') and not is_read;
    return;
  end if;
  now_from := private.listing_from_aed(rid);
  bookable := listing.is_active and now_from is not null;

  -- Keep unread alerts true. Removed ones were never seen.
  delete from notifications n
  where n.residence_id = rid and n.type = 'price_drop' and not n.is_read
    and (not bookable or now_from >= n.old_price_aed);
  delete from notifications n
  where n.residence_id = rid and n.type = 'new_place' and not n.is_read
    and (not bookable or n.recipient_id not in (select m.student from private.new_place_matches(rid, now_from) m));
  update notifications n set new_price_aed = now_from
  where bookable and n.residence_id = rid and n.type in ('price_drop', 'new_place') and not n.is_read;

  if not bookable then
    return;
  end if;

  -- A real cut: the listing was already visible, the from price fell, and what now sets it was made cheaper.
  -- A room becoming free again, or a newly added room, is not a cut.
  if coalesce((before_state->>'active')::boolean, false) and old_from is not null and now_from < old_from then
    real_cut :=
      (listing.student_rate_aed = now_from
        and coalesce((before_state->>'rate')::int > listing.student_rate_aed, true))
      or exists (
        select 1 from room_types t
        where t.residence_id = rid and t.is_available
          and private.room_monthly_aed(t.price_aed, t.billing_period) = now_from
          and (before_state->'rooms'->>(t.id::text))::int > now_from);
  end if;

  if coalesce(real_cut, false) then
    insert into notifications (recipient_id, type, residence_id, old_price_aed, new_price_aed)
    select s.user_id, 'price_drop', rid, old_from, now_from
    from saved_residences s
    left join profile_private pp on pp.user_id = s.user_id
    where s.residence_id = rid and coalesce(pp.alert_price_drops, true)
    on conflict do nothing;
  end if;

  if listing.first_announced_at is null then
    update residences set first_announced_at = now() where id = rid;
    listing.first_announced_at := now();
  end if;
  if listing.first_announced_at > now() - interval '7 days' then
    insert into notifications (recipient_id, type, residence_id, new_price_aed)
    select m.student, 'new_place', rid, now_from
    from private.new_place_matches(rid, now_from) m
    -- Someone already told about a price cut on it in this same save does not also need "new".
    where not exists (select 1 from notifications n where n.recipient_id = m.student and n.residence_id = rid and not n.is_read)
    on conflict do nothing;
  end if;
end;
$$;

-- ==================== PRIVACY AND MODERATION ====================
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

-- ==================== LIMITS AND OLD SURFACE ====================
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
