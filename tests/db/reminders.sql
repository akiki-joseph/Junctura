-- Checks which automatic WhatsApp reminders due_reminders() hands to the sending function.
-- Times are Beirut (UTC+2 in December); "now" is passed in, so the checks never depend on the clock.
\set ON_ERROR_STOP 1
reset role;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'pro@example.com'),
  ('00000000-0000-0000-0000-0000000000c2', 'off@example.com'),
  ('00000000-0000-0000-0000-0000000000c3', 'expired@example.com'),
  ('00000000-0000-0000-0000-0000000000c4', 'twohours@example.com');
update public.profiles set plan = 'trial', trial_ends = now() - interval '1 day' where id = '00000000-0000-0000-0000-0000000000c3';
update public.profiles set plan = 'pro' where id = '00000000-0000-0000-0000-0000000000c4';

insert into public.records (user_id, kind, id, data) values
  -- C1: trial (active), evening-before reminders
  ('00000000-0000-0000-0000-0000000000c1', 'settings', 'main', '{"autoRemind":true,"autoBefore":"eve","tz":"Asia/Beirut","docName":"Karim Haddad","docPhone":"70 123 456","cc":"961"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'clients', 'k1', '{"name":"Maya Khoury","phone":"71 222 333"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'clients', 'k2', '{"name":"No Phone"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'places', 'p1', '{"name":"Hamra Physio Center","own":false}'),
  ('00000000-0000-0000-0000-0000000000c1', 'places', 'own', '{"name":"Private (no clinic)","own":true}'),
  ('00000000-0000-0000-0000-0000000000c1', 'appts', 'a1', '{"clientId":"k1","placeId":"p1","date":"2026-12-10","time":"10:00","status":"scheduled"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'appts', 'a2', '{"clientId":"k2","placeId":"own","date":"2026-12-10","time":"11:00","status":"scheduled"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'appts', 'a3', '{"clientId":"k1","placeId":"own","date":"2026-12-10","time":"12:00","status":"cancelled"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'appts', 'a4', '{"clientId":"k1","placeId":"own","date":"2026-12-10","time":"13:00","status":"scheduled"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'appts', 'a5', '{"clientId":"k1","placeId":"own","date":"2026-12-10","time":"14:00","status":"scheduled"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'appts', 'a6', '{"clientId":"k1","placeId":"own","date":"2026-02-31","time":"10:00","status":"scheduled"}'),
  -- C2: Pro features on, but automatic reminders off
  ('00000000-0000-0000-0000-0000000000c2', 'settings', 'main', '{"autoRemind":false,"tz":"Asia/Beirut"}'),
  ('00000000-0000-0000-0000-0000000000c2', 'clients', 'k1', '{"name":"Ali","phone":"71 000 000"}'),
  ('00000000-0000-0000-0000-0000000000c2', 'appts', 'a1', '{"clientId":"k1","date":"2026-12-10","time":"10:00","status":"scheduled"}'),
  -- C3: trial over
  ('00000000-0000-0000-0000-0000000000c3', 'settings', 'main', '{"autoRemind":true,"tz":"Asia/Beirut"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'clients', 'k1', '{"name":"Lea","phone":"71 000 001"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'appts', 'a1', '{"clientId":"k1","date":"2026-12-10","time":"10:00","status":"scheduled"}'),
  -- C4: Pro, two hours before, 24-hour clock
  ('00000000-0000-0000-0000-0000000000c4', 'settings', 'main', '{"autoRemind":true,"autoBefore":"120","tz":"Asia/Beirut","therapist":"Lara","clock":"24"}'),
  ('00000000-0000-0000-0000-0000000000c4', 'clients', 'k1', '{"name":"Sami Aoun","phone":"+961 3 444 555"}'),
  ('00000000-0000-0000-0000-0000000000c4', 'appts', 'a1', '{"clientId":"k1","date":"2026-12-10","time":"10:00","status":"scheduled"}');

-- a5 was reminded already; a4 was reminded for its old time and has since moved
insert into public.reminder_log (user_id, appt_id, appt_key, status) values
  ('00000000-0000-0000-0000-0000000000c1', 'a5', '2026-12-10 14:00', 'sent'),
  ('00000000-0000-0000-0000-0000000000c1', 'a4', '2026-12-09 13:00', 'sent');

do $$
declare got text;
begin
  -- the evening before, a minute after 8 pm Beirut: C1's a1 and a4 (moved), nothing else
  select string_agg(user_id::text || '/' || appt_id, ',' order by user_id, appt_id) into got
    from public.due_reminders('2026-12-09 20:01:00+02');
  if got is distinct from '00000000-0000-0000-0000-0000000000c1/a1,00000000-0000-0000-0000-0000000000c1/a4' then
    raise exception 'at 20:01 the day before expected C1 a1 and a4, got %', got; end if;

  -- what the function gets for a1
  select client_name || '|' || therapist || '|' || therapist_phone || '|' || place || '|' || appt_key || '|' || cc || '|' || today_local into got
    from public.due_reminders('2026-12-09 20:01:00+02') where appt_id = 'a1';
  if got is distinct from 'Maya|Karim Haddad|70 123 456|Hamra Physio Center|2026-12-10 10:00|961|2026-12-09' then
    raise exception 'reminder details wrong: %', got; end if;

  -- ten minutes before 8 pm: nothing yet
  if exists (select 1 from public.due_reminders('2026-12-09 19:50:00+02')) then
    raise exception 'something was due before 8 pm'; end if;

  -- two hours before: C4 at 08:01, not at 07:55; and never after the session has started
  select string_agg(user_id::text || '/' || appt_id, ',') into got from public.due_reminders('2026-12-10 08:01:00+02') where user_id::text like '%c4';
  if got is distinct from '00000000-0000-0000-0000-0000000000c4/a1' then raise exception 'C4 two hours before: got %', got; end if;
  if exists (select 1 from public.due_reminders('2026-12-10 07:55:00+02') where user_id::text like '%c4') then
    raise exception 'C4 was due too early'; end if;
  if exists (select 1 from public.due_reminders('2026-12-10 09:45:00+02') where user_id::text like '%c4') then
    raise exception 'a reminder 15 minutes before the session'; end if;
  select clock into got from public.due_reminders('2026-12-10 08:01:00+02') where user_id::text like '%c4';
  if got <> '24' then raise exception 'clock setting not passed: %', got; end if;
end $$;

-- only the server may ask; therapists and visitors cannot
set role authenticated; set request.uid = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  begin perform public.due_reminders(); raise exception 'a therapist could list due reminders';
  exception when insufficient_privilege then null; end;
  if (select count(*) from public.reminder_log) <> 2 then raise exception 'C1 should see its own 2 log rows'; end if;
  begin insert into public.reminder_log (user_id, appt_id, appt_key, status) values (auth.uid(), 'x', 'y', 'sent'); raise exception 'a therapist could write the log';
  exception when insufficient_privilege then null; end;
end $$;
set request.uid = '00000000-0000-0000-0000-0000000000c2';
do $$ begin if (select count(*) from public.reminder_log) <> 0 then raise exception 'C2 can see C1''s reminders'; end if; end $$;
reset role;
do $$ begin
  update public.profiles set plan = 'pro', pro_until = now() - interval '1 hour' where id = '00000000-0000-0000-0000-0000000000c4';
  if public.has_pro('00000000-0000-0000-0000-0000000000c4') then raise exception 'Pro past its paid-until date still counts'; end if;
  update public.profiles set pro_until = now() + interval '20 days' where id = '00000000-0000-0000-0000-0000000000c4';
  if not public.has_pro('00000000-0000-0000-0000-0000000000c4') then raise exception 'paid Pro does not count'; end if;
  update public.profiles set pro_until = null where id = '00000000-0000-0000-0000-0000000000c4';
  if not public.has_pro('00000000-0000-0000-0000-0000000000c4') then raise exception 'Pro with no end date does not count'; end if;
end $$;
set role anon;
do $$ begin
  begin perform public.due_reminders(); raise exception 'a visitor could list due reminders';
  exception when insufficient_privilege then null; end;
end $$;
reset role; set role service_role;
do $$ begin if (select count(*) from public.due_reminders('2026-12-09 20:01:00+02')) <> 2 then raise exception 'the server role cannot list due reminders'; end if; end $$;
reset role;
\echo 'All reminder rules hold.'
