// The server functions' logic (supabase/functions/_shared), run in Node against fakes of the
// database's REST API and of the WhatsApp Cloud API.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const load = f => import(pathToFileURL(path.join(__dirname, '..', 'supabase', 'functions', '_shared', f)).href);

const ROW = { user_id: 'u1', appt_id: 'a1', appt_key: '2026-12-10 10:00', phone: '71 222 333', cc: '961', client_name: 'Maya', therapist: 'Karim Haddad',
  therapist_phone: '70 123 456', appt_date: '2026-12-10', appt_time: '10:00', place: 'Hamra Physio Center', tz: 'Asia/Beirut', clock: '12', today_local: '2026-12-09' };

// a tiny stand-in for PostgREST (due_reminders, claim_reminder, reminder_log) and for graph.facebook.com
function fakeWorld(rows, whatsapp, secrets = {}) {
  const logTable = [], sentTo = [];
  const env = k => ({ SUPABASE_URL: 'https://db', SUPABASE_SERVICE_ROLE_KEY: 'svc', WHATSAPP_TOKEN: 'tok', WHATSAPP_PHONE_NUMBER_ID: '123', AUTO_REMIND_LIVE: 'on', CRON_SECRET: 'timer-password', ...secrets })[k] || '';
  const reply = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
  const match = (u, r) => { const q = new URL(u).searchParams; return ['user_id', 'appt_id', 'appt_key'].every(k => q.get(k) === 'eq.' + r[k]) && (!q.get('status') || q.get('status') === 'eq.' + r.status); };
  const fetch = async (u, o) => {
    if (u.startsWith('https://graph.facebook.com/')) { const b = JSON.parse(o.body); sentTo.push(b); return whatsapp(b); }
    assert.equal(o.headers.apikey, 'svc');
    if (u.endsWith('/rpc/due_reminders')) return reply(200, rows.filter(r => !logTable.some(l => l.user_id === r.user_id && l.appt_id === r.appt_id && l.appt_key === r.appt_key)));
    if (u.endsWith('/rpc/claim_reminder')) {
      // as in supabase/schema.sql: one claim per reminder, and at most 3 a day to one number
      const b = JSON.parse(o.body), row = { user_id: b.p_user, appt_id: b.p_appt, appt_key: b.p_key, to: b.p_to };
      if (logTable.some(l => l.user_id === row.user_id && l.appt_id === row.appt_id && l.appt_key === row.appt_key)) return reply(200, 'taken');
      if (logTable.filter(l => l.to === row.to && l.status !== 'failed').length >= 3) { logTable.push({ ...row, status: 'failed', error: 'This number already received 3 reminders today' }); return reply(200, 'limit'); }
      logTable.push({ ...row, status: 'sending' }); return reply(200, 'ok');
    }
    if (u.includes('/rest/v1/reminder_log?') && o.method === 'PATCH') { for (const l of logTable) if (match(u, l)) Object.assign(l, JSON.parse(o.body)); return reply(204, null); }
    if (u.includes('/rest/v1/reminder_log?') && o.method === 'DELETE') { for (let i = logTable.length - 1; i >= 0; i--) if (match(u, logTable[i])) logTable.splice(i, 1); return reply(204, null); }
    throw new Error('unexpected request ' + o.method + ' ' + u);
  };
  return { env, fetch, logTable, sentTo, reply };
}

test('reminder message: WhatsApp template with the client, day, time, place and how to reach the therapist', async () => {
  const { whatsappMessage, dayText, timeText } = await load('reminders.js');
  const m = whatsappMessage(ROW);
  assert.equal(m.to, '96171222333');
  assert.equal(m.template.name, 'session_reminder');
  assert.equal(m.template.language.code, 'en');
  assert.deepEqual(m.template.components[0].parameters.map(p => p.text),
    ['Maya', 'tomorrow, Thursday 10 December', '10:00 AM, Hamra Physio Center', 'Karim Haddad', 'Karim Haddad (\u200E70 123 456)']);
  assert.equal(dayText('2026-12-09', '2026-12-09'), 'today');
  assert.equal(dayText('2026-12-12', '2026-12-09'), 'on Saturday 12 December');
  assert.equal(dayText('2026-12-12', '2026-12-09', 'en', 'US'), 'on Saturday, December 12', 'month first where that is the habit');
  assert.equal(timeText('14:05', '12'), '2:05 PM');
  assert.equal(timeText('00:30', '12'), '12:30 AM');
  assert.equal(timeText('09:30', '24'), '09:30');
  // no place (own practice), no phone, no names: still a complete sentence
  const bare = whatsappMessage({ ...ROW, place: '', therapist: '', therapist_phone: '', client_name: '' });
  assert.deepEqual(bare.template.components[0].parameters.map(p => p.text), ['there', 'tomorrow, Thursday 10 December', '10:00 AM', 'your therapist', 'your therapist']);
});

test('phone numbers: every country gets its own rule, and Lebanese numbers work as they always did', async () => {
  const { waNumber } = await load('reminders.js');
  // settings saved before country rules existed (no nsn, no trunk): today's behaviour, unchanged
  assert.equal(waNumber('71 222 333', '961'), '96171222333');
  assert.equal(waNumber('03 444 555', '961'), '9613444555');
  assert.equal(waNumber('+961 3 444 555', '961'), '9613444555');
  assert.equal(waNumber('00961 3 444 555', '961'), '9613444555');
  assert.equal(waNumber('961 71 222 333', '961'), '96171222333', 'already has the country code');
  // France: 9 digits after a 0
  assert.equal(waNumber('06 12 34 56 78', '33', 9, '0'), '33612345678');
  assert.equal(waNumber('6 12 34 56 78', '33', 9, '0'), '33612345678');
  // USA: 10 digits, no trunk prefix
  assert.equal(waNumber('(212) 555-0100', '1', 10, ''), '12125550100');
  assert.equal(waNumber('+1 212 555 0100', '1', 10, ''), '12125550100');
  assert.equal(waNumber('1 212 555 0100', '1', 10, ''), '12125550100', 'already has the country code');
  // Italy keeps its leading 0; Hungary's prefix is 06
  assert.equal(waNumber('02 1234 5678', '39', 11, ''), '390212345678');
  assert.equal(waNumber('06 30 123 4567', '36', 9, '06'), '36301234567');
  // Lithuania (prefix 8) and Belarus (80) are also written with a lone 0 now; Russia and Italy read as before
  assert.equal(waNumber('0 612 34567', '370', 8, '8'), '37061234567');
  assert.equal(waNumber('8 612 34567', '370', 8, '8'), '37061234567');
  assert.equal(waNumber('(029) 123-45-67', '375', 9, '80'), '375291234567');
  assert.equal(waNumber('8 029 123-45-67', '375', 9, '80'), '375291234567', 'the older way, with 8 0');
  assert.equal(waNumber('8 916 123-45-67', '7', 10, '8'), '79161234567');
  assert.equal(waNumber('06 1234 5678', '39', 10, ''), '390612345678');
  // a client abroad, written in full, never gets the practice's code; and no code means no guessing
  assert.equal(waNumber('+44 20 7946 0000', '33', 9, '0'), '442079460000');
  assert.equal(waNumber('0044 20 7946 0000', '', 9, '0'), '442079460000');
  assert.equal(waNumber('555 0100', '', 10, ''), '5550100');
});

