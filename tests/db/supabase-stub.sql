-- The small part of Supabase that supabase/schema.sql relies on, so it can run on plain Postgres:
-- the anon and authenticated roles, auth.users and auth.uid() (read here from a setting).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
grant usage on schema public to anon, authenticated, service_role;
-- A stand-in for pg_cron, the database's timer: the two calls schema.sql makes and the list of jobs.
create schema cron;
create table cron.job (jobid bigserial primary key, schedule text not null, command text not null, jobname text unique);
create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as
  $$ insert into cron.job (jobname, schedule, command) values (job_name, schedule, command) returning jobid $$;
create function cron.unschedule(job_name text) returns boolean language plpgsql as $$
begin
  delete from cron.job where jobname = job_name;
  if not found then raise exception 'could not find valid entry for job %', job_name; end if;
  return true;
end $$;
