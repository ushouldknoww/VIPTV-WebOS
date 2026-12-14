-- VIPTV WebOS / VIPTV AndroidTV: synchronisation of Continue watching and WATCHED marks.
-- Run once in Supabase › SQL Editor (New query › paste › Run). It can be run again safely.
--
-- Model
--   * Account: Supabase Auth with email and password (Authentication › Providers › Email).
--   * Device: every TV or box signs in with the same email and password and gets its own random
--     token (stored here only as a SHA-256 hash). A device can be signed out alone.
--   * Items: one row per film or episode (and one "*" row per profile with the time of
--     "Clear history"), grouped by profile ("scope": playlist + family profile, as a hash).
--   * Consistency: every part of an item (Continue watching entry, position, WATCHED, removal)
--     carries the time of the change on the server clock. The server merges part by part, keeping
--     the newer one, never accepts a time in the future (it is clamped to the server time), and
--     numbers every accepted change (seq) so the apps download only what changed. A position
--     sent late by a device that was offline cannot overwrite a newer one.
--   * Access: the tables are closed (Row Level Security on, no policies). The apps use only the
--     functions below, which check the device token or the signed-in user.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

drop function if exists public.viptv_sync_get(text);
drop function if exists public.viptv_sync_put(text, text, bigint);
drop table if exists public.viptv_sync;
-- Linking with a code / QR code of an earlier version, no longer used.
drop function if exists public.viptv_link_start(text);
drop function if exists public.viptv_link_approve(text);
drop function if exists public.viptv_link_approve_device(text, text);
drop function if exists public.viptv_link_poll(text, text);
drop function if exists public.viptv_device_info(text);
drop table if exists public.viptv_links;

create table if not exists public.viptv_devices (
  token_hash  text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null default '',
  created_at  timestamptz not null default now(),
  seen_at     timestamptz not null default now()
);
create index if not exists viptv_devices_user on public.viptv_devices (user_id);

create sequence if not exists public.viptv_seq;

create table if not exists public.viptv_items (
  user_id     uuid not null references auth.users (id) on delete cascade,
  scope       text not null check (scope ~ '^[0-9a-f]{64}$'),
  item        text not null check (char_length(item) between 1 and 80),
  at          bigint not null,
  data        jsonb not null,
  device      text not null default '',
  updated_at  timestamptz not null default now(),
  seq         bigint not null,
  primary key (user_id, scope, item)
);
create index if not exists viptv_items_seq on public.viptv_items (user_id, scope, seq);

alter table public.viptv_devices enable row level security;
alter table public.viptv_items enable row level security;
revoke all on table public.viptv_devices, public.viptv_items from anon, authenticated;
revoke all on sequence public.viptv_seq from anon, authenticated;

-- Server clock in milliseconds.
create or replace function public.viptv_now_ms() returns bigint
language sql volatile set search_path = public as $$ select (extract(epoch from clock_timestamp()) * 1000)::bigint $$;

