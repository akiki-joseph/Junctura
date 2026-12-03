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

test('store webhook: purchases make the account Pro, expiry ends it, strangers are turned away', async () => {
  const { handleWebhook } = await load('revenuecat.js');
  const U = '11111111-2222-3333-4444-555555555555', V = '66666666-7777-8888-9999-000000000000';
  const profiles = { [U]: { plan: 'trial' }, [V]: { plan: 'free' } };
  const env = k => ({ REVENUECAT_WEBHOOK_AUTH: 'hook-secret', SUPABASE_URL: 'https://db', SUPABASE_SERVICE_ROLE_KEY: 'svc' })[k] || '';
  const fetch = async (u, o) => {
    assert.equal(o.method, 'PATCH'); assert.equal(o.headers.apikey, 'svc');
    const ids = decodeURIComponent(new URL(u).searchParams.get('id')).replace(/^in\.\(|\)$/g, '').split(',');
    for (const id of ids) Object.assign(profiles[id], JSON.parse(o.body));
    return { ok: true, status: 204 };
  };
  const send = (ev, authorization = 'hook-secret') => handleWebhook({ env, fetch, authorization, payload: { api_version: '1.0', event: ev } });
  const exp = Date.parse('2027-01-03T10:00:00Z');

  assert.equal((await send({ type: 'INITIAL_PURCHASE', app_user_id: U, entitlement_ids: ['pro'] }, 'wrong')).status, 401);
  assert.equal(profiles[U].plan, 'trial');

  let r = await send({ type: 'INITIAL_PURCHASE', app_user_id: U, original_app_user_id: '$RCAnonymousID:abc', entitlement_ids: ['pro'], expiration_at_ms: exp });
  assert.deepEqual(r, { status: 200, body: { type: 'INITIAL_PURCHASE', updated: 1 } });
  assert.deepEqual(profiles[U], { plan: 'pro', pro_until: '2027-01-03T10:00:00.000Z' });

  await send({ type: 'CANCELLATION', app_user_id: U, entitlement_ids: ['pro'], expiration_at_ms: exp });
  assert.equal(profiles[U].plan, 'pro', 'cancelled: still Pro until the paid month ends');
  await send({ type: 'EXPIRATION', app_user_id: U, entitlement_ids: ['pro'], expiration_at_ms: exp });
  assert.equal(profiles[U].plan, 'free');

  await send({ type: 'TRANSFER', transferred_from: [U], transferred_to: [V], expiration_at_ms: exp });
  assert.equal(profiles[U].plan, 'free'); assert.equal(profiles[V].plan, 'pro');

  assert.equal((await send({ type: 'RENEWAL', app_user_id: U, entitlement_ids: ['other'] })).body.ignored, 'other entitlement');
  assert.equal((await send({ type: 'TEST', app_user_id: U })).status, 200);
  assert.equal((await handleWebhook({ env: () => '', fetch, authorization: 'x', payload: {} })).status, 503, 'refuses until the secret is set');
});
