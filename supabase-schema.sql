-- ============================================================
-- Josulasok TV - Hardened & Locked-Down Supabase Schema
-- Defense-in-depth:
--   1. Strict RLS + REVOKE ALL from anon, authenticated, PUBLIC
--   2. Only server-side service_role (in private .env) can access DB
--   3. Strict CHECK constraints on lengths, URLs, and counters
-- ============================================================

-- 1. Profiles table
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  display_name text not null default 'Josulasok Creator',
  avatar_url text,
  bio text default '',
  subscribers_count integer not null default 0,
  created_at timestamptz not null default now()
);

-- 2. Videos table
create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  channel_name text not null default 'Josulasok TV',
  channel_avatar text,
  title text not null,
  description text default '',
  video_url text not null,
  cloudinary_public_id text,
  thumbnail_url text not null,
  is_short boolean not null default false,
  duration_seconds integer not null default 0,
  category text not null default 'General',
  views_count integer not null default 0,
  likes_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_videos_is_short_created on public.videos (is_short, created_at desc);
create index if not exists idx_videos_user_id on public.videos (user_id);

-- 3. Video Likes table
create table if not exists public.video_likes (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (video_id, user_id)
);

-- 4. Comments table
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  author_avatar text,
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_comments_video_created on public.comments (video_id, created_at desc);

-- 5. Subscriptions table
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  subscriber_id uuid not null references auth.users(id) on delete cascade,
  channel_name text not null,
  created_at timestamptz not null default now(),
  unique (subscriber_id, channel_name)
);

-- ============================================================
-- DATA INTEGRITY & VALIDATION CONSTRAINTS
-- ============================================================
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'chk_profiles_display_name') then
    alter table public.profiles add constraint chk_profiles_display_name
      check (char_length(trim(display_name)) between 1 and 60);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chk_profiles_bio_len') then
    alter table public.profiles add constraint chk_profiles_bio_len
      check (char_length(coalesce(bio, '')) <= 300);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chk_videos_title_len') then
    alter table public.videos add constraint chk_videos_title_len
      check (char_length(trim(title)) between 1 and 150);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chk_videos_desc_len') then
    alter table public.videos add constraint chk_videos_desc_len
      check (char_length(coalesce(description, '')) <= 5000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chk_videos_https_urls') then
    alter table public.videos add constraint chk_videos_https_urls
      check (video_url ~ '^https://' and thumbnail_url ~ '^https://');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chk_videos_non_negative') then
    alter table public.videos add constraint chk_videos_non_negative
      check (duration_seconds >= 0 and views_count >= 0 and likes_count >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chk_comments_content_len') then
    alter table public.comments add constraint chk_comments_content_len
      check (char_length(trim(content)) between 1 and 500);
  end if;
end;
$$;

-- ============================================================
-- TRIGGERS & RPC FUNCTIONS
-- ============================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_name text;
  v_username text;
begin
  v_name := left(coalesce(
    nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
    split_part(new.email, '@', 1),
    'Josulasok User'
  ), 60);

  v_username := lower(regexp_replace(
    coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)),
    '[^a-zA-Z0-9_]', '', 'g'
  )) || '_' || substr(new.id::text, 1, 6);

  insert into public.profiles (id, username, display_name, avatar_url)
  values (
    new.id,
    v_username,
    v_name,
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.sync_video_likes_count()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if (tg_op = 'INSERT') then
    update public.videos set likes_count = likes_count + 1 where id = new.video_id;
    return new;
  elsif (tg_op = 'DELETE') then
    update public.videos set likes_count = greatest(0, likes_count - 1) where id = old.video_id;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_video_likes_count on public.video_likes;
create trigger trg_video_likes_count
  after insert or delete on public.video_likes
  for each row execute function public.sync_video_likes_count();

create or replace function public.increment_video_views(p_video_id uuid)
returns integer
language plpgsql
security definer set search_path = public
as $$
declare
  v_new_count integer;
begin
  update public.videos
  set views_count = views_count + 1
  where id = p_video_id
  returning views_count into v_new_count;
  return coalesce(v_new_count, 0);
end;
$$;

-- ============================================================
-- FULL DATABASE LOCKDOWN (ZERO DIRECT PUBLIC / BROWSER ACCESS)
-- Even if someone discovers the Supabase URL & publishable key,
-- anon and authenticated clients CANNOT query any table directly.
-- ONLY the private backend server (service_role) has access.
-- ============================================================
alter table public.profiles enable row level security;
alter table public.videos enable row level security;
alter table public.video_likes enable row level security;
alter table public.comments enable row level security;
alter table public.subscriptions enable row level security;

alter table public.profiles force row level security;
alter table public.videos force row level security;
alter table public.video_likes force row level security;
alter table public.comments force row level security;
alter table public.subscriptions force row level security;

-- Drop any previously open client-side policies
drop policy if exists "Profiles are viewable by everyone" on public.profiles;
drop policy if exists "Users can insert their own profile" on public.profiles;
drop policy if exists "Users can update their own profile" on public.profiles;

drop policy if exists "Videos are viewable by everyone" on public.videos;
drop policy if exists "Authenticated users can upload videos" on public.videos;
drop policy if exists "Users can update their own videos" on public.videos;
drop policy if exists "Users can delete their own videos" on public.videos;

drop policy if exists "Video likes are viewable by everyone" on public.video_likes;
drop policy if exists "Authenticated users can like videos" on public.video_likes;
drop policy if exists "Users can unlike their own likes" on public.video_likes;

drop policy if exists "Comments are viewable by everyone" on public.comments;
drop policy if exists "Authenticated users can post comments" on public.comments;
drop policy if exists "Users can delete their own comments" on public.comments;

drop policy if exists "Subscriptions are viewable by everyone" on public.subscriptions;
drop policy if exists "Authenticated users can subscribe" on public.subscriptions;
drop policy if exists "Users can unsubscribe" on public.subscriptions;

-- Revoke ALL privileges from public / anon / authenticated roles
revoke all on schema public from anon, authenticated;
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

-- Grant access exclusively to service_role (private backend only)
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on function public.increment_video_views(uuid) to service_role;
