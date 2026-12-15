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

  -- what the function gets for a1: the client's whole name (the sending function picks the name to greet with,
  -- by the app's rule), and no date order because this account never chose one
  select client_name || '|' || date_fmt || '|' || therapist || '|' || therapist_phone || '|' || place || '|' || appt_key || '|' || cc || '|' || today_local into got
    from public.due_reminders('2026-12-09 20:01:00+02') where appt_id = 'a1';
  if got is distinct from 'Maya Khoury||Karim Haddad|70 123 456|Hamra Physio Center|2026-12-10 10:00|961|2026-12-09' then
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

-- ---- settings from anywhere in the world, and odd values that must never stop the others ----------
-- These accounts have sessions on 2027-03-10 only, so the checks above are not affected.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c5', 'paris@example.com'),
  ('00000000-0000-0000-0000-0000000000c6', 'oddvalues@example.com'),
  ('00000000-0000-0000-0000-0000000000c7', 'nozone@example.com'),
  ('00000000-0000-0000-0000-0000000000c8', 'badzone@example.com'),
  ('00000000-0000-0000-0000-0000000000c9', 'nocode@example.com');
update public.profiles set plan = 'pro' where id::text like '%-0000000000c5' or id::text like '%-0000000000c6' or id::text like '%-0000000000c7'
  or id::text like '%-0000000000c8' or id::text like '%-0000000000c9';
insert into public.records (user_id, kind, id, data) values
  -- C5: a practice in Paris writing to clients in French, two hours before
  ('00000000-0000-0000-0000-0000000000c5', 'settings', 'main', '{"autoRemind":true,"autoBefore":120,"tz":"Europe/Paris","docName":"Claire Martin","cc":"33","nsn":9,"trunk":"0","msgLang":"fr","country":"fr","clock":"24","dateFmt":"dmy"}'),
  ('00000000-0000-0000-0000-0000000000c5', 'clients', 'k1', '{"name":"  Dr.  Luc   Bernard ","phone":"06 12 34 56 78"}'),
  ('00000000-0000-0000-0000-0000000000c5', 'clients', 'k2', '{"name":"Email Only","email":"client@example.com","phone":""}'),
  ('00000000-0000-0000-0000-0000000000c5', 'appts', 'a1', '{"clientId":"k1","date":"2027-03-10","time":"10:00","status":"scheduled"}'),
  ('00000000-0000-0000-0000-0000000000c5', 'appts', 'a2', '{"clientId":"k2","date":"2027-03-10","time":"10:00","status":"scheduled"}'),
  -- C6: values no app version writes: a huge number, text in number fields, a link as language
  ('00000000-0000-0000-0000-0000000000c6', 'settings', 'main', '{"autoRemind":true,"autoBefore":"99999999999","tz":"Asia/Beirut","cc":"+961 (x)","nsn":"99999999999","trunk":"http://x","msgLang":"xx","country":"Lebanon","clock":{"a":1},"dateFmt":"ymd"}'),
  ('00000000-0000-0000-0000-0000000000c6', 'clients', 'k1', '{"name":{"first":"Rami"},"phone":"71 555 666"}'),
  ('00000000-0000-0000-0000-0000000000c6', 'appts', 'a1', '{"clientId":"k1","date":"2027-03-10","time":"19:00","status":"scheduled"}'),
  ('00000000-0000-0000-0000-0000000000c6', 'appts', 'a2', '{"clientId":"k1","date":"99999-99-99","time":"19:00","status":"scheduled"}'),
  ('00000000-0000-0000-0000-0000000000c6', 'appts', 'a3', '{"clientId":"k1","date":"2027-03-10","time":"25:99","status":"scheduled"}'),
  -- C7: an account from before the time zone setting existed: timed for Beirut, as it always was
  ('00000000-0000-0000-0000-0000000000c7', 'settings', 'main', '{"autoRemind":true,"autoBefore":"eve","cc":"961"}'),
  ('00000000-0000-0000-0000-0000000000c7', 'clients', 'k1', '{"name":"Nour","phone":"03 111 222"}'),
  ('00000000-0000-0000-0000-0000000000c7', 'appts', 'a1', '{"clientId":"k1","date":"2027-03-10","time":"09:00","status":"scheduled"}'),
  -- C8: a time zone the database does not know: no reminder is better than one at the wrong hour
  ('00000000-0000-0000-0000-0000000000c8', 'settings', 'main', '{"autoRemind":true,"autoBefore":"eve","tz":"Mars/Olympus","cc":"961"}'),
  ('00000000-0000-0000-0000-0000000000c8', 'clients', 'k1', '{"name":"Zed","phone":"03 111 333"}'),
  ('00000000-0000-0000-0000-0000000000c8', 'appts', 'a1', '{"clientId":"k1","date":"2027-03-10","time":"09:00","status":"scheduled"}'),
  -- C9: no country code set: only numbers written in full (+ or 00) can be sent, no country is guessed
  ('00000000-0000-0000-0000-0000000000c9', 'settings', 'main', '{"autoRemind":true,"autoBefore":"eve","tz":"America/New_York","cc":"","dateFmt":"mdy"}'),
  ('00000000-0000-0000-0000-0000000000c9', 'clients', 'k1', '{"name":"Local Number","phone":"(212) 555-0100"}'),
  ('00000000-0000-0000-0000-0000000000c9', 'clients', 'k2', '{"name":"Full Number","phone":"+1 212 555 0101"}'),
  ('00000000-0000-0000-0000-0000000000c9', 'clients', 'k3', '{"name":"Double Zero","phone":"0044 20 7946 0000"}'),
  ('00000000-0000-0000-0000-0000000000c9', 'appts', 'a1', '{"clientId":"k1","date":"2027-03-10","time":"09:00","status":"scheduled"}'),
  ('00000000-0000-0000-0000-0000000000c9', 'appts', 'a2', '{"clientId":"k2","date":"2027-03-10","time":"09:00","status":"scheduled"}'),
  ('00000000-0000-0000-0000-0000000000c9', 'appts', 'a3', '{"clientId":"k3","date":"2027-03-10","time":"09:00","status":"scheduled"}');

