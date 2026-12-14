-- Checks the access rules in supabase/schema.sql. Any broken rule stops with an error.
\set ON_ERROR_STOP 1

-- two therapists sign up (the schema's trigger gives each a profile)
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"name":"Therapist A"}'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', '{"name":"Therapist B"}');


-- as therapist A
set role authenticated; set request.uid = '00000000-0000-0000-0000-00000000000a';
insert into public.records (user_id, kind, id, data) values ('00000000-0000-0000-0000-00000000000a', 'clients', 'c1', '{"name":"Maya"}');
insert into public.shared_programs (token, data) values ('tokenA_aaaaaaaaaaaaaaaaaa', '{"who":"Maya","items":[]}');
do $$ begin
  if (select count(*) from public.records) <> 1 then raise exception 'A should see its own record'; end if;
  if (select count(*) from public.profiles) <> 1 then raise exception 'A should see only its own profile'; end if;
  begin
    insert into public.shared_programs (token, data) values ('short', '{}');
    raise exception 'a short link code was accepted';
  exception when check_violation then null; end;
  begin
    insert into public.records (user_id, kind, id, data) values ('00000000-0000-0000-0000-00000000000b', 'clients', 'x', '{}');
    raise exception 'A could write a record for B';
  exception when insufficient_privilege then null; end;
end $$;

-- the plan belongs to the server: an account cannot make itself Pro or stretch its trial
do $$
declare col text;
begin
  foreach col in array array['plan = ''pro''', 'trial_ends = now() + interval ''10 years''', 'pro_until = now() + interval ''10 years''',
                             'pro_source = ''manual''', 'store = ''play''', 'plan_event_ms = 1', 'id = gen_random_uuid()'] loop
    begin
      execute 'update public.profiles set ' || col;
      raise exception 'A could change its own profile: %', col;
    exception when insufficient_privilege then null; end;
  end loop;
  begin insert into public.profiles (id, plan) values (gen_random_uuid(), 'pro'); raise exception 'A could add a profile';
  exception when insufficient_privilege then null; end;
  begin delete from public.profiles; raise exception 'A could delete its profile';
  exception when insufficient_privilege then null; end;
  begin perform public.has_pro('00000000-0000-0000-0000-00000000000b'); raise exception 'A could ask whether B is Pro';
  exception when insufficient_privilege then null; end;
  update public.profiles set name = 'Therapist A, PT';   -- the name is theirs to change
  if (select plan from public.profiles) <> 'trial' then raise exception 'the plan changed'; end if;
end $$;

-- as therapist B: sees nothing of A, changes nothing of A
set request.uid = '00000000-0000-0000-0000-00000000000b';
update public.records set data = '{"hacked":1}';
update public.shared_programs set data = '{"hacked":1}';
delete from public.records;
do $$ begin
  if (select count(*) from public.records) <> 0 then raise exception 'B can see A''s records'; end if;
  if (select count(*) from public.shared_programs) <> 0 then raise exception 'B can see A''s shared programs'; end if;
end $$;
reset role;
do $$ begin
  if exists (select 1 from public.records where data ? 'hacked') or exists (select 1 from public.shared_programs where data ? 'hacked')
    or (select count(*) from public.records) <> 1 then raise exception 'B changed A''s data'; end if;
end $$;

-- the client's exercise page, with no account
set role anon; set request.uid = '';
do $$ begin
  begin perform 1 from public.records; raise exception 'anon can read records'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.shared_programs; raise exception 'anon can list shared programs'; exception when insufficient_privilege then null; end;
  if public.get_shared_program('tokenA_aaaaaaaaaaaaaaaaaa') ->> 'who' <> 'Maya' then raise exception 'the page cannot open its program'; end if;
  if public.get_shared_program('wrong_token_aaaaaaaaaaaaa') is not null then raise exception 'a wrong link opened something'; end if;
  perform public.mark_program_done('tokenA_aaaaaaaaaaaaaaaaaa', current_date, array[0, 2]);
  perform public.mark_program_done('tokenA_aaaaaaaaaaaaaaaaaa', current_date - 30, array[1]);
  perform public.rate_program_day('tokenA_aaaaaaaaaaaaaaaaaa', current_date, 4);
  perform public.rate_program_day('tokenA_aaaaaaaaaaaaaaaaaa', current_date, 11);
  perform public.rate_program_day('wrong_token_aaaaaaaaaaaaa', current_date, 2);
  if public.get_shared_program('tokenA_aaaaaaaaaaaaaaaaaa') -> 'feedback' <> jsonb_build_object(current_date::text, 4) then
    raise exception 'pain rating not recorded as expected: %', public.get_shared_program('tokenA_aaaaaaaaaaaaaaaaaa') -> 'feedback'; end if;
  if public.get_shared_program('tokenA_aaaaaaaaaaaaaaaaaa') -> 'done' <> jsonb_build_object(current_date::text, jsonb_build_array(0, 2)) then
    raise exception 'ticks were not recorded as expected: %', public.get_shared_program('tokenA_aaaaaaaaaaaaaaaaaa') -> 'done'; end if;
