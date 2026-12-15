-- Checks how store events change an account's plan (apply_store_event) and that Pro given by hand
-- is kept apart from paid Pro. Times are relative to now, so the checks never depend on the date.
\set ON_ERROR_STOP 1
reset role;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'buyer@example.com'),
  ('00000000-0000-0000-0000-0000000000d2', 'gift@example.com'),
  ('00000000-0000-0000-0000-0000000000d3', 'second@example.com'),
  ('00000000-0000-0000-0000-0000000000d4', 'oldtrial@example.com');
update public.profiles set trial_ends = now() - interval '5 days', plan = 'free' where id = '00000000-0000-0000-0000-0000000000d4';

do $$
declare
  d1 uuid := '00000000-0000-0000-0000-0000000000d1'; d2 uuid := '00000000-0000-0000-0000-0000000000d2';
  d3 uuid := '00000000-0000-0000-0000-0000000000d3'; d4 uuid := '00000000-0000-0000-0000-0000000000d4';
  t0 bigint := (extract(epoch from now()) * 1000)::bigint;
  month timestamptz := now() + interval '30 days';
  r jsonb; p public.profiles%rowtype; got text;
begin
  -- a purchase makes the account Pro until the paid date, and says where it was bought
  r := public.apply_store_event(d1, 'INITIAL_PURCHASE', month, t0, 'PLAY_STORE');
  select * into p from public.profiles where id = d1;
  if not (r->>'applied')::boolean or p.plan <> 'pro' or p.pro_until <> month or p.pro_source <> 'store' or p.store <> 'play' or p.plan_event_ms <> t0
    then raise exception 'purchase not applied: % %', r, row_to_json(p); end if;
  if not public.has_pro(d1) then raise exception 'a paid account is not Pro'; end if;

  -- a late copy of an older event changes nothing
  r := public.apply_store_event(d1, 'EXPIRATION', now() - interval '1 day', t0 - 60000, 'PLAY_STORE');
  if (r->>'applied')::boolean or (select plan from public.profiles where id = d1) <> 'pro' then raise exception 'an older expiry ended a newer purchase: %', r; end if;
  -- the same event again (a retry) is harmless
  r := public.apply_store_event(d1, 'INITIAL_PURCHASE', month, t0, 'PLAY_STORE');
  if (select pro_until from public.profiles where id = d1) <> month then raise exception 'a repeated event changed the date'; end if;

  -- an event with no end date never makes Pro endless
  r := public.apply_store_event(d1, 'RENEWAL', null, t0 + 1000, 'PLAY_STORE');
  if (r->>'applied')::boolean or (select pro_until from public.profiles where id = d1) is null then raise exception 'a store event stored Pro with no end: %', r; end if;

  -- cancelling keeps Pro until the paid date; a failed payment gives the grace period, and neither shortens it
  r := public.apply_store_event(d1, 'CANCELLATION', month, t0 + 2000, 'PLAY_STORE');
  if (select plan from public.profiles where id = d1) <> 'pro' then raise exception 'cancelling ended Pro early'; end if;
  r := public.apply_store_event(d1, 'BILLING_ISSUE', month + interval '7 days', t0 + 3000, 'PLAY_STORE');
  if (select pro_until from public.profiles where id = d1) <> month + interval '7 days' then raise exception 'grace period not given'; end if;
  r := public.apply_store_event(d1, 'CANCELLATION', month, t0 + 4000, 'PLAY_STORE');
  if (select pro_until from public.profiles where id = d1) <> month + interval '7 days' then raise exception 'a cancellation shortened the grace period'; end if;

  -- an expiry notice for a period that a newer purchase already extended is not an ending
  r := public.apply_store_event(d1, 'EXPIRATION', now() - interval '10 minutes', t0 + 5000, 'PLAY_STORE');
  if (r->>'applied')::boolean or not public.has_pro(d1) then raise exception 'a stale expiry ended a covered account: %', r; end if;

  -- a refund ends access at once; the trial is still running, so the account is back on trial
  r := public.apply_store_event(d1, 'REFUND', month, t0 + 6000, 'PLAY_STORE');
  select * into p from public.profiles where id = d1;
  if p.plan <> 'trial' or p.pro_until > now() or p.pro_source is not null then raise exception 'refund did not end Pro: %', row_to_json(p); end if;
  -- ...and the purchase event of that refunded period, arriving late, cannot bring Pro back
  r := public.apply_store_event(d1, 'INITIAL_PURCHASE', month, t0 + 500, 'PLAY_STORE');
  if (select plan from public.profiles where id = d1) <> 'trial' then raise exception 'a late purchase event undid a refund'; end if;

  -- the trial ended long ago: expiry puts the account on free
  r := public.apply_store_event(d4, 'RENEWAL', month, t0, 'APP_STORE');
  if (select store from public.profiles where id = d4) <> 'app_store' then raise exception 'App Store not recorded'; end if;
  r := public.apply_store_event(d4, 'EXPIRATION', month, t0 + 1000, 'APP_STORE');   -- the expiry of that same period
  select * into p from public.profiles where id = d4;
  if p.plan <> 'free' or p.pro_until > now() or public.has_pro(d4) then raise exception 'expiry did not end Pro: %', row_to_json(p); end if;

  -- Pro given by hand: no purchase, expiry, refund or transfer touches it
  got := public.give_pro('GIFT@example.com');
  if got not like 'Pro given to%' then raise exception 'give_pro said: %', got; end if;
  if public.give_pro('nobody@example.com') not like 'No account%' then raise exception 'give_pro accepted an unknown email'; end if;
  select * into p from public.profiles where id = d2;
  if p.plan <> 'pro' or p.pro_until is not null or p.pro_source <> 'manual' then raise exception 'give_pro: %', row_to_json(p); end if;
  perform public.apply_store_event(d2, 'INITIAL_PURCHASE', month, t0, 'PLAY_STORE');
  perform public.apply_store_event(d2, 'EXPIRATION', now() - interval '1 minute', t0 + 1000, 'PLAY_STORE');
  perform public.apply_store_event(d2, 'REFUND', null, t0 + 2000, 'PLAY_STORE');
  perform public.apply_store_event(d2, 'TRANSFER', null, t0 + 3000, null);
  r := public.apply_store_event(d2, 'SYNC', null, t0 + 4000, null);
  select * into p from public.profiles where id = d2;
  if p.plan <> 'pro' or p.pro_until is not null or p.pro_source <> 'manual' or (r->>'applied')::boolean or not public.has_pro(d2)
    then raise exception 'a store event changed Pro given by hand: % %', r, row_to_json(p); end if;

  -- the old way of giving Pro (plan and an empty date, nothing else) is still understood as a gift
  update public.profiles set plan = 'pro', pro_until = null where id = d3;
  if (select pro_source from public.profiles where id = d3) <> 'manual' then raise exception 'Pro with no end date was not marked as given by hand'; end if;
  -- a gift with an end date, once over, no longer blocks a real purchase
  perform public.give_pro('second@example.com', now() - interval '1 day');
  if public.has_pro(d3) then raise exception 'a gift past its end date still counts'; end if;
  r := public.apply_store_event(d3, 'INITIAL_PURCHASE', month, t0, 'APP_STORE');
  if (select pro_source from public.profiles where id = d3) <> 'store' then raise exception 'purchase after an ended gift was refused: %', r; end if;

  -- restore on another account: the subscription leaves the first account and reaches the second with its end date
  r := public.apply_store_event(d3, 'TRANSFER', null, t0 + 1000, null);
  if (r->>'released_until')::timestamptz <> month or r->>'plan' <> 'trial' then raise exception 'transfer out: %', r; end if;
  r := public.apply_store_event(d4, 'TRANSFER', (r->>'released_until')::timestamptz, t0 + 2000, null);
  select * into p from public.profiles where id = d4;
  if p.plan <> 'pro' or p.pro_until <> month or p.store <> 'app_store' then raise exception 'transfer in: %', row_to_json(p); end if;

  -- what RevenueCat says right now ('SYNC'): active sets the date, none ends it
  r := public.apply_store_event(d4, 'SYNC', month + interval '1 day', t0 + 9000, 'play_store');
  if (select pro_until from public.profiles where id = d4) <> month + interval '1 day' or r->>'store' <> 'play' then raise exception 'sync active: %', r; end if;
  r := public.apply_store_event(d4, 'SYNC', null, t0 + 9500, null);
  if (select plan from public.profiles where id = d4) <> 'free' then raise exception 'sync with no subscription did not end Pro'; end if;

  -- a renewal the store reports late: a paid account stays Pro for 24 hours past its paid date, no longer
  perform public.apply_store_event(d4, 'RENEWAL', month, t0 + 9600, 'PLAY_STORE');
  update public.profiles set pro_until = now() - interval '1 hour' where id = d4;
  select * into p from public.profiles where id = d4;
  if p.plan <> 'pro' or p.pro_source <> 'store' or not public.has_pro(d4) then raise exception 'a paid account lost Pro one hour past its paid date: %', row_to_json(p); end if;
  update public.profiles set pro_until = now() - interval '25 hours' where id = d4;
  if public.has_pro(d4) then raise exception 'a paid account is still Pro 25 hours past its paid date'; end if;
  -- ...but when the store says it is over, it is over at once
  update public.profiles set pro_until = now() - interval '1 hour' where id = d4;
  perform public.apply_store_event(d4, 'EXPIRATION', now() - interval '1 hour', t0 + 9700, 'PLAY_STORE');
  if public.has_pro(d4) then raise exception 'an expiry left the account Pro'; end if;
  perform public.apply_store_event(d4, 'RENEWAL', month, t0 + 9750, 'PLAY_STORE');
  update public.profiles set pro_until = now() - interval '1 hour' where id = d4;
  perform public.apply_store_event(d4, 'REFUND', null, t0 + 9800, 'PLAY_STORE');
  if public.has_pro(d4) then raise exception 'a refund left the account Pro'; end if;
  perform public.apply_store_event(d4, 'RENEWAL', month, t0 + 9820, 'PLAY_STORE');
  update public.profiles set pro_until = now() - interval '1 hour' where id = d4;
  perform public.apply_store_event(d4, 'SYNC', now() - interval '1 hour', t0 + 9850, 'PLAY_STORE');   -- RevenueCat says: ended, not renewing
  if public.has_pro(d4) then raise exception 'a subscription the store reports as ended left the account Pro'; end if;
  -- Pro given by hand with an end date ends on that date, to the minute
  perform public.give_pro('second@example.com', now() - interval '5 minutes');
  if public.has_pro(d3) then raise exception 'a gift 5 minutes past its end date still counts'; end if;
  perform public.give_pro('second@example.com', now() + interval '5 minutes');
  if not public.has_pro(d3) then raise exception 'a gift that has not ended does not count'; end if;
  update public.profiles set plan = 'trial', pro_until = null where id = d3;

  -- moving to the yearly plan: the "product changed" notice carries the old product's date, already past. It
  -- changes nothing, not even the newest-event mark, so the purchase notice sent with it still counts
  -- although its own time is slightly older.
  perform public.apply_store_event(d4, 'RENEWAL', month, t0 + 10000, 'PLAY_STORE');
  r := public.apply_store_event(d4, 'PRODUCT_CHANGE', now() - interval '1 minute', t0 + 12000, 'PLAY_STORE');
  select * into p from public.profiles where id = d4;
  if (r->>'applied')::boolean or p.plan <> 'pro' or p.pro_until <> month or p.plan_event_ms <> t0 + 10000 or not public.has_pro(d4)
    then raise exception 'a change of product ended or marked a paid account: % %', r, row_to_json(p); end if;
  r := public.apply_store_event(d4, 'PRODUCT_CHANGE', null, t0 + 12000, 'PLAY_STORE');
  r := public.apply_store_event(d4, 'PRODUCT_CHANGE', month - interval '1 day', t0 + 12000, 'PLAY_STORE');
  select * into p from public.profiles where id = d4;
  if (r->>'applied')::boolean or p.pro_until <> month or p.plan_event_ms <> t0 + 10000 then raise exception 'a change of product shortened the plan: % %', r, row_to_json(p); end if;
  r := public.apply_store_event(d4, 'INITIAL_PURCHASE', month + interval '335 days', t0 + 11000, 'PLAY_STORE');
  if not (r->>'applied')::boolean or (select pro_until from public.profiles where id = d4) <> month + interval '335 days'
    then raise exception 'the purchase that came with a change of product was dropped: %', r; end if;
  -- a change notice with a later date than the stored one still extends
  r := public.apply_store_event(d4, 'PRODUCT_CHANGE', month + interval '336 days', t0 + 13000, 'PLAY_STORE');
  if not (r->>'applied')::boolean or (select pro_until from public.profiles where id = d4) <> month + interval '336 days' then raise exception 'a change of product with a later date did not extend: %', r; end if;
  -- and on an account that is not paid it never brings an ended plan back with a past date
  perform public.apply_store_event(d4, 'EXPIRATION', month + interval '336 days', t0 + 14000, 'PLAY_STORE');
  r := public.apply_store_event(d4, 'PRODUCT_CHANGE', now() - interval '1 minute', t0 + 15000, 'PLAY_STORE');
  if (select plan from public.profiles where id = d4) <> 'free' then raise exception 'a change of product changed a free account: %', r; end if;

  -- events that are not about the plan, and accounts that do not exist
  r := public.apply_store_event(d4, 'SUBSCRIPTION_PAUSED', month, t0 + 19900, 'PLAY_STORE');
  if (r->>'applied')::boolean then raise exception 'an unknown event type changed the plan'; end if;
  r := public.apply_store_event('00000000-0000-0000-0000-0000000000ff', 'RENEWAL', month, t0, 'PLAY_STORE');
  if r->>'reason' <> 'no such account' then raise exception 'missing account: %', r; end if;
