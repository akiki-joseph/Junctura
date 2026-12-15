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
-- The app's download asks for "my records changed since the last one I saw, oldest first, a thousand at a
-- time" (where updated_at >= ? order by updated_at, kind, id). This index finds them; tests/db/rules.sql checks it.
create index if not exists records_by_time on public.records (user_id, updated_at);

-- The server stamps the time of every change (new record, change, deletion mark), whatever time the
-- phone sends, so phones with wrong clocks still sync correctly. clock_timestamp() moves on within one
-- save, so the records of one upload get times of their own and a download can page through them.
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
-- Supabase gives every new table to the app's roles with all rights, also the right to empty it
-- (truncate), which the row rules above do not stop. So everything is taken back first, and only what
-- the app needs is given: its own profile to read, and of that only the name to change.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (name) on public.profiles to authenticated;
revoke all on public.records from anon;
grant select, insert, update, delete on public.records to authenticated;
revoke truncate, references, trigger on public.records from anon, authenticated;

-- Server-only values. The app has no access; 'salt' makes the hashes below useless to anyone else.
create table if not exists public.server_keys (name text primary key, value text not null);
alter table public.server_keys enable row level security;
revoke all on public.server_keys from anon, authenticated;
insert into public.server_keys (name, value)
  values ('salt', encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text || clock_timestamp()::text, 'UTF8')), 'hex'))
  on conflict (name) do nothing;
create or replace function public.private_hash(p_text text) returns text
language sql stable security definer set search_path = public as $$
  select encode(sha256(convert_to((select value from public.server_keys where name = 'salt') || ':' || coalesce(p_text, ''), 'UTF8')), 'hex')
$$;
revoke all on function public.private_hash(text) from public, anon, authenticated;

-- One free trial per email address. When an account is deleted, the only thing kept is a salted
-- hash of its email (not the email) with the date its trial ends, for 12 months. Signing up again
-- with the same address carries on with that trial instead of starting a new one.
create table if not exists public.used_trials (
  email_hash text primary key,
  trial_ends timestamptz not null,
  deleted_at timestamptz not null default now()
);
alter table public.used_trials enable row level security;
revoke all on public.used_trials from anon, authenticated;
-- the address without capitals or a "+tag" (name+anything@example.com is the same mailbox)
create or replace function public.plain_email(p_email text) returns text
language sql immutable as $$ select regexp_replace(lower(trim(coalesce(p_email, ''))), '\+[^@]*@', '@') $$;

create or replace function public.remember_trial() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    delete from public.used_trials where deleted_at < now() - interval '12 months';
    if coalesce(old.email, '') <> '' then
      insert into public.used_trials (email_hash, trial_ends)
        select public.private_hash(public.plain_email(old.email)), p.trial_ends from public.profiles p where p.id = old.id
      on conflict (email_hash) do update set trial_ends = least(public.used_trials.trial_ends, excluded.trial_ends), deleted_at = now();
    end if;
  exception when others then null;   -- never stops an account from being deleted
  end;
  -- Supabase can keep a log of sign-ins inside the database (auth.audit_log_entries), with the
  -- account's id and email address in each entry and no tie to the account itself. This removes
  -- the entries of the account being deleted. A block of its own: whatever happens here (no such
  -- table, no right to delete from it), the trial above is remembered and the account is deleted.
  begin
    delete from auth.audit_log_entries
     where payload ->> 'actor_id' = old.id::text
        or payload -> 'traits' ->> 'user_id' = old.id::text
        or (coalesce(old.email, '') <> '' and (lower(payload ->> 'actor_username') = lower(old.email)
                                               or lower(payload -> 'traits' ->> 'user_email') = lower(old.email)));
  exception when others then null;
  end;
  return old;
end $$;
drop trigger if exists on_auth_user_deleted on auth.users;
create trigger on_auth_user_deleted before delete on auth.users
  for each row execute function public.remember_trial();