end $$;

-- client exercise pages are a Pro feature, and the server decides it
reset role;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'free@example.com'),
  ('00000000-0000-0000-0000-0000000000e2', 'trial@example.com'),
  ('00000000-0000-0000-0000-0000000000e3', 'paid@example.com'),
  ('00000000-0000-0000-0000-0000000000e4', 'gifted.pages@example.com'),
  ('00000000-0000-0000-0000-0000000000e5', 'lapsed@example.com'),
  ('00000000-0000-0000-0000-0000000000e6', 'trialover@example.com');
update public.profiles set plan = 'free', trial_ends = now() - interval '1 day' where id = '00000000-0000-0000-0000-0000000000e1';
update public.profiles set trial_ends = now() - interval '40 days' where id in ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000e5');
select public.apply_store_event('00000000-0000-0000-0000-0000000000e3', 'INITIAL_PURCHASE', now() + interval '30 days', 1, 'PLAY_STORE') \gset paid_
select public.give_pro('gifted.pages@example.com') \gset gift_
-- e5 paid once and published a page; e6 published during the trial. Both plans have since ended.
select public.apply_store_event('00000000-0000-0000-0000-0000000000e5', 'INITIAL_PURCHASE', now() + interval '30 days', 1, 'APP_STORE') \gset lapsed_
insert into public.shared_programs (token, user_id, data) values
  ('tokenE5_aaaaaaaaaaaaaaaaa', '00000000-0000-0000-0000-0000000000e5', '{"who":"Old client","items":[]}'),
  ('tokenE6_aaaaaaaaaaaaaaaaa', '00000000-0000-0000-0000-0000000000e6', '{"who":"Trial client","items":[]}');
select public.apply_store_event('00000000-0000-0000-0000-0000000000e5', 'EXPIRATION', now() + interval '30 days', 2, 'APP_STORE') \gset ended_
update public.profiles set trial_ends = now() - interval '1 hour' where id = '00000000-0000-0000-0000-0000000000e6';

set role authenticated;
do $$
declare who text;
begin
  -- free: cannot publish
  perform set_config('request.uid', '00000000-0000-0000-0000-0000000000e1', false);
  begin insert into public.shared_programs (token, data) values ('tokenE1_aaaaaaaaaaaaaaaaa', '{"items":[]}'); raise exception 'a free account published an exercise page';
  exception when insufficient_privilege then null; end;
  -- trial, paid Pro and Pro given by hand: can publish and update (the app saves with insert-or-update)
  foreach who in array array['e2', 'e3', 'e4'] loop
    perform set_config('request.uid', '00000000-0000-0000-0000-0000000000' || who, false);
    insert into public.shared_programs (token, data) values ('token_' || who || '_aaaaaaaaaaaaaaaa', '{"items":[]}')
      on conflict (token) do update set data = excluded.data;
    insert into public.shared_programs (token, data) values ('token_' || who || '_aaaaaaaaaaaaaaaa', '{"items":[],"note":"v2"}')
      on conflict (token) do update set data = excluded.data;
    if (select data->>'note' from public.shared_programs) is distinct from 'v2' then raise exception '% could not update its page', who; end if;
    begin insert into public.shared_programs (token, data) values ('token_big_' || who || '_aaaaaaaaaaaa', jsonb_build_object('note', repeat('x', 250000))); raise exception 'an oversized page was accepted';
    exception when check_violation then null; end;
  end loop;
  -- plan ended (paid Pro that expired, and a trial that ran out): the page can be read and removed, not changed or republished
  foreach who in array array['e5', 'e6'] loop
    perform set_config('request.uid', '00000000-0000-0000-0000-0000000000' || who, false);
    if (select count(*) from public.shared_programs) <> 1 then raise exception '% cannot see its own page after the plan ended', who; end if;
    begin update public.shared_programs set data = '{"items":[],"note":"changed"}'; raise exception '% changed a page after the plan ended', who;
    exception when insufficient_privilege then null; end;
    begin insert into public.shared_programs (token, data) values ('token_new_' || who || '_aaaaaaaaaaaa', '{"items":[]}'); raise exception '% published after the plan ended', who;
    exception when insufficient_privilege then null; end;
  end loop;
end $$;
-- the client of a lapsed account still opens the page and ticks exercises
set role anon; set request.uid = '';
do $$ begin
  if public.get_shared_program('tokenE5_aaaaaaaaaaaaaaaaa') ->> 'who' <> 'Old client' then raise exception 'a client''s link stopped working when the plan ended'; end if;
  perform public.mark_program_done('tokenE5_aaaaaaaaaaaaaaaaa', current_date, array[0]);
  if public.get_shared_program('tokenE5_aaaaaaaaaaaaaaaaa') -> 'done' <> jsonb_build_object(current_date::text, jsonb_build_array(0)) then raise exception 'a client could not tick after the plan ended'; end if;
  begin perform public.my_plan_is_pro(); raise exception 'a visitor could ask about plans'; exception when insufficient_privilege then null; end;
