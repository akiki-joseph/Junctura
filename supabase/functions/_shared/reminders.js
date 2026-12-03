// Automatic WhatsApp reminders: the sending loop, kept free of Deno APIs so tests run it in Node.
// Each run: ask the database what is due (due_reminders), claim each reminder in reminder_log so two
// runs never send the same one, send it through the WhatsApp Cloud API as the approved template,
// then record "sent" or "failed". Network trouble releases the claim, so the next run tries again.

// Same rules as the app's waNum(): local numbers get the country code.
export function waNumber(phone, cc) {
  let d = String(phone || '').replace(/[^\d+]/g, '');
  cc = String(cc || '').replace(/\D/g, '');
  if (d.startsWith('+')) return d.slice(1);
  if (d.startsWith('00')) return d.slice(2);
  if (d.startsWith('0')) return cc + d.slice(1);
  if (cc && d.length <= 8) return cc + d;
  return d;
}

const nextDay = d => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
const longDate = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

// "today", "tomorrow, Thursday 10 December" or "on Thursday 10 December"
export function dayText(date, todayLocal) {
  if (date === todayLocal) return 'today';
  if (date === nextDay(todayLocal)) return 'tomorrow, ' + longDate(date);
  return 'on ' + longDate(date);
}

export function timeText(time, clock) {
  const [h, m] = String(time).split(':').map(Number);
  if (String(clock) === '24') return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  return (h % 12 || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' AM' : ' PM');
}

// Template body (registered in WhatsApp Manager as utility template "session_reminder"):
// Hello {{1}}, this is a reminder of your physiotherapy session {{2}} at {{3}} with {{4}}. To change it, please contact {{5}}. Thank you.
export function templateParams(r) {
  const contact = r.therapist_phone ? `${r.therapist} on ${r.therapist_phone}` : r.therapist;
  return [r.client_name || 'there', dayText(r.appt_date, r.today_local), timeText(r.appt_time, r.clock) + (r.place ? ' at ' + r.place : ''), r.therapist, contact]
    .map(t => String(t).replace(/\s+/g, ' ').trim().slice(0, 200));   // WhatsApp refuses new lines and long runs of spaces
}

export function whatsappMessage(r, { template = 'session_reminder', lang = 'en' } = {}) {
  return {
    messaging_product: 'whatsapp',
    to: waNumber(r.phone, r.cc),
    type: 'template',
    template: {
      name: template,
      language: { code: lang },
      components: [{ type: 'body', parameters: templateParams(r).map(text => ({ type: 'text', text })) }],
    },
  };
}

// What the therapist sees in the app when WhatsApp refuses a reminder
function humanError(status, body) {
  const e = (body && body.error) || {};
  const code = Number(e.code);
  if (code === 131026 || code === 131030) return 'This number is not on WhatsApp';
  if (code === 132001 || code === 132000) return 'The reminder template is not approved yet';
  if (code === 131047) return 'WhatsApp needs the client to have messaged first';
  return String((e.error_data && e.error_data.details) || e.message || 'WhatsApp refused it (' + status + ')').slice(0, 160);
}

export async function sendDue({ env, fetch, now = new Date(), limit = 200 }) {
  const url = env('SUPABASE_URL'), key = env('SUPABASE_SERVICE_ROLE_KEY');
  const token = env('WHATSAPP_TOKEN'), phoneId = env('WHATSAPP_PHONE_NUMBER_ID');
  if (!url || !key) return { error: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing' };
  if (!token || !phoneId) return { error: 'WhatsApp is not set up yet (WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID)' };
  const db = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
  const opts = { template: env('WHATSAPP_TEMPLATE') || 'session_reminder', lang: env('WHATSAPP_LANG') || 'en' };
  const graph = `https://graph.facebook.com/${env('WHATSAPP_API_VERSION') || 'v23.0'}/${phoneId}/messages`;

  const due = await fetch(`${url}/rest/v1/rpc/due_reminders`, { method: 'POST', headers: db, body: JSON.stringify({ p_now: now.toISOString(), p_limit: limit }) });
  if (!due.ok) return { error: 'due_reminders failed: ' + due.status + ' ' + (await due.text()).slice(0, 200) };
  const rows = await due.json();
  const out = { due: rows.length, sent: 0, failed: 0, retry: 0, skipped: 0 };
  const where = r => `user_id=eq.${r.user_id}&appt_id=eq.${encodeURIComponent(r.appt_id)}&appt_key=eq.${encodeURIComponent(r.appt_key)}`;
  const log = (r, body) => fetch(`${url}/rest/v1/reminder_log?${where(r)}`, { method: 'PATCH', headers: db, body: JSON.stringify(body) });

  for (const r of rows) {
    // claim it: only one run gets the row
    const claim = await fetch(`${url}/rest/v1/reminder_log`, {
      method: 'POST', headers: { ...db, Prefer: 'resolution=ignore-duplicates,return=representation' },
      body: JSON.stringify({ user_id: r.user_id, appt_id: r.appt_id, appt_key: r.appt_key, status: 'sending' }),
    });
    const claimed = claim.ok ? await claim.json() : [];
    if (!claimed.length) { out.skipped++; continue; }
    let res, body = null;
    try {
      res = await fetch(graph, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(whatsappMessage(r, opts)) });
      body = await res.json().catch(() => null);
    } catch (e) { res = null; }
    if (res && res.ok) {
      await log(r, { status: 'sent', message_id: body && body.messages && body.messages[0] && body.messages[0].id || null, sent_at: now.toISOString(), error: null });
      out.sent++;
    } else if (res && res.status >= 400 && res.status < 500 && res.status !== 429) {
      await log(r, { status: 'failed', error: humanError(res.status, body), sent_at: now.toISOString() });
      out.failed++;
    } else {
      // WhatsApp busy or unreachable: let go of the claim, the next run tries again
      await fetch(`${url}/rest/v1/reminder_log?${where(r)}&status=eq.sending`, { method: 'DELETE', headers: db });
      out.retry++;
    }
  }
  return out;
}
