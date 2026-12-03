-- Junctura cloud database.
-- Paste this whole file into Supabase: SQL Editor -> New query -> Run.
-- Safe to run again: it only creates what is missing.

-- One row per therapist account (plan and trial are set by the server, never by the app).
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text,
  plan text not null default 'trial',
  trial_ends timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now()
);

-- Every client, session, note, expense, measure... is one record owned by one account.
create table if not exists public.records (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null,
  id text not null,
  data jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, kind, id)
);
create index if not exists records_by_time on public.records (user_id, updated_at);

-- The server stamps the time of every change, so phones with wrong clocks still sync correctly.
create or replace function public.touch_record() returns trigger
language plpgsql as $$ begin new.updated_at := clock_timestamp(); return new; end $$;
drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
  for each row execute function public.touch_record();

-- Row level security: an account can only ever see and change its own data.
alter table public.records enable row level security;
alter table public.profiles enable row level security;
drop policy if exists "read own records" on public.records;
drop policy if exists "add own records" on public.records;
drop policy if exists "change own records" on public.records;
drop policy if exists "remove own records" on public.records;
create policy "read own records" on public.records for select to authenticated using (auth.uid() = user_id);
create policy "add own records" on public.records for insert to authenticated with check (auth.uid() = user_id);
create policy "change own records" on public.records for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "remove own records" on public.records for delete to authenticated using (auth.uid() = user_id);
drop policy if exists "read own profile" on public.profiles;
drop policy if exists "rename own profile" on public.profiles;
create policy "read own profile" on public.profiles for select to authenticated using (auth.uid() = id);
create policy "rename own profile" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (name) on public.profiles to authenticated;
revoke all on public.records from anon;
grant select, insert, update, delete on public.records to authenticated;