do $$
declare got text;
begin
  -- Paris, 08:01 local on the day (two hours before 10:00): due, with everything the message needs in French
  -- (the name arrives whole with its title, spaces tidied; the chosen date order comes along)
  select phone || '|' || cc || '|' || nsn || '|' || trunk || '|' || lang || '|' || country || '|' || tz || '|' || today_local || '|' || clock || '|' || therapist || '|' || client_name || '|' || date_fmt into got
    from public.due_reminders('2027-03-10 08:01:00+01') where user_id::text like '%c5';
  if got is distinct from '06 12 34 56 78|33|9|0|fr|FR|Europe/Paris|2027-03-10|24|Claire Martin|Dr. Luc Bernard|dmy' then raise exception 'Paris reminder details wrong: %', got; end if;
  -- a client with an email and no phone is simply not reminded by WhatsApp
  if exists (select 1 from public.due_reminders('2027-03-10 08:01:00+01') where user_id::text like '%c5' and appt_id = 'a2') then raise exception 'a client without a phone was due'; end if;
  -- an hour earlier in Paris nothing is due there; "today" follows the practice, not the server
  if exists (select 1 from public.due_reminders('2027-03-10 07:01:00+01') where user_id::text like '%c5') then raise exception 'Paris was due an hour early'; end if;

  -- odd settings: the call still works for everyone, and the odd account gets safe defaults (the day before, English)
  select string_agg(right(user_id::text, 2) || '/' || appt_id, ',' order by user_id, appt_id) into got from public.due_reminders('2027-03-09 20:01:00+02');
  if got is distinct from 'c6/a1,c7/a1' then raise exception 'the evening before 2027-03-10 in Beirut expected c6/a1 and c7/a1, got %', got; end if;
  -- (a date order no app version writes is no choice; a name that is not text is passed as text and never breaks the call)
  select cc || '|' || coalesce(nsn::text, '-') || '|' || coalesce(trunk, '-') || '|' || lang || '|' || country || '|' || therapist || '|' || date_fmt || '|' || client_name into got
    from public.due_reminders('2027-03-09 20:01:00+02') where user_id::text like '%c6';
  if got is distinct from '961|-|-|en||||{"first": "Rami"}' then raise exception 'odd settings were not made safe: %', got; end if;
  if exists (select 1 from public.due_reminders('2027-03-09 18:59:00+02') where user_id::text like '%c6') then raise exception 'unreadable autoBefore: due before the day before'; end if;
  -- no time zone saved: Beirut. Unknown time zone: skipped. (c7 and c8 above.)
  select tz into got from public.due_reminders('2027-03-09 20:01:00+02') where user_id::text like '%c7';
  if got is distinct from 'Asia/Beirut' then raise exception 'an account without a time zone was not timed for Beirut: %', got; end if;
  -- New York's evening comes seven hours later. No country code: the local number is skipped, the full ones go out with an empty code
  select string_agg(phone || '>' || cc, ',' order by appt_id) into got from public.due_reminders('2027-03-09 20:01:00-05') where user_id::text like '%c9';
  if got is distinct from '+1 212 555 0101>,0044 20 7946 0000>' then raise exception 'numbers without a country code: %', got; end if;
  -- that practice chose month-first dates
  select string_agg(distinct date_fmt, ',') into got from public.due_reminders('2027-03-09 20:01:00-05') where user_id::text like '%c9';
  if got is distinct from 'mdy' then raise exception 'the chosen date order did not come along: %', got; end if;
