// The app calls this after a purchase or "Restore purchases", and once when it starts: it asks
// RevenueCat for the signed-in account's subscription and updates the account's plan.
// The function checks the sign-in itself: it asks the project's sign-in service whose token the app
// sent, and reads the account from the answer, never from what the app sends. It is deployed with
// --no-verify-jwt, because Supabase's own gate in front of a function only understands the old kind
// of sign-in token and would turn this project's users away before the function runs.
// Secret (Supabase → Edge Functions → Secrets): REVENUECAT_API_KEY, RevenueCat's secret key
// (starts with sk_). Without it the function answers with the plan as it is.
import { syncPlan } from '../_shared/revenuecat.js';

// the app runs inside a web view, so the browser asks permission (CORS) before calling
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: cors });
  const { status, body } = await syncPlan({
    env: (k: string) => Deno.env.get(k) ?? '',
    fetch,
    authorization: req.headers.get('authorization') ?? '',
  });
  return Response.json(body, { status, headers: cors });
});