end $$;
-- ...and the therapist can still unpublish it
set role authenticated; set request.uid = '00000000-0000-0000-0000-0000000000e5';
delete from public.shared_programs;
reset role;
do $$ begin
  if (select plan from public.profiles where id = '00000000-0000-0000-0000-0000000000e5') <> 'free' then raise exception 'e5 should be on the free plan'; end if;
  if exists (select 1 from public.shared_programs where token = 'tokenE5_aaaaaaaaaaaaaaaaa') then raise exception 'a lapsed account could not remove its page'; end if;
  if (select count(*) from public.shared_programs where user_id::text like '%-0000000000e_') <> 4 then raise exception 'expected the pages of e2, e3, e4 and e6 to remain'; end if;
end $$;
delete from auth.users where id::text like '%-0000000000e_';

-- deleting an account removes everything it owned
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  if (select count(*) from public.records) + (select count(*) from public.shared_programs) + (select count(*) from public.profiles where id = '00000000-0000-0000-0000-00000000000a') <> 0
    then raise exception 'data left behind after the account was deleted'; end if;
end $$;

-- one free trial per email address: deleting the account and signing up again does not start a new one
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'Again@Example.com'),
  ('00000000-0000-0000-0000-0000000000f2', 'halfway@example.com'),
  ('00000000-0000-0000-0000-0000000000f3', 'longago@example.com');
update public.profiles set plan = 'free', trial_ends = now() - interval '3 days' where id = '00000000-0000-0000-0000-0000000000f1';
update public.profiles set trial_ends = now() + interval '12 days' where id = '00000000-0000-0000-0000-0000000000f2';
update public.profiles set plan = 'free', trial_ends = now() - interval '2 years' where id = '00000000-0000-0000-0000-0000000000f3';
-- the therapist deletes the account from inside the app
set role authenticated; set request.uid = '00000000-0000-0000-0000-0000000000f1';
select public.delete_my_account() \gset gone_
do $$ begin
  begin perform 1 from public.used_trials; raise exception 'a therapist can read the used-trial list'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.server_keys; raise exception 'a therapist can read the server keys'; exception when insufficient_privilege then null; end;
  begin perform public.private_hash('x'); raise exception 'a therapist can compute server hashes'; exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from auth.users where id in ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000f3');
update public.used_trials set deleted_at = now() - interval '13 months' where trial_ends < now() - interval '1 year';
do $$ begin
  if (select count(*) from public.used_trials where email_hash in (public.private_hash('again@example.com'), public.private_hash('halfway@example.com'), public.private_hash('longago@example.com'))) <> 3
    then raise exception 'the three deleted accounts were not remembered'; end if;
  if exists (select 1 from public.used_trials where email_hash ilike '%example%' or email_hash !~ '^[0-9a-f]{64}$') then raise exception 'the trial list holds something other than hashes'; end if;
  if exists (select 1 from public.used_trials where email_hash = encode(sha256('again@example.com'), 'hex')) then raise exception 'the email hash is not salted'; end if;
end $$;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f4', 'again+second.try@example.com'),   -- same mailbox, with a +tag
  ('00000000-0000-0000-0000-0000000000f5', 'halfway@example.com'),
  ('00000000-0000-0000-0000-0000000000f6', 'longago@example.com'),            -- deleted more than 12 months ago: forgotten
  ('00000000-0000-0000-0000-0000000000f7', 'brandnew@example.com'),
  ('00000000-0000-0000-0000-0000000000f8', null);                             -- an account without an email still gets a profile
do $$
declare p public.profiles%rowtype;
begin
  select * into p from public.profiles where id = '00000000-0000-0000-0000-0000000000f4';
  if p.plan <> 'free' or p.trial_ends > now() or public.has_pro(p.id) then raise exception 'signing up again restarted the trial: %', row_to_json(p); end if;
  select * into p from public.profiles where id = '00000000-0000-0000-0000-0000000000f5';
  if p.plan <> 'trial' or p.trial_ends > now() + interval '12 days' or p.trial_ends < now() + interval '11 days' then raise exception 'the unfinished trial did not carry on: %', row_to_json(p); end if;
  select * into p from public.profiles where id = '00000000-0000-0000-0000-0000000000f6';
  if p.plan <> 'trial' or p.trial_ends < now() + interval '29 days' then raise exception 'an address forgotten after 12 months did not get a trial: %', row_to_json(p); end if;
  select * into p from public.profiles where id = '00000000-0000-0000-0000-0000000000f7';
  if p.plan <> 'trial' or p.trial_ends < now() + interval '29 days' then raise exception 'a new address did not get a full trial: %', row_to_json(p); end if;
  if not exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000000f8' and plan = 'trial') then raise exception 'no profile for an account without email'; end if;
end $$;
-- the next deletion clears what is older than 12 months
delete from auth.users where id::text like '%-0000000000f_';
do $$ begin
  if exists (select 1 from public.used_trials where deleted_at < now() - interval '12 months') then raise exception 'an old used-trial record was kept'; end if;
end $$;
\echo 'All database rules hold.'
