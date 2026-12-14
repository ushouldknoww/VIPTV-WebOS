\set ON_ERROR_STOP 1
\set scope '''aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'''
-- sign-in of user 1 on the TV (JWT), registration of the device
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
select (public.viptv_device_register('LG OLED') ->> 'token') as tv \gset
select set_config('request.jwt.claim.sub', '', false);
set role anon;
-- push from the TV: entry + position at 1000 ms
select public.viptv_push(:'tv', :scope, '[{"item":"movies:12","data":{"e":{"kind":"movies","id":"12","name":"Film","at":1000},"p":[600,1000]}}]') ->> 'accepted' as a1;
-- late, older position from another device: kept the newer one
select public.viptv_push(:'tv', :scope, '[{"item":"movies:12","data":{"p":[100,900]}}]') ->> 'accepted' as stale_accepted;
select data -> 'p' as pos_after_stale from public.viptv_pull(:'tv', :scope, 0) x, jsonb_array_elements(x -> 'items') i(r) cross join lateral (select r -> 'data' as data) d;
-- a time in the future is clamped to the server clock
select public.viptv_push(:'tv', :scope, '[{"item":"movies:12","data":{"p":[700,99999999999999]}}]') ->> 'accepted' as future_accepted;
select ((r -> 'data' -> 'p' ->> 1)::bigint <= (extract(epoch from clock_timestamp())*1000)::bigint) as future_clamped from public.viptv_pull(:'tv', :scope, 0) x, jsonb_array_elements(x -> 'items') r;
-- watched mark merged into the same item, other parts kept
select public.viptv_push(:'tv', :scope, '[{"item":"movies:12","data":{"w":2000}}]') ->> 'accepted' as w_accepted;
select r -> 'data' -> 'e' ->> 'name' as name_kept, r -> 'data' ->> 'w' as w from public.viptv_pull(:'tv', :scope, 0) x, jsonb_array_elements(x -> 'items') r;
-- incremental pull: nothing after the last seq
select jsonb_array_length(x -> 'items') as after_last from (select public.viptv_pull(:'tv', :scope, (select max((r ->> 'seq')::bigint) from jsonb_array_elements(public.viptv_pull(:'tv', :scope, 0) -> 'items') r)) as x) t;
-- second TV: signs in with the same account and sees the same rows
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
select (public.viptv_device_register('Seconda TV') ->> 'token') as tv2 \gset
select set_config('request.jwt.claim.sub', '', false);
set role anon;
select jsonb_array_length(public.viptv_pull(:'tv2', :scope, 0) -> 'items') as tv2_sees_items;
reset role;
select 'devices=' || count(*) from public.viptv_devices where user_id = '11111111-1111-1111-1111-111111111111';
set role anon;
-- clear history: older rows removed on the server
select public.viptv_push(:'tv', :scope, ('[{"item":"*","data":{"c":' || (extract(epoch from clock_timestamp())*1000)::bigint || '}}]')::jsonb) ->> 'accepted' as cleared;
select string_agg(r ->> 'item', ',') as items_after_clear from jsonb_array_elements(public.viptv_pull(:'tv', :scope, 0) -> 'items') r;
-- another user cannot see these rows; revoked device stops working
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
select (public.viptv_device_register('Altro') ->> 'token') as other \gset
select set_config('request.jwt.claim.sub', '', false);
set role anon;
select jsonb_array_length(public.viptv_pull(:'other', :scope, 0) -> 'items') as other_user_items;
select public.viptv_device_revoke(:'tv2') as revoked;
\set ON_ERROR_STOP 0
select public.viptv_pull(:'tv2', :scope, 0);
select count(*) from public.viptv_items;
select public.viptv_device_register('anon');
select public.viptv_push(:'tv', :scope, '[{"item":"live:3","data":{}}]');
select public.viptv_link_start('old');