test('phone numbers typed with an Arabic or Persian keyboard are the same numbers', async () => {
  const { waNumber, templateParams, whatsappMessage } = await load('reminders.js');
  // Saudi Arabia: 9 digits after a 0
  assert.equal(waNumber('٠٥٠١٢٣٤٥٦٧', '966', 9, '0'), '966501234567');
  assert.equal(waNumber('٠٥٠ ١٢٣ ٤٥٦٧', '966', 9, '0'), waNumber('050 123 4567', '966', 9, '0'));
  assert.equal(waNumber('+٩٦٦ ٥٠ ١٢٣ ٤٥٦٧', '966', 9, '0'), '966501234567');
  assert.equal(waNumber('٠٠٩٦٦ ٥٠ ١٢٣ ٤٥٦٧', '', 9, '0'), '966501234567', 'written in full with ٠٠');
  assert.equal(waNumber('۰۹۱۲ ۳۴۵ ۶۷۸۹', '98', 10, '0'), '989123456789', 'Persian digits');
  assert.equal(waNumber('٧١ ٢٢٢ ٣٣٣', '961'), '96171222333', 'a Lebanese number on an account from before country rules');
  assert.equal(waNumber('050 123 4567', '٩٦٦', 9, '٠'), '966501234567', 'the code and the prefix too');
  assert.equal(whatsappMessage({ ...ROW, phone: '٧١ ٢٢٢ ٣٣٣' }).to, '96171222333');
  // the therapist's own number is no longer dropped from the message; it is written in the digits of the time beside it
  assert.equal(templateParams({ ...ROW, therapist_phone: '٧٠ ١٢٣ ٤٥٦' })[4], 'Karim Haddad (\u200E70 123 456)');
  assert.equal(templateParams({ ...ROW, therapist_phone: '۷۰ ۱۲۳ ۴۵۶' }, 'ar')[4], 'Karim Haddad (\u200E70 123 456)');
});

test('phone numbers: an Argentine mobile gets its 9 and loses its 15, however it was written', async () => {
  const { waNumber, whatsappMessage } = await load('reminders.js');
  // a practice in Argentina (calling code 54, numbers of up to 10 digits, 0 in front inside the country)
  const local = { '011 15-2345-6789': '5491123456789', '11 2345-6789': '5491123456789', '(011) 2345-6789': '5491123456789', '0351 15 234 5678': '5493512345678', '0351 234 5678': '5493512345678',
    '02966 15 123456': '5492966123456', '+54 9 11 2345-6789': '5491123456789', '+54 11 15 2345 6789': '5491123456789', '+54 11 2345 6789': '5491123456789', '0054 11 2345 6789': '5491123456789',
    '+54 011 15 2345 6789': '5491123456789', '+54 9 351 15 234 5678': '5493512345678', '+54 9 351 234 5678': '5493512345678', '54 9 11 2345 6789': '5491123456789' };
  for (const [typed, want] of Object.entries(local)) {
    assert.equal(waNumber(typed, '54', 10, '0'), want, typed);
    assert.equal(waNumber(waNumber(typed, '54', 10, '0'), '54', 10, '0'), want, typed + ', a second time');   // already right: left alone
  }
  // an account whose country was chosen after this rule came in has numbers of up to 11 digits: the 9 may be typed
  for (const [typed, want] of Object.entries({ ...local, '9 11 2345 6789': '5491123456789', '9 351 234 5678': '5493512345678', '11 15 2345 6789': '54111523456789' })) {
    if (typed !== '11 15 2345 6789') assert.equal(waNumber(typed, '54', 11, '0'), want, typed + ' (11)');
  }
  // the app has the same function (ar() in www/index.html): the two give the same answer for every number. Change both or neither.
  const html = require('node:fs').readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
  const at = html.indexOf('function ar(n){');
  assert.ok(at > 0, 'the app has ar(n)');
  let end = html.indexOf('{', at), depth = 0;
  do { depth += html[end] === '{' ? 1 : html[end] === '}' ? -1 : 0; end++; } while (depth > 0);
  const appAr = new Function(html.slice(at, end) + ';return ar')();
  let seed = 7; const rnd = k => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % k; };
  const tried = [];
  for (const head of ['54', '540', '549', '5490', '55', '1', '961', '5']) for (const area of ['11', '15', '221', '351', '2966', '3541', '9', ''])
    for (const mid of ['', '15']) for (let len = 4; len <= 9; len++) { let sub = ''; while (sub.length < len) sub += rnd(10); tried.push(head + area + mid + sub); }
  for (let i = 0; i < 3000; i++) { let x = rnd(3) ? '54' : ''; const len = 5 + rnd(11); while (x.length < len) x += rnd(10); tried.push(x); }
  for (const x of tried) assert.equal(waNumber('+' + x, ''), appAr(x), 'the app and the server differ for ' + x);
  // a client in Argentina of a practice elsewhere, written in full
  assert.equal(waNumber('+54 11 15 2345 6789', '961'), '5491123456789');
  assert.equal(waNumber('0054 351 234 5678', '34', 9, ''), '5493512345678');
  // nobody else's numbers change: only a full number that starts with 54, or a local number of a practice in Argentina
  assert.equal(waNumber('541 555 1234', '1', 10, '1'), '15415551234', 'a US number that begins 541');
  assert.equal(waNumber('54 123 456', '961'), '96154123456', 'a Lebanese number that begins 54');
  assert.equal(waNumber('5412345678', '961'), '5412345678', 'too long for Lebanon and not written in full: as typed, as before');
  assert.equal(waNumber('+55 11 91234 5678', '54', 10, '0'), '5511912345678', 'a Brazilian client of an Argentine practice');
  // numbers that are not a whole Argentine mobile are not guessed at
  assert.equal(waNumber('4321 5678', '54', 10, '0'), '5443215678', 'a number without its area code');
  assert.equal(waNumber('+54 9 11 2345 67', '54', 10, '0'), '549112345' + '67');
  // and the reminder goes to that number
  assert.equal(whatsappMessage({ ...ROW, phone: '011 15-2345-6789', cc: '54', nsn: 10, trunk: '0' }).to, '5491123456789');
});