end $$;

-- ---- no reminder in the night unless the therapist chose that hour ---------------------------------
-- New York (UTC-5 in January), sessions on 2027-01-15 only.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'eve10@example.com'),
  ('00000000-0000-0000-0000-0000000000e2', 'two07@example.com'),
  ('00000000-0000-0000-0000-0000000000e3', 'eve07@example.com'),
  ('00000000-0000-0000-0000-0000000000e4', 'day1130@example.com');
update public.profiles set plan = 'pro' where id::text ~ '-0000000000e[1-4]$';
insert into public.records (user_id, kind, id, data)
  select ('00000000-0000-0000-0000-0000000000e' || x.n)::uuid, v.kind, v.id, v.data
  from (values (1, 'eve', '10:00'), (2, '120', '07:00'), (3, 'eve', '07:00'), (4, '1440', '11:30')) as x(n, before, at),
  lateral (values ('settings', 'main', jsonb_build_object('autoRemind', true, 'autoBefore', x.before, 'tz', 'America/New_York', 'cc', '1', 'nsn', 10, 'trunk', '1')),
                  ('clients', 'k1', '{"name":"Ann Lee","phone":"(212) 555-0100"}'::jsonb),
                  ('appts', 'a1', jsonb_build_object('clientId', 'k1', 'date', '2027-01-15', 'time', x.at, 'status', 'scheduled'))) as v(kind, id, data);
do $$
declare
  got text;
  -- for one account, 't' or 'f' for each local time: is its reminder due then?
  q text := $q$ select string_agg(case when exists (select 1 from public.due_reminders((w || '-05')::timestamptz) d where d.user_id::text like '%' || $1) then 't' else 'f' end, '' order by i)
                from unnest($2::text[]) with ordinality as x(w, i) $q$;
begin
  -- "the evening before, at 8 pm", session at 10:00. On time at 20:00 and for the next half hour. A session
  -- entered later that evening or in the night is NOT sent then (it used to go out at once, at 1 am too),
  -- it goes out from 8 am, and not any more once it is 13 hours late.
  execute q into got using 'e1', array['2027-01-14 19:55', '2027-01-14 20:00', '2027-01-14 20:20', '2027-01-14 21:00', '2027-01-14 21:05', '2027-01-14 22:30', '2027-01-14 23:30',
    '2027-01-15 01:00', '2027-01-15 03:00', '2027-01-15 07:55', '2027-01-15 08:00', '2027-01-15 08:01', '2027-01-15 08:55', '2027-01-15 09:05'];
  if got is distinct from 'ftttffffffttt' || 'f' then raise exception 'evening before, 10:00 session: %', got; end if;
  -- "2 hours before" a 07:00 session is 5 am: the therapist chose it, so it goes out; half an hour late in the night it does not
  execute q into got using 'e2', array['2027-01-15 04:55', '2027-01-15 05:00', '2027-01-15 05:20', '2027-01-15 05:40'];
  if got is distinct from 'fttf' then raise exception 'two hours before a 07:00 session: %', got; end if;
  -- "the evening before" a 07:00 session, entered late: never in the night (and by 8 am the session has begun)
  execute q into got using 'e3', array['2027-01-14 20:05', '2027-01-14 23:00', '2027-01-15 04:00', '2027-01-15 06:00', '2027-01-15 06:25'];
  if got is distinct from 'tffff' then raise exception 'evening before, 07:00 session: %', got; end if;
  -- "24 hours before" an 11:30 session: on time, late in the afternoon (at once, as before), not at 11 pm
  execute q into got using 'e4', array['2027-01-14 11:25', '2027-01-14 11:35', '2027-01-14 14:00', '2027-01-14 20:59', '2027-01-14 23:00', '2027-01-15 02:00'];
  if got is distinct from 'ftttff' then raise exception '24 hours before an 11:30 session: %', got; end if;
