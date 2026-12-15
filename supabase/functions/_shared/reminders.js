// Automatic WhatsApp reminders: the sending loop, kept free of Deno APIs so tests run it in Node.
// Each run: ask the database what is due (due_reminders), claim each reminder (claim_reminder) so two
// runs never send the same one and nobody receives too many, send it through the WhatsApp Cloud API
// as the approved template in the account's language, then record "sent" or "failed". Network
// trouble releases the claim, so the next run tries again.
import { sameSecret, projectKey, NO_DATABASE_KEY } from './secret.js';

// A client's number as WhatsApp wants it (country code first, digits only). The same rules as the
// app's waNum(): cc is the practice's calling code, nsn the longest local number in that country
// (missing = 8) and trunk the prefix local numbers are dialled with (missing = '0', '' = none).
// A number typed with an Arabic or Persian keyboard (٠١٢٣٤٥٦٧٨٩, ۰۱۲۳۴۵۶۷۸۹) is the same number: its digits
// are read as 0 to 9 first (latin_digits in supabase/schema.sql does the same for the database's own check).
const latinDigits = v => String(v ?? '').replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) & 15));
export function waNumber(phone, cc, nsn, trunk) {
  const raw = latinDigits(phone || '').replace(/[^\d+]/g, '');
  const d = (raw.startsWith('+') ? '+' : '') + raw.replace(/\D/g, '');
  cc = latinDigits(cc || '').replace(/\D/g, '');
  if (d.startsWith('+')) return ar(d.slice(1));
  if (d.startsWith('00')) return ar(d.slice(2));
  const t = trunk === undefined || trunk === null ? '0' : latinDigits(trunk);
  const n = Number(nsn) || 8, own = x => (cc === '54' ? ar(cc + x) : cc + x);
  if (t && d.startsWith(t)) return own(d.slice(t.length));
  // where the prefix is not 0 (8 in Lithuania, 80 in Belarus), a lone 0 in front is the newer local way of writing
  if (cc && t && t !== '0' && d[0] === '0' && d.length - 1 <= n) return own(d.slice(1));
  if (cc && d.length <= n) return own(d);
  return d;
}
// Argentina is the one country where WhatsApp's number is not the number people write: a mobile is 54, then 9,
// then the area code and the number, without the "15" that is dialled after the area code inside the country
// ("011 15-2345-6789" and "+54 11 2345-6789" are both 5491123456789). ar() does that to a number that starts
// with 54 and changes no other: it drops a 0 before the area code and the 15 after it (area codes have 2, 3 or
// 4 digits; Buenos Aires is 11) and puts the 9 in when it is missing. It is applied to numbers written with +
// or 00 and to those that received an Argentine account's own code, never to a number passed on as typed.
// The same function as ar() in the app (www/index.html): change both or neither.
function ar(n) {
  if (n.slice(0, 2) !== '54') return n;
  let r = n.slice(2);
  if (r[0] === '0') r = r.slice(1);
  const m = r[0] === '9' ? 1 : 0;
  if (r.length === 12 + m) {
    const k = m + (r.slice(m, m + 2) === '11' ? 2 : r.slice(m + 3, m + 5) === '15' ? 3 : 4);
    if (r.slice(k, k + 2) === '15') r = r.slice(0, k) + r.slice(k + 2);
  }
  if (r.length === 10 && r[0] !== '9') r = '9' + r;
  return '54' + r;
}

