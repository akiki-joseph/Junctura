-- Runs the send-reminders function every 5 minutes.
-- Paste into Supabase → SQL Editor → Run, once, after the function is deployed. Safe to run again.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('junctura-reminders') where exists (select 1 from cron.job where jobname = 'junctura-reminders');
select cron.schedule('junctura-reminders', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://rgodkxfkucymoqqatldc.supabase.co/functions/v1/send-reminders',
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 25000
  )
$$);