-- A profile is created for every new account.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ends timestamptz;
begin
  begin
    if coalesce(new.email, '') <> '' then
      select t.trial_ends into v_ends from public.used_trials t
       where t.email_hash = public.private_hash(public.plain_email(new.email)) and t.deleted_at > now() - interval '12 months';
    end if;
  exception when others then v_ends := null;   -- never stops a sign-up
  end;
  if v_ends is null then
    insert into public.profiles (id, name) values (new.id, new.raw_user_meta_data ->> 'name')
    on conflict (id) do nothing;
  else
    -- this address had an account before: its trial carries on where it was, or is over
    insert into public.profiles (id, name, plan, trial_ends)
    values (new.id, new.raw_user_meta_data ->> 'name', case when v_ends > now() then 'trial' else 'free' end, v_ends)
    on conflict (id) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- "Delete my account" inside the app (required by Google Play and the App Store).
-- Deleting the account also deletes all its records and its profile. What stays is described
-- above (used_trials): a salted hash of the email with the trial's end date, for 12 months.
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
-- who may read, remove, publish and update them: see "Client exercise pages are a Pro feature" below
revoke all on public.shared_programs from anon;
grant select, insert, update, delete on public.shared_programs to authenticated;
revoke truncate, references, trigger on public.shared_programs from anon, authenticated;

alter table public.shared_programs add column if not exists feedback jsonb not null default '{}'::jsonb;

-- Ticks and pain ratings are kept for 90 days (the privacy policy says so). recent_days() is the one
-- place that says what "kept" means: of {"2026-12-15": ..., ...} it returns the days from 89 days ago
-- to two days ahead (the page may be a time zone ahead of the server) and drops everything else. Days
-- are compared as text, which is the same order for dates written this way, so a key that is not a
-- date ("2026-13-45", "x") is dropped too instead of stopping the cleanup of every page.
create or replace function public.recent_days(p_days jsonb) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb)
  from jsonb_each(case when jsonb_typeof(p_days) = 'object' then p_days else '{}'::jsonb end) as e(k, v)
  where k ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and k > to_char(current_date - 90, 'YYYY-MM-DD') and k <= to_char(current_date + 2, 'YYYY-MM-DD')
$$;
revoke all on function public.recent_days(jsonb) from public, anon, authenticated;

-- The page is never handed anything older, whether or not the cleanup below has run yet.
create or replace function public.get_shared_program(p_token text) returns jsonb
language sql security definer set search_path = public stable as $$
  select data || jsonb_build_object('done', public.recent_days(done), 'feedback', public.recent_days(feedback), 'updated', updated_at)
  from public.shared_programs where token = p_token and length(p_token) >= 20
$$;

