-- ============================================================
-- Josulasok TV - Supabase Database Schema & Seed Data
-- Run this in Supabase SQL Editor (already applied automatically)
-- ============================================================

-- 1. Profiles table (mirrors auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  display_name text not null default 'Josulasok Creator',
  avatar_url text,
  bio text default '',
  subscribers_count integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Profiles are viewable by everyone" on public.profiles;
create policy "Profiles are viewable by everyone"
  on public.profiles for select
  using (true);

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Trigger to auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_name text;
  v_username text;
begin
  v_name := coalesce(
    new.raw_user_meta_data->>'display_name',
    split_part(new.email, '@', 1),
    'Josulasok User'
  );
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

-- 2. Videos table (stores both standard videos and Shorts)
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

alter table public.videos enable row level security;

drop policy if exists "Videos are viewable by everyone" on public.videos;
create policy "Videos are viewable by everyone"
  on public.videos for select
  using (true);

drop policy if exists "Authenticated users can upload videos" on public.videos;
create policy "Authenticated users can upload videos"
  on public.videos for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own videos" on public.videos;
create policy "Users can update their own videos"
  on public.videos for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own videos" on public.videos;
create policy "Users can delete their own videos"
  on public.videos for delete
  to authenticated
  using (auth.uid() = user_id);

-- 3. Video Likes table
create table if not exists public.video_likes (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (video_id, user_id)
);

alter table public.video_likes enable row level security;

drop policy if exists "Video likes are viewable by everyone" on public.video_likes;
create policy "Video likes are viewable by everyone"
  on public.video_likes for select
  using (true);

drop policy if exists "Authenticated users can like videos" on public.video_likes;
create policy "Authenticated users can like videos"
  on public.video_likes for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can unlike their own likes" on public.video_likes;
create policy "Users can unlike their own likes"
  on public.video_likes for delete
  to authenticated
  using (auth.uid() = user_id);

-- Trigger to keep videos.likes_count in sync
create or replace function public.sync_video_likes_count()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if (tg_op = 'INSERT') then
    update public.videos
    set likes_count = likes_count + 1
    where id = new.video_id;
    return new;
  elsif (tg_op = 'DELETE') then
    update public.videos
    set likes_count = greatest(0, likes_count - 1)
    where id = old.video_id;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_video_likes_count on public.video_likes;
create trigger trg_video_likes_count
  after insert or delete on public.video_likes
  for each row execute function public.sync_video_likes_count();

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

alter table public.comments enable row level security;

drop policy if exists "Comments are viewable by everyone" on public.comments;
create policy "Comments are viewable by everyone"
  on public.comments for select
  using (true);

drop policy if exists "Authenticated users can post comments" on public.comments;
create policy "Authenticated users can post comments"
  on public.comments for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own comments" on public.comments;
create policy "Users can delete their own comments"
  on public.comments for delete
  to authenticated
  using (auth.uid() = user_id);

-- 5. Subscriptions table
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  subscriber_id uuid not null references auth.users(id) on delete cascade,
  channel_name text not null,
  created_at timestamptz not null default now(),
  unique (subscriber_id, channel_name)
);

alter table public.subscriptions enable row level security;

drop policy if exists "Subscriptions are viewable by everyone" on public.subscriptions;
create policy "Subscriptions are viewable by everyone"
  on public.subscriptions for select
  using (true);

drop policy if exists "Authenticated users can subscribe" on public.subscriptions;
create policy "Authenticated users can subscribe"
  on public.subscriptions for insert
  to authenticated
  with check (auth.uid() = subscriber_id);

drop policy if exists "Users can unsubscribe" on public.subscriptions;
create policy "Users can unsubscribe"
  on public.subscriptions for delete
  to authenticated
  using (auth.uid() = subscriber_id);

-- 6. Safe view-counter RPC (callable by anyone watching a video)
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

grant execute on function public.increment_video_views(uuid) to anon, authenticated;

