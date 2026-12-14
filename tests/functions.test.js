// The server functions' logic (supabase/functions/_shared), run in Node against fakes of the
// database's REST API and of the WhatsApp Cloud API.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const load = f => import(pathToFileURL(path.join(__dirname, '..', 'supabase', 'functions', '_shared', f)).href);

const ROW = { user_id: 'u1', appt_id: 'a1', appt_key: '2026-12-10 10:00', phone: '71 222 333', cc: '961', client_name: 'Maya', therapist: 'Karim Haddad',
  therapist_phone: '70 123 456', appt_date: '2026-12-10', appt_time: '10:00', place: 'Hamra Physio Center', tz: 'Asia/Beirut', clock: '12', today_local: '2026-12-09' };

// a tiny stand-in for PostgREST (due_reminders + reminder_log) and for graph.facebook.com
function fakeWorld(rows, whatsapp) {
  const logTable = [], sentTo = [];
  const env = k => ({ SUPABASE_URL: 'https://db', SUPABASE_SERVICE_ROLE_KEY: 'svc', WHATSAPP_TOKEN: 'tok', WHATSAPP_PHONE_NUMBER_ID: '123' })[k] || '';
  const reply = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
  const match = (u, r) => { const q = new URL(u).searchParams; return ['user_id', 'appt_id', 'appt_key'].every(k => q.get(k) === 'eq.' + r[k]) && (!q.get('status') || q.get('status') === 'eq.' + r.status); };
  const fetch = async (u, o) => {
    if (u.startsWith('https://graph.facebook.com/')) { const b = JSON.parse(o.body); sentTo.push(b); return whatsapp(b); }
    assert.equal(o.headers.apikey, 'svc');
    if (u.endsWith('/rpc/due_reminders')) return reply(200, rows.filter(r => !logTable.some(l => l.user_id === r.user_id && l.appt_id === r.appt_id && l.appt_key === r.appt_key)));
    if (u.endsWith('/rest/v1/reminder_log') && o.method === 'POST') {
      const b = JSON.parse(o.body);
      if (logTable.some(l => l.user_id === b.user_id && l.appt_id === b.appt_id && l.appt_key === b.appt_key)) return reply(201, []);
      logTable.push(b); return reply(201, [b]);
    }
    if (u.includes('/rest/v1/reminder_log?') && o.method === 'PATCH') { for (const l of logTable) if (match(u, l)) Object.assign(l, JSON.parse(o.body)); return reply(204, null); }
    if (u.includes('/rest/v1/reminder_log?') && o.method === 'DELETE') { for (let i = logTable.length - 1; i >= 0; i--) if (match(u, logTable[i])) logTable.splice(i, 1); return reply(204, null); }
    throw new Error('unexpected request ' + o.method + ' ' + u);
  };
  return { env, fetch, logTable, sentTo, reply };
}

test('reminder message: WhatsApp template with the client, day, time, place and how to reach the therapist', async () => {
  const { whatsappMessage, waNumber, dayText, timeText } = await load('reminders.js');
  const m = whatsappMessage(ROW);
  assert.equal(m.to, '96171222333');
  assert.equal(m.template.name, 'session_reminder');
  assert.deepEqual(m.template.components[0].parameters.map(p => p.text),
    ['Maya', 'tomorrow, Thursday 10 December', '10:00 AM at Hamra Physio Center', 'Karim Haddad', 'Karim Haddad on 70 123 456']);
  assert.equal(waNumber('+961 3 444 555', '961'), '9613444555');
  assert.equal(waNumber('03 444 555', '961'), '9613444555');
  assert.equal(dayText('2026-12-09', '2026-12-09'), 'today');
  assert.equal(dayText('2026-12-12', '2026-12-09'), 'on Saturday 12 December');
  assert.equal(timeText('14:05', '12'), '2:05 PM');
  assert.equal(timeText('09:30', '24'), '09:30');
});

