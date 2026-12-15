-- Runs the send-reminders function every 5 minutes.
-- Paste into Supabase → SQL Editor → Run, once, after the function is deployed. Safe to run again.
--
-- BEFORE the first run, one time only: the function answers only to a password that this timer
-- sends. Make up a long password (letters and digits) and save it in two places:
--   1. Supabase → Edge Functions → Secrets → New secret: name CRON_SECRET, value the password
--   2. here in the SQL Editor, on its own, with your password between the quotes:
--        select vault.create_secret('YOUR-PASSWORD', 'cron_secret');
--      (it is stored encrypted in Supabase Vault; to change it later:
--        select vault.update_secret((select id from vault.secrets where name = 'cron_secret'), 'NEW-PASSWORD');)
-- The password is never written in this file.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('junctura-reminders') where exists (select 1 from cron.job where jobname = 'junctura-reminders');
select cron.schedule('junctura-reminders', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://rgodkxfkucymoqqatldc.supabase.co/functions/v1/send-reminders',
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1), '')),
    timeout_milliseconds := 25000
  )
$$);

-- Keeps reminder records for 90 days only (the privacy policy says so).
select cron.unschedule('junctura-reminder-log-cleanup') where exists (select 1 from cron.job where jobname = 'junctura-reminder-log-cleanup');
select cron.schedule('junctura-reminder-log-cleanup', '17 3 * * *', $$ delete from public.reminder_log where sent_at < now() - interval '90 days' $$);

-- Keeps the ticks and pain ratings of client exercise pages for 90 days only (the privacy policy says so).
-- supabase/schema.sql sets the same timer; it is repeated here for a database where the timer was not
-- switched on yet when that file was last run.
select cron.unschedule('junctura-program-cleanup') where exists (select 1 from cron.job where jobname = 'junctura-program-cleanup');
select cron.schedule('junctura-program-cleanup', '43 3 * * *', 'select public.prune_shared_programs()');
