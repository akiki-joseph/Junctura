// RevenueCat → Junctura: keeps each account's plan in step with its store subscription.
// The app signs in to RevenueCat with the Supabase user id, so RevenueCat's app_user_id is the account.
//   handleWebhook: RevenueCat calls it after every purchase, renewal, cancellation, refund and expiry.
//   syncPlan:      the app calls it after a purchase or restore, and once when it starts.
// Both write through the database function apply_store_event (supabase/schema.sql), which ignores
// late or repeated events, never touches Pro given by hand and never stores Pro without an end date.
// With the REVENUECAT_API_KEY secret set, both ask RevenueCat for the subscription as it is right now
// instead of trusting one event: a transfer notice ends an account only when RevenueCat no longer lists
// a paid subscription for it, and sync-plan ends a store plan RevenueCat no longer lists at all.
// Kept free of Deno APIs so tests run it in Node.
import { sameSecret, projectKey, NO_DATABASE_KEY } from './secret.js';

const NOBODY = '00000000-0000-0000-0000-000000000000';   // no account has this id
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// the event types that say until when the account has paid access
const PAID_UNTIL = ['INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION', 'NON_RENEWING_PURCHASE', 'SUBSCRIPTION_EXTENDED',
  'REFUND_REVERSED', 'CANCELLATION', 'BILLING_ISSUE', 'EXPIRATION'];
const NO_ENTITLEMENT_LIST = ['TRANSFER', 'TEMPORARY_ENTITLEMENT_GRANT'];   // these events do not name the entitlement
const DAY = 864e5;
const PENDING = DAY;   // how long a renewal the store has not reported yet is waited for (has_pro() in schema.sql allows the same)
const PROFILE = ['plan', 'trial_ends', 'pro_until', 'pro_source', 'store'];

const uuids = list => [...new Set((list || []).map(x => String(x || '').toLowerCase()).filter(x => UUID.test(x)))];
const iso = ms => (Number(ms) > 0 ? new Date(Number(ms)).toISOString() : null);
const pick = row => Object.fromEntries(PROFILE.map(k => [k, row && row[k] !== undefined ? row[k] : null]));
const sandboxAllowed = env => env('REVENUECAT_SANDBOX') === 'allow';

function database({ env, fetch }) {
  const url = env('SUPABASE_URL'), key = projectKey(env, 'secret');
  const headers = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
  return {
    ready: !!(url && key),
    // one store event for one account; returns { applied, reason, released_until, plan, trial_ends, pro_until, pro_source, store }
    async apply(user, type, until, eventMs, store) {
      const r = await fetch(`${url}/rest/v1/rpc/apply_store_event`, { method: 'POST', headers,
        body: JSON.stringify({ p_user: user, p_type: type, p_until: until, p_event_ms: eventMs, p_store: store }) });
      if (!r.ok) throw new Error('apply_store_event failed: ' + r.status);
      return r.json();
    },
    async profile(user) {
      // the second list is for a database that does not have the newer columns yet
      for (const cols of [PROFILE.join(','), 'plan,trial_ends,pro_until']) {
        const r = await fetch(`${url}/rest/v1/profiles?id=eq.${user}&select=${cols}`, { headers });
        if (r.ok) return (await r.json())[0] || null;
      }
      throw new Error('profiles could not be read');
    },
  };
}

// What RevenueCat's "get customer" answer says about the entitlement:
//   { until, store, eventMs, pending }  until = when access ends (may be in the past)
//   null                                nothing to go by (never bought, a test purchase, or no end date)
// pending: the paid period ended less than a day ago, the subscription is still set to renew and the
// store has reported nothing else (no cancellation, no card problem, no refund). On Google Play the
// renewal can be reported minutes or hours after the paid date, so this is not the end of the plan.
export function readSubscriber(body, { entitlement = 'pro', sandbox = false } = {}) {
  const sub = body && body.subscriber;
  const e = sub && sub.entitlements && sub.entitlements[entitlement];
  if (!e) return null;
  const found = sub.subscriptions && sub.subscriptions[e.product_identifier], bought = found || {};
  if (bought.is_sandbox && !sandbox) return null;
  const ends = [e.expires_date, e.grace_period_expires_date, bought.grace_period_expires_date].map(d => Date.parse(d || '')).filter(t => t > 0);
  if (!ends.length) return null;
  let until = Math.max(...ends);
  const refunded = Date.parse(bought.refunded_at || '');
  if (refunded > 0) until = Math.min(until, refunded);
  const asked = Number(body.request_date_ms) || Date.parse(body.request_date || '') || Date.now();
  const pending = !!found && until <= asked && asked - until < PENDING
    && !bought.unsubscribe_detected_at && !bought.billing_issues_detected_at && !(refunded > 0);
  return { until: new Date(until).toISOString(), store: bought.store || e.store || null, eventMs: asked, pending };
}