-- p_items: the numbers (0, 1, 2…) of the exercises done that day. Only days close to today are
-- accepted, and only the last 90 days are kept, of the ticks and of the pain ratings.
create or replace function public.mark_program_done(p_token text, p_day date, p_items int[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_day is null or p_day < current_date - 2 or p_day > current_date + 2 then return; end if;
  if coalesce(array_length(p_items, 1), 0) > 60 then return; end if;
  update public.shared_programs s
     set done = public.recent_days(s.done || jsonb_build_object(p_day::text, to_jsonb(coalesce(p_items, '{}'::int[])))),
         feedback = public.recent_days(s.feedback)
   where token = p_token and length(p_token) >= 20;
end $$;

-- A client who stops using the page never ticks again, so the two functions that write a tick or a
-- rating cannot be the only cleanup: this one goes through every page and rewrites only those that
-- hold something older than 90 days. The therapist's app reads done and feedback straight from the
-- table, so this is what makes the stored copy match the policy. It runs once a day on the database's
-- timer (below); by hand:  select public.prune_shared_programs();  answers how many pages it cleaned.
create or replace function public.prune_shared_programs() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.shared_programs s
     set done = public.recent_days(s.done), feedback = public.recent_days(s.feedback)
   where s.done is distinct from public.recent_days(s.done) or s.feedback is distinct from public.recent_days(s.feedback);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.prune_shared_programs() from public, anon, authenticated;
revoke all on function public.get_shared_program(text) from public;
revoke all on function public.mark_program_done(text, date, int[]) from public;
grant execute on function public.get_shared_program(text) to anon, authenticated;
grant execute on function public.mark_program_done(text, date, int[]) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Paid plans. Only the server writes them; the app only reads them.
--   plan           'trial', 'free' or 'pro'
--   pro_until      when Pro ends (empty = no end date, only for Pro given by hand)
--   pro_source     'manual' = Pro given by the owner (public.give_pro), 'store' = a paid subscription
--   store          'play' or 'app_store': where the subscription was bought
--   plan_event_ms  time of the newest store event applied, so a late or repeated event changes nothing
-- Store events (supabase/functions/revenuecat-webhook and sync-plan) go through apply_store_event().
alter table public.profiles add column if not exists pro_until timestamptz;
alter table public.profiles add column if not exists pro_source text;
alter table public.profiles add column if not exists store text;
alter table public.profiles add column if not exists plan_event_ms bigint;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_pro_source_ok') then
    alter table public.profiles add constraint profiles_pro_source_ok check (pro_source is null or pro_source in ('manual', 'store'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_store_ok') then
    alter table public.profiles add constraint profiles_store_ok check (store is null or store in ('play', 'app_store'));
  end if;
end $$;

-- Keeps the two kinds of Pro apart whoever writes the row: Pro with no end date, or with no source
-- named, was given by hand (a store subscription always has an end date and says 'store').
create or replace function public.profile_plan_guard() returns trigger
language plpgsql as $$
begin
  if new.plan = 'pro' then
    if new.pro_source is null or new.pro_until is null then new.pro_source := 'manual'; end if;
  else
    new.pro_source := null;
  end if;
  return new;
end $$;
drop trigger if exists profiles_plan_guard on public.profiles;
create trigger profiles_plan_guard before insert or update on public.profiles
  for each row execute function public.profile_plan_guard();
-- accounts that already had Pro before these columns existed were all given it by hand
update public.profiles set pro_source = 'manual' where plan = 'pro' and pro_source is null;

-- For the owner, in the SQL Editor:   select public.give_pro('someone@example.com');
-- or with an end date:                select public.give_pro('someone@example.com', '2027-12-31');
-- Store events never change Pro given this way while it lasts.
create or replace function public.give_pro(p_email text, p_until timestamptz default null) returns text
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.profiles set plan = 'pro', pro_until = p_until, pro_source = 'manual'
   where id in (select u.id from auth.users u where lower(u.email) = lower(trim(p_email)));
  get diagnostics n = row_count;
  if n = 0 then return 'No account uses the email ' || coalesce(trim(p_email), '') || '. Nothing changed.'; end if;
  return 'Pro given to ' || trim(p_email) || case when p_until is null then ', with no end date.' else ', until ' || to_char(p_until, 'YYYY-MM-DD') || '.' end;
end $$;
revoke all on function public.give_pro(text, timestamptz) from public, anon, authenticated;

-- One store event for one account. p_type is RevenueCat's event type, or 'REFUND' (a refunded
-- purchase), or 'SYNC' (the subscription as RevenueCat reports it right now; p_until empty = none).
-- p_until is when the paid access ends. Returns what was done and the account's plan afterwards.
--   * an event older than the newest one already applied changes nothing
--   * Pro given by hand is never touched while it lasts
--   * a store event never leaves Pro without an end date
--   * when the subscription ends the account goes back to its trial if that is still running
--   * a change of product (PRODUCT_CHANGE) can only extend: its date is the old product's
create or replace function public.apply_store_event(p_user uuid, p_type text, p_until timestamptz, p_event_ms bigint, p_store text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  p public.profiles%rowtype;
  v_now timestamptz := now();
  v_until timestamptz := p_until;
  v_store text := case upper(coalesce(p_store, '')) when 'PLAY_STORE' then 'play' when 'PLAY' then 'play'
                    when 'APP_STORE' then 'app_store' when 'MAC_APP_STORE' then 'app_store' else null end;
  v_paid boolean;            -- the account is Pro through the store right now
  v_end boolean := false;    -- this event ends the store's Pro
  v_applied boolean := false;
  v_reason text;
  v_released timestamptz;
begin
  select * into p from public.profiles where id = p_user for update;
  if not found then return jsonb_build_object('applied', false, 'reason', 'no such account'); end if;
  v_paid := p.plan = 'pro' and p.pro_source = 'store';

  if p.plan = 'pro' and p.pro_source = 'manual' and (p.pro_until is null or p.pro_until > v_now) then
    v_reason := 'Pro given by hand';
  elsif p_event_ms is not null and p.plan_event_ms is not null and p_event_ms < p.plan_event_ms then
    v_reason := 'older than the newest event';
  elsif p_type = 'PRODUCT_CHANGE' and (v_until is null or v_until <= v_now or (v_paid and p.pro_until >= v_until)) then
    -- a change of product (monthly to yearly) carries the OLD product's end date, and the purchase or renewal of
    -- the new one comes as its own notice: this one never ends or shortens the plan, and is not remembered as the
    -- newest event, so that the purchase notice is applied whichever of the two arrives first
    v_reason := 'a change of product does not end or shorten the plan';
  elsif p_type in ('INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION', 'NON_RENEWING_PURCHASE', 'SUBSCRIPTION_EXTENDED',
                   'REFUND_REVERSED', 'TEMPORARY_ENTITLEMENT_GRANT', 'CANCELLATION', 'BILLING_ISSUE', 'TRANSFER', 'SYNC') then
    -- a cancelled subscription, a failed payment or a short stand-in grant never shortens what is already paid
    if p_type in ('CANCELLATION', 'BILLING_ISSUE', 'TEMPORARY_ENTITLEMENT_GRANT') and v_paid and p.pro_until > coalesce(v_until, v_now) then
      v_until := p.pro_until;
    end if;
    if v_until is null and p_type in ('SYNC', 'TRANSFER') then v_end := true;           -- no subscription (any more) on this account
    elsif v_until is null then v_reason := 'the event has no end date';
    elsif v_until <= v_now then v_end := true;
    else
      update public.profiles set plan = 'pro', pro_until = v_until, pro_source = 'store',
             store = case when p_store is null then store else v_store end,
             plan_event_ms = coalesce(p_event_ms, plan_event_ms)
       where id = p_user;
      v_applied := true;
    end if;
  elsif p_type = 'REFUND' then v_end := true; v_until := v_now;
  elsif p_type = 'EXPIRATION' then
    -- an expiry notice for a period that a newer purchase already extends (resubscribed, or a second subscription)
    if v_paid and p_until is not null and p.pro_until > v_now and p.pro_until > p_until + interval '1 hour' then
      v_reason := 'a later purchase covers the account';
    else v_end := true; end if;
  else
    v_reason := 'not a plan event';
  end if;

  if v_end then
    if v_paid then
      v_released := p.pro_until;
      update public.profiles set plan = case when trial_ends > v_now then 'trial' else 'free' end,
             pro_until = least(coalesce(v_until, v_now), v_now, pro_until), pro_source = null,
             plan_event_ms = coalesce(p_event_ms, plan_event_ms)
       where id = p_user;
      v_applied := true;
    else
      -- nothing to end; remember the moment, so an older purchase event arriving late cannot bring Pro back
      update public.profiles set plan_event_ms = coalesce(p_event_ms, plan_event_ms) where id = p_user;
      v_reason := 'no store subscription to end';
    end if;
  end if;

  select * into p from public.profiles where id = p_user;
  return jsonb_build_object('applied', v_applied, 'reason', v_reason, 'released_until', v_released,
    'plan', p.plan, 'trial_ends', p.trial_ends, 'pro_until', p.pro_until, 'pro_source', p.pro_source, 'store', p.store);
end $$;
revoke all on function public.apply_store_event(uuid, text, timestamptz, bigint, text) from public, anon, authenticated;

-- Is this account Pro (or on a running trial) right now? A paid subscription counts for 24 hours past
-- its paid date: Google Play can report a renewal minutes or hours late, and a paying customer must
-- not lose their client pages and reminders meanwhile. When the store says it is over (expiry,
-- refund) the plan is no longer 'pro', so that ends at once. Pro given by hand ends on its date.
create or replace function public.has_pro(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
    where id = p_user and ((plan = 'pro' and (pro_until is null or pro_until > now()
        or (pro_source = 'store' and pro_until > now() - interval '24 hours')))
      or (plan = 'trial' and trial_ends > now())))
$$;

-- Client exercise pages are a Pro feature, and the server decides it: publishing or updating a page
-- needs Pro (or a running trial). When the plan ends the therapist can still see and remove their
-- pages, and the clients' links keep opening (get_shared_program does not look at the plan).
create or replace function public.my_plan_is_pro() returns boolean
language sql stable security definer set search_path = public as $$ select public.has_pro(auth.uid()) $$;
revoke all on function public.my_plan_is_pro() from public, anon;
grant execute on function public.my_plan_is_pro() to authenticated;
drop policy if exists "own shared programs" on public.shared_programs;
drop policy if exists "read own shared programs" on public.shared_programs;
drop policy if exists "remove own shared programs" on public.shared_programs;
drop policy if exists "publish shared programs with Pro" on public.shared_programs;
drop policy if exists "update shared programs with Pro" on public.shared_programs;
create policy "read own shared programs" on public.shared_programs for select to authenticated using (auth.uid() = user_id);
create policy "remove own shared programs" on public.shared_programs for delete to authenticated using (auth.uid() = user_id);
create policy "publish shared programs with Pro" on public.shared_programs for insert to authenticated
  with check (auth.uid() = user_id and public.my_plan_is_pro());
create policy "update shared programs with Pro" on public.shared_programs for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id and public.my_plan_is_pro());
-- a page is a short list of exercises; nothing larger is accepted (pages saved before this rule are left alone)
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'shared_programs_size') then
    alter table public.shared_programs add constraint shared_programs_size check (octet_length(data::text) <= 200000) not valid;
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------
-- Automatic WhatsApp reminders (Pro). Every few minutes the send-reminders function asks
-- due_reminders() what is due, claims each one in reminder_log (claim_reminder), sends it, and
-- records the result. The app reads reminder_log to show "WhatsApp sent by Junctura".
-- Limits, so one account can never use Junctura's WhatsApp number to flood people:
--   per account   300 reminders in 30 days and 60 in 24 hours (trial: 20 and 10); every attempt counts
--   per recipient 3 reminders in 24 hours, whichever accounts they come from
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
-- who it went to, as a salted hash of the number (never the number itself), for the per-recipient limit
alter table public.reminder_log add column if not exists recipient text;
create index if not exists reminder_log_by_recipient on public.reminder_log (recipient, sent_at);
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
-- 8 pm local time on the evening before a session, or null when the date is unreadable
create or replace function public.evening_before(p_date text, p_tz text) returns timestamptz
language plpgsql immutable as $$
begin
  return ((p_date::date - 1)::text || ' 20:00')::timestamp at time zone p_tz;
exception when others then return null;
end $$;

-- Every time zone name an account may have saved, with the name this database has for it: each name
-- the database lists, as it is, and the older spellings it does not list, with today's name. Phones
-- still report the older names (India is "Asia/Calcutta", Argentina "America/Buenos_Aires", Ukraine
-- "Europe/Kiev"), the app saves what the phone says, and not every database lists both spellings.
-- One row for each saved name, so no account is counted twice; the list is read once for each run.
create or replace function public.known_zones() returns table (saved text, name text)
language sql stable set search_path = public as $$
  with zn as materialized (select n.name from pg_timezone_names n)
  select zn.name, zn.name from zn
  union all
  select o.old, o.today
  from (values ('Asia/Calcutta', 'Asia/Kolkata'), ('Asia/Saigon', 'Asia/Ho_Chi_Minh'), ('Asia/Katmandu', 'Asia/Kathmandu'),
               ('Asia/Rangoon', 'Asia/Yangon'), ('Asia/Dacca', 'Asia/Dhaka'), ('Europe/Kiev', 'Europe/Kyiv'),
               ('America/Buenos_Aires', 'America/Argentina/Buenos_Aires'), ('America/Catamarca', 'America/Argentina/Catamarca'),
               ('America/Cordoba', 'America/Argentina/Cordoba'), ('America/Jujuy', 'America/Argentina/Jujuy'),
               ('America/Mendoza', 'America/Argentina/Mendoza'), ('America/Indianapolis', 'America/Indiana/Indianapolis'),
               ('America/Louisville', 'America/Kentucky/Louisville'), ('America/Godthab', 'America/Nuuk'),
               ('Atlantic/Faeroe', 'Atlantic/Faroe'), ('Africa/Asmera', 'Africa/Asmara'),
               ('Pacific/Enderbury', 'Pacific/Kanton'), ('Pacific/Ponape', 'Pacific/Pohnpei'), ('Pacific/Truk', 'Pacific/Chuuk')) as o(old, today)
  where o.today in (select zn.name from zn) and o.old not in (select zn.name from zn)
$$;
-- A phone number typed with an Arabic or Persian keyboard, in the digits the checks below count
-- (the same step as latinDigits in _shared/reminders.js).
create or replace function public.latin_digits(p text) returns text language sql immutable as $$
  select translate(coalesce(p, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789')
$$;

-- What is due now. Everything read from an account's settings is checked before it is used, so
-- one account's odd values can never stop the reminders of the others.
--   tz       the practice's time zone (settings.tz). Accounts from before the setting existed have
--            none and are timed for Beirut, as before; a zone the database does not know, under the
--            saved name or today's name for it (known_zones), is skipped.
--   cc       the country calling code; without one only numbers written with + or 00 can be sent
--   nsn, trunk  how local numbers are written in that country (see waNumber in _shared/reminders.js)
--   lang, country  the language of messages to clients (settings.msgLang) and the practice's country
--   date_fmt  the account's own choice of date order (settings.dateFmt: 'dmy' or 'mdy'); '' when it
--            never chose, and the order then follows the country as before
--   client_name  the client's whole name: the sending function picks the name to greet with, by the
--            same rule as the app (firstName in _shared/reminders.js), so "Dr. Ahmed Ali" is greeted as Ahmed
-- When: a reminder is due from its time (2 or 3 hours before, 8 pm the evening before, 24 hours before)
-- and goes out in the first half hour whatever the hour is, because the therapist chose that time. A
-- reminder that is late, because the session was booked after its reminder time or a run was missed,
-- goes out only between 8 am and 9 pm at the practice: a session entered at 1 am for the same morning
-- must not wake the client. What was held back overnight goes out from 8 am, if it is then less than
-- 13 hours late and the session is still more than half an hour away; otherwise it is not sent.
-- The columns it returns have changed over time, and Postgres cannot change those in place: drop, then create.
drop function if exists public.due_reminders(timestamptz, int);
create function public.due_reminders(p_now timestamptz default now(), p_limit int default 200)
returns table (user_id uuid, appt_id text, appt_key text, phone text, cc text, client_name text,
               therapist text, therapist_phone text, appt_date text, appt_time text, place text,
               tz text, clock text, today_local text, nsn int, trunk text, lang text, country text, date_fmt text)
language sql stable security definer set search_path = public as $$
  with s as (
    select r.user_id, r.data as st, z.name as tz,
      case when p.plan = 'trial' then 20 else 300 end as month_cap,
      case when p.plan = 'trial' then 10 else 60 end as day_cap,
      (select count(*) from public.reminder_log l where l.user_id = r.user_id and l.sent_at > p_now - interval '30 days') as month_used,
      (select count(*) from public.reminder_log l where l.user_id = r.user_id and l.sent_at > p_now - interval '24 hours') as day_used
    from public.records r
    join public.profiles p on p.id = r.user_id
    join public.known_zones() z on z.saved = coalesce(nullif(trim(r.data->>'tz'), ''), 'Asia/Beirut')
    where r.kind = 'settings' and r.id = 'main' and not r.deleted
      and r.data->>'autoRemind' = 'true' and public.has_pro(r.user_id)
  ), a as (
    select a.user_id, a.id as appt_id, a.data as ad, s.st, s.tz, s.month_cap, s.day_cap, s.month_used, s.day_used,
      public.session_start(a.data->>'date', a.data->>'time', s.tz) as starts
    from public.records a join s on s.user_id = a.user_id
    where a.kind = 'appts' and not a.deleted and a.data->>'status' = 'scheduled'
      and a.data->>'date' between to_char((p_now at time zone s.tz)::date - 1, 'YYYY-MM-DD')
                              and to_char((p_now at time zone s.tz)::date + 2, 'YYYY-MM-DD')
  ), t as (
    select a.*,
      case when a.st->>'autoBefore' ~ '^[0-9]{1,4}$'                                    -- minutes before, 30 to 2880
             then a.starts - make_interval(mins => least(2880, greatest(30, (a.st->>'autoBefore')::int)))
           when coalesce(nullif(a.st->>'autoBefore', ''), 'eve') = 'eve' then public.evening_before(a.ad->>'date', a.tz)
           else a.starts - interval '24 hours'                                          -- anything unreadable: the day before
      end as remind_at
    from a where a.starts is not null
  ), d as (
    select t.*, c.data as cd, pl.data as pd,
      regexp_replace(coalesce(t.st->>'cc', ''), '[^0-9]', '', 'g') as cc,
      row_number() over (partition by t.user_id order by t.remind_at, t.appt_id) as n
    from t
    join public.records c on c.user_id = t.user_id and c.kind = 'clients' and c.id = t.ad->>'clientId' and not c.deleted
    left join public.records pl on pl.user_id = t.user_id and pl.kind = 'places' and pl.id = t.ad->>'placeId' and not pl.deleted
    where t.remind_at <= p_now and t.remind_at > p_now - interval '13 hours'
      -- on time: whenever the therapist chose. Late (the session was booked or synced after its reminder
      -- time, or a run was missed): only between 8 am and 9 pm at the practice, never in the night
      and (t.remind_at > p_now - interval '30 minutes' or (p_now at time zone t.tz)::time between '08:00' and '21:00')
      and t.starts > p_now + interval '30 minutes'
      and length(regexp_replace(public.latin_digits(c.data->>'phone'), '[^0-9]', '', 'g')) >= 6
      and (regexp_replace(coalesce(t.st->>'cc', ''), '[^0-9]', '', 'g') <> '' or trim(public.latin_digits(c.data->>'phone')) ~ '^(\+|00)')
      and not exists (select 1 from public.reminder_log l
                      where l.user_id = t.user_id and l.appt_id = t.appt_id and l.appt_key = (t.ad->>'date') || ' ' || (t.ad->>'time'))
  )
  select d.user_id, d.appt_id, (d.ad->>'date') || ' ' || (d.ad->>'time'), d.cd->>'phone',
    d.cc, left(trim(regexp_replace(coalesce(d.cd->>'name', ''), '\s+', ' ', 'g')), 120),
    coalesce(nullif(trim(d.st->>'docName'), ''), nullif(trim(d.st->>'therapist'), ''), ''),
    coalesce(d.st->>'docPhone', ''), d.ad->>'date', d.ad->>'time',
    case when coalesce(d.pd->>'own', 'false') = 'true' then '' else coalesce(d.pd->>'name', '') end,
    d.tz, coalesce(d.st->>'clock', '12'), to_char((p_now at time zone d.tz)::date, 'YYYY-MM-DD'),
    case when d.st->>'nsn' ~ '^[0-9]{1,2}$' then (d.st->>'nsn')::int end,
    case when d.st->>'trunk' ~ '^[0-9]{0,3}$' then d.st->>'trunk' end,
    case when d.st->>'msgLang' in ('en', 'ar', 'fr', 'es', 'de', 'pt') then d.st->>'msgLang' else 'en' end,
    case when d.st->>'country' ~ '^[A-Za-z]{2}$' then upper(d.st->>'country') else '' end,
    case when d.st->>'dateFmt' in ('dmy', 'mdy') then d.st->>'dateFmt' else '' end
  from d
  where d.n <= least(d.month_cap - d.month_used, d.day_cap - d.day_used)
  order by d.remind_at, d.user_id, d.appt_id
  limit p_limit
$$;

-- Claims one reminder for sending, so two runs never send the same one. p_to is the full number
-- it will go to. Returns 'ok' (send it), 'taken' (another run has it) or 'limit' (this number has
-- had its reminders for today: recorded as not sent, with the reason, and not tried again).
create or replace function public.claim_reminder(p_user uuid, p_appt text, p_key text, p_to text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_who text := public.private_hash('wa:' || regexp_replace(coalesce(p_to, ''), '[^0-9]', '', 'g'));
  n int;
begin
  perform pg_advisory_xact_lock(hashtext(v_who));
  if (select count(*) from public.reminder_log l
       where l.recipient = v_who and l.status in ('sending', 'sent') and l.sent_at > now() - interval '24 hours') >= 3 then
    insert into public.reminder_log (user_id, appt_id, appt_key, status, error, recipient)
    values (p_user, p_appt, p_key, 'failed', 'This number already received 3 reminders today', v_who)
    on conflict do nothing;
    get diagnostics n = row_count;
    return case when n = 1 then 'limit' else 'taken' end;
  end if;
  insert into public.reminder_log (user_id, appt_id, appt_key, status, recipient)
  values (p_user, p_appt, p_key, 'sending', v_who)
  on conflict do nothing;
  get diagnostics n = row_count;
  return case when n = 1 then 'ok' else 'taken' end;
end $$;

revoke all on function public.due_reminders(timestamptz, int) from public, anon, authenticated;
revoke all on function public.claim_reminder(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.has_pro(uuid) from public, anon, authenticated;
revoke all on function public.session_start(text, text, text) from public, anon, authenticated;
revoke all on function public.evening_before(text, text) from public, anon, authenticated;
revoke all on function public.known_zones() from public, anon, authenticated;
revoke all on function public.latin_digits(text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.due_reminders(timestamptz, int) to service_role;
    grant execute on function public.claim_reminder(uuid, text, text, text) to service_role;
    grant execute on function public.has_pro(uuid) to service_role;
    grant execute on function public.apply_store_event(uuid, text, timestamptz, bigint, text) to service_role;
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
     set feedback = public.recent_days(s.feedback || jsonb_build_object(p_day::text, p_pain)),
         done = public.recent_days(s.done)
   where token = p_token and length(p_token) >= 20;
end $$;
revoke all on function public.rate_program_day(text, date, int) from public;
grant execute on function public.rate_program_day(text, date, int) to anon, authenticated;

-- The daily cleanup of ticks and pain ratings older than 90 days (prune_shared_programs, above), on
-- the database's own timer, pg_cron. The timer is switched on here when the database offers it and
-- it is not on yet; if that is refused, nothing else in this file is affected (a notice says so), and
-- docs/LAUNCH.md part 1b says how to switch it on by hand and run this file again.
do $$ begin
  if to_regclass('cron.job') is null and exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
    exception when others then
      raise notice 'pg_cron could not be switched on (%): the 90-day cleanup of exercise pages is not scheduled', sqlerrm;
    end;
  end if;
  if to_regclass('cron.job') is not null then
    begin
      perform cron.unschedule('junctura-program-cleanup') where exists (select 1 from cron.job where jobname = 'junctura-program-cleanup');
      perform cron.schedule('junctura-program-cleanup', '43 3 * * *', 'select public.prune_shared_programs()');
    exception when others then
      raise notice 'the 90-day cleanup of exercise pages could not be scheduled (%)', sqlerrm;
    end;
  else
    raise notice 'pg_cron is not on: the 90-day cleanup of exercise pages is not scheduled';
  end if;
end $$;