// The name a client is greeted with. The same rule as the app's firstName() (www/index.html), with
// the same two word lists, so a reminder sent by the server greets as one sent from the phone does:
// a title in front is skipped ("Dr. Ahmed Ali" is Ahmed), "Abdel Rahman" stays together, and a title
// with one name, or a name in Chinese, Japanese or Korean writing, is used whole. Change both or neither
// (tests/functions.test.js compares them).
const NAME_TITLE = /^(dr|doc|doctor|mr|mrs|ms|miss|mx|prof|sir|madam|mme|mlle|sr|sra|srta|don|doña|dona|herr|frau|sig|dott|eng|ing|maître|me|pr|rev|sheikh|shaikh|hajj|hajji|capt|col|gen|lt|sgt|د|أ|السيد|السيدة|الدكتور|الدكتورة)\.?$/i;
const NAME_JOIN = /^(abd|abdel|abdul|abdoul|abou|abu|umm|oum|عبد|أبو|ابو|أم)$/i;
const NAME_WHOLE = /[぀-ヿ㐀-鿿가-힯]/;
export function firstName(name) {
  const full = String(name ?? '').replace(/\s+/g, ' ').trim().replace(/[,;]+$/, '');
  if (!full) return '';
  const w = full.split(' ');
  let i = 0;
  while (i < w.length - 1 && NAME_TITLE.test(w[i])) i++;
  if (i && i === w.length - 1) return full;                 // "Dr. Khoury": a title and one name
  if (NAME_WHOLE.test(w[i])) return full;
  return NAME_JOIN.test(w[i]) && w[i + 1] ? w[i] + ' ' + w[i + 1] : w[i];
}

// The words around the day, and what to say when a name is missing, in each language clients can be
// written to (settings.msgLang). Dates and times themselves come from Intl.
// `code` is the template's language code in WhatsApp Manager.
const TEXT = {
  en: { code: 'en', today: 'today', tomorrow: d => 'tomorrow, ' + d, on: d => 'on ' + d, client: 'there', therapist: 'your therapist', sep: ', ' },
  fr: { code: 'fr', today: "aujourd'hui", tomorrow: d => 'demain, ' + d, on: d => 'le ' + d, client: 'à vous', therapist: 'votre thérapeute', sep: ', ' },
  es: { code: 'es', today: 'hoy', tomorrow: d => 'mañana, ' + d, on: d => 'el ' + d, client: 'estimado/a paciente', therapist: 'su terapeuta', sep: ', ' },
  de: { code: 'de', today: 'heute', tomorrow: d => 'morgen, ' + d, on: d => 'am ' + d, client: 'und guten Tag', therapist: 'Ihrer Praxis', sep: ', ' },
  pt: { code: 'pt_BR', today: 'hoje', tomorrow: d => 'amanhã, ' + d, on: d => (/^(s[áa]bado|domingo)/i.test(d) ? 'no ' : 'na ') + d, client: 'prezado(a) paciente', therapist: 'seu terapeuta', sep: ', ' },
  ar: { code: 'ar', today: 'اليوم', tomorrow: d => 'غدًا، ' + d, on: d => 'يوم ' + d, client: 'بك', therapist: 'معالجك', sep: '، ' },
};
export const LANGS = Object.keys(TEXT);
const langOf = l => (TEXT[l] ? l : 'en');

// How dates are written where the practice is: the language plus the country (fr + CA, ar + LB…).
// English is written in the order the account chose in the app (Settings, Dates: settings.dateFmt,
// 'dmy' = "Thursday 10 December", 'mdy' = "Thursday, December 10"), as the app's own messages are.
// An account that never chose gets day-first, except where month-first is the habit. The other
// languages have one order each, in the app too.
// Always the Gregorian calendar and Western digits, to match the time and the phone number.
function locale(lang, country, dateFmt) {
  const c = /^[A-Za-z]{2}$/.test(country || '') ? country.toUpperCase() : '';
  const region = lang !== 'en' ? c : dateFmt === 'mdy' ? 'US' : dateFmt === 'dmy' ? 'GB' : ['US', 'CA', 'PH'].includes(c) ? c : 'GB';
  return lang + (region ? '-' + region : '') + '-u-ca-gregory-nu-latn';
}
function format(lang, country, options, date, dateFmt) {
  try { return new Intl.DateTimeFormat(locale(lang, country, dateFmt), { ...options, timeZone: 'UTC' }).format(date); }
  catch (e) { return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(date); }
}
const nextDay = d => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };

// "today", "tomorrow, Thursday 10 December" or "on Thursday 10 December", in the client's language
export function dayText(date, todayLocal, lang = 'en', country = '', dateFmt = '') {
  const T = TEXT[langOf(lang)];
  if (date === todayLocal) return T.today;
  const long = format(langOf(lang), country, { weekday: 'long', day: 'numeric', month: 'long' }, new Date(date + 'T12:00:00Z'), dateFmt);
  return date === nextDay(todayLocal) ? T.tomorrow(long) : T.on(long);
}

// "10:00 AM" or "10:00", following the therapist's clock setting
export function timeText(time, clock, lang = 'en', country = '') {
  const [h, m] = String(time).split(':').map(Number);
  if (!(h >= 0 && h < 24 && m >= 0 && m < 60)) return String(time);
  if (String(clock) === '24') return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  // English always as "2:05 PM" (British formatting would write "pm")
  return format(langOf(lang), langOf(lang) === 'en' ? 'US' : country, { hour: 'numeric', minute: '2-digit', hour12: true }, new Date(Date.UTC(2000, 0, 1, h, m)));
}

// Names and places are typed by the account, and the message goes out from Junctura's own WhatsApp
// number: keep them short, and drop anything that looks like a link.
const LINK = /:\/\/|www\.|\.[a-z]{2,}\/|\b[\w-]+\.(com|net|org|info|biz|io|co|me|ly|app|xyz|link|site|online|top|shop|club|live|ru|cn|tk|gl|gg|to|cc)\b/i;
const short = (v, max = 40) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return LINK.test(t) ? '' : t.slice(0, max).trim(); };
// the name to greet: nothing at all when the client's name holds a link, else the first name by the app's rule
const greetName = v => (short(v, 120) ? short(firstName(v)) : '');
const phoneText = v => { const t = latinDigits(v).replace(/[^\d+ ()-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20); return t.replace(/\D/g, '').length >= 6 ? t : ''; };

// The template registered in WhatsApp Manager as utility template "session_reminder", once per language.
// English body:
// Hello {{1}}, this is a reminder of your appointment {{2}} at {{3}} with {{4}}. To change it, please contact {{5}}. Thank you.
// {{1}} the client's first name (firstName of the whole name the database hands over) · {{2}} the day · {{3}} the time, then the place if there is one ·
// {{4}} the therapist · {{5}} the therapist with their phone number
// The wording of every language is the table in docs/LAUNCH.md part 5 (tests/functions.test.js fills each one in).
// Spanish and Portuguese put {{3}} in brackets instead of after "a las" / "às", which are wrong at one o'clock
// ("a la 1:00", "à 1:00"): the app's own messages correct that word, a registered wording cannot.
// An invisible "left to right" mark goes in front of the phone number: after an Arabic name (in a message of any
// language) a phone would otherwise show the number's groups in reverse order, "456 123 70" for 70 123 456.
const LRM = '\u200E';
export function templateParams(r, lang = 'en') {
  lang = langOf(lang);
  const T = TEXT[lang];
  const who = short(r.therapist) || T.therapist, place = short(r.place), tel = phoneText(r.therapist_phone);
  return [greetName(r.client_name) || T.client, dayText(r.appt_date, r.today_local, lang, r.country, r.date_fmt),
    timeText(r.appt_time, r.clock, lang, r.country) + (place ? T.sep + place : ''), who, tel ? `${who} (${LRM}${tel})` : who]
    .map(t => String(t).replace(/\s+/g, ' ').trim().slice(0, 200));   // WhatsApp refuses new lines and long runs of spaces
}

// Which languages the template is approved in, from the secret WHATSAPP_LANGS ("en,fr,ar"; a
// different code in WhatsApp Manager is written "pt:pt_PT"). English is always there: an account
// whose language has no approved translation yet gets the English message.
export function templateLanguages(env) {
  const codes = { en: env('WHATSAPP_LANG') || TEXT.en.code };
  for (const part of String(env('WHATSAPP_LANGS') || '').split(',')) {
    const [lang, code] = part.trim().split(':').map(x => x.trim());
    if (TEXT[lang]) codes[lang] = code || (lang === 'en' ? codes.en : TEXT[lang].code);
  }
  return codes;
}

export function whatsappMessage(r, { template = 'session_reminder', langs = { en: 'en' } } = {}) {
  const lang = langs[r.lang] ? r.lang : 'en';
  return {
    messaging_product: 'whatsapp',
    to: waNumber(r.phone, r.cc, r.nsn, r.trunk),
    type: 'template',
    template: {
      name: template,
      language: { code: langs[lang] || 'en' },
      components: [{ type: 'body', parameters: templateParams(r, lang).map(text => ({ type: 'text', text })) }],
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
  // the server's own switch: nothing is sent until the owner turns it on
  if (env('AUTO_REMIND_LIVE') !== 'on') return { off: 'Automatic reminders are switched off (the secret AUTO_REMIND_LIVE is not "on")' };
  const url = env('SUPABASE_URL'), key = projectKey(env, 'secret');
  const token = env('WHATSAPP_TOKEN'), phoneId = env('WHATSAPP_PHONE_NUMBER_ID');
  if (!url || !key) return { error: NO_DATABASE_KEY };
  if (!token || !phoneId) return { error: 'WhatsApp is not set up yet (WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID)' };
  const db = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
  const opts = { template: env('WHATSAPP_TEMPLATE') || 'session_reminder', langs: templateLanguages(env) };
  const graph = `https://graph.facebook.com/${env('WHATSAPP_API_VERSION') || 'v23.0'}/${phoneId}/messages`;

  const due = await fetch(`${url}/rest/v1/rpc/due_reminders`, { method: 'POST', headers: db, body: JSON.stringify({ p_now: now.toISOString(), p_limit: limit }) });
  if (!due.ok) return { error: 'due_reminders failed: ' + due.status + ' ' + (await due.text()).slice(0, 200) };
  const rows = await due.json();
  const out = { due: rows.length, sent: 0, failed: 0, retry: 0, skipped: 0, limited: 0 };
  const where = r => `user_id=eq.${r.user_id}&appt_id=eq.${encodeURIComponent(r.appt_id)}&appt_key=eq.${encodeURIComponent(r.appt_key)}`;
  const log = (r, body) => fetch(`${url}/rest/v1/reminder_log?${where(r)}`, { method: 'PATCH', headers: db, body: JSON.stringify(body) });

  for (const r of rows) {
    const message = whatsappMessage(r, opts);
    // claim it: only one run gets the reminder, and one number gets only so many a day
    const claim = await fetch(`${url}/rest/v1/rpc/claim_reminder`, { method: 'POST', headers: db,
      body: JSON.stringify({ p_user: r.user_id, p_appt: r.appt_id, p_key: r.appt_key, p_to: message.to }) });
    const claimed = claim.ok ? await claim.json().catch(() => '') : '';
    if (claimed === 'limit') { out.limited++; continue; }
    if (claimed !== 'ok') { out.skipped++; continue; }
    let res, body = null;
    try {
      res = await fetch(graph, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(message) });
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

// The HTTP side of send-reminders: only the database's timer, which knows CRON_SECRET, may start a
// run. Without the secret set nobody can. Returns { status, body }.
export async function runReminders({ env, fetch, cronSecret = '', now = new Date() }) {
  const secret = env('CRON_SECRET');
  if (!secret) return { status: 503, body: { error: 'CRON_SECRET is not set' } };
  if (!(await sameSecret(cronSecret, secret))) return { status: 403, body: { error: 'Forbidden' } };
  const result = await sendDue({ env, fetch, now });
  return { status: 'error' in result ? 503 : 200, body: result };
}
