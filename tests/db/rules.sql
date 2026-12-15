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

-- emptying a whole table is not stopped by the row rules, so the right itself must be missing; the same
-- for attaching a trigger or a foreign key to a table (a real project grants all three unless told not to)
do $$
declare tb text; rl text; pv text;
begin
  foreach tb in array array['profiles', 'records', 'shared_programs', 'reminder_log', 'used_trials', 'server_keys'] loop
    begin
      execute 'truncate public.' || tb || ' cascade';
      raise exception 'A could empty the table %', tb;
    exception when insufficient_privilege then null; end;
    foreach rl in array array['anon', 'authenticated'] loop
      foreach pv in array array['TRUNCATE', 'REFERENCES', 'TRIGGER'] loop
        if has_table_privilege(rl, 'public.' || tb, pv) then raise exception '% has % on %', rl, pv, tb; end if;
      end loop;
    end loop;
  end loop;
  if has_table_privilege('authenticated', 'public.profiles', 'INSERT, UPDATE, DELETE') then raise exception 'the app can write whole profile rows'; end if;
  if not has_column_privilege('authenticated', 'public.profiles', 'name', 'UPDATE') then raise exception 'the name can no longer be changed'; end if;
  if has_table_privilege('anon', 'public.profiles', 'SELECT') then raise exception 'a visitor can read profiles'; end if;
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
  begin truncate public.profiles cascade; raise exception 'a visitor could empty profiles'; exception when insufficient_privilege then null; end;
  begin truncate public.records; raise exception 'a visitor could empty records'; exception when insufficient_privilege then null; end;
  begin truncate public.shared_programs; raise exception 'a visitor could empty shared programs'; exception when insufficient_privilege then null; end;
  begin truncate public.reminder_log; raise exception 'a visitor could empty the reminder log'; exception when insufficient_privilege then null; end;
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

-- ticks and pain ratings are kept for 90 days, as the privacy policy says: also those of a client who
-- stopped using the page, and whatever else found its way into those columns
reset role;
update public.shared_programs
   set done = done || jsonb_build_object((current_date - 200)::text, '[0]'::jsonb, (current_date - 90)::text, '[1]'::jsonb, (current_date - 89)::text, '[2]'::jsonb,
                                         'not a day', '[0]'::jsonb, '2026-13-45', '[0]'::jsonb, '9999-12-31', '[0]'::jsonb),
       feedback = feedback || jsonb_build_object((current_date - 200)::text, 9, (current_date - 90)::text, 8, (current_date - 89)::text, 3, 'not a day', 5, '2026-13-45', 5)
 where token = 'tokenA_aaaaaaaaaaaaaaaaaa';
insert into public.shared_programs (token, user_id, data, done, feedback) values
  ('tokenStopped_aaaaaaaaaaaa', '00000000-0000-0000-0000-00000000000a', '{"who":"Stopped long ago","items":[]}',
   jsonb_build_object((current_date - 200)::text, '[0, 1]'::jsonb, (current_date - 10)::text, '[1]'::jsonb),
   jsonb_build_object((current_date - 200)::text, 9, (current_date - 10)::text, 2, 'junk', 1));
set role anon;
do $$
declare p jsonb := public.get_shared_program('tokenA_aaaaaaaaaaaaaaaaaa'); q jsonb := public.get_shared_program('tokenStopped_aaaaaaaaaaaa');
begin
  -- the page is never handed anything older, whether or not the cleanup has run yet
  if p -> 'done' <> jsonb_build_object(current_date::text, '[0, 2]'::jsonb, (current_date - 89)::text, '[2]'::jsonb)
    or p -> 'feedback' <> jsonb_build_object(current_date::text, 4, (current_date - 89)::text, 3) then
    raise exception 'the page was given ticks or ratings older than 90 days: % %', p -> 'done', p -> 'feedback'; end if;
  if q -> 'done' <> jsonb_build_object((current_date - 10)::text, '[1]'::jsonb) or q -> 'feedback' <> jsonb_build_object((current_date - 10)::text, 2) then
    raise exception 'a client who stopped 200 days ago still gets the old ticks and ratings: % %', q -> 'done', q -> 'feedback'; end if;
  -- a new tick clears the old ratings too, and a new rating the old ticks
  perform public.mark_program_done('tokenA_aaaaaaaaaaaaaaaaaa', current_date, array[0, 2]);
  begin perform public.prune_shared_programs(); raise exception 'a visitor could run the cleanup'; exception when insufficient_privilege then null; end;
  begin perform public.recent_days('{}'::jsonb); raise exception 'a visitor could call recent_days'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$
