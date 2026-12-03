// RevenueCat calls this after every purchase, renewal, cancellation and expiry
// (RevenueCat → Project → Integrations → Webhooks; Authorization header = REVENUECAT_WEBHOOK_AUTH).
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