-- Owner of a device token (and "last seen" of the device).
create or replace function public.viptv_user(p_token text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  uid uuid;
begin
  update public.viptv_devices set seen_at = now()
   where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')
  returning user_id into uid;
  if uid is null then raise exception 'invalid device' using errcode = '28000'; end if;
  return uid;
end $$;

create or replace function public.viptv_new_device(p_user uuid, p_name text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  tok text := encode(gen_random_bytes(32), 'hex');
begin
  if (select count(*) from public.viptv_devices where user_id = p_user) >= 50 then
    raise exception 'too many devices';
  end if;
  insert into public.viptv_devices (token_hash, user_id, name)
  values (encode(digest(tok, 'sha256'), 'hex'), p_user, left(coalesce(p_name, ''), 60));
  return tok;
end $$;

-- After an email/password sign-in (JWT in Authorization): a token for this device.
create or replace function public.viptv_device_register(p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  return jsonb_build_object('token', public.viptv_new_device(auth.uid(), p_name), 'now', public.viptv_now_ms());
end $$;

-- Signs this device out (the token stops working).
create or replace function public.viptv_device_revoke(p_token text) returns boolean
language sql security definer set search_path = public, extensions as $$
  with d as (delete from public.viptv_devices where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') returning 1)
  select exists (select 1 from d);
$$;

-- Part-by-part merge of an item (the newer part wins; times never later than the server clock).
create or replace function public.viptv_merge(p_old jsonb, p_new jsonb, p_now bigint) returns jsonb
language plpgsql immutable as $$
declare
  o jsonb := coalesce(p_old, '{}'::jsonb);
  n jsonb := coalesce(p_new, '{}'::jsonb);
  r jsonb := '{}'::jsonb;
begin
  -- Continue watching entry: {"e": {..., "at": ms}}
  if jsonb_typeof(n -> 'e') = 'object' and least(coalesce((n -> 'e' ->> 'at')::bigint, 0), p_now) > coalesce((o -> 'e' ->> 'at')::bigint, -1) then
    r := r || jsonb_build_object('e', (n -> 'e') || jsonb_build_object('at', least((n -> 'e' ->> 'at')::bigint, p_now)));
  elsif o ? 'e' then
    r := r || jsonb_build_object('e', o -> 'e');
  end if;
  -- Position: {"p": [seconds, ms]}
  if jsonb_typeof(n -> 'p') = 'array' and least(coalesce((n -> 'p' ->> 1)::bigint, 0), p_now) > coalesce((o -> 'p' ->> 1)::bigint, -1) then
    r := r || jsonb_build_object('p', jsonb_build_array(n -> 'p' -> 0, least((n -> 'p' ->> 1)::bigint, p_now)));
  elsif o ? 'p' then
    r := r || jsonb_build_object('p', o -> 'p');
  end if;
  -- WATCHED, removal with BLUE, "Clear history" (row "*"): times, the latest wins.
  r := r || jsonb_build_object(
    'w', greatest(coalesce((o ->> 'w')::bigint, 0), least(coalesce((n ->> 'w')::bigint, 0), p_now)),
    'r', greatest(coalesce((o ->> 'r')::bigint, 0), least(coalesce((n ->> 'r')::bigint, 0), p_now)),
    'c', greatest(coalesce((o ->> 'c')::bigint, 0), least(coalesce((n ->> 'c')::bigint, 0), p_now)));
  return r;
end $$;

-- Sends changes: [{"item": "movies:12", "data": {...}}, ...] (at most 500 per call).
-- Returns the server time and the number of accepted changes.
create or replace function public.viptv_push(p_token text, p_scope text, p_items jsonb, p_device text default '')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.viptv_user(p_token);
  now_ms bigint := public.viptv_now_ms();
  x jsonb;
  old jsonb;
  merged jsonb;
  stamp bigint;
  accepted int := 0;
  cleared bigint;
begin
  if p_scope !~ '^[0-9a-f]{64}$' or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 or octet_length(p_items::text) > 1000000 then
    raise exception 'invalid push';
  end if;
  for x in select * from jsonb_array_elements(p_items) loop
    if jsonb_typeof(x -> 'data') <> 'object' or coalesce(x ->> 'item', '') !~ '^(\*|(movies|episode):[^\s]{1,64})$' then
      raise exception 'invalid item';
    end if;
    select data into old from public.viptv_items where user_id = uid and scope = p_scope and item = x ->> 'item' for update;
    merged := public.viptv_merge(old, x -> 'data', now_ms);
    if old is not null and merged = old then continue; end if;
    stamp := greatest(coalesce((merged -> 'e' ->> 'at')::bigint, 0), coalesce((merged -> 'p' ->> 1)::bigint, 0),
                      (merged ->> 'w')::bigint, (merged ->> 'r')::bigint, (merged ->> 'c')::bigint);
    insert into public.viptv_items (user_id, scope, item, at, data, device, updated_at, seq)
    values (uid, p_scope, x ->> 'item', stamp, merged, left(coalesce(p_device, ''), 60), now(), nextval('public.viptv_seq'))
    on conflict (user_id, scope, item) do update
      set at = excluded.at, data = excluded.data, device = excluded.device, updated_at = now(), seq = excluded.seq;
    accepted := accepted + 1;
  end loop;
  -- "Clear history": rows with nothing newer than it are no longer needed.
  select (data ->> 'c')::bigint into cleared from public.viptv_items where user_id = uid and scope = p_scope and item = '*';
  if cleared > 0 then
    delete from public.viptv_items where user_id = uid and scope = p_scope and item <> '*' and at <= cleared;
  end if;
  return jsonb_build_object('now', now_ms, 'accepted', accepted);
end $$;

-- Changes after p_since (seq), oldest first, at most 1000 per call ("more": call again).
create or replace function public.viptv_pull(p_token text, p_scope text, p_since bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.viptv_user(p_token);
  rows jsonb;
  n int;
begin
  select coalesce(jsonb_agg(jsonb_build_object('item', item, 'data', data, 'seq', seq) order by seq), '[]'::jsonb), count(*)
    into rows, n
    from (select item, data, seq from public.viptv_items
           where user_id = uid and scope = p_scope and seq > coalesce(p_since, 0)
           order by seq limit 1000) s;
  return jsonb_build_object('now', public.viptv_now_ms(), 'items', rows, 'more', n = 1000);
end $$;

-- Only these functions can be called by the apps.
do $$
declare f text;
begin
  foreach f in array array[
    'viptv_now_ms()', 'viptv_user(text)', 'viptv_new_device(uuid, text)', 'viptv_merge(jsonb, jsonb, bigint)',
    'viptv_device_register(text)', 'viptv_device_revoke(text)',
    'viptv_push(text, text, jsonb, text)', 'viptv_pull(text, text, bigint)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
  foreach f in array array[
    'viptv_device_register(text)', 'viptv_device_revoke(text)',
    'viptv_push(text, text, jsonb, text)', 'viptv_pull(text, text, bigint)'] loop
    execute 'grant execute on function public.' || f || ' to anon, authenticated';
  end loop;
end $$;