end $$;
delete from auth.users where id::text ~ '-0000000000e[1-4]$';

-- ---- time zones under their older names, and phone numbers typed in Arabic or Persian digits -------
-- Phones in India, Argentina and Ukraine report "Asia/Calcutta", "America/Buenos_Aires" and "Europe/Kiev",
-- and the app saves the name as it gets it. Not every database lists those spellings.
-- Sessions on 2027-06-10 at 09:00 only, reminder the evening before.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b1', 'kolkata@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'buenosaires@example.com'),
  ('00000000-0000-0000-0000-0000000000b3', 'kyiv@example.com'),
  ('00000000-0000-0000-0000-0000000000b4', 'riyadh@example.com'),
  ('00000000-0000-0000-0000-0000000000b5', 'nocode2@example.com');
update public.profiles set plan = 'pro' where id::text ~ '-0000000000b[1-5]$';
insert into public.records (user_id, kind, id, data)
  select ('00000000-0000-0000-0000-0000000000b' || x.n)::uuid, v.kind, v.id, v.data
  from (values (1, 'Asia/Calcutta', '91', '098765 43210'), (2, 'America/Buenos_Aires', '54', '011 15-2345-6789'), (3, 'Europe/Kiev', '380', '050 123 4567'),
               (4, 'Asia/Riyadh', '966', '٠٥٠ ١٢٣ ٤٥٦٧'), (5, 'Asia/Riyadh', '', '٠٠٩٦٦ ٥٠ ١٢٣ ٤٥٦٧')) as x(n, tz, cc, phone),
  lateral (values ('settings', 'main', jsonb_build_object('autoRemind', true, 'autoBefore', 'eve', 'tz', x.tz, 'cc', x.cc)),
                  ('clients', 'k1', jsonb_build_object('name', 'Client One', 'phone', x.phone)),
                  ('appts', 'a1', jsonb_build_object('clientId', 'k1', 'date', '2027-06-10', 'time', '09:00', 'status', 'scheduled'))) as v(kind, id, data);
insert into public.records (user_id, kind, id, data) values
  -- Riyadh also has a client whose number is in Persian digits, one with too few digits, and (b5, no country code) a local number
  ('00000000-0000-0000-0000-0000000000b4', 'clients', 'k2', '{"name":"Client Two","phone":"۰۵۰۱۲۳۴۵۶۸"}'),
  ('00000000-0000-0000-0000-0000000000b4', 'clients', 'k3', '{"name":"Client Three","phone":"٠٥٠"}'),
  ('00000000-0000-0000-0000-0000000000b4', 'appts', 'a2', '{"clientId":"k2","date":"2027-06-10","time":"09:00","status":"scheduled"}'),
  ('00000000-0000-0000-0000-0000000000b4', 'appts', 'a3', '{"clientId":"k3","date":"2027-06-10","time":"09:00","status":"scheduled"}'),
  ('00000000-0000-0000-0000-0000000000b5', 'clients', 'k2', '{"name":"Client Two","phone":"٠٥٠ ١٢٣ ٤٥٦٧"}'),
  ('00000000-0000-0000-0000-0000000000b5', 'appts', 'a2', '{"clientId":"k2","date":"2027-06-10","time":"09:00","status":"scheduled"}');
