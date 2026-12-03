// Sends the automatic WhatsApp reminders that are due. Supabase runs it every 5 minutes
// (supabase/reminders-cron.sql). Running it more often is harmless: each reminder is sent once.
// Secrets (Supabase → Edge Functions → Secrets): WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID,
// and optionally WHATSAPP_TEMPLATE (session_reminder), WHATSAPP_LANG (en), CRON_SECRET.
import { sendDue } from '../_shared/reminders.js';

Deno.serve(async (req) => {
  const env = (k: string) => Deno.env.get(k) ?? '';
  const secret = env('CRON_SECRET');
  if (secret && req.headers.get('x-cron-secret') !== secret) return new Response('Forbidden', { status: 403 });
  const result = await sendDue({ env, fetch });
  return Response.json(result, { status: 'error' in result ? 503 : 200 });
});
