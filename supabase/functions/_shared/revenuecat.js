// RevenueCat → Junctura: when the store reports a purchase, renewal, cancellation or expiry,
// set the account's plan in profiles. The app signs in to RevenueCat with the Supabase user id,
// so app_user_id is the account. Kept free of Deno APIs so tests run it in Node.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GRANT = ['INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION', 'NON_RENEWING_PURCHASE', 'SUBSCRIPTION_EXTENDED', 'TEMPORARY_ENTITLEMENT_GRANT'];
const KEEP_UNTIL = ['CANCELLATION', 'BILLING_ISSUE'];   // still Pro until the paid period ends

const accounts = ev => [...new Set([ev.app_user_id, ev.original_app_user_id, ...(ev.aliases || [])].filter(x => UUID.test(String(x || ''))))];
const until = ev => (ev.expiration_at_ms ? new Date(Number(ev.expiration_at_ms)).toISOString() : null);

// returns { status, body } for the HTTP reply; RevenueCat retries anything but 200
export async function handleWebhook({ env, fetch, authorization, payload }) {
  const secret = env('REVENUECAT_WEBHOOK_AUTH');
  if (!secret) return { status: 503, body: { error: 'REVENUECAT_WEBHOOK_AUTH is not set' } };
  if (authorization !== secret && authorization !== 'Bearer ' + secret) return { status: 401, body: { error: 'Unauthorized' } };
  const ev = payload && payload.event;
  if (!ev || !ev.type) return { status: 200, body: { ignored: 'no event' } };
  const ent = env('REVENUECAT_ENTITLEMENT') || 'pro';
  if (Array.isArray(ev.entitlement_ids) && !ev.entitlement_ids.includes(ent)) return { status: 200, body: { ignored: 'other entitlement' } };

  const changes = [];   // [ids, patch]
  if (GRANT.includes(ev.type)) changes.push([accounts(ev), { plan: 'pro', pro_until: until(ev) }]);
  else if (KEEP_UNTIL.includes(ev.type)) changes.push([accounts(ev), { pro_until: until(ev) }]);
  else if (ev.type === 'EXPIRATION') changes.push([accounts(ev), { plan: 'free', pro_until: until(ev) }]);
  else if (ev.type === 'TRANSFER') {
    // "Restore purchases" on another account moves the subscription there
    changes.push([(ev.transferred_from || []).filter(x => UUID.test(x)), { plan: 'free' }]);
    changes.push([(ev.transferred_to || []).filter(x => UUID.test(x)), { plan: 'pro', pro_until: until(ev) }]);
  } else return { status: 200, body: { ignored: ev.type } };

  const url = env('SUPABASE_URL'), key = env('SUPABASE_SERVICE_ROLE_KEY');
  const headers = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Prefer: 'return=minimal' };
  let updated = 0;
  for (const [ids, patch] of changes) {
    if (!ids.length) continue;
    const r = await fetch(`${url}/rest/v1/profiles?id=in.(${ids.join(',')})`, { method: 'PATCH', headers, body: JSON.stringify(patch) });
    if (!r.ok) return { status: 500, body: { error: 'profiles update failed: ' + r.status } };   // RevenueCat will retry
    updated += ids.length;
  }
  return { status: 200, body: { type: ev.type, updated } };
}