// RevenueCat answered, and lists no purchase that counts for this account: no entitlement at all (never
// bought, or the subscription was moved to another account), or only a test purchase while those are
// not allowed. Not the same as "could not ask", and not an entitlement without an end date. An account
// that holds an entitlement of another name is not "nothing" either: the name may be set wrong on the
// server (REVENUECAT_ENTITLEMENT), and that must never end the plans of people who pay.
export function listsNothing(body, { entitlement = 'pro', sandbox = false } = {}) {
  const sub = body && body.subscriber;
  if (!sub || !sub.entitlements || typeof sub.entitlements !== 'object') return false;
  const e = sub.entitlements[entitlement];
  if (!e) return !Object.keys(sub.entitlements).length;
  const bought = (sub.subscriptions && sub.subscriptions[e.product_identifier]) || {};
  return !!bought.is_sandbox && !sandbox;
}

// Asks RevenueCat about one account. Three answers:
//   { until, store, eventMs, pending }  the subscription (see readSubscriber)
//   { none: true, eventMs }             RevenueCat answered and lists nothing that counts for this account
//   null                                no key, RevenueCat cannot be reached, or an answer that cannot be read
async function storeTruth({ env, fetch }, user) {
  const key = env('REVENUECAT_API_KEY');
  if (!key) return null;
  try {
    const r = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(user)}`, { headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' } });
    if (!r.ok) return null;
    const body = await r.json(), opt = { entitlement: env('REVENUECAT_ENTITLEMENT') || 'pro', sandbox: sandboxAllowed(env) };
    return readSubscriber(body, opt) || (listsNothing(body, opt) ? { none: true, eventMs: Number(body.request_date_ms) || Date.now() } : null);
  } catch (e) { return null; }
}

// until when this event says the account has paid access
function paidUntil(ev) {
  if (ev.type === 'BILLING_ISSUE') return iso(Math.max(Number(ev.expiration_at_ms) || 0, Number(ev.grace_period_expiration_at_ms) || 0));   // the store is still retrying the card
  if (ev.type === 'TEMPORARY_ENTITLEMENT_GRANT') return iso(ev.expiration_at_ms || (Number(ev.event_timestamp_ms) || Date.now()) + DAY);     // RevenueCat grants at most 24 hours
  return iso(ev.expiration_at_ms);
}

// returns { status, body } for the HTTP reply; RevenueCat retries anything but 200
export async function handleWebhook({ env, fetch, authorization, payload }) {
  const secret = env('REVENUECAT_WEBHOOK_AUTH');
  if (!secret) return { status: 503, body: { error: 'REVENUECAT_WEBHOOK_AUTH is not set' } };
  const sent = String(authorization || '');
  if (!(await sameSecret(sent, secret)) && !(await sameSecret(sent, 'Bearer ' + secret))) return { status: 401, body: { error: 'Unauthorized' } };
  const ev = payload && payload.event;
  if (!ev || !ev.type) return { status: 200, body: { ignored: 'no event' } };
  // RevenueCat's "Send test event" is how the owner checks the webhook before real purchases, so its
  // green 200 has to mean more than "the password matches": the function asks the database the same
  // way a purchase would, for an account that cannot exist, which changes nothing.
  if (ev.type === 'TEST') {
    const db = database({ env, fetch });
    if (!db.ready) return { status: 500, body: { error: NO_DATABASE_KEY } };
    try { await db.apply(NOBODY, 'TEST', null, null, null); }
    catch (e) { return { status: 500, body: { error: 'The password is right, but the database did not answer as it should: ' + String(e.message || e) + '. Run supabase/schema.sql again, then send the test event again.' } }; }
    return { status: 200, body: { ignored: 'TEST', database: 'reached' } };
  }
  if (![...PAID_UNTIL, ...NO_ENTITLEMENT_LIST].includes(ev.type)) return { status: 200, body: { ignored: ev.type } };
  if (String(ev.environment || '').toUpperCase() === 'SANDBOX' && !sandboxAllowed(env)) return { status: 200, body: { ignored: 'sandbox (test purchase)' } };
  if (!NO_ENTITLEMENT_LIST.includes(ev.type)) {
    const ent = env('REVENUECAT_ENTITLEMENT') || 'pro';
    const named = Array.isArray(ev.entitlement_ids) ? ev.entitlement_ids : ev.entitlement_id ? [ev.entitlement_id] : [];
    if (!named.includes(ent)) return { status: 200, body: { ignored: 'other entitlement' } };
  }
  const db = database({ env, fetch });
  if (!db.ready) return { status: 500, body: { error: NO_DATABASE_KEY } };

  const eventMs = Number(ev.event_timestamp_ms) || null, store = ev.store || null;
  const results = [];
  // the account as RevenueCat sees it right now when it can be asked, otherwise what the event says
  const apply = async (user, type, until) => {
    const truth = await storeTruth({ env, fetch }, user);
    // a renewal the store has not reported yet: nothing is written, unless this very notice says it is over
    const over = type === 'EXPIRATION' || type === 'REFUND';
    if (truth && truth.until && !truth.pending) results.push(await db.apply(user, 'SYNC', truth.until, truth.eventMs, truth.store));
    else if (truth && truth.pending && !over) results.push({ applied: false, reason: 'the renewal is pending' });
    // a transfer notice names no purchase: when RevenueCat lists none for the receiving account, there is nothing to give it
    else if (truth && truth.none && type === 'TRANSFER') results.push({ applied: false, reason: 'RevenueCat lists no subscription for the receiving account' });
    else if (until || type !== 'TRANSFER') results.push(await db.apply(user, type, until, eventMs, store));
    else results.push({ applied: false, reason: 'the transferred subscription has no known end date' });
  };
  try {
    if (ev.type === 'TRANSFER') {
      // "Restore purchases" on another account moves the subscription there. The event carries no
      // end date: the account that loses the subscription hands over the date it had. That date is
      // used for the receiver only when RevenueCat cannot be asked (see apply above).
      let handed = 0;
      for (const user of uuids(ev.transferred_from)) {
        // RevenueCat still lists a paid subscription for it (what was moved was something else, a test
        // purchase for one): it keeps its plan and hands nothing over
        const truth = await storeTruth({ env, fetch }, user);
        if (truth && truth.until && (truth.pending || Date.parse(truth.until) > Date.now())) {
          if (truth.pending) results.push({ applied: false, reason: 'the renewal is pending' });
          else results.push(await db.apply(user, 'SYNC', truth.until, truth.eventMs, truth.store));
          continue;
        }
        const r = await db.apply(user, 'TRANSFER', null, eventMs, store);
        results.push(r);
        handed = Math.max(handed, Date.parse(r.released_until || '') || 0);
      }
      for (const user of uuids(ev.transferred_to)) await apply(user, 'TRANSFER', handed > Date.now() ? iso(handed) : null);
    } else {
      // refunded, or taken back by the store or the developer: access ends now, whatever was paid for
      const takenBack = (ev.type === 'CANCELLATION' && ev.cancel_reason === 'CUSTOMER_SUPPORT')
        || (ev.type === 'EXPIRATION' && ['CUSTOMER_SUPPORT', 'DEVELOPER_INITIATED'].includes(ev.expiration_reason));
      const type = takenBack ? 'REFUND' : ev.type;
      for (const user of uuids([ev.app_user_id, ev.original_app_user_id, ...(ev.aliases || [])])) await apply(user, type, paidUntil(ev));
    }
  } catch (e) {
    return { status: 500, body: { error: String(e.message || e) } };   // RevenueCat will retry
  }
  const body = { type: ev.type, updated: results.filter(r => r && r.applied).length };
  const notes = [...new Set(results.filter(r => r && !r.applied && r.reason).map(r => r.reason))];
  if (!results.length) notes.push('no Junctura account in the event');
  if (notes.length) body.notes = notes;
  return { status: 200, body };
}

// The app's "check my subscription now". authorization is the signed-in user's own token; the
// account is read from it (never from the request body). Returns the account's plan fields.
export async function syncPlan({ env, fetch, authorization }) {
  const url = env('SUPABASE_URL');
  const token = String(authorization || '').replace(/^Bearer\s+/i, '').trim();
  const db = database({ env, fetch });
  if (!db.ready) return { status: 500, body: { error: NO_DATABASE_KEY } };
  if (!token) return { status: 401, body: { error: 'Not signed in' } };
  let user = '';
  try {
    const who = await fetch(`${url}/auth/v1/user`, { headers: { apikey: projectKey(env, 'publishable') || projectKey(env, 'secret'), Authorization: 'Bearer ' + token } });
    if (who.ok) user = String((await who.json()).id || '').toLowerCase();
  } catch (e) { /* treated as not signed in */ }
  if (!UUID.test(user)) return { status: 401, body: { error: 'Not signed in' } };
  try {
    const truth = await storeTruth({ env, fetch }, user);
    // while a renewal is pending nothing is written: the plan is returned as it is
    if (truth && truth.until && !truth.pending) {
      try {
        const r = await db.apply(user, 'SYNC', truth.until, truth.eventMs, truth.store);
        if (r && r.plan) return { status: 200, body: pick(r) };
      } catch (e) { /* the database has no apply_store_event yet: answer with the plan as it is */ }
    }
    let row = await db.profile(user);
    if (!row) return { status: 404, body: { error: 'No profile for this account' } };
    // RevenueCat lists nothing for an account that is Pro through the store: the subscription was moved
    // to another account ("Restore purchases" there) and the notice about it never arrived. The paid
    // plan ends here. Any other account is left exactly as it is; Pro given by hand is never touched.
    if (truth && truth.none && row.plan === 'pro' && row.pro_source === 'store') {
      try {
        const r = await db.apply(user, 'SYNC', null, truth.eventMs, null);
        if (r && r.plan) row = r;
      } catch (e) { /* the database has no apply_store_event yet: answer with the plan as it is */ }
    }
    return { status: 200, body: pick(row) };
  } catch (e) {
    return { status: 500, body: { error: String(e.message || e) } };
  }
}