test('sending: sent, refused and retried reminders are each recorded the right way', async () => {
  const { sendDue } = await load('reminders.js');
  const rows = [ROW, { ...ROW, appt_id: 'a2', phone: '71 000 000' }, { ...ROW, appt_id: 'a3', phone: '71 999 999' }];
  const w = fakeWorld(rows, b => {
    if (b.to === '96171000000') return w.reply(400, { error: { code: 131026, message: 'Message undeliverable' } });
    if (b.to === '96171999999') return w.reply(503, { error: { message: 'Service unavailable' } });
    return w.reply(200, { messages: [{ id: 'wamid.1' }] });
  });
  const now = new Date('2026-12-09T18:01:00Z');
  let r = await sendDue({ env: w.env, fetch: w.fetch, now });
  assert.deepEqual(r, { due: 3, sent: 1, failed: 1, retry: 1, skipped: 0 });
  assert.deepEqual(w.logTable.map(l => [l.appt_id, l.status, l.message_id || l.error]), [['a1', 'sent', 'wamid.1'], ['a2', 'failed', 'This number is not on WhatsApp']]);
  // next run: only the one WhatsApp could not take is tried again
  w.sentTo.length = 0;
  r = await sendDue({ env: w.env, fetch: w.fetch, now });
  assert.equal(r.due, 1);
  assert.deepEqual(w.sentTo.map(b => b.to), ['96171999999']);
});

test('two runs at once send each reminder only once', async () => {
  const { sendDue } = await load('reminders.js');
  const w = fakeWorld([ROW], b => w.reply(200, { messages: [{ id: 'wamid.x' }] }));
  const [a, b] = await Promise.all([sendDue({ env: w.env, fetch: w.fetch }), sendDue({ env: w.env, fetch: w.fetch })]);
  assert.equal(a.sent + b.sent, 1);
  assert.equal(a.skipped + b.skipped, 1);
  assert.equal(w.sentTo.length, 1);
});

test('nothing is claimed while WhatsApp is not set up', async () => {
  const { sendDue } = await load('reminders.js');
  const w = fakeWorld([ROW], () => { throw new Error('should not send'); });
  const r = await sendDue({ env: k => (k.startsWith('WHATSAPP') ? '' : w.env(k)), fetch: w.fetch });
  assert.match(r.error, /not set up/);
  assert.equal(w.logTable.length, 0);
});