do $$
declare got text; z record;
begin
  -- each is due a minute after 8 pm where the practice is, and not an hour before
  for z in select * from (values ('b1', '+05:30'), ('b2', '-03'), ('b3', '+03')) as v(who, off) loop
    if (select count(*) from public.due_reminders(('2027-06-09 20:01:00' || z.off)::timestamptz) where user_id::text like '%' || z.who) <> 1 then
      raise exception 'the account % with an older time zone name was not due at 20:01 its own time', z.who; end if;
    if exists (select 1 from public.due_reminders(('2027-06-09 19:01:00' || z.off)::timestamptz) where user_id::text like '%' || z.who) then
      raise exception 'the account % was due an hour early', z.who; end if;
  end loop;
  -- "today" is the practice's day under the older name too (20:01 in Kolkata is 14:31 in the database's UTC)
  select today_local into got from public.due_reminders('2027-06-09 20:01:00+05:30') where user_id::text like '%b1';
  if got is distinct from '2027-06-09' then raise exception 'today in Kolkata: %', got; end if;
  -- the list behind it: a name the database lists stands for itself, an older one for a name the database lists,
  -- no saved name is there twice, and an unknown one is not there at all
  if (select name from public.known_zones() where saved = 'Asia/Beirut') is distinct from 'Asia/Beirut'
    or (select name from public.known_zones() where saved = 'Europe/Paris') is distinct from 'Europe/Paris' then raise exception 'a listed zone was changed'; end if;
  if (select name from public.known_zones() where saved = 'Asia/Calcutta') not in ('Asia/Calcutta', 'Asia/Kolkata')
    or (select name from public.known_zones() where saved = 'Asia/Saigon') not in ('Asia/Saigon', 'Asia/Ho_Chi_Minh')
    or (select count(*) from public.known_zones() where saved in ('America/Godthab', 'Asia/Katmandu', 'Africa/Asmera', 'America/Indianapolis')) <> 4 then
    raise exception 'an older zone name was not found'; end if;
  if exists (select 1 from public.known_zones() kz where not exists (select 1 from pg_timezone_names n where n.name = kz.name)) then raise exception 'a zone was given a name the database does not list'; end if;
  if exists (select 1 from public.known_zones() group by saved having count(*) > 1) then raise exception 'a zone name is listed twice'; end if;
  if exists (select 1 from public.known_zones() where saved in ('Mars/Olympus', '') or saved is null) then raise exception 'an unknown zone was given a name'; end if;
  if (select count(*) from public.due_reminders('2027-06-09 20:01:00+05:30') where user_id::text like '%b1') <> 1 then raise exception 'an account came back twice'; end if;

  -- numbers typed with an Arabic or Persian keyboard count as numbers: both clients are due, the number is passed on as typed,
  -- three digits are still too few, and "٠٠" in front is a number written in full (b5 has no country code)
  select string_agg(appt_id || '>' || phone, ',' order by appt_id) into got from public.due_reminders('2027-06-09 20:01:00+03') where user_id::text like '%b4';
  if got is distinct from 'a1>٠٥٠ ١٢٣ ٤٥٦٧,a2>۰۵۰۱۲۳۴۵۶۸' then raise exception 'numbers in Arabic or Persian digits: %', got; end if;
  select string_agg(appt_id, ',' order by appt_id) into got from public.due_reminders('2027-06-09 20:01:00+03') where user_id::text like '%b5';
  if got is distinct from 'a1' then raise exception 'without a country code only the number written in full goes out, got %', got; end if;
end $$;

-- ---- limits: one account, or many accounts together, cannot flood people ---------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000ca', 'busytrial@example.com'),
  ('00000000-0000-0000-0000-0000000000cb', 'busypro@example.com');
update public.profiles set plan = 'pro' where id::text like '%-0000000000cb';
insert into public.records (user_id, kind, id, data)
  select u.id, 'settings', 'main', '{"autoRemind":true,"autoBefore":"eve","tz":"Asia/Beirut","cc":"961"}'::jsonb from auth.users u where u.id::text ~ '-0000000000c[ab]$'
  union all select u.id, 'clients', 'k1', '{"name":"Client","phone":"70 000 001"}'::jsonb from auth.users u where u.id::text ~ '-0000000000c[ab]$'
  union all select u.id, 'appts', 'b' || lpad(g::text, 3, '0'), jsonb_build_object('clientId', 'k1', 'date', '2027-05-10', 'time', '10:00', 'status', 'scheduled')
    from auth.users u, generate_series(1, 400) g where u.id::text ~ '-0000000000c[ab]$';
