-- NAS Bible Reader on the web: Supabase schema (phase 2: accounts and sync).
-- Run once in the Supabase SQL editor (Database → SQL Editor → New query → paste → Run).
--
-- Every table matches a collection in web/src/app/store.js:
--   id uuid          made on the device, so offline edits keep their identity when they sync
--   updated_at       last change (the app merges by last-writer-wins)
--   deleted          soft delete, so deletions sync between devices
-- Row-level security: each person can see and change only their own rows. The anon key in the
-- web app is public by design; these policies are what keep data private.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  translation  text not null default 'kjv' check (translation in ('kjv', 'asv', 'web')),
  settings     jsonb not null default '{}'::jsonb check (pg_column_size(settings) < 8192),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- A profile row is made automatically when someone signs up.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 80))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- shared columns
-- Verse references: book 1-66, chapter 1-150, verse 0-176 (0 = Psalm title).

create table if not exists public.bookmarks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id    smallint not null check (book_id between 1 and 66),
  chapter    smallint not null check (chapter between 1 and 150),
  verse      smallint not null check (verse between 0 and 176),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted    boolean not null default false
);

create table if not exists public.highlights (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id    smallint not null check (book_id between 1 and 66),
  chapter    smallint not null check (chapter between 1 and 150),
  verse      smallint not null check (verse between 0 and 176),
  color      text not null check (color in ('yellow', 'green', 'blue', 'pink', 'purple')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted    boolean not null default false
);

create table if not exists public.notes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id    smallint not null check (book_id between 1 and 66),
  chapter    smallint not null check (chapter between 1 and 150),
  verse      smallint not null check (verse between 0 and 176),
  note       text not null check (char_length(note) <= 20000),
  tags       text not null default '' check (char_length(tags) <= 400),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted    boolean not null default false
);

create table if not exists public.plan_progress (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id    text not null check (plan_id ~ '^[a-z0-9-]{1,40}$'),
  start_date date not null,
  days_done  smallint[] not null default '{}' check (cardinality(days_done) <= 366),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted    boolean not null default false
);

create table if not exists public.prayer_requests (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  details     text not null default '' check (char_length(details) <= 5000),
  verses      text not null default '' check (char_length(verses) <= 500),
  tags        text not null default '' check (char_length(tags) <= 300),
  answered_on date,
  answer_note text not null default '' check (char_length(answer_note) <= 2000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted     boolean not null default false
);

create table if not exists public.reading_days (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date       date not null,
  kind       text not null default 'read' check (kind in ('read', 'plan', 'devotional')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted    boolean not null default false
);

-- Placeholder for sermons (a later phase). Owned by the person who adds them; private until a
-- sharing model is designed, so nothing is public by accident.
create table if not exists public.sermons (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 200),
  preached_on date,
  passages   text not null default '' check (char_length(passages) <= 500),
  body       text not null default '' check (char_length(body) <= 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted    boolean not null default false
);

-- One live row per verse / plan / day for each person (deleted rows don't count).
create unique index if not exists bookmarks_one   on public.bookmarks (user_id, book_id, chapter, verse) where not deleted;
create unique index if not exists highlights_one  on public.highlights (user_id, book_id, chapter, verse) where not deleted;
create unique index if not exists notes_one       on public.notes (user_id, book_id, chapter, verse) where not deleted;
create unique index if not exists plan_one        on public.plan_progress (user_id, plan_id) where not deleted;
create unique index if not exists reading_day_one on public.reading_days (user_id, date) where not deleted;
-- Sync asks "what changed since…", per person.
create index if not exists bookmarks_sync  on public.bookmarks (user_id, updated_at);
create index if not exists highlights_sync on public.highlights (user_id, updated_at);
create index if not exists notes_sync      on public.notes (user_id, updated_at);
create index if not exists plan_sync       on public.plan_progress (user_id, updated_at);
create index if not exists prayer_sync     on public.prayer_requests (user_id, updated_at);
create index if not exists reading_sync    on public.reading_days (user_id, updated_at);
create index if not exists sermons_sync    on public.sermons (user_id, updated_at);

-- ---------------------------------------------------------------- updated_at kept honest by the server
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := greatest(coalesce(new.updated_at, now()), coalesce(old.updated_at, '-infinity'::timestamptz));
  if new.updated_at > now() + interval '5 minutes' then new.updated_at := now(); end if;  -- no dates in the future
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles','bookmarks','highlights','notes','plan_progress','prayer_requests','reading_days','sermons'] loop
    execute format('drop trigger if exists touch on public.%I', t);
    execute format('create trigger touch before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- row-level security
alter table public.profiles        enable row level security;
alter table public.bookmarks       enable row level security;
alter table public.highlights      enable row level security;
alter table public.notes           enable row level security;
alter table public.plan_progress   enable row level security;
alter table public.prayer_requests enable row level security;
alter table public.reading_days    enable row level security;
alter table public.sermons         enable row level security;

drop policy if exists "own profile: read"   on public.profiles;
drop policy if exists "own profile: update" on public.profiles;
create policy "own profile: read"   on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "own profile: update" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
-- Profiles are created by the trigger above and removed with the account, so no insert/delete policy.

do $$
declare t text;
begin
  foreach t in array array['bookmarks','highlights','notes','plan_progress','prayer_requests','reading_days','sermons'] loop
    execute format('drop policy if exists "own rows: read" on public.%I', t);
    execute format('drop policy if exists "own rows: add" on public.%I', t);
    execute format('drop policy if exists "own rows: change" on public.%I', t);
    execute format('drop policy if exists "own rows: remove" on public.%I', t);
    execute format('create policy "own rows: read" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
    execute format('create policy "own rows: add" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "own rows: change" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "own rows: remove" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

-- Signed-out visitors (the anon role) get nothing.
revoke all on public.profiles, public.bookmarks, public.highlights, public.notes, public.plan_progress,
  public.prayer_requests, public.reading_days, public.sermons from anon;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.bookmarks, public.highlights, public.notes, public.plan_progress,
  public.prayer_requests, public.reading_days, public.sermons to authenticated;