// ---- plans: the store webhook and the app's "check my subscription" -------------------------------
// A stand-in for the database (profiles + apply_store_event, with the same rules as supabase/schema.sql,
// which tests/db/plans.sql checks on a real Postgres), for Supabase sign-in and for RevenueCat's API.
const U = '11111111-2222-3333-4444-555555555555', V = '66666666-7777-8888-9999-000000000000', GIFT = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const DAY = 864e5, iso = ms => new Date(ms).toISOString();
function fakeStore({ secrets = {}, subscribers = {}, revenuecatDown = false, tokens = {} } = {}) {
  const profiles = {
    [U]: { plan: 'trial', trial_ends: iso(Date.now() + 10 * DAY), pro_until: null, pro_source: null, store: null, plan_event_ms: null },
    [V]: { plan: 'free', trial_ends: iso(Date.now() - 40 * DAY), pro_until: null, pro_source: null, store: null, plan_event_ms: null },
    [GIFT]: { plan: 'pro', trial_ends: iso(Date.now() - 40 * DAY), pro_until: null, pro_source: 'manual', store: null, plan_event_ms: null },
  };
  const calls = [], asked = [];
  const env = k => ({ REVENUECAT_WEBHOOK_AUTH: 'hook-secret', SUPABASE_URL: 'https://db', SUPABASE_SERVICE_ROLE_KEY: 'svc', SUPABASE_ANON_KEY: 'anon', ...secrets })[k] || '';
  const reply = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
  const stores = { PLAY_STORE: 'play', APP_STORE: 'app_store', MAC_APP_STORE: 'app_store' };
  const applyStoreEvent = ({ p_user, p_type, p_until, p_event_ms, p_store }) => {
    const p = profiles[p_user], now = Date.now(), t = d => (d ? Date.parse(d) : null);
    if (!p) return { applied: false, reason: 'no such account' };
    const paid = p.plan === 'pro' && p.pro_source === 'store';
    let until = t(p_until), end = false, applied = false, reason = null, released = null;
    if (p.plan === 'pro' && p.pro_source === 'manual' && (!p.pro_until || t(p.pro_until) > now)) reason = 'Pro given by hand';
    else if (p_event_ms != null && p.plan_event_ms != null && p_event_ms < p.plan_event_ms) reason = 'older than the newest event';
    else if (['INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION', 'NON_RENEWING_PURCHASE', 'SUBSCRIPTION_EXTENDED', 'REFUND_REVERSED',
      'TEMPORARY_ENTITLEMENT_GRANT', 'CANCELLATION', 'BILLING_ISSUE', 'TRANSFER', 'SYNC'].includes(p_type)) {
      if (['CANCELLATION', 'BILLING_ISSUE', 'TEMPORARY_ENTITLEMENT_GRANT'].includes(p_type) && paid && t(p.pro_until) > (until ?? now)) until = t(p.pro_until);
      if (until == null && ['SYNC', 'TRANSFER'].includes(p_type)) end = true;
      else if (until == null) reason = 'the event has no end date';
      else if (until <= now) end = true;
      else { Object.assign(p, { plan: 'pro', pro_until: iso(until), pro_source: 'store', store: p_store == null ? p.store : stores[String(p_store).toUpperCase()] || null, plan_event_ms: p_event_ms ?? p.plan_event_ms }); applied = true; }
    } else if (p_type === 'REFUND') { end = true; until = now; }
    else if (p_type === 'EXPIRATION') {
      if (paid && until != null && t(p.pro_until) > now && t(p.pro_until) > until + 36e5) reason = 'a later purchase covers the account';
      else end = true;
    } else reason = 'not a plan event';
    if (end && paid) {
      released = p.pro_until;
      Object.assign(p, { plan: t(p.trial_ends) > now ? 'trial' : 'free', pro_until: iso(Math.min(until ?? now, now, t(p.pro_until))), pro_source: null, plan_event_ms: p_event_ms ?? p.plan_event_ms });
      applied = true;
    } else if (end) { p.plan_event_ms = p_event_ms ?? p.plan_event_ms; reason = 'no store subscription to end'; }
    return { applied, reason, released_until: released, plan: p.plan, trial_ends: p.trial_ends, pro_until: p.pro_until, pro_source: p.pro_source, store: p.store };
  };
  const fetch = async (u, o = {}) => {
    if (u.startsWith('https://api.revenuecat.com/v1/subscribers/')) {
      assert.equal(o.headers.Authorization, 'Bearer ' + secrets.REVENUECAT_API_KEY, 'RevenueCat is asked with the secret key');
      const id = decodeURIComponent(u.split('/').pop()); asked.push(id);
      if (revenuecatDown) return reply(503, {});
      return reply(200, { request_date: iso(Date.now()), request_date_ms: Date.now(), subscriber: subscribers[id] || { entitlements: {}, subscriptions: {}, original_app_user_id: id } });
    }
    if (u === 'https://db/auth/v1/user') {
      assert.equal(o.headers.apikey, 'anon');
      const id = tokens[o.headers.Authorization.replace('Bearer ', '')];
      return id ? reply(200, { id, email: 'someone@example.com' }) : reply(401, { msg: 'invalid JWT' });
    }
    assert.equal(o.headers.apikey, 'svc', 'the database is written with the server key only');
    if (u === 'https://db/rest/v1/rpc/apply_store_event') { const a = JSON.parse(o.body); calls.push(a); return reply(200, applyStoreEvent(a)); }
    if (u.startsWith('https://db/rest/v1/profiles?')) { const id = new URL(u).searchParams.get('id').replace('eq.', ''); return reply(200, profiles[id] ? [profiles[id]] : []); }
    throw new Error('unexpected request ' + (o.method || 'GET') + ' ' + u);
  };
  return { env, fetch, profiles, calls, asked };
}
// the fields RevenueCat sends with a subscription event (Google Play, monthly base plan)
const rcEvent = (type, more = {}) => ({
  type, id: 'EVT-' + type + '-' + (more.event_timestamp_ms || 0), app_id: 'app1a2b3c4d5e', event_timestamp_ms: Date.now(),
  app_user_id: U, original_app_user_id: '$RCAnonymousID:8069238d6049ce87cc529853916d624c', aliases: ['$RCAnonymousID:8069238d6049ce87cc529853916d624c', U],
  product_id: 'junctura_pro:monthly', period_type: 'NORMAL', purchased_at_ms: Date.now() - 1000, expiration_at_ms: Date.now() + 30 * DAY,
  environment: 'PRODUCTION', entitlement_id: null, entitlement_ids: ['pro'], presented_offering_id: 'default', transaction_id: 'GPA.3300-0000-0000-00000',
  original_transaction_id: 'GPA.3300-0000-0000-00000', is_family_share: false, country_code: 'LB', currency: 'USD', price: 14.99, price_in_purchased_currency: 14.99,
  store: 'PLAY_STORE', takehome_percentage: 0.85, tax_percentage: 0, commission_percentage: 0.15, offer_code: null, subscriber_attributes: {}, ...more,
});