end $$;

-- only the server may apply store events or give Pro
set role authenticated; set request.uid = '00000000-0000-0000-0000-0000000000d4';
do $$ begin
  begin perform public.apply_store_event(auth.uid(), 'RENEWAL', now() + interval '1 year', 1, 'PLAY_STORE'); raise exception 'a therapist could apply a store event';
  exception when insufficient_privilege then null; end;
  begin perform public.give_pro('oldtrial@example.com'); raise exception 'a therapist could give Pro';
  exception when insufficient_privilege then null; end;
  if (select count(*) from public.profiles where pro_source is not null or plan_event_ms is not null) > 1 then raise exception 'another account''s plan is visible'; end if;
end $$;
set role anon; set request.uid = '';
do $$ begin
  begin perform public.apply_store_event('00000000-0000-0000-0000-0000000000d4', 'RENEWAL', now() + interval '1 year', 1, 'PLAY_STORE'); raise exception 'a visitor could apply a store event';
  exception when insufficient_privilege then null; end;
end $$;
reset role; set role service_role;
do $$ begin
  if (public.apply_store_event('00000000-0000-0000-0000-0000000000d4', 'SUBSCRIPTION_PAUSED', null, null, null)->>'plan') is null then raise exception 'the server role cannot apply store events'; end if;
end $$;
reset role;
delete from auth.users where id::text like '%-0000000000d_';
\echo 'All plan rules hold.'