-- 7. Seed initial playable Shorts & Recommended videos (only if table is empty)
do $$
begin
  if not exists (select 1 from public.videos limit 1) then
    insert into public.videos (
      channel_name, title, description, video_url, thumbnail_url,
      is_short, duration_seconds, category, views_count, likes_count, created_at
    ) values
    -- SHORTS (5 featured)
    (
      'Josulasok TV',
      'Homemade Spicy Ramen in 15s',
      'Quick, rich, and fiery homemade ramen recipe you can whip up in minutes! #ramen #shorts #cooking',
      'https://res.cloudinary.com/demo/video/upload/samples/cld-sample-video.mp4',
      'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=800&q=80',
      true, 15, 'Food', 452000, 31400, now() - interval '1 day'
    ),
    (
      'Josulasok TV',
      'Epic Clutch Win! #gaming',
      'Last-second 1v4 clutch win with zero room for error. Drop a like if you felt that adrenaline!',
      'https://res.cloudinary.com/demo/video/upload/race_road_car.mp4',
      'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=800&q=80',
      true, 32, 'Gaming', 120000, 9800, now() - interval '2 days'
    ),
    (
      'Josulasok TV',
      'Hidden Forest Trail',
      'Found this breathtaking mountain trail tucked away behind pine valleys. Nature at its finest.',
      'https://res.cloudinary.com/demo/video/upload/forest_bike.mp4',
      'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=800&q=80',
      true, 18, 'Travel', 980000, 74200, now() - interval '3 days'
    ),
    (
      'Josulasok TV',
      'Lo-fi Beat for Study',
      'Chill green-room synth vibes and dusty drums for late night coding and studying.',
      'https://res.cloudinary.com/demo/video/upload/samples/dance-2.mp4',
      'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=800&q=80',
      true, 22, 'Music', 210000, 18500, now() - interval '4 days'
    ),
    (
      'Josulasok TV',
      'Quick Desk Organizer DIY',
      'Minimalist wooden desk organizer built with scrap plywood in under 25 seconds!',
      'https://res.cloudinary.com/demo/video/upload/dog.mp4',
      'https://images.unsplash.com/photo-1452860606245-08befc0ff44b?auto=format&fit=crop&w=800&q=80',
      true, 25, 'DIY', 185000, 14200, now() - interval '5 days'
    ),

    -- RECOMMENDED VIDEOS (8 featured)
    (
      'Josulasok TV',
      'Sinigang Recipe | Easy Filipino Sour Soup at Home',
      'Step-by-step authentic Pork Sinigang with tamarind broth, kangkong, radish, and tender pork belly. Comfort food made simple!',
      'https://res.cloudinary.com/demo/video/upload/sea_turtle.mp4',
      'https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=800&q=80',
      false, 754, 'Food', 1200000, 64000, now() - interval '2 days'
    ),
    (
      'Josulasok TV',
      'Exploring Palawan | Island Hopping Adventure Vlog',
      'Crystal-clear lagoons, hidden limestone cliffs, and island hopping across El Nido and Coron, Palawan.',
      'https://res.cloudinary.com/demo/video/upload/rafting.mp4',
      'https://images.unsplash.com/photo-1518509562904-e7ef99cdcc86?auto=format&fit=crop&w=800&q=80',
      false, 497, 'Travel', 543000, 29400, now() - interval '7 days'
    ),
    (
      'Josulasok TV',
      'Best Budget Phone 2024 | Top Picks Under 10k PHP',
      'Full camera, gaming, battery, and display comparison of the best budget smartphones under 10,000 PHP.',
      'https://res.cloudinary.com/demo/video/upload/finish_line.mp4',
      'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=800&q=80',
      false, 902, 'Tech', 2100000, 95200, now() - interval '21 days'
    ),
    (
      'Josulasok TV',
      'How to Start Your Channel in 2024',
      'Everything you need to know about lighting, audio, thumbnails, and storytelling to grow your channel from zero.',
      'https://res.cloudinary.com/demo/video/upload/elephants.mp4',
      'https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?auto=format&fit=crop&w=800&q=80',
      false, 754, 'Creator', 24000, 1850, now() - interval '2 days'
    ),
    (
      'Josulasok TV',
      'Top 5 Hiking Spots You Must Visit',
      'Pack your boots! Here are our top five unforgettable forest and alpine ridge hikes around the world.',
      'https://res.cloudinary.com/demo/video/upload/ski_jump.mp4',
      'https://images.unsplash.com/photo-1551632811-561732d1e306?auto=format&fit=crop&w=800&q=80',
      false, 501, 'Travel', 11000, 940, now() - interval '5 days'
    ),
    (
      'Josulasok TV',
      'Easy Creamy Garlic Pasta Recipe',
      'Silky parmesan garlic cream sauce tossed with al dente spaghetti in one pan — ready in 15 minutes.',
      'https://res.cloudinary.com/demo/video/upload/snow_horses.mp4',
      'https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?auto=format&fit=crop&w=800&q=80',
      false, 902, 'Food', 52000, 4120, now() - interval '7 days'
    ),
    (
      'Josulasok TV',
      'Best Budget Headphones 2024 Review',
      'Testing active noise cancellation, bass response, mic clarity, and 40-hour battery claims on top budget headphones.',
      'https://res.cloudinary.com/demo/video/upload/samples/sea-turtle.mp4',
      'https://images.unsplash.com/photo-1583394838336-acd977736f90?auto=format&fit=crop&w=800&q=80',
      false, 1330, 'Tech', 33000, 2760, now() - interval '3 days'
    ),
    (
      'Josulasok TV',
      'Learn Python in 30 Minutes | Beginner Tutorial',
      'Master variables, loops, functions, dictionaries, and build your first mini-project in Python from scratch.',
      'https://res.cloudinary.com/demo/video/upload/samples/elephants.mp4',
      'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=800&q=80',
      false, 1965, 'Education', 90000, 7800, now() - interval '7 days'
    ),
    (
      'Josulasok TV',
      'Night City Lights - Budapest Walk',
      '4K ambient evening walk along the Danube riverfront with city reflections and relaxing street soundscapes.',
      'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
      'https://images.unsplash.com/photo-1519501025264-65ba15a82390?auto=format&fit=crop&w=800&q=80',
      false, 607, 'Travel', 18000, 1520, now() - interval '4 days'
    );
  end if;
end;
$$;