test('store webhook: only RevenueCat gets in, and a purchase makes the account Pro until the paid date', async () => {
  const { handleWebhook } = await load('revenuecat.js');
  const w = fakeStore();
  const send = (ev, authorization = 'hook-secret') => handleWebhook({ env: w.env, fetch: w.fetch, authorization, payload: { api_version: '1.0', event: ev } });
  const until = Date.now() + 30 * DAY;

  assert.equal((await send(rcEvent('INITIAL_PURCHASE'), 'wrong')).status, 401);
  assert.equal((await send(rcEvent('INITIAL_PURCHASE'), '')).status, 401);
  assert.equal(w.profiles[U].plan, 'trial');
  assert.equal((await handleWebhook({ env: () => '', fetch: w.fetch, authorization: 'x', payload: {} })).status, 503, 'refuses until the secret is set');

  const r = await send(rcEvent('INITIAL_PURCHASE', { expiration_at_ms: until, event_timestamp_ms: 1000 }), 'Bearer hook-secret');
  assert.deepEqual(r, { status: 200, body: { type: 'INITIAL_PURCHASE', updated: 1 } });
  assert.deepEqual(w.calls, [{ p_user: U, p_type: 'INITIAL_PURCHASE', p_until: iso(until), p_event_ms: 1000, p_store: 'PLAY_STORE' }]);
  assert.deepEqual([w.profiles[U].plan, w.profiles[U].pro_until, w.profiles[U].pro_source, w.profiles[U].store], ['pro', iso(until), 'store', 'play']);

  // events that are not about this app's Pro change nothing and are not retried
  for (const ev of [rcEvent('RENEWAL', { entitlement_ids: ['other'] }), rcEvent('RENEWAL', { entitlement_ids: null }), rcEvent('TEST'), rcEvent('SUBSCRIPTION_PAUSED'),
    rcEvent('RENEWAL', { environment: 'SANDBOX', expiration_at_ms: until + 365 * DAY })]) {
    const x = await send(ev);
    assert.equal(x.status, 200); assert.ok(x.body.ignored, ev.type + ' ignored');
  }
  assert.equal(w.calls.length, 1);
  // an event for someone who is not a Junctura account says so instead of reporting success
  const stranger = await send(rcEvent('RENEWAL', { app_user_id: '$RCAnonymousID:1', original_app_user_id: '$RCAnonymousID:1', aliases: ['$RCAnonymousID:1'] }));
  assert.deepEqual(stranger.body, { type: 'RENEWAL', updated: 0, notes: ['no Junctura account in the event'] });
  const gone = await send(rcEvent('RENEWAL', { app_user_id: '99999999-9999-4999-8999-999999999999', aliases: [] }));
  assert.deepEqual(gone.body, { type: 'RENEWAL', updated: 0, notes: ['no such account'] });
  // the database is down: RevenueCat is told to try again
  const down = await handleWebhook({ env: w.env, fetch: async () => ({ ok: false, status: 503, json: async () => ({}) }), authorization: 'hook-secret', payload: { event: rcEvent('RENEWAL') } });
  assert.equal(down.status, 500);
});