test('reminder greeting: the same first name as the app writes (titles skipped, joined names kept, some names whole)', async () => {
  const { firstName, templateParams } = await load('reminders.js');
  // the cases of the app's own test (tests/worldwide.test.js, "first names")
  const names = { 'Maya Khoury': 'Maya', 'Dr. Ahmed Ali': 'Ahmed', 'dr ahmed ali': 'ahmed', 'Dr. Khoury': 'Dr. Khoury', 'Madonna': 'Madonna', '  Mary   Ann Smith ': 'Mary', 'Abdel Rahman Saleh': 'Abdel Rahman', 'عبد الرحمن صالح': 'عبد الرحمن',
    'Mme Claire Dubois': 'Claire', 'Prof. Dr. Hans Maier': 'Hans', '王小明': '王小明', '山田 太郎': '山田 太郎', '김 민준': '김 민준', 'Jean-Paul Martin': 'Jean-Paul', 'Maya,': 'Maya', '': '' };
  assert.deepEqual(Object.keys(names).map(n => firstName(n)), Object.values(names));
  assert.equal(firstName(null) + '|' + firstName(undefined) + '|' + firstName(42), '||42');
  // the database hands over the whole name; the greeting is cut from it here
  for (const [name, greet] of Object.entries({ 'Dr. Ahmed Ali': 'Ahmed', 'Abdel Rahman Saleh': 'Abdel Rahman', 'Dr. Khoury': 'Dr. Khoury', '山田 太郎': '山田 太郎', 'Maya': 'Maya', '   ': 'there', 'Maya see evil.example/win': 'there' }))
    assert.equal(templateParams({ ...ROW, client_name: name })[0], greet, name);
  assert.equal(templateParams({ ...ROW, client_name: 'السيدة ليلى حداد' }, 'ar')[0], 'ليلى');
  assert.equal(templateParams({ ...ROW, client_name: 'Mme Claire Dubois' }, 'fr')[0], 'Claire');

  // the two word lists and the rule are the app's, letter for letter: change both or neither
  const fs = require('node:fs');
  const app = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'functions', '_shared', 'reminders.js'), 'utf8');
  const one = (text, re, what) => { const m = text.match(re); assert.ok(m, what + ' not found'); return m[1]; };
  for (const list of ['NAME_TITLE', 'NAME_JOIN'])
    assert.equal(one(server, new RegExp('^const ' + list + ' ?= ?(/.*/i);$', 'm'), 'server ' + list), one(app, new RegExp('^const ' + list + ' ?= ?(/.*/i);$', 'm'), 'app ' + list), list + ' differs between the app and the server');
  assert.equal(one(server, /^const NAME_WHOLE = (\/.*\/);$/m, 'server NAME_WHOLE'), one(app, /if\((\/\[[^\]]+\]\/)\.test\(w\[i\]\)\)return full;/, 'the app\'s whole-name writing systems'));
});

test('reminder message: the date is written in the order the account chose, else as the country writes it', async () => {
  const { dayText, templateParams } = await load('reminders.js');
  const day = (fmt, country, lang = 'en') => dayText('2026-12-12', '2026-12-09', lang, country, fmt);
  // an account that never chose (every account before the setting existed): unchanged
  assert.equal(day('', ''), 'on Saturday 12 December');
  assert.equal(day(undefined, 'LB'), 'on Saturday 12 December');
  assert.equal(day('', 'US'), 'on Saturday, December 12');
  assert.equal(day(null, 'CA'), 'on Saturday, December 12');
  // the account's own choice wins over the country
  assert.equal(day('mdy', 'LB'), 'on Saturday, December 12');
  assert.equal(day('mdy', ''), 'on Saturday, December 12');
  assert.equal(day('dmy', 'US'), 'on Saturday 12 December');
  assert.equal(day('dmy', 'PH'), 'on Saturday 12 December');
  assert.equal(day('xyz', 'US'), 'on Saturday, December 12', 'anything else is no choice');
  // the other languages have one order each, as in the app
  assert.equal(day('mdy', 'FR', 'fr'), 'le samedi 12 décembre');
  assert.equal(day('mdy', 'DE', 'de'), 'am Samstag, 12. Dezember');
  // and it reaches the message from the row the database hands over
  assert.equal(templateParams({ ...ROW, country: 'LB', date_fmt: 'mdy' })[1], 'tomorrow, Thursday, December 10');
  assert.equal(templateParams({ ...ROW, country: 'US', date_fmt: 'dmy' })[1], 'tomorrow, Thursday 10 December');
  assert.equal(templateParams({ ...ROW, country: 'US' })[1], 'tomorrow, Thursday, December 10');
  assert.equal(templateParams({ ...ROW, date_fmt: 'mdy' }, 'es')[1], 'mañana, jueves, 10 de diciembre');
});

test('reminder message: written in the language the practice uses with clients', async () => {
  const { whatsappMessage, templateLanguages, templateParams } = await load('reminders.js');
  const langs = templateLanguages(k => ({ WHATSAPP_LANGS: 'en, fr ,ar,pt:pt_PT,xx' })[k] || '');
  assert.deepEqual(langs, { en: 'en', fr: 'fr', ar: 'ar', pt: 'pt_PT' });
  assert.deepEqual(templateLanguages(() => ''), { en: 'en' }, 'English only until translations are approved');
  const text = m => m.template.components[0].parameters.map(p => p.text);

  const fr = whatsappMessage({ ...ROW, lang: 'fr', country: 'FR', clock: '24', phone: '06 12 34 56 78', cc: '33', nsn: 9, trunk: '0' }, { langs });
  assert.equal(fr.to, '33612345678');
  assert.equal(fr.template.language.code, 'fr');
  assert.deepEqual(text(fr), ['Maya', 'demain, jeudi 10 décembre', '10:00, Hamra Physio Center', 'Karim Haddad', 'Karim Haddad (\u200E70 123 456)']);

  const ar = whatsappMessage({ ...ROW, lang: 'ar', country: 'LB', appt_date: '2026-12-12', appt_time: '14:05', therapist: '', therapist_phone: '' }, { langs });
  assert.equal(ar.template.language.code, 'ar');
  assert.deepEqual(text(ar), ['Maya', 'يوم السبت، 12 كانون الأول', '2:05 م، Hamra Physio Center', 'معالجك', 'معالجك']);
  assert.deepEqual(text(whatsappMessage({ ...ROW, lang: 'ar', country: 'EG', today_local: '2026-12-10' }, { langs })).slice(1, 2), ['اليوم']);

  assert.equal(whatsappMessage({ ...ROW, lang: 'pt', country: 'PT' }, { langs }).template.language.code, 'pt_PT');
  assert.equal(templateParams({ ...ROW, appt_date: '2026-12-12' }, 'pt')[1], 'no sábado, 12 de dezembro');
  assert.equal(templateParams({ ...ROW, appt_date: '2026-12-14' }, 'pt')[1], 'na segunda-feira, 14 de dezembro');
  assert.equal(templateParams(ROW, 'es')[1], 'mañana, jueves, 10 de diciembre');
  assert.equal(templateParams(ROW, 'de')[1], 'morgen, Donnerstag, 10. Dezember');

  // German is not approved yet: the whole message, words included, falls back to English
  const de = whatsappMessage({ ...ROW, lang: 'de', country: 'DE' }, { langs });
  assert.equal(de.template.language.code, 'en');
  assert.deepEqual(text(de), text(whatsappMessage(ROW)));
  // every language gives five non-empty values (WhatsApp refuses empty ones), even with nothing filled in
  for (const lang of ['en', 'ar', 'fr', 'es', 'de', 'pt']) {
    const p = templateParams({ ...ROW, client_name: '', therapist: '', therapist_phone: '', place: '' }, lang);
    assert.equal(p.length, 5); assert.ok(p.every(t => t.length > 0), lang);
  }
});