declare r public.shared_programs%rowtype; n int;
begin
  select * into r from public.shared_programs where token = 'tokenA_aaaaaaaaaaaaaaaaaa';
  if r.done <> jsonb_build_object(current_date::text, '[0, 2]'::jsonb, (current_date - 89)::text, '[2]'::jsonb)
    or r.feedback <> jsonb_build_object(current_date::text, 4, (current_date - 89)::text, 3) then
    raise exception 'a new tick left something older than 90 days in storage: % %', r.done, r.feedback; end if;
  update public.shared_programs set done = done || jsonb_build_object((current_date - 120)::text, '[0]'::jsonb) where token = 'tokenA_aaaaaaaaaaaaaaaaaa';
  set local role anon;
  perform public.rate_program_day('tokenA_aaaaaaaaaaaaaaaaaa', current_date, 4);
  reset role;
  if (select done ? (current_date - 120)::text from public.shared_programs where token = 'tokenA_aaaaaaaaaaaaaaaaaa') then raise exception 'a new rating left an old tick in storage'; end if;
  -- the daily cleanup: the therapist's app reads these columns straight from the table
  n := public.prune_shared_programs();
  select * into r from public.shared_programs where token = 'tokenStopped_aaaaaaaaaaaa';
  if n <> 1 or r.done <> jsonb_build_object((current_date - 10)::text, '[1]'::jsonb) or r.feedback <> jsonb_build_object((current_date - 10)::text, 2)
    or r.data ->> 'who' <> 'Stopped long ago' then
    raise exception 'the cleanup did not remove what is older than 90 days, and only that (% rows): % %', n, r.done, r.feedback; end if;
  if public.prune_shared_programs() <> 0 then raise exception 'the cleanup rewrote rows that had nothing old in them'; end if;
  -- it is on the database's timer, once, however many times schema.sql has been run
  if (select count(*) from cron.job where jobname = 'junctura-program-cleanup' and command ~ 'prune_shared_programs') <> 1
    or (select count(*) from cron.job where command ~ 'prune_shared_programs') <> 1 then
    raise exception 'the 90-day cleanup is not on the timer exactly once: %', (select coalesce(json_agg(j), '[]') from cron.job j); end if;
end $$;
delete from public.shared_programs where token = 'tokenStopped_aaaaaaaaaaaa';

-- sync between phones: the server stamps the time of every change, whatever a phone sends, and the app's
-- download ("everything of mine changed since the last one, oldest first") is found through an index
reset role;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'sync@example.com'),
  ('00000000-0000-0000-0000-0000000000d2', 'sync.other@example.com');