test('store webhook: test purchases count only when REVENUECAT_SANDBOX is allow', async () => {
  const { handleWebhook } = await load('revenuecat.js');
  const w = fakeStore({ secrets: { REVENUECAT_SANDBOX: 'allow' } });
  const r = await handleWebhook({ env: w.env, fetch: w.fetch, authorization: 'hook-secret', payload: { event: rcEvent('INITIAL_PURCHASE', { environment: 'SANDBOX' }) } });
  assert.equal(r.body.updated, 1);
  assert.equal(w.profiles[U].plan, 'pro');
});

test('store webhook: late, repeated and incomplete events never set the wrong plan', async () => {
  const { handleWebhook } = await load('revenuecat.js');
  const w = fakeStore();
  const send = ev => handleWebhook({ env: w.env, fetch: w.fetch, authorization: 'hook-secret', payload: { api_version: '1.0', event: ev } });
  const t0 = Date.now(), paid = t0 + 30 * DAY;

  // the user resubscribed; the expiry notice of the old period arrives afterwards (RevenueCat retried it)
  await send(rcEvent('RENEWAL', { expiration_at_ms: paid, event_timestamp_ms: t0 }));
  let r = await send(rcEvent('EXPIRATION', { expiration_at_ms: t0 - DAY, event_timestamp_ms: t0 - 60000, expiration_reason: 'UNSUBSCRIBE' }));
  assert.deepEqual(r.body, { type: 'EXPIRATION', updated: 0, notes: ['older than the newest event'] });
  assert.equal(w.profiles[U].plan, 'pro');
  // ...or is sent late by the store with a newer time: the paid period still covers the account
  r = await send(rcEvent('EXPIRATION', { expiration_at_ms: t0 - 600000, event_timestamp_ms: t0 + 1000, expiration_reason: 'UNSUBSCRIBE' }));
  assert.equal(r.body.updated, 0);
  assert.equal(w.profiles[U].plan, 'pro');

  // cancelled: Pro until the paid date. Payment failed: Pro through the grace period, and the
  // cancellation the store sends with it does not cut that short.
  await send(rcEvent('CANCELLATION', { expiration_at_ms: paid, event_timestamp_ms: t0 + 2000, cancel_reason: 'UNSUBSCRIBE' }));
  assert.deepEqual([w.profiles[U].plan, w.profiles[U].pro_until], ['pro', iso(paid)]);
  await send(rcEvent('BILLING_ISSUE', { expiration_at_ms: paid, grace_period_expiration_at_ms: paid + 7 * DAY, event_timestamp_ms: t0 + 3000 }));
  assert.equal(w.profiles[U].pro_until, iso(paid + 7 * DAY));
  await send(rcEvent('CANCELLATION', { expiration_at_ms: paid, event_timestamp_ms: t0 + 4000, cancel_reason: 'BILLING_ERROR' }));
  assert.equal(w.profiles[U].pro_until, iso(paid + 7 * DAY));

  // a short stand-in grant during a store outage has no end date in the event: 24 hours, never endless
  await send({ type: 'TEMPORARY_ENTITLEMENT_GRANT', id: 'EVT-T', event_timestamp_ms: t0 + 5000, app_user_id: V, store: 'APP_STORE' });
  assert.deepEqual([w.profiles[V].plan, w.profiles[V].pro_until, w.profiles[V].store], ['pro', iso(t0 + 5000 + DAY), 'app_store']);
  // no event ever leaves Pro without an end date
  await send(rcEvent('NON_RENEWING_PURCHASE', { app_user_id: V, aliases: [V], expiration_at_ms: null, event_timestamp_ms: t0 + 6000 }));
  assert.ok(w.profiles[V].pro_until, 'Pro still has an end date');

  // a refund ends access at once; the trial is still running, so the account is back on trial
  r = await send(rcEvent('CANCELLATION', { expiration_at_ms: paid, event_timestamp_ms: t0 + 7000, cancel_reason: 'CUSTOMER_SUPPORT', price: -14.99 }));
  assert.equal(w.calls.at(-1).p_type, 'REFUND');
  assert.equal(w.profiles[U].plan, 'trial');
  assert.ok(Date.parse(w.profiles[U].pro_until) <= Date.now());
  // when the trial is over, expiry means the free plan
  await send(rcEvent('EXPIRATION', { app_user_id: V, aliases: [V], expiration_at_ms: t0 + 5000 + DAY, event_timestamp_ms: t0 + 8000, store: 'APP_STORE' }));
  assert.equal(w.profiles[V].plan, 'free');
});

