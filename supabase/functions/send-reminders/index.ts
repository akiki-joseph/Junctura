// Sends the automatic WhatsApp reminders that are due. Supabase runs it every 5 minutes
// (supabase/reminders-cron.sql). Running it more often is harmless: each reminder is sent once.
// Secrets (Supabase → Edge Functions → Secrets):
//   CRON_SECRET               required: the password the database's timer sends (see reminders-cron.sql)
//   AUTO_REMIND_LIVE          "on" to send; anything else and nothing is sent
//   WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID
//   WHATSAPP_LANGS            languages the template is approved in, e.g. "en,fr,ar" (default "en")
//   optional: WHATSAPP_TEMPLATE (session_reminder), WHATSAPP_API_VERSION
import { runReminders } from '../_shared/reminders.js';

Deno.serve(async (req) => {
  const { status, body } = await runReminders({
    env: (k: string) => Deno.env.get(k) ?? '',
    fetch,
    cronSecret: req.headers.get('x-cron-secret') ?? '',
  });
  return Response.json(body, { status });
});
