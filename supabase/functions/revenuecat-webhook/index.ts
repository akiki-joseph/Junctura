// RevenueCat calls this after every purchase, renewal, cancellation, refund and expiry
// (RevenueCat → Project → Integrations → Webhooks; Authorization header = REVENUECAT_WEBHOOK_AUTH).
// Secrets (Supabase → Edge Functions → Secrets): REVENUECAT_WEBHOOK_AUTH, and optionally
// REVENUECAT_API_KEY (RevenueCat's secret key: each event is then checked against RevenueCat),
// REVENUECAT_ENTITLEMENT (pro), REVENUECAT_SANDBOX (allow = test purchases count too).
import { handleWebhook } from '../_shared/revenuecat.js';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const payload = await req.json().catch(() => null);
  const { status, body } = await handleWebhook({
    env: (k: string) => Deno.env.get(k) ?? '',
    fetch,
    authorization: req.headers.get('authorization') ?? '',
    payload,
  });
  return Response.json(body, { status });
});