test('store webhook: restoring on another account moves the subscription, with its end date', async () => {
  const { handleWebhook } = await load('revenuecat.js');
  const w = fakeStore();
  const send = ev => handleWebhook({ env: w.env, fetch: w.fetch, authorization: 'hook-secret', payload: { api_version: '1.0', event: ev } });
  const paid = Date.now() + 200 * DAY;
  await send(rcEvent('INITIAL_PURCHASE', { expiration_at_ms: paid, event_timestamp_ms: 1000, product_id: 'junctura_pro:yearly' }));
  // the real TRANSFER event: two lists of ids (RevenueCat writes them in capitals too), no end date, no entitlement
  const r = await send({ type: 'TRANSFER', id: 'CD489E0E-5D52-4E03-966B-A7F17788E432', app_id: 'app1a2b3c4d5e', event_timestamp_ms: 2000, store: 'PLAY_STORE', environment: 'PRODUCTION',
    transferred_from: [U.toUpperCase()], transferred_to: [V.toUpperCase()] });
  assert.deepEqual(r.body, { type: 'TRANSFER', updated: 2 });
  assert.deepEqual([w.profiles[U].plan, w.profiles[U].pro_source], ['trial', null]);
  assert.deepEqual([w.profiles[V].plan, w.profiles[V].pro_until, w.profiles[V].pro_source], ['pro', iso(paid), 'store']);
  // a transfer from an account whose date is unknown never invents Pro, and never ends the receiver's own
  const x = await send({ type: 'TRANSFER', id: 'E2', event_timestamp_ms: 3000, transferred_from: ['$RCAnonymousID:abc'], transferred_to: [V] });
  assert.deepEqual(x.body, { type: 'TRANSFER', updated: 0, notes: ['the transferred subscription has no known end date'] });
  assert.equal(w.profiles[V].plan, 'pro');
});