set role authenticated; set request.uid = '00000000-0000-0000-0000-0000000000d1';
do $$
declare t0 timestamptz := clock_timestamp(); t1 timestamptz; t2 timestamptz; n int;
begin
  -- a phone whose clock is wrong, in either direction, or that sends no time at all.
  -- 'invoices' is a kind newer copies of the app write: the server needs to know nothing about a kind.
  insert into public.records (kind, id, data, updated_at) values
    ('clients', 's1', '{"name":"Clock in the past"}', '2001-01-01'),
    ('invoices', 'i1', '{"no":"2026-0001"}', '2099-01-01'),
    ('appts', 's2', '{"date":"2026-12-10"}', null);
  insert into public.records (kind, id, data) values ('notes', 's3', '{"text":"no time sent"}');
  select count(*) into n from public.records where updated_at >= t0 and updated_at <= clock_timestamp();
  if n <> 4 then raise exception 'new records kept the time the phone sent: %', (select string_agg(id || ' ' || updated_at, ', ') from public.records); end if;

  -- every change is stamped again, later than before: a plain change, one that sends its own time,
  -- the app's insert-or-update, a deletion mark, and a save that changes nothing
  select max(updated_at) into t1 from public.records;
  update public.records set data = '{"name":"Changed"}' where id = 's1';
  select updated_at into t2 from public.records where id = 's1';
  if t2 <= t1 then raise exception 'a change was not stamped'; end if;
  t1 := t2;
  update public.records set updated_at = '2001-01-01' where id = 'i1';
  select updated_at into t2 from public.records where id = 'i1';
  if t2 <= t1 then raise exception 'a phone could set the time of a change itself: %', t2; end if;
  t1 := t2;
  insert into public.records (user_id, kind, id, data, deleted, updated_at)
    values ('00000000-0000-0000-0000-0000000000d1', 'appts', 's2', '{"date":"2026-12-11"}', false, '1999-01-01'),
           ('00000000-0000-0000-0000-0000000000d1', 'appts', 's4', '{"date":"2026-12-12"}', false, '2099-01-01')
    on conflict (user_id, kind, id) do update set data = excluded.data, deleted = excluded.deleted, updated_at = excluded.updated_at;
  if (select min(updated_at) from public.records where kind = 'appts') <= t1 or (select max(updated_at) from public.records) > clock_timestamp()
    then raise exception 'insert-or-update was not stamped by the server'; end if;
  select max(updated_at) into t1 from public.records;
  update public.records set deleted = true where id = 's3';
  if (select updated_at from public.records where id = 's3') <= t1 then raise exception 'a deletion mark was not stamped'; end if;
  select max(updated_at) into t1 from public.records;
  update public.records set data = data where id = 's4';
  if (select updated_at from public.records where id = 's4') <= t1 then raise exception 'a save that changes nothing was not stamped'; end if;
  if (select data->>'date' from public.records where id = 's2') <> '2026-12-11' then raise exception 'insert-or-update did not save'; end if;
end $$;
reset role;
do $$
declare ix text; plan text := ''; line text;
begin
  -- the stamp is a trigger before every insert and update of a row, and it is switched on
  if not exists (select 1 from pg_trigger where tgrelid = 'public.records'::regclass and not tgisinternal and tgenabled = 'O'
                   and tgfoid = 'public.touch_record()'::regprocedure and tgtype = 1 + 2 + 4 + 16) then
    raise exception 'records has no working "before insert or update, for each row" trigger that stamps the time'; end if;
  -- an index that starts with the account, then the time of change
  select c.relname into ix from pg_index i join pg_class c on c.oid = i.indexrelid
   where i.indrelid = 'public.records'::regclass and i.indisvalid and i.indpred is null
     and (select attname from pg_attribute where attrelid = i.indrelid and attnum = i.indkey[0]) = 'user_id'
     and (select attname from pg_attribute where attrelid = i.indrelid and attnum = i.indkey[1]) = 'updated_at'
   limit 1;
  if ix is null then raise exception 'no index on records (user_id, updated_at)'; end if;
  -- two accounts with a few thousand records each; the question is then asked as the app asks it, as one of them
  insert into public.records (user_id, kind, id, data)
    select u, (array['clients', 'appts', 'notes', 'measures', 'invoices'])[1 + g % 5], 'bulk' || g, '{}'
    from unnest(array['00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d2']::uuid[]) u, generate_series(1, 3000) g;
  analyze public.records;
  set local role authenticated;
  perform set_config('request.uid', '00000000-0000-0000-0000-0000000000d1', true);
  if (select count(*) from (select kind, id from public.records where updated_at >= '1970-01-01' order by updated_at, kind, id limit 1000) q) <> 1000
    or (select count(*) from public.records where updated_at >= '1970-01-01') <> 3005 then raise exception 'the download does not return the account''s own records, a page at a time'; end if;
  -- (no rows are expected after a time in the future, so the planner has every reason to prefer the index if it can use it)
  for line in execute 'explain (costs off) select kind, id, data, deleted, updated_at from public.records where updated_at >= now() + interval ''1 day'' order by updated_at, kind, id limit 1000' loop
    plan := plan || line || E'\n';
  end loop;
  reset role;
  if plan !~ ('Index Scan (using|on) ' || ix) or plan !~ 'Index Cond: [^\n]*user_id[^\n]*updated_at' or plan ~ 'Seq Scan' then
    raise exception E'the app''s download is not answered from the index %:\n%', ix, plan; end if;