-- A profile is created for every new account.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name) values (new.id, new.raw_user_meta_data ->> 'name')
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- "Delete my account" inside the app (required by Google Play and the App Store).
-- Deleting the account also deletes all its records and its profile.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Home exercise programs shared with clients by link.
-- The therapist's app writes the program under a long random token. The client's page has no
-- account: it can only read the one program whose token is in its link (through
-- get_shared_program) and tick the days it was done (through mark_program_done).
-- Nobody without the token can list or read programs.
create table if not exists public.shared_programs (
  token text primary key check (length(token) between 20 and 64),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  data jsonb not null,
  done jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.shared_programs enable row level security;
drop policy if exists "own shared programs" on public.shared_programs;
create policy "own shared programs" on public.shared_programs for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.shared_programs from anon;
grant select, insert, update, delete on public.shared_programs to authenticated;

alter table public.shared_programs add column if not exists feedback jsonb not null default '{}'::jsonb;

create or replace function public.get_shared_program(p_token text) returns jsonb
language sql security definer set search_path = public stable as $$
  select data || jsonb_build_object('done', done, 'feedback', feedback, 'updated', updated_at)
  from public.shared_programs where token = p_token and length(p_token) >= 20
$$;

-- p_items: the numbers (0, 1, 2…) of the exercises done that day. Only days close to today are
-- accepted, and only the last 90 days are kept.
create or replace function public.mark_program_done(p_token text, p_day date, p_items int[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_day is null or p_day < current_date - 2 or p_day > current_date + 2 then return; end if;
  if coalesce(array_length(p_items, 1), 0) > 60 then return; end if;
  update public.shared_programs s
     set done = (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb)
                   from jsonb_each(s.done || jsonb_build_object(p_day::text, to_jsonb(coalesce(p_items, '{}'::int[])))) as e(k, v)
                  where k::date > current_date - 90)
   where token = p_token and length(p_token) >= 20;
end $$;
revoke all on function public.get_shared_program(text) from public;
revoke all on function public.mark_program_done(text, date, int[]) from public;
grant execute on function public.get_shared_program(text) to anon, authenticated;
grant execute on function public.mark_program_done(text, date, int[]) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Paid plans. The store webhook (supabase/functions/revenuecat-webhook) sets plan and pro_until;
-- the app only reads them. plan 'pro' with no pro_until is Pro with no end date (given by hand).
alter table public.profiles add column if not exists pro_until timestamptz;

create or replace function public.has_pro(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
    where id = p_user and ((plan = 'pro' and (pro_until is null or pro_until > now())) or (plan = 'trial' and trial_ends > now())))
$$;

-- ---------------------------------------------------------------------------------------------
-- Automatic WhatsApp reminders (Pro). Every few minutes the send-reminders function asks
-- due_reminders() what is due, claims each one in reminder_log, sends it, and records the result.
-- The app reads reminder_log to show "WhatsApp sent by Junctura".
create table if not exists public.reminder_log (
  user_id uuid not null references auth.users on delete cascade,
  appt_id text not null,
  appt_key text not null,               -- date and time of the session, so a moved session is reminded again
  status text not null check (status in ('sending', 'sent', 'failed')),
  error text,
  message_id text,
  sent_at timestamptz not null default now(),
  primary key (user_id, appt_id, appt_key)
);
alter table public.reminder_log enable row level security;
drop policy if exists "read own reminders" on public.reminder_log;
create policy "read own reminders" on public.reminder_log for select to authenticated using (auth.uid() = user_id);
revoke all on public.reminder_log from anon, authenticated;
grant select on public.reminder_log to authenticated;

-- a session's local date and time as a moment, or null when the record holds something unreadable
create or replace function public.session_start(p_date text, p_time text, p_tz text) returns timestamptz
language plpgsql immutable as $$
begin
  return (p_date || ' ' || p_time)::timestamp at time zone p_tz;
exception when others then return null;
end $$;

create or replace function public.due_reminders(p_now timestamptz default now(), p_limit int default 200)
returns table (user_id uuid, appt_id text, appt_key text, phone text, cc text, client_name text,
               therapist text, therapist_phone text, appt_date text, appt_time text, place text,
               tz text, clock text, today_local text)
language sql stable security definer set search_path = public as $$
  with s as (
    select r.user_id, r.data as st,
      coalesce((select name from pg_timezone_names where name = r.data->>'tz' limit 1), 'Asia/Beirut') as tz
    from public.records r
    where r.kind = 'settings' and r.id = 'main' and not r.deleted
      and r.data->>'autoRemind' = 'true' and public.has_pro(r.user_id)
      and (select count(*) from public.reminder_log l
           where l.user_id = r.user_id and l.status = 'sent' and l.sent_at > p_now - interval '30 days') < 300
  ), a as (
    select a.user_id, a.id as appt_id, a.data as ad, s.st, s.tz,
      public.session_start(a.data->>'date', a.data->>'time', s.tz) as starts
    from public.records a join s on s.user_id = a.user_id
    where a.kind = 'appts' and not a.deleted and a.data->>'status' = 'scheduled'
      and a.data->>'date' between to_char((p_now at time zone s.tz)::date - 1, 'YYYY-MM-DD')
                              and to_char((p_now at time zone s.tz)::date + 2, 'YYYY-MM-DD')
  ), t as (
    select a.*,
      case when coalesce(a.st->>'autoBefore', 'eve') = 'eve'
        then public.session_start(to_char((a.ad->>'date')::date - 1, 'YYYY-MM-DD'), '20:00', a.tz)
        else a.starts - make_interval(mins => least(2880, greatest(30, coalesce(nullif(regexp_replace(a.st->>'autoBefore', '\D', '', 'g'), '')::int, 1440))))
      end as remind_at
    from a where a.starts is not null
  )
  select t.user_id, t.appt_id, (t.ad->>'date') || ' ' || (t.ad->>'time'), c.data->>'phone',
    coalesce(nullif(t.st->>'cc', ''), '961'), split_part(trim(c.data->>'name'), ' ', 1),
    coalesce(nullif(trim(t.st->>'docName'), ''), nullif(trim(t.st->>'therapist'), ''), 'your physiotherapist'),
    coalesce(t.st->>'docPhone', ''), t.ad->>'date', t.ad->>'time',
    case when coalesce(pl.data->>'own', 'false') = 'true' then '' else coalesce(pl.data->>'name', '') end,
    t.tz, coalesce(t.st->>'clock', '12'), to_char((p_now at time zone t.tz)::date, 'YYYY-MM-DD')
  from t
  join public.records c on c.user_id = t.user_id and c.kind = 'clients' and c.id = t.ad->>'clientId' and not c.deleted
  left join public.records pl on pl.user_id = t.user_id and pl.kind = 'places' and pl.id = t.ad->>'placeId' and not pl.deleted
  where t.remind_at <= p_now and t.remind_at > p_now - interval '12 hours'
    and t.starts > p_now + interval '30 minutes'
    and length(regexp_replace(coalesce(c.data->>'phone', ''), '\D', '', 'g')) >= 6
    and not exists (select 1 from public.reminder_log l
                    where l.user_id = t.user_id and l.appt_id = t.appt_id and l.appt_key = (t.ad->>'date') || ' ' || (t.ad->>'time'))
  order by t.remind_at
  limit p_limit
$$;
revoke all on function public.due_reminders(timestamptz, int) from public, anon, authenticated;
revoke all on function public.has_pro(uuid) from public, anon, authenticated;
revoke all on function public.session_start(text, text, text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.due_reminders(timestamptz, int) to service_role;
    grant execute on function public.has_pro(uuid) to service_role;
    grant select, insert, update, delete on public.reminder_log to service_role;
  end if;
end $$;

-- The client's pain after the day's exercises (0 = none, 10 = worst), from their exercise page.
create or replace function public.rate_program_day(p_token text, p_day date, p_pain int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_day is null or p_day < current_date - 2 or p_day > current_date + 2 then return; end if;
  if p_pain is null or p_pain < 0 or p_pain > 10 then return; end if;
  update public.shared_programs s
     set feedback = (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb)
                       from jsonb_each(s.feedback || jsonb_build_object(p_day::text, p_pain)) as e(k, v)
                      where k::date > current_date - 90)
   where token = p_token and length(p_token) >= 20;
end $$;
revoke all on function public.rate_program_day(text, date, int) from public;
grant execute on function public.rate_program_day(text, date, int) to anon, authenticated;