test('store webhook: Pro given by hand survives purchases, expiry, refunds and transfers', async () => {
  const { handleWebhook } = await load('revenuecat.js');
  const w = fakeStore();
  const send = ev => handleWebhook({ env: w.env, fetch: w.fetch, authorization: 'hook-secret', payload: { api_version: '1.0', event: ev } });
  const mine = { app_user_id: GIFT, aliases: [GIFT] }, t0 = Date.now();
  await send(rcEvent('INITIAL_PURCHASE', { ...mine, event_timestamp_ms: t0 }));
  await send(rcEvent('EXPIRATION', { ...mine, expiration_at_ms: t0 - 1000, event_timestamp_ms: t0 + 1000 }));
  await send(rcEvent('CANCELLATION', { ...mine, cancel_reason: 'CUSTOMER_SUPPORT', event_timestamp_ms: t0 + 2000 }));
  const r = await send({ type: 'TRANSFER', id: 'E3', event_timestamp_ms: t0 + 3000, transferred_from: [GIFT], transferred_to: [V] });
  assert.deepEqual(r.body.notes, ['Pro given by hand', 'the transferred subscription has no known end date']);
  assert.deepEqual(w.profiles[GIFT], { plan: 'pro', trial_ends: w.profiles[GIFT].trial_ends, pro_until: null, pro_source: 'manual', store: null, plan_event_ms: null });
});

// RevenueCat's answer to "get customer" for a Google Play subscriber
const rcSubscriber = (more = {}, sub = {}) => ({
  entitlements: { pro: { expires_date: iso(Date.now() + 20 * DAY), grace_period_expires_date: null, product_identifier: 'junctura_pro', product_plan_identifier: 'monthly', purchase_date: iso(Date.now() - 10 * DAY), ...more } },
  subscriptions: { junctura_pro: { expires_date: iso(Date.now() + 20 * DAY), grace_period_expires_date: null, billing_issues_detected_at: null, is_sandbox: false, original_purchase_date: iso(Date.now() - 40 * DAY),
    ownership_type: 'PURCHASED', period_type: 'normal', product_plan_identifier: 'monthly', purchase_date: iso(Date.now() - 10 * DAY), refunded_at: null, store: 'play_store', unsubscribe_detected_at: null, ...sub } },
  non_subscriptions: {}, first_seen: iso(Date.now() - 40 * DAY), original_app_user_id: U,
});

test('store webhook with the RevenueCat key: every event is checked against the subscription as it is now', async () => {
  const { handleWebhook } = await load('revenuecat.js');
  const until = iso(Date.now() + 20 * DAY);
  const w = fakeStore({ secrets: { REVENUECAT_API_KEY: 'sk_test' }, subscribers: { [U]: rcSubscriber({ expires_date: until }) } });
  // one of two subscriptions expired, the other is still paid: the account stays Pro
  const r = await handleWebhook({ env: w.env, fetch: w.fetch, authorization: 'hook-secret', payload: { event: rcEvent('EXPIRATION', { expiration_at_ms: Date.now() - 1000 }) } });
  assert.deepEqual(w.asked, [U]);
  assert.equal(w.calls[0].p_type, 'SYNC');
  assert.deepEqual(r.body, { type: 'EXPIRATION', updated: 1 });
  assert.deepEqual([w.profiles[U].plan, w.profiles[U].pro_until, w.profiles[U].store], ['pro', until, 'play']);
  // RevenueCat cannot be reached: the event itself is used
  const d = fakeStore({ secrets: { REVENUECAT_API_KEY: 'sk_test' }, revenuecatDown: true });
  await handleWebhook({ env: d.env, fetch: d.fetch, authorization: 'hook-secret', payload: { event: rcEvent('RENEWAL') } });
  assert.equal(d.calls[0].p_type, 'RENEWAL');
  assert.equal(d.profiles[U].plan, 'pro');
});