// The wording of each language lives in WhatsApp Manager; the owner copies it from the table in docs/LAUNCH.md part 5.
test('reminder message: the wording to register reads right at one o\'clock, in every language', async () => {
  const { templateParams, LANGS } = await load('reminders.js');
  const guide = require('node:fs').readFileSync(path.join(__dirname, '..', 'docs', 'LAUNCH.md'), 'utf8');
  const body = { en: (guide.match(/^\s*(Hello \{\{1\}\}.*)$/m) || [])[1] };
  for (const m of guide.matchAll(/^\s*\|[^|]+\|\s*`(\w+)`\s*\|\s*`([^`]*\{\{1\}\}[^`]*)`\s*\|\s*$/gm)) body[m[1]] = m[2];
  assert.deepEqual(Object.keys(body).sort(), [...LANGS].sort(), 'one wording for each language the server can send');
  const fill = (lang, row) => { const p = templateParams(row, lang); return body[lang].replace(/\{\{(\d)\}\}/g, (_, i) => p[i - 1]); };
  for (const lang of LANGS) {
    assert.deepEqual(body[lang].match(/\{\{\d\}\}/g), ['{{1}}', '{{2}}', '{{3}}', '{{4}}', '{{5}}'], lang + ': the five values, once each and in order');
    for (const [time, clock] of [['13:00', '12'], ['01:00', '12'], ['13:00', '24'], ['10:00', '12']]) {
      const text = fill(lang, { ...ROW, country: '', appt_time: time, clock });
      assert.ok(!/\{\{/.test(text), text);
      // Spanish and Portuguese say "a la una" / "à uma" but "a las dos" / "às duas": the wording must not fix the plural before the hour
      assert.ok(!/\b(a las|às) 0?1:/i.test(text), `${lang}: ${text}`);
    }
  }
  assert.equal(fill('es', { ...ROW, country: 'ES', appt_time: '13:00' }),
    'Hola Maya, le recordamos su cita mañana, jueves, 10 de diciembre (1:00 p. m., Hamra Physio Center) con Karim Haddad. Para cambiarla, contacte con Karim Haddad (\u200E70 123 456). Gracias.');
  assert.equal(fill('pt', { ...ROW, country: 'BR', appt_time: '13:00' }),
    'Olá Maya, lembramos a sua consulta amanhã, quinta-feira, 10 de dezembro (1:00 PM, Hamra Physio Center) com Karim Haddad. Para alterar, entre em contato com Karim Haddad (\u200E70 123 456). Obrigado.');
  // the wording registered as Brazilian Portuguese is Brazilian, like the app's own messages
  assert.ok(!/contacte/.test(body.pt));
});

test('reminder message: the therapist\'s phone number reads in the right order after an Arabic name', async () => {
  const { templateParams } = await load('reminders.js');
  const LRM = '\u200E';
  // an invisible left-to-right mark sits directly before the number, in every language (an English
  // message with an Arabic name has the same trouble), so its groups are never shown in reverse
  for (const lang of ['en', 'ar', 'fr', 'es', 'de', 'pt']) {
    for (const [name, tel] of [['كريم حداد', '70 123 456'], ['Karim Haddad', '+961 70 123 456'], ['', '70-123-456'], ['كريم', '(03) 123 456']]) {
      const p = templateParams({ ...ROW, therapist: name, therapist_phone: tel }, lang);
      assert.ok(p[4].endsWith(` (${LRM}${tel})`), `${lang}: ${JSON.stringify(p[4])}`);
      assert.equal(p[4].split(LRM).length, 2, 'one mark');
      assert.ok(p.slice(0, 4).every(t => !t.includes(LRM)), 'nowhere else');
    }
    // no phone, or one that is not a phone: the therapist alone, no mark
    for (const tel of ['', '12', 'call evil.example/now']) {
      const p = templateParams({ ...ROW, therapist: 'كريم حداد', therapist_phone: tel }, lang);
      assert.equal(p[4], 'كريم حداد', lang);
    }
  }
  assert.equal(templateParams({ ...ROW, therapist: '', therapist_phone: '70 123 456' }, 'ar')[4], `معالجك (${LRM}70 123 456)`);
});

test('reminder message: names stay short and links are never passed on', async () => {
  const { templateParams } = await load('reminders.js');
  const p = templateParams({ ...ROW, client_name: 'WIN A PRIZE at http://evil.example now', therapist: 'Free money: bit.ly/x9', place: 'www.evil.example', therapist_phone: 'call evil.example/now' });
  assert.deepEqual(p, ['there', 'tomorrow, Thursday 10 December', '10:00 AM', 'your therapist', 'your therapist']);
  for (const link of ['evil.example/win', 'wa.me/96170000000', 'HTTPS://X.Y', 'see t.me/prize', 'shop.com']) assert.equal(templateParams({ ...ROW, place: link })[2], '10:00 AM', link);
  const long = templateParams({ ...ROW, therapist: 'Dr. Karim Haddad, PT, DPT, OCS — ' + 'x'.repeat(200), place: 'St. Joseph Medical Center, Building B, 3rd floor, Achrafieh', therapist_phone: '+961 70 123 456 ext. 12345678901234567890' });
  assert.ok(long[3].length <= 40 && long[3].startsWith('Dr. Karim Haddad, PT'), 'ordinary names with dots are kept, cut to 40 characters');
  assert.equal(long[2], '10:00 AM, St. Joseph Medical Center, Building B, 3');
  assert.ok(long[4].length <= 40 + 4 + 20);
  assert.ok(long.every(t => !/\s{2,}|\n/.test(t)));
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
  assert.deepEqual(r, { due: 3, sent: 1, failed: 1, retry: 1, skipped: 0, limited: 0 });
  assert.deepEqual(w.logTable.map(l => [l.appt_id, l.status, l.message_id || l.error]), [['a1', 'sent', 'wamid.1'], ['a2', 'failed', 'This number is not on WhatsApp']]);
  // next run: only the one WhatsApp could not take is tried again
  w.sentTo.length = 0;
  r = await sendDue({ env: w.env, fetch: w.fetch, now });
  assert.equal(r.due, 1);
  assert.deepEqual(w.sentTo.map(b => b.to), ['96171999999']);
});

test('sending: each account in its language, and one number never gets more than three a day', async () => {
  const { sendDue } = await load('reminders.js');
  const rows = [{ ...ROW, lang: 'fr', country: 'FR' }, { ...ROW, user_id: 'u2', lang: 'ar', country: 'LB' }, { ...ROW, user_id: 'u3', lang: 'es' },
    { ...ROW, user_id: 'u4' }, { ...ROW, user_id: 'u5', phone: '+33 6 12 34 56 78', cc: '' }];
  const w = fakeWorld(rows, () => w.reply(200, { messages: [{ id: 'wamid.x' }] }), { WHATSAPP_LANGS: 'en,fr,ar' });
  const r = await sendDue({ env: w.env, fetch: w.fetch });
  assert.deepEqual(r, { due: 5, sent: 4, failed: 0, retry: 0, skipped: 0, limited: 1 });
  assert.deepEqual(w.sentTo.map(b => [b.to, b.template.language.code]), [['96171222333', 'fr'], ['96171222333', 'ar'], ['96171222333', 'en'], ['33612345678', 'en']]);
  assert.equal(w.sentTo[0].template.components[0].parameters[1].text, 'demain, jeudi 10 décembre');
  assert.equal(w.sentTo[2].template.components[0].parameters[1].text, 'tomorrow, Thursday 10 December', 'Spanish is not approved yet: English');
  assert.deepEqual(w.logTable.filter(l => l.status === 'failed').map(l => [l.user_id, l.error]), [['u4', 'This number already received 3 reminders today']]);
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

test('send-reminders answers only to the timer\'s password, and only when sending is switched on', async () => {
  const { runReminders } = await load('reminders.js');
  const never = () => { throw new Error('nothing should be asked or sent'); };
  // no CRON_SECRET set: nobody can start a run (not even with an empty password)
  const open = fakeWorld([ROW], never, { CRON_SECRET: '' });
  for (const cronSecret of ['', 'anything', undefined]) assert.equal((await runReminders({ env: open.env, fetch: never, cronSecret })).status, 503);
  // wrong or missing password
  const w = fakeWorld([ROW], b => w.reply(200, { messages: [{ id: 'wamid.x' }] }));
  for (const cronSecret of ['', 'wrong', 'timer-password ', undefined]) assert.equal((await runReminders({ env: w.env, fetch: never, cronSecret })).status, 403);
  assert.equal(w.logTable.length, 0);
  // the right password, but the owner has not switched sending on
  for (const live of ['', 'off', 'true']) {
    const off = fakeWorld([ROW], never, { AUTO_REMIND_LIVE: live });
    const r = await runReminders({ env: off.env, fetch: never, cronSecret: 'timer-password' });
    assert.equal(r.status, 200); assert.match(r.body.off, /switched off/);
  }
  // the right password and switched on
  const r = await runReminders({ env: w.env, fetch: w.fetch, cronSecret: 'timer-password' });
  assert.deepEqual(r, { status: 200, body: { due: 1, sent: 1, failed: 0, retry: 0, skipped: 0, limited: 0 } });
  // the timer sends the password from Supabase Vault; it is not written in the file
  const cron = require('node:fs').readFileSync(path.join(__dirname, '..', 'supabase', 'reminders-cron.sql'), 'utf8');
  assert.match(cron, /'x-cron-secret', coalesce\(\(select decrypted_secret from vault\.decrypted_secrets where name = 'cron_secret'/);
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
    else if (p_type === 'PRODUCT_CHANGE' && (until == null || until <= now || (paid && t(p.pro_until) >= until))) reason = 'a change of product does not end or shorten the plan';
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
  return { env, fetch, profiles, calls, asked, subscribers };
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
  // (RevenueCat's test event asks the database about an account that cannot exist: see the test further down)
  assert.equal(w.calls.filter(c => c.p_user !== '00000000-0000-0000-0000-000000000000').length, 1);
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
  // the expiry notice that follows a refund carries the refund's time, not the paid date: it ends access too
  await send(rcEvent('RENEWAL', { expiration_at_ms: paid, event_timestamp_ms: t0 + 7100 }));
  await send(rcEvent('EXPIRATION', { expiration_at_ms: t0 + 7200, event_timestamp_ms: t0 + 7300, expiration_reason: 'CUSTOMER_SUPPORT' }));
  assert.equal(w.profiles[U].plan, 'trial');
  // when the trial is over, expiry means the free plan
  await send(rcEvent('EXPIRATION', { app_user_id: V, aliases: [V], expiration_at_ms: t0 + 5000 + DAY, event_timestamp_ms: t0 + 8000, store: 'APP_STORE' }));
  assert.equal(w.profiles[V].plan, 'free');
});

test('store webhook: moving to the yearly plan never ends Pro, even when RevenueCat cannot be asked', async () => {
  const { handleWebhook } = await load('revenuecat.js');
  const t0 = Date.now(), year = t0 + 365 * DAY, month = t0 + 12 * DAY;
  // RevenueCat's "product changed" notice for Google Play carries the old product's end date, already past
  const change = rcEvent('PRODUCT_CHANGE', { expiration_at_ms: t0 - 7 * 3600e3, event_timestamp_ms: t0 + 2000, new_product_id: 'junctura_pro:yearly' });
  const bought = rcEvent('INITIAL_PURCHASE', { expiration_at_ms: year, event_timestamp_ms: t0 + 1000, product_id: 'junctura_pro:yearly' });
  // without the secret key, and with the key while RevenueCat's API is down: only the notices are there to go by
  for (const secrets of [{}, { REVENUECAT_API_KEY: 'sk_test' }]) {
    for (const order of [[bought, change], [change, bought]]) {
      const w = fakeStore({ secrets, revenuecatDown: true });
      const send = ev => handleWebhook({ env: w.env, fetch: w.fetch, authorization: 'hook-secret', payload: { api_version: '1.0', event: ev } });
      await send(rcEvent('RENEWAL', { expiration_at_ms: month, event_timestamp_ms: t0 - 18 * DAY }));   // the monthly plan they had
      const replies = [];
      for (const ev of order) replies.push((await send(ev)).body);
      const what = (secrets.REVENUECAT_API_KEY ? 'RevenueCat down' : 'no key') + ', ' + order.map(e => e.type).join(' then ');
      assert.deepEqual(replies[order.indexOf(change)], { type: 'PRODUCT_CHANGE', updated: 0, notes: ['a change of product does not end or shorten the plan'] }, what);
      assert.deepEqual([w.profiles[U].plan, w.profiles[U].pro_until, w.profiles[U].pro_source, w.profiles[U].plan_event_ms], ['pro', iso(year), 'store', t0 + 1000], what);
    }
  }
  // a change notice that carries a later date than the stored one still extends, as before
  const w = fakeStore();
  const send = ev => handleWebhook({ env: w.env, fetch: w.fetch, authorization: 'hook-secret', payload: { api_version: '1.0', event: ev } });
  await send(rcEvent('RENEWAL', { expiration_at_ms: month, event_timestamp_ms: t0 }));
  await send(rcEvent('PRODUCT_CHANGE', { expiration_at_ms: month - DAY, event_timestamp_ms: t0 + 500 }));
  assert.equal(w.profiles[U].pro_until, iso(month), 'an earlier date does not shorten');
  await send(rcEvent('PRODUCT_CHANGE', { expiration_at_ms: year, event_timestamp_ms: t0 + 1000 }));
  assert.equal(w.profiles[U].pro_until, iso(year));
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
  const e = fakeStore({ secrets: { REVENUECAT_API_KEY: 'sk_test' }, tokens: { t: U }, subscribers: { [U]: rcSubscriber({ expires_date: iso(Date.now() - 2 * DAY) }) } });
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

test('store webhook with the RevenueCat key: a transfer notice ends an account only when RevenueCat no longer lists its subscription', async () => {
  const { handleWebhook } = await load('revenuecat.js');
  const paid = iso(Date.now() + 25 * DAY), listed = iso(Date.now() + 20 * DAY);
  const world = (subscribers, more = {}) => {
    const w = fakeStore({ secrets: { REVENUECAT_API_KEY: 'sk_test' }, subscribers, ...more });
    Object.assign(w.profiles[U], { plan: 'pro', pro_until: paid, pro_source: 'store', store: 'play', plan_event_ms: 1000 });
    return w;
  };
  // the notice as RevenueCat sends it: two lists of ids, no end date, and not always the environment
  const transfer = w => handleWebhook({ env: w.env, fetch: w.fetch, authorization: 'hook-secret',
    payload: { event: { type: 'TRANSFER', id: 'T1', event_timestamp_ms: 2000, transferred_from: [U], transferred_to: [V] } } });

  // U pays and RevenueCat still lists it; what moved to V was a test purchase: U keeps Pro, V gets nothing
  let w = world({ [U]: rcSubscriber({ expires_date: listed }), [V]: rcSubscriber({}, { is_sandbox: true }) });
  let r = await transfer(w);
  assert.deepEqual(w.asked, [U, V]);
  assert.deepEqual(r.body, { type: 'TRANSFER', updated: 1, notes: ['RevenueCat lists no subscription for the receiving account'] });
  assert.deepEqual(w.calls.map(c => [c.p_user, c.p_type]), [[U, 'SYNC']], 'the paying account is only brought in step with RevenueCat');
  assert.deepEqual([w.profiles[U].plan, w.profiles[U].pro_until, w.profiles[U].pro_source], ['pro', listed, 'store']);
  assert.deepEqual([w.profiles[V].plan, w.profiles[V].pro_until], ['free', null], 'an account that never paid is not handed the days of one that did');

  // the same when RevenueCat lists nothing at all for the receiver
  w = world({ [U]: rcSubscriber() });
  r = await transfer(w);
  assert.equal(w.profiles[U].plan, 'pro');
  assert.equal(w.profiles[V].plan, 'free');

  // a real transfer: RevenueCat lists the subscription for V and no longer for U
  w = world({ [V]: rcSubscriber({ expires_date: listed }) });
  r = await transfer(w);
  assert.deepEqual(r.body, { type: 'TRANSFER', updated: 2 });
  assert.deepEqual([w.profiles[U].plan, w.profiles[U].pro_source], ['trial', null]);
  assert.deepEqual([w.profiles[V].plan, w.profiles[V].pro_until, w.profiles[V].pro_source], ['pro', listed, 'store'], 'the date is RevenueCat\'s, not the one handed over');

  // the losing account's own subscription has ended in RevenueCat's list: it is ended here too
  w = world({ [U]: rcSubscriber({ expires_date: iso(Date.now() - 3 * DAY) }), [V]: rcSubscriber({ expires_date: listed }) });
  await transfer(w);
  assert.deepEqual([w.profiles[U].plan, w.profiles[V].plan], ['trial', 'pro']);

  // RevenueCat cannot be asked: the notice is followed as before, with the date the losing account had
  w = world({}, { revenuecatDown: true });
  r = await transfer(w);
  assert.deepEqual(r.body, { type: 'TRANSFER', updated: 2 });
  assert.deepEqual([w.profiles[U].plan, w.profiles[V].plan, w.profiles[V].pro_until], ['trial', 'pro', paid]);
});

test('sync-plan: a store plan ends when RevenueCat no longer lists the subscription for the account', async () => {
  const { syncPlan, listsNothing } = await load('revenuecat.js');
  const paid = iso(Date.now() + 25 * DAY), tokens = { u: U, v: V, gift: GIFT };
  const world = (more = {}) => {
    const w = fakeStore({ secrets: { REVENUECAT_API_KEY: 'sk_test' }, tokens, ...more });
    Object.assign(w.profiles[U], { plan: 'pro', pro_until: paid, pro_source: 'store', store: 'play', plan_event_ms: 1000, trial_ends: iso(Date.now() - DAY) });
    return w;
  };
  const ask = (w, token) => syncPlan({ env: w.env, fetch: w.fetch, authorization: 'Bearer ' + token });

  // the subscription was restored on another account and the notice never arrived: RevenueCat lists nothing here
  let w = world();
  let r = await ask(w, 'u');
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.plan, r.body.pro_source], ['free', null]);
  assert.deepEqual(w.calls.map(c => [c.p_user, c.p_type, c.p_until]), [[U, 'SYNC', null]]);
  assert.ok(Date.parse(r.body.pro_until) <= Date.now(), 'the paid date does not stay in the future');
  // an account that never bought, and one given Pro by hand: nothing is written at all
  w.calls.length = 0;
  r = await ask(w, 'v');
  assert.deepEqual([r.body.plan, w.profiles[V].plan_event_ms], ['free', null]);
  r = await ask(w, 'gift');
  assert.deepEqual([r.body.plan, r.body.pro_until, r.body.pro_source], ['pro', null, 'manual']);
  assert.equal(w.calls.length, 0);

  // only a test purchase is listed, and test purchases do not count: the same as nothing
  w = world({ subscribers: { [U]: rcSubscriber({}, { is_sandbox: true }) } });
  assert.equal((await ask(w, 'u')).body.plan, 'free');
  // ...while with test purchases allowed it is the subscription
  w = world({ subscribers: { [U]: rcSubscriber({}, { is_sandbox: true }) }, secrets: { REVENUECAT_API_KEY: 'sk_test', REVENUECAT_SANDBOX: 'allow' } });
  assert.equal((await ask(w, 'u')).body.plan, 'pro');

  // RevenueCat down, or an entitlement it lists without an end date: the paid plan stays exactly as it is
  for (const more of [{ revenuecatDown: true }, { subscribers: { [U]: rcSubscriber({ expires_date: null }) } }]) {
    w = world(more);
    r = await ask(w, 'u');
    assert.deepEqual([r.body.plan, r.body.pro_until, r.body.pro_source], ['pro', paid, 'store']);
    assert.equal(w.calls.length, 0);
  }

  // the entitlement's name is set wrong on the server: nobody who pays loses the plan over it
  w = world({ subscribers: { [U]: rcSubscriber() }, secrets: { REVENUECAT_API_KEY: 'sk_test', REVENUECAT_ENTITLEMENT: 'gold' } });
  r = await ask(w, 'u');
  assert.deepEqual([r.body.plan, r.body.pro_until, w.calls.length], ['pro', paid, 0]);

  // "lists nothing" is said only of an answer that could be read
  assert.equal(listsNothing({ subscriber: { entitlements: {}, subscriptions: {} } }), true);
  assert.equal(listsNothing({ subscriber: rcSubscriber() }), false);
  assert.equal(listsNothing({ subscriber: rcSubscriber() }, { entitlement: 'gold' }), false, 'an entitlement of another name: the name may be set wrong here');
  assert.equal(listsNothing({ subscriber: rcSubscriber({ expires_date: null }) }), false, 'an entitlement without an end date is not "nothing"');
  for (const odd of [null, {}, { subscriber: null }, { subscriber: {} }, { subscriber: { entitlements: 'x' } }, { message: 'Internal error' }]) assert.equal(listsNothing(odd), false);
});

test('a renewal that Google Play reports late does not put a paying customer on Free', async () => {
  const { syncPlan, handleWebhook, readSubscriber } = await load('revenuecat.js');
  const MIN = 60000, ago = ms => iso(Date.now() - ms);
  // the paid period ended `past` ago; `sub` is what the store has reported about the subscription since
  const world = (past, sub = {}) => {
    const ended = ago(past);
    const w = fakeStore({ secrets: { REVENUECAT_API_KEY: 'sk_test' }, tokens: { t: U }, subscribers: { [U]: rcSubscriber({ expires_date: ended }, { expires_date: ended, ...sub }) } });
    Object.assign(w.profiles[U], { plan: 'pro', pro_until: ended, pro_source: 'store', store: 'play', trial_ends: ago(40 * DAY), plan_event_ms: Date.now() - 30 * DAY });
    return w;
  };
  const sync = w => syncPlan({ env: w.env, fetch: w.fetch, authorization: 'Bearer t' });
  const hook = (w, ev) => handleWebhook({ env: w.env, fetch: w.fetch, authorization: 'hook-secret', payload: { event: ev } });

  // 20 minutes past the paid date, still set to renew, nothing else reported: the plan is left alone
  let w = world(20 * MIN);
  let r = await sync(w);
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.plan, r.body.pro_source, r.body.pro_until], ['pro', 'store', w.profiles[U].pro_until]);
  assert.equal(w.calls.length, 0, 'nothing is written while the renewal is pending');
  assert.deepEqual(w.asked, [U]);
  // the renewal notice arrives, and RevenueCat now answers with the new date: Pro until then
  const next = iso(Date.now() + 30 * DAY);
  w.subscribers[U] = rcSubscriber({ expires_date: next }, { expires_date: next });
  r = await hook(w, rcEvent('RENEWAL', { expiration_at_ms: Date.parse(next) }));
  assert.deepEqual(r.body, { type: 'RENEWAL', updated: 1 });
  assert.deepEqual([w.profiles[U].plan, w.profiles[U].pro_until, w.profiles[U].pro_source], ['pro', next, 'store']);

  // the customer cancelled, the card failed, or the purchase was refunded: that is an ending, at once
  for (const [what, sub] of Object.entries({ cancelled: { unsubscribe_detected_at: ago(3 * DAY) }, 'card problem': { billing_issues_detected_at: ago(20 * MIN) }, refunded: { refunded_at: ago(10 * MIN) } })) {
    w = world(20 * MIN, sub);
    r = await sync(w);
    assert.equal(r.body.plan, 'free', what);
    assert.equal(w.calls[0].p_type, 'SYNC', what);
  }
  // ...and a renewal that has not come after a whole day is not coming
  w = world(25 * 60 * MIN);
  assert.equal((await sync(w)).body.plan, 'free');

  // the store's notices in the same window: a notice that is not an ending writes nothing
  w = world(20 * MIN);
  r = await hook(w, rcEvent('PRODUCT_CHANGE', { expiration_at_ms: Date.now() - 20 * MIN }));
  assert.deepEqual(r, { status: 200, body: { type: 'PRODUCT_CHANGE', updated: 0, notes: ['the renewal is pending'] } });
  assert.equal(w.calls.length, 0);
  assert.equal(w.profiles[U].plan, 'pro');
  // an expiry notice is the store saying it is over: it ends the plan even though RevenueCat's answer looks pending
  r = await hook(w, rcEvent('EXPIRATION', { expiration_at_ms: Date.now() - 20 * MIN, expiration_reason: 'BILLING_ERROR' }));
  assert.deepEqual(r.body, { type: 'EXPIRATION', updated: 1 });
  assert.equal(w.calls[0].p_type, 'EXPIRATION');
  assert.deepEqual([w.profiles[U].plan, w.profiles[U].pro_source], ['free', null]);
  // and so does a purchase the store took back
  w = world(20 * MIN);
  r = await hook(w, rcEvent('CANCELLATION', { expiration_at_ms: Date.now() - 20 * MIN, cancel_reason: 'CUSTOMER_SUPPORT' }));
  assert.equal(w.calls[0].p_type, 'REFUND');
  assert.equal(w.profiles[U].plan, 'free');

  // what counts as pending
  const at = Date.now(), body = (e, sub) => ({ request_date_ms: at, subscriber: rcSubscriber(e, sub) });
  assert.equal(readSubscriber(body({ expires_date: iso(at - 20 * MIN) })).pending, true);
  assert.equal(readSubscriber(body({ expires_date: iso(at + 20 * MIN) })).pending, false, 'still paid: not pending');
  assert.equal(readSubscriber(body({ expires_date: iso(at - DAY) })).pending, false, 'a day past: over');
  assert.equal(readSubscriber(body({ expires_date: iso(at - 20 * MIN) }, { unsubscribe_detected_at: iso(at - DAY) })).pending, false);
  assert.equal(readSubscriber(body({ expires_date: iso(at - 20 * MIN) }, { billing_issues_detected_at: iso(at - DAY) })).pending, false);
  assert.equal(readSubscriber(body({ expires_date: iso(at - 20 * MIN), product_identifier: 'gone' })).pending, false, 'no subscription entry to read "still set to renew" from');
  assert.equal(readSubscriber(body({ expires_date: iso(at - 3 * DAY), grace_period_expires_date: iso(at + DAY) }, { billing_issues_detected_at: iso(at - 3 * DAY) })).pending, false, 'a grace period is paid time, not a pending renewal');
});

test('sync-plan: without the RevenueCat key, or when RevenueCat is down, the plan is returned unchanged', async () => {
  const { syncPlan } = await load('revenuecat.js');
  for (const w of [fakeStore({ tokens: { t: U } }), fakeStore({ tokens: { t: U }, secrets: { REVENUECAT_API_KEY: 'sk_test' }, revenuecatDown: true })]) {
    const r = await syncPlan({ env: w.env, fetch: w.fetch, authorization: 'Bearer t' });
    assert.deepEqual(r, { status: 200, body: { plan: 'trial', trial_ends: w.profiles[U].trial_ends, pro_until: null, pro_source: null, store: null } });
    assert.equal(w.calls.length, 0);
  }
});

// Supabase is retiring the old "anon" and "service_role" keys. A function is handed the new ones as JSON
// lists; when the old ones are switched off, the old variables are empty or hold a key that no longer works.
test('the functions reach the database with Supabase\'s new keys, and with the old ones where there are no new ones', async () => {
  const { projectKey } = await load('secret.js');
  const env = o => k => o[k] || '';
  assert.equal(projectKey(env({ SUPABASE_SERVICE_ROLE_KEY: 'old' }), 'secret'), 'old');
  assert.equal(projectKey(env({ SUPABASE_ANON_KEY: 'old-anon', SUPABASE_SERVICE_ROLE_KEY: 'old' }), 'publishable'), 'old-anon');
  assert.equal(projectKey(env({ SUPABASE_SERVICE_ROLE_KEY: 'dead', SUPABASE_SECRET_KEYS: '{"other":"sb_secret_2","default":"sb_secret_1"}' }), 'secret'), 'sb_secret_1', 'the new key wins, and "default" among several');
  assert.equal(projectKey(env({ SUPABASE_SECRET_KEYS: '{"server":"sb_secret_2"}' }), 'secret'), 'sb_secret_2', 'no key named default: the first one');
  assert.equal(projectKey(env({ SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_1"}', SUPABASE_SECRET_KEYS: '{"default":"sb_secret_1"}' }), 'publishable'), 'sb_publishable_1');
  for (const odd of ['not json', '[]', '{}', '{"default":""}', '{"default":5}', '"text"', 'null'])
    assert.equal(projectKey(env({ SUPABASE_SECRET_KEYS: odd, SUPABASE_SERVICE_ROLE_KEY: 'old' }), 'secret'), 'old', 'an unreadable list falls back to the old key: ' + odd);
  assert.equal(projectKey(env({}), 'secret'), '');

  // a project without the old keys (the stand-ins below only accept 'svc' for the database and 'anon' for sign-in)
  const fresh = { SUPABASE_SERVICE_ROLE_KEY: '', SUPABASE_ANON_KEY: '', SUPABASE_SECRET_KEYS: '{"default":"svc"}', SUPABASE_PUBLISHABLE_KEYS: '{"default":"anon"}' };
  // ...and one where the old variables still hold keys that were switched off
  const dead = { ...fresh, SUPABASE_SERVICE_ROLE_KEY: 'switched-off', SUPABASE_ANON_KEY: 'switched-off' };
  const { handleWebhook, syncPlan } = await load('revenuecat.js');
  const { sendDue } = await load('reminders.js');
  for (const keys of [fresh, dead]) {
    const until = iso(Date.now() + 30 * DAY);
    const w = fakeStore({ secrets: { ...keys, REVENUECAT_API_KEY: 'sk_test' }, tokens: { t: V }, subscribers: { [V]: rcSubscriber({ expires_date: until }) } });
    const hook = await handleWebhook({ env: w.env, fetch: w.fetch, authorization: 'hook-secret', payload: { event: rcEvent('INITIAL_PURCHASE') } });
    assert.deepEqual(hook, { status: 200, body: { type: 'INITIAL_PURCHASE', updated: 1 } });
    assert.equal(w.profiles[U].plan, 'pro');
    const mine = await syncPlan({ env: w.env, fetch: w.fetch, authorization: 'Bearer t' });
    assert.deepEqual([mine.status, mine.body.plan, mine.body.pro_until], [200, 'pro', until]);
    const r = fakeWorld([ROW], () => r.reply(200, { messages: [{ id: 'wamid.x' }] }), keys);
    assert.deepEqual(await sendDue({ env: r.env, fetch: r.fetch }), { due: 1, sent: 1, failed: 0, retry: 0, skipped: 0, limited: 0 });
  }
});

// RevenueCat's "Send test event" is the owner's only check of the webhook before real purchases.
test('store webhook: the test event is green only when the function can really reach the database', async () => {
  const { handleWebhook } = await load('revenuecat.js');
  const test = { api_version: '1.0', event: rcEvent('TEST', { environment: 'SANDBOX', app_user_id: 'test-user', aliases: [] }) };
  const w = fakeStore();
  const ok = await handleWebhook({ env: w.env, fetch: w.fetch, authorization: 'hook-secret', payload: test });
  assert.deepEqual(ok, { status: 200, body: { ignored: 'TEST', database: 'reached' } });
  assert.deepEqual(w.calls.map(c => [c.p_user, c.p_type, c.p_until]), [['00000000-0000-0000-0000-000000000000', 'TEST', null]], 'asked with an account that cannot exist');
  assert.deepEqual(Object.values(w.profiles).map(p => p.plan), ['trial', 'free', 'pro'], 'nothing changed');
  // the wrong password is still refused first
  assert.equal((await handleWebhook({ env: w.env, fetch: w.fetch, authorization: 'wrong', payload: test })).status, 401);
  // no database key at all
  const none = fakeStore({ secrets: { SUPABASE_SERVICE_ROLE_KEY: '', SUPABASE_ANON_KEY: '' } });
  const never = async () => { throw new Error('nothing to ask without a key'); };
  let r = await handleWebhook({ env: none.env, fetch: never, authorization: 'hook-secret', payload: test });
  assert.equal(r.status, 500); assert.match(r.body.error, /database key/);
  // a key the database refuses, and a database that does not have apply_store_event yet (schema.sql not run)
  for (const status of [401, 404]) {
    r = await handleWebhook({ env: w.env, fetch: async () => ({ ok: false, status, json: async () => ({}) }), authorization: 'hook-secret', payload: test });
    assert.equal(r.status, 500, 'the database answered ' + status);
    assert.match(r.body.error, new RegExp('password is right.*apply_store_event failed: ' + status));
  }
});

test('secrets are compared whole', async () => {
  const { sameSecret } = await load('secret.js');
  assert.equal(await sameSecret('hook-secret', 'hook-secret'), true);
  for (const wrong of ['hook-secre', 'hook-secret ', 'Hook-secret', '', undefined]) assert.equal(await sameSecret(wrong, 'hook-secret'), false);
  assert.equal(await sameSecret('', ''), false, 'an empty secret never matches');
});