end $$;
-- and all of it, the invoices too, goes with the account
delete from auth.users where id::text like '%-0000000000d_';
do $$ begin
  if exists (select 1 from public.records where id = 'i1' or id like 'bulk%' or user_id::text like '%-0000000000d_') then raise exception 'records left behind after the sync accounts were deleted'; end if;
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
-- the sign-in log of the database provider holds the email address in each entry, under several names
insert into auth.audit_log_entries (payload) values
  ('{"action":"user_signedup","actor_id":"00000000-0000-0000-0000-0000000000f1","actor_username":"again@example.com","log_type":"team"}'),
  ('{"action":"login","actor_id":"00000000-0000-0000-0000-0000000000f1","actor_username":"","log_type":"account"}'),
  ('{"action":"user_recovery_requested","actor_id":"00000000-0000-0000-0000-000000000000","actor_username":"Again@Example.com","log_type":"user"}'),
  ('{"action":"user_modified","actor_id":"00000000-0000-0000-0000-000000000000","actor_username":"service_role","traits":{"user_id":"00000000-0000-0000-0000-0000000000f1"}}'),
  ('{"action":"user_invited","actor_id":"00000000-0000-0000-0000-000000000000","actor_username":"service_role","traits":{"user_email":"again@example.com"}}'),
  ('{"action":"login","actor_id":"00000000-0000-0000-0000-0000000000f2","actor_username":"halfway@example.com","log_type":"account"}'),
  ('{"action":"login","actor_id":"00000000-0000-0000-0000-0000000000f3","actor_username":"longago@example.com","log_type":"account"}'),
  (null);
-- the therapist deletes the account from inside the app
set role authenticated; set request.uid = '00000000-0000-0000-0000-0000000000f1';
select public.delete_my_account() \gset gone_
do $$ begin
  begin perform 1 from public.used_trials; raise exception 'a therapist can read the used-trial list'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.server_keys; raise exception 'a therapist can read the server keys'; exception when insufficient_privilege then null; end;
  begin perform public.private_hash('x'); raise exception 'a therapist can compute server hashes'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if exists (select 1 from auth.audit_log_entries where payload::text ilike '%again@example.com%' or payload::text like '%0000000000f1%') then
    raise exception 'the deleted account''s email address or id is still in the sign-in log: %', (select json_agg(payload) from auth.audit_log_entries); end if;
  if (select count(*) from auth.audit_log_entries) <> 3 then raise exception 'deleting one account removed other accounts'' sign-in log entries'; end if;
end $$;
-- an account removed by the owner in the dashboard goes the same way; and when the log cannot be
-- cleaned (here: it is not there at all) the account is still deleted and its trial still remembered
delete from auth.users where id = '00000000-0000-0000-0000-0000000000f2';
do $$ begin
  if exists (select 1 from auth.audit_log_entries where payload::text like '%halfway@example.com%') then raise exception 'an account deleted from the dashboard stayed in the sign-in log'; end if;
end $$;
alter table auth.audit_log_entries rename to audit_log_entries_away;
delete from auth.users where id = '00000000-0000-0000-0000-0000000000f3';
alter table auth.audit_log_entries_away rename to audit_log_entries;
do $$ begin
  if exists (select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000f3') then raise exception 'an account could not be deleted without the sign-in log'; end if;
end $$;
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