test('sync-plan: the signed-in account is checked with RevenueCat and its plan returned', async () => {
  const { syncPlan, readSubscriber } = await load('revenuecat.js');
  const grace = iso(Date.now() + 23 * DAY);
  const w = fakeStore({ secrets: { REVENUECAT_API_KEY: 'sk_test' }, tokens: { 'jwt-of-U': U, 'jwt-of-V': V, 'jwt-of-gift': GIFT },
    subscribers: { [U]: rcSubscriber({ grace_period_expires_date: grace }, { store: 'app_store' }) } });
  const ask = (authorization, extra = {}) => syncPlan({ env: w.env, fetch: w.fetch, authorization, ...extra });

  assert.equal((await ask('')).status, 401);
  assert.equal((await ask('Bearer forged-token')).status, 401);
  assert.equal(w.calls.length, 0, 'nothing is written for a caller who is not signed in');

  // paid, with a card problem being retried: Pro through the grace period
  let r = await ask('Bearer jwt-of-U');
  assert.deepEqual(r, { status: 200, body: { plan: 'pro', trial_ends: w.profiles[U].trial_ends, pro_until: grace, pro_source: 'store', store: 'app_store' } });
  assert.deepEqual(w.asked, [U], 'the account comes from the token');
  // never bought anything: nothing changes, the plan is returned as it is
  r = await ask('Bearer jwt-of-V');
  assert.deepEqual(r.body, { plan: 'free', trial_ends: w.profiles[V].trial_ends, pro_until: null, pro_source: null, store: null });
  // Pro given by hand stays as it is
  r = await ask('Bearer jwt-of-gift');
  assert.deepEqual([r.body.plan, r.body.pro_until, r.body.pro_source], ['pro', null, 'manual']);

  // the subscription ended since the app last looked
  w.calls.length = 0;
  const e = fakeStore({ secrets: { REVENUECAT_API_KEY: 'sk_test' }, tokens: { t: U }, subscribers: { [U]: rcSubscriber({ expires_date: iso(Date.now() - DAY) }) } });
  Object.assign(e.profiles[U], { plan: 'pro', pro_until: iso(Date.now() + 5 * DAY), pro_source: 'store', store: 'play', trial_ends: iso(Date.now() - DAY) });
  r = await syncPlan({ env: e.env, fetch: e.fetch, authorization: 'Bearer t' });
  assert.equal(r.body.plan, 'free');

  // what RevenueCat's answer means
  assert.equal(readSubscriber({ subscriber: { entitlements: {}, subscriptions: {} } }), null, 'never bought: nothing to go by');
  assert.equal(readSubscriber({ subscriber: rcSubscriber({}, { is_sandbox: true }) }), null, 'a test purchase does not count');
  assert.ok(readSubscriber({ subscriber: rcSubscriber({}, { is_sandbox: true }) }, { sandbox: true }).until, '...unless test purchases are allowed');
  assert.equal(readSubscriber({ subscriber: rcSubscriber({ expires_date: null }) }), null, 'no end date: never stored');
  const refundedAt = iso(Date.now() - 3600e3);
  assert.equal(readSubscriber({ subscriber: rcSubscriber({}, { refunded_at: refundedAt }) }).until, refundedAt, 'refunded: access ended then');
  assert.equal(readSubscriber({ subscriber: rcSubscriber() }, { entitlement: 'gold' }), null, 'another entitlement is not Pro');
});

test('sync-plan: without the RevenueCat key, or when RevenueCat is down, the plan is returned unchanged', async () => {
  const { syncPlan } = await load('revenuecat.js');
  for (const w of [fakeStore({ tokens: { t: U } }), fakeStore({ tokens: { t: U }, secrets: { REVENUECAT_API_KEY: 'sk_test' }, revenuecatDown: true })]) {
    const r = await syncPlan({ env: w.env, fetch: w.fetch, authorization: 'Bearer t' });
    assert.deepEqual(r, { status: 200, body: { plan: 'trial', trial_ends: w.profiles[U].trial_ends, pro_until: null, pro_source: null, store: null } });
    assert.equal(w.calls.length, 0);
  }
});

test('secrets are compared whole', async () => {
  const { sameSecret } = await load('secret.js');
  assert.equal(await sameSecret('hook-secret', 'hook-secret'), true);
  for (const wrong of ['hook-secre', 'hook-secret ', 'Hook-secret', '', undefined]) assert.equal(await sameSecret(wrong, 'hook-secret'), false);
  assert.equal(await sameSecret('', ''), false, 'an empty secret never matches');
});