do $$
declare n int; t timestamptz := '2027-05-09 20:01:00+03';
begin
  -- a trial account has a small allowance: 10 a day, 20 in 30 days. Pro: 60 a day, 300 in 30 days. One run never hands out more.
  select count(*) into n from public.due_reminders(t) where user_id::text like '%ca';
  if n <> 10 then raise exception 'a trial account with 400 sessions was handed % reminders in one run, expected 10', n; end if;
  select count(*) into n from public.due_reminders(t) where user_id::text like '%cb';
  if n <> 60 then raise exception 'a Pro account with 400 sessions was handed % reminders in one run, expected 60', n; end if;
  select count(*) into n from public.due_reminders(t, 25);
  if n <> 25 then raise exception 'the limit of one run was not kept: %', n; end if;
  -- every attempt counts, whatever became of it: 4 refused and 3 still being sent leave 3 of the day's 10
  insert into public.reminder_log (user_id, appt_id, appt_key, status, sent_at)
    select '00000000-0000-0000-0000-0000000000ca', 'old' || g, 'k', case when g <= 4 then 'failed' else 'sending' end, t - interval '1 hour' from generate_series(1, 7) g;
  select count(*) into n from public.due_reminders(t) where user_id::text like '%ca';
  if n <> 3 then raise exception 'refused and unfinished reminders were not counted: % handed out, expected 3', n; end if;
  -- the 30-day allowance: 17 used earlier this month plus today's 7 leaves nothing of the trial's 20
  insert into public.reminder_log (user_id, appt_id, appt_key, status, sent_at)
    select '00000000-0000-0000-0000-0000000000ca', 'month' || g, 'k', 'sent', t - interval '10 days' from generate_series(1, 17) g;
  if exists (select 1 from public.due_reminders(t) where user_id::text like '%ca') then raise exception 'the trial allowance of 20 in 30 days was passed'; end if;
  insert into public.reminder_log (user_id, appt_id, appt_key, status, sent_at)
    select '00000000-0000-0000-0000-0000000000cb', 'month' || g, 'k', 'sent', t - interval '10 days' from generate_series(1, 290) g;
  select count(*) into n from public.due_reminders(t) where user_id::text like '%cb';
  if n <> 10 then raise exception 'Pro: 290 used in 30 days should leave 10, got %', n; end if;
  delete from public.reminder_log where user_id::text ~ '-0000000000c[ab]$';
end $$;

-- claiming: one run gets each reminder, and one number gets at most 3 a day whoever sends them
set role service_role;
do $$
declare ca uuid := '00000000-0000-0000-0000-0000000000ca'; cb uuid := '00000000-0000-0000-0000-0000000000cb'; got text;
begin
  if public.claim_reminder(ca, 'b001', '2027-05-10 10:00', '96170000001') <> 'ok' then raise exception 'first claim refused'; end if;
  if public.claim_reminder(ca, 'b001', '2027-05-10 10:00', '96170000001') <> 'taken' then raise exception 'the same reminder was claimed twice'; end if;
  if public.claim_reminder(cb, 'b001', '2027-05-10 10:00', '+961 70 000 001') <> 'ok' then raise exception 'second account refused'; end if;
  if public.claim_reminder(cb, 'b002', '2027-05-10 10:00', '96170000001') <> 'ok' then raise exception 'third reminder to the number refused'; end if;
  -- the fourth to the same number within a day, from any account, is not sent, and says why
  if public.claim_reminder(ca, 'b002', '2027-05-10 10:00', '96170000001') <> 'limit' then raise exception 'a fourth reminder to one number in a day was allowed'; end if;
  select status || ': ' || error into got from public.reminder_log where user_id = ca and appt_id = 'b002';
  if got is distinct from 'failed: This number already received 3 reminders today' then raise exception 'the limit was not recorded: %', got; end if;
  if public.claim_reminder(ca, 'b002', '2027-05-10 10:00', '96170000001') <> 'taken' then raise exception 'a limited reminder was tried again'; end if;
  -- another number is not affected, and yesterday's reminders no longer count
  if public.claim_reminder(ca, 'b003', '2027-05-10 10:00', '96170000002') <> 'ok' then raise exception 'another number was refused'; end if;
  update public.reminder_log set sent_at = now() - interval '25 hours' where user_id = cb;
  if public.claim_reminder(ca, 'b004', '2027-05-10 10:00', '96170000001') <> 'ok' then raise exception 'the daily limit did not lift after a day'; end if;
  -- the log never holds the number itself
  if exists (select 1 from public.reminder_log where recipient is not null and (recipient !~ '^[0-9a-f]{64}$' or recipient like '%70000001%')) then raise exception 'the log holds a phone number'; end if;
end $$;
reset role;
delete from auth.users where id::text ~ '-0000000000c[5-9ab]$';

-- only the server may ask; therapists and visitors cannot
set role authenticated; set request.uid = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  begin perform public.due_reminders(); raise exception 'a therapist could list due reminders';
  exception when insufficient_privilege then null; end;
  begin perform public.claim_reminder(auth.uid(), 'a1', '2026-12-10 10:00', '96171222333'); raise exception 'a therapist could claim a reminder';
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
