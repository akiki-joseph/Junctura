// The app outside Lebanon: phone numbers, the practice's time zone, money, dates, names, the language of messages to
// clients, tax on invoices, and the layer that lets the screens be translated. Each part is also checked for a practice
// that used the app before any of this existed: its saved data has no country and must behave exactly as it did.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { openApp, startDemo, signUp, fakeServer, closeBrowser } = require('./helpers');

after(closeBrowser);

// what the previous version of the app had saved for a Lebanese practice (no country, no number length, no currency code)
const OLD_DATA = {
  v: 1,
  settings: { therapist: 'Karim Haddad', currency: '$', cc: '961', startHour: 8, endHour: 20, slot: 45, weekStart: 1, clock: '12', theme: 'auto', pinHash: '', autoLock: true, onboarded: true, lastBackup: '2099-01-01',
    remindBefore: '60', goal: 0, remindMode: 'sms', smsAsked: false, calSync: false, calId: '', calName: '', notifAsked: false, lastPlace: '',
    reminder: 'Hello {name}, just a reminder of your physiotherapy session {day} at {time}. See you soon!', autoRemind: false, autoBefore: 'eve', tz: 'Asia/Beirut', orphansDone: true },
  places: [{ id: 'own', name: 'Private (no clinic)', cut: 0, fee: 0, own: true }, { id: 'p1', name: 'Hamra Physio Center', cut: 30, fee: 15 }],
  calTrash: [],
  services: [{ id: 's1', name: 'Physiotherapy session', price: 30, duration: 45, color: '#5b4bff' }],
  clients: [{ id: 'c1', name: 'Maya Khoury', phone: '71 230 914', createdAt: '2026-01-05' }, { id: 'c2', name: 'José Álvarez', phone: '03 123 456', createdAt: '2026-01-05' }],
  appts: [{ id: 'a1', clientId: 'c1', serviceId: 's1', placeId: 'own', kind: 'private', date: '2026-01-10', time: '10:00', duration: 45, price: 30, cut: 0, cutPct: 0, cost: 0, status: 'done', paid: true, method: 'Cash', notes: '', createdAt: '2026-01-05' },
    { id: 'a2', clientId: 'c1', serviceId: 's1', placeId: 'p1', kind: 'private', date: '2026-01-12', time: '14:30', duration: 45, price: 33.333, cut: 9.9999, cutPct: 30, cost: 0, status: 'done', paid: false, method: 'Cash', notes: '', createdAt: '2026-01-05' }],
  expenses: [{ id: 'e1', date: '2026-01-03', amount: 12.5, category: 'Supplies', note: 'Tape' }], notes: [], measures: [], waitlist: [], rev: 7,
};
// puts saved data on the phone before the app starts (once: a reload must find what the app itself saved)
const seed = data => ({ 'physiodesk.v1': JSON.stringify(data) });
const old = (patch = {}, opts = {}) => openApp({ ...opts, store: seed({ ...OLD_DATA, settings: { ...OLD_DATA.settings, ...patch } }) });
const serverRule = () => import(pathToFileURL(path.join(__dirname, '..', 'supabase', 'functions', '_shared', 'reminders.js')).href);

// ---------------------------------------------------------------- phone numbers

test('the country table covers the world and holds what a number needs', async () => {
  const { page, errors, ctx } = await openApp();
  const r = await page.evaluate(() => {
    const names = new Intl.DisplayNames('en', { type: 'region' }), bad = [];
    for (const [code, [name, cc, nsn, trunk, cur]] of Object.entries(REGIONS)) {
      if (!/^[A-Z]{2}$/.test(code) || names.of(code) === code) bad.push(code + ' is not a country code');
      if (!name || !/^\d{1,3}$/.test(cc) || !(nsn >= 4 && nsn <= 13) || !/^\d{0,2}$/.test(trunk) || !/^[A-Z]{3}$/.test(cur)) bad.push(code + ' has an odd row');
      try { new Intl.NumberFormat('en', { style: 'currency', currency: cur }).format(1); } catch (e) { bad.push(code + ' currency ' + cur); }
    }
    const pick = c => REGIONS[c].slice(1).join('|');
    return { n: Object.keys(REGIONS).length, bad, rows: Object.fromEntries(['LB', 'US', 'CA', 'GB', 'FR', 'DE', 'ES', 'IT', 'IN', 'RU', 'BR', 'MX', 'JP', 'AU', 'AE', 'SA', 'EG', 'NG', 'ZA', 'HU', 'KW', 'CN'].map(c => [c, pick(c)])),
      zones: ['Asia/Beirut', 'Europe/Madrid', 'America/New_York', 'America/Los_Angeles', 'Asia/Kolkata', 'Asia/Calcutta', 'Europe/Kyiv', 'America/Argentina/Buenos_Aires', 'Australia/Sydney', 'Africa/Lagos', 'Asia/Dubai', 'Europe/Vaduz', 'Pacific/Fiji', 'Nowhere/None'].map(z => z + '=' + tzCountry(z)).join(' ') };
  });
  assert.deepEqual(r.bad, []);
  assert.ok(r.n >= 245, r.n + ' countries and territories');
  assert.deepEqual(r.rows, { LB: '961|8|0|USD', US: '1|10|1|USD', CA: '1|10|1|CAD', GB: '44|10|0|GBP', FR: '33|9|0|EUR', DE: '49|11|0|EUR', ES: '34|9||EUR', IT: '39|10||EUR', IN: '91|10|0|INR', RU: '7|10|8|RUB',
    BR: '55|11|0|BRL', MX: '52|10||MXN', JP: '81|10|0|JPY', AU: '61|9|0|AUD', AE: '971|9|0|AED', SA: '966|9|0|SAR', EG: '20|10|0|EGP', NG: '234|10|0|NGN', ZA: '27|9|0|ZAR', HU: '36|9|06|HUF', KW: '965|8||KWD', CN: '86|11|0|CNY' });
  assert.equal(r.zones, 'Asia/Beirut=LB Europe/Madrid=ES America/New_York=US America/Los_Angeles=US Asia/Kolkata=IN Asia/Calcutta=IN Europe/Kyiv=UA America/Argentina/Buenos_Aires=AR Australia/Sydney=AU Africa/Lagos=NG Asia/Dubai=AE Europe/Vaduz=LI Pacific/Fiji=FJ Nowhere/None=');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a number written the local way becomes the right international number, and the server agrees for every country', async () => {
  const { waNumber } = await serverRule();
  const { page, errors, ctx } = await openApp();
  const at = (country, phone) => page.evaluate(([c, p]) => { setCountry(S.settings, c); return waNum(p); }, [country, phone]);
  const cases = [
    ['US', '(415) 555-0123', '14155550123'], ['US', '1 415 555 0123', '14155550123'], ['US', '+1 (415) 555-0123', '14155550123'], ['CA', '604-555-0199', '16045550199'],
    ['ES', '612 345 678', '34612345678'], ['ES', '+34 612 345 678', '34612345678'], ['ES', '0034 612 345 678', '34612345678'],
    ['IN', '98765 43210', '919876543210'], ['IN', '098765 43210', '919876543210'],
    ['GB', '07700 900123', '447700900123'], ['GB', '7700 900123', '447700900123'],
    ['RU', '8 916 123-45-67', '79161234567'], ['RU', '916 123-45-67', '79161234567'],
    ['IT', '333 123 4567', '393331234567'], ['IT', '06 1234 5678', '390612345678'],
    ['HU', '06 30 123 4567', '36301234567'], ['FR', '06 12 34 56 78', '33612345678'], ['DE', '0151 23456789', '4915123456789'],
    ['BR', '(11) 91234-5678', '5511912345678'], ['MX', '55 1234 5678', '525512345678'], ['AU', '0412 345 678', '61412345678'],
    ['AE', '050 123 4567', '971501234567'], ['EG', '010 1234 5678', '201012345678'], ['NG', '0803 123 4567', '2348031234567'],
    ['LB', '03 123 456', '9613123456'], ['LB', '70 123 456', '96170123456'], ['LB', '+33 6 12 34 56 78', '33612345678'],
    ['ES', '+1 415 555 0123', '14155550123'],   // a client from another country, written with its code
    ['MC', '06 12 34 56 78', '377612345678'], ['MC', '6 12 34 56 78', '377612345678'],   // Monaco's mobiles are written with a 0 (WW-7)
    ['LT', '0 612 34567', '37061234567'], ['LT', '8 612 34567', '37061234567'], ['BY', '(029) 123-45-67', '375291234567'], ['BY', '80 29 123 45 67', '375291234567'],   // the newer 0 beside the old 8 / 80 (WW-7)
  ];
  for (const [c, p, want] of cases) assert.equal(await at(c, p), want, c + ' ' + p);
  // every country, many ways of writing a number: the app and the server never disagree
  const all = await page.evaluate(() => {
    const shapes = ['612 345 678', '(415) 555-0123', '0612345678', '8 916 123-45-67', '06 30 123 4567', '1 415 555 0123', '+44 7700 900123', '0044 7700 900123', '70 123 456', '98765 43210', '123', '', '80 29 123 45 67', '12345678901234'];
    const out = [];
    for (const c of COUNTRY_LIST) { setCountry(S.settings, c); for (const p of shapes) out.push([S.settings.cc, S.settings.nsn, S.settings.trunk, p, waNum(p)]); }
    return out;
  });
  assert.ok(all.length > 3000);
  // (an Argentine account is compared in the test after the next one)
  for (const [cc, nsn, trunk, p, got] of all) if (cc !== '54') assert.equal(got, waNumber(p, cc, nsn, trunk), `cc ${cc}, length ${nsn}, prefix "${trunk}", number "${p}"`);
  // data from before countries were asked: no length and no prefix saved, on the phone and on the server
  const legacy = await page.evaluate(() => { delete S.settings.nsn; delete S.settings.trunk; S.settings.country = ''; S.settings.cc = '961';
    return ['03 123 456', '70 123 456', '+961 3 123 456', '00961 70 123 456', '4155550123', '01 234 567'].map(p => [p, waNum(p)]); });
  assert.deepEqual(legacy.map(x => x[1]), ['9613123456', '96170123456', '9613123456', '96170123456', '4155550123', '9611234567']);
  for (const [p, got] of legacy) assert.equal(got, waNumber(p, '961', undefined, undefined), p);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a number typed with Arabic or Persian digits is the same number: WhatsApp, the hint, the call link, the search and what is saved', async () => {
  const { waNumber } = await serverRule();
  const { page, errors, ctx } = await openApp({ tz: 'Asia/Riyadh', locale: 'ar-SA' });
  await page.fill('#o-name', 'Noura Al-Harbi');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  const st = await page.evaluate(() => ({ cc: S.settings.cc, nsn: S.settings.nsn, trunk: S.settings.trunk }));
  assert.equal(st.cc, '966');
  const AR = '٠٥٠١٢٣٤٥٦٧', FA = '۰۵۰۱۲۳۴۵۶۷';
  for (const p of [AR, FA, '٠٥٠ 123 4567', '+٩٦٦ ٥٠ ١٢٣ ٤٥٦٧', '٠٠٩٦٦ ٥٠ ١٢٣ ٤٥٦٧', '050 123 4567']) {
    assert.equal(await page.evaluate(p => waNum(p), p), '966501234567', p);
    assert.equal(waNumber(p, st.cc, st.nsn, st.trunk), '966501234567', 'the server reads ' + p + ' the same way');
    assert.match(await page.evaluate(p => phoneHint(p), p), /^WhatsApp: \+966 501 234 567$/, p);
  }
  assert.equal(await page.evaluate(p => telHref(p), AR), 'tel:0501234567');
  assert.equal(await page.evaluate(p => waHref(p, ''), FA), 'https://wa.me/966501234567');
  // a calling code typed that way in Settings counts too
  assert.equal(await page.evaluate(p => { const cc = S.settings.cc; S.settings.cc = '٩٦٦'; const n = waNum(p); S.settings.cc = cc; return n; }, AR), '966501234567');
  // the client form: the line under the field shows the number, and the number is saved in digits every phone, SMS and older copy reads
  await page.evaluate(() => { go('clients'); ACT.newClient(); });
  await page.waitForTimeout(400);
  await page.fill('#c-name', 'Huda Saleh');
  await page.fill('#c-phone', AR);
  assert.equal(await page.isHidden('#c-phone-prev'), false);
  assert.equal(await page.textContent('#c-phone-prev'), 'WhatsApp: +966 501 234 567');
  await page.click('form[data-form=client] button[type=submit]');
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => S.clients.find(c => c.name === 'Huda Saleh').phone), '0501234567');
  // the same for a new client typed in the appointment form, the waitlist and the therapist's own number
  await page.evaluate(() => ACT.newAppt({ dataset: {} }));
  await page.waitForTimeout(450);
  await page.fill('#f-client', 'Omar New');
  await page.fill('#f-phone', '٠٥٥ ٥٥٥ ١٢٣٤');
  await page.click('.modal form[data-form=appt] button[type=submit]');
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => S.clients.find(c => c.name === 'Omar New').phone), '055 555 1234');
  await page.evaluate(([p]) => { const fd = new FormData(); fd.set('name', 'On The List'); fd.set('phone', p); fd.set('pref', 'Any time'); fd.set('note', ''); FORMS.wait({ dataset: {} }, fd); }, [FA]);
  assert.equal(await page.evaluate(() => S.waitlist.find(w => w.name === 'On The List').phone), '0501234567');
  await page.evaluate(() => { if (stack.length) closeModal(); go('setup'); });
  await page.waitForTimeout(500);
  await page.fill('#set-docPhone', AR);
  await page.dispatchEvent('#set-docPhone', 'change');
  assert.equal(await page.evaluate(() => S.settings.docPhone), '0501234567');
  // a number saved that way before this version is left as it is, and works: the chat opens and typing its digits finds the client
  await page.evaluate(p => { S.clients.push({ id: 'cOld', name: 'Saved Before', phone: p }); save(); go('clients'); }, AR);
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => waHref(getClient('cOld').phone, '')), 'https://wa.me/966501234567');
  await page.fill('#client-q', '0501');
  await page.waitForTimeout(300);
  assert.deepEqual((await page.$$eval('#app .list .row b, #app .list b', b => b.map(x => x.textContent))).filter(n => /Saved Before|Huda Saleh|Omar New/.test(n)).sort(), ['Huda Saleh', 'Saved Before']);
  assert.equal(await page.evaluate(() => getClient('cOld').phone), AR, 'the stored number was not rewritten');
  assert.deepEqual(errors, []);
  await ctx.close();
});

// Argentina (WW-1): WhatsApp wants 54, then 9, then area code and number, without the 15 dialled inside the country.
const AR_CASES = [
  ['011 15-2345-6789', '5491123456789'], ['11 2345-6789', '5491123456789'], ['9 11 2345 6789', '5491123456789'],
  ['0351 15 234 5678', '5493512345678'], ['351 234 5678', '5493512345678'], ['02966 15 41 2345', '5492966412345'],
  ['+54 9 11 2345-6789', '5491123456789'], ['+54 11 15 2345 6789', '5491123456789'], ['+54 11 2345 6789', '5491123456789'], ['0054 9 351 234 5678', '5493512345678'],
  ['+54 9 2966 41-2345', '5492966412345'], ['54 9 11 2345 6789', '5491123456789'],
];
const AR_SHAPES = ['612 345 678', '(415) 555-0123', '0612345678', '8 916 123-45-67', '06 30 123 4567', '1 415 555 0123', '+44 7700 900123', '0044 7700 900123', '70 123 456', '98765 43210', '123', '', '80 29 123 45 67', '12345678901234', '+54 341 15 123 4567', '0341 15 123 4567'];

test('Argentina: a mobile written the local way, with or without 0 and 15, becomes the number WhatsApp can use, and no other country’s number changes', async () => {
  const { page, errors, ctx } = await openApp({ tz: 'America/Argentina/Buenos_Aires', locale: 'es-AR' });
  assert.deepEqual(await page.evaluate(() => [S.settings.country, S.settings.cc, S.settings.nsn, S.settings.trunk]), ['AR', '54', 11, '0']);
  const got = await page.evaluate(L => L.map(([p]) => { const i = phoneInfo(p); return [p, waNum(p), i.n, i.ok, phoneHint(p)]; }), AR_CASES);
  for (const [i, [p, n, n2, ok, hint]] of got.entries()) {
    assert.equal(n, AR_CASES[i][1], p); assert.equal(n2, n);
    assert.equal(ok, true, p + ' is shown as a good number'); assert.match(hint, /^WhatsApp: \+54 9/, p);
  }
  assert.equal(await page.evaluate(() => waHref('011 15-2345-6789')), 'https://wa.me/5491123456789');
  // a client from Argentina in another country's practice, written with the country code
  assert.deepEqual(await page.evaluate(() => { setCountry(S.settings, 'ES'); return ['+54 11 15 2345 6789', '0054 351 234 5678', '612 345 678', '54 123 456'].map(p => waNum(p)); }),
    ['5491123456789', '5493512345678', '34612345678', '3454123456']);
  // nothing changes for data from before countries were asked (no length and no prefix saved), nor for other countries
  assert.deepEqual(await page.evaluate(() => { delete S.settings.nsn; delete S.settings.trunk; S.settings.country = ''; S.settings.cc = '961';
    return ['03 123 456', '70 123 456', '54 123 456', '+961 3 123 456', '054 123 45', '5491123456789', '541123456789', '0054 11 2345 6789'].map(p => waNum(p)); }),
    ['9613123456', '96170123456', '96154123456', '9613123456', '9615412345', '5491123456789', '541123456789', '5491123456789']);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Argentina: an automatic reminder from the server goes to the same number as one sent from the app', async () => {
  const { waNumber } = await serverRule();
  const { page, errors, ctx } = await openApp();
  const rows = await page.evaluate(L => { setCountry(S.settings, 'AR'); const s = S.settings; return L.map(p => [s.cc, s.nsn, s.trunk, p, waNum(p)]); }, [...AR_CASES.map(x => x[0]), ...AR_SHAPES]);
  assert.deepEqual(errors, []);
  await ctx.close();
  // ar() in www/index.html and ar() in supabase/functions/_shared/reminders.js are one rule
  for (const [cc, nsn, trunk, p, got] of rows) assert.equal(waNumber(p, cc, nsn, trunk), got, `number "${p}"`);
  assert.equal(waNumber('+54 11 15 2345 6789', '961', undefined, undefined), '5491123456789');
});

test('a new install in Spain: country and currency are offered from the phone, and every phone field shows the number WhatsApp gets', async () => {
  const { page, errors, ctx } = await openApp({ tz: 'Europe/Madrid', locale: 'es-ES' });
  assert.equal(await page.$eval('#o-country', e => e.value), 'ES', 'the country picker is in the welcome sheet, set from the time zone');
  assert.equal(await page.$eval('#o-cur', e => e.value), 'EUR');
  assert.equal(await page.$eval('#o-price', e => e.value), '', 'no Lebanese price is filled in');
  assert.equal(await page.isChecked('#o-clinic'), false, 'working for yourself is the starting point');
  await page.fill('#o-name', 'Lucía Pérez');
  await page.fill('#o-price', '45');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  const s = await page.evaluate(() => ({ ...S.settings, places: S.places.map(p => p.id).join(), prices: S.services.map(v => v.price).join() }));
  assert.equal([s.country, s.cc, s.nsn, s.trunk, s.currencyCode, s.clock, s.weekStart, s.tz, s.msgLang].join('|'), 'ES|34|9||EUR|24|1|Europe/Madrid|es');
  assert.equal(s.places, 'own', 'no clinic was made up');
  assert.equal(s.prices, '45,45,45,45');
  assert.equal(await page.evaluate(() => money(1234.5) + ' ' + money(45) + ' ' + money(-5) + ' ' + moneyShort(123456)), '1234,50 € 45 € −5 € 123,5k €');
  // client form: the line under the phone field follows what is typed
  await page.evaluate(() => { go('clients'); ACT.newClient(); });
  await page.waitForTimeout(400);
  assert.equal(await page.isHidden('#c-phone-prev'), true, 'nothing typed, nothing shown');
  await page.fill('#c-phone', '612 345 678');
  assert.equal(await page.textContent('#c-phone-prev'), 'WhatsApp: +34 612 345 678');
  await page.fill('#c-phone', '+1 (415) 555-0123');
  assert.equal(await page.textContent('#c-phone-prev'), 'WhatsApp: +1 415 555 0123');
  await page.fill('#c-phone', '34 612 345 678 99');
  assert.match(await page.textContent('#c-phone-prev'), /^Check this number/, 'a number that cannot be right is pointed out');
  await page.fill('#c-phone', '612 345 678');
  await page.fill('#c-name', 'Carmen Ruiz');
  await page.click('.modal button[type=submit]');
  await page.waitForTimeout(500);
  // booking form (new client) and the documents phone in Settings
  await page.evaluate(() => ACT.newAppt({ dataset: {} }));
  await page.waitForTimeout(400);
  await page.fill('#f-client', 'Pablo Gil');
  await page.fill('#f-phone', '699 111 222');
  assert.equal(await page.textContent('#f-phone-prev'), 'WhatsApp: +34 699 111 222');
  await page.evaluate(() => closeModal(() => go('setup')));
  await page.waitForTimeout(500);
  await page.fill('#set-docPhone', '911 234 567');
  assert.equal(await page.textContent('#set-docPhone-prev'), 'WhatsApp: +34 911 234 567');
  assert.equal(await page.$eval('#set-country', e => e.value), 'ES', 'the country can be changed in Settings');
  assert.equal(await page.$('#set-cc'), null, 'the separate country-code field is gone once a country is chosen');
  // the reminder link goes to the Spanish number
  const href = await page.evaluate(() => { const c = S.clients.find(x => x.name === 'Carmen Ruiz'); return waHref(c.phone, 'x'); });
  assert.equal(href, 'https://wa.me/34612345678?text=x');
  // another country in Settings: the code follows, the currency too while the user has not picked one
  await page.selectOption('#set-country', 'MX');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => [S.settings.cc, S.settings.nsn, S.settings.trunk, S.settings.currencyCode, waNum('55 1234 5678')].join('|')), '52|10||MXN|525512345678');
  await page.selectOption('#set-currencyCode', 'USD');
  await page.waitForTimeout(300);
  await page.selectOption('#set-country', 'ES');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => S.settings.cc + '|' + S.settings.currencyCode), '34|USD', 'a currency the user picked stays');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('an existing practice: nothing changes until the country is confirmed, and the suggestion shows once', async () => {
  const { page, errors, ctx } = await old();
  const before = await page.evaluate(() => ({ keys: Object.keys(S.settings).sort().join(), n: [waNum('03 123 456'), waNum('70 123 456'), waNum('4155550123')].join(), money: [money(30), money(1234.5), money(-5), moneyShort(123456), moneyShort(45000)].join(' '),
    date: fmtD('2026-12-10') + ' | ' + fmtD('2026-12-10', { day: 'numeric', month: 'short', year: 'numeric' }) + ' | ' + fmtT('14:30'), places: S.places.length, svc: S.services[0].name, a2: S.appts.find(a => a.id === 'a2').price + '/' + S.appts.find(a => a.id === 'a2').cut }));
  assert.equal(before.keys, Object.keys(OLD_DATA.settings).sort().join(), 'no setting was added or changed just by starting the new version');
  assert.equal(before.n, '9613123456,96170123456,4155550123');
  assert.equal(before.money, '$30 $1,234.50 −$5 $123.50k $45k');
  assert.equal(before.date, 'Thu 10 Dec | 10 Dec 2026 | 2:30 pm');
  assert.equal(before.places + before.svc, '2Physiotherapy session');
  assert.equal(before.a2, '33.333/9.9999', 'stored amounts are never rounded again');
  assert.equal(await page.$('.modal'), null, 'no welcome sheet for someone who already uses the app');
  const banner = await page.textContent('#country-banner');
  assert.match(banner, /Is your practice in Lebanon\?/);
  assert.match(banner, /Nothing you saved changes/);
  // the old reminder wording is still what goes out
  const text = await page.evaluate(() => reminderText({ clientId: 'c1', placeId: 'own', date: addDays(today(), 1), time: '10:00' }));
  assert.equal(text, 'Hello Maya, just a reminder of your physiotherapy session tomorrow at 10:00 am. See you soon!');
  await page.click('[data-act=countryYes]');
  await page.waitForTimeout(400);
  assert.equal(await page.$('#country-banner'), null);
  const after = await page.evaluate(() => ({ s: [S.settings.country, S.settings.cc, S.settings.nsn, S.settings.trunk, S.settings.currency, S.settings.currencyCode || '', S.settings.clock, S.settings.weekStart].join('|'),
    n: [waNum('03 123 456'), waNum('70 123 456')].join(), money: money(1234.5), date: fmtD('2026-12-10') }));
  assert.equal(after.s, 'LB|961|8|0|$||12|1');
  assert.equal(after.n + ' ' + after.money + ' ' + after.date, '9613123456,96170123456 $1,234.50 Thu 10 Dec', 'confirming Lebanon changes nothing else');
  await page.reload();
  await page.waitForTimeout(600);
  assert.equal(await page.$('#country-banner'), null);
  assert.equal(await page.evaluate(() => S.settings.country), 'LB');
  await ctx.close();

  // "Not now" is remembered too, and the old country-code field keeps working
  const b = await old();
  await b.page.click('[data-act=countryLater]');
  await b.page.waitForTimeout(300);
  await b.page.reload();
  await b.page.waitForTimeout(600);
  assert.equal(await b.page.$('#country-banner'), null, 'dismissed for good');
  assert.equal(await b.page.evaluate(() => S.settings.country || ''), '');
  await b.page.evaluate(() => go('setup'));
  await b.page.waitForTimeout(400);
  assert.equal(await b.page.$eval('#set-cc', e => e.value), '961');
  assert.equal(await b.page.$eval('#set-currency', e => e.value), '$');
  assert.equal(await b.page.$eval('#set-country', e => e.value), '', 'the picker waits for a choice');
  // a practice abroad that had set its code by hand is offered the country that code belongs to, not where the phone is
  assert.equal(await b.page.evaluate(() => { S.settings.cc = '33'; return suggestCountry(); }), 'FR');
  assert.deepEqual([...errors, ...b.errors], []);
  await b.ctx.close();
});

test('a phone that gives no hint of the country: nothing is assumed, and the app asks', async () => {
  const { page, errors, ctx } = await openApp({ tz: 'Etc/UTC', locale: 'en' });
  assert.equal(await page.$eval('#o-country', e => e.value), '', 'no country is picked for the user');
  assert.equal(await page.evaluate(() => [S.settings.country || '', S.settings.cc, S.settings.currencyCode].join('|')), '||');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  // no code is put in front of a local number, and the phone field says why
  assert.equal(await page.evaluate(() => waNum('612 345 678') + '|' + waNum('+34 612 345 678')), '612345678|34612345678');
  assert.match(await page.evaluate(() => phoneHint('612 345 678')), /^No country code is added yet\. Choose your country in Settings/);
  assert.equal(await page.evaluate(() => phoneHint('+34 612 345 678')), 'WhatsApp: +34 612 345 678');
  assert.match(await page.textContent('#country-banner'), /Where is your practice\?/);
  await page.click('[data-act=countryPick]');
  await page.waitForTimeout(300);
  await page.selectOption('#pick-country', 'FR');
  await page.click('[data-act=countrySave]');
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => [S.settings.country, S.settings.cc, S.settings.nsn, S.settings.trunk, S.settings.currencyCode, waNum('06 12 34 56 78'), money(1234.5)].join('|')), 'FR|33|9|0|EUR|33612345678|1\u202f234,50\u00a0€');
  assert.equal(await page.$('#country-banner'), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the welcome sheet for an account from before: its clinic, sign and prices are shown as they are and stay', async () => {
  const { page, errors, ctx } = await openApp({ store: seed({ ...OLD_DATA, clients: [], appts: [], expenses: [], settings: { ...OLD_DATA.settings, onboarded: false } }) });
  assert.equal(await page.$eval('#o-country', e => e.value), 'LB', 'offered from the saved calling code');
  assert.match(await page.$eval('#o-cur', e => e.selectedOptions[0].textContent), /My own sign: \$/);
  assert.equal(await page.isChecked('#o-clinic'), true);
  assert.equal(await page.$eval('#o-place', e => e.value) + '|' + await page.$eval('#o-cut', e => e.value) + '|' + await page.$eval('#o-fee', e => e.value) + '|' + await page.$eval('#o-price', e => e.value), 'Hamra Physio Center|30|15|30');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  const s = await page.evaluate(() => ({ set: [S.settings.country, S.settings.cc, S.settings.currency, S.settings.currencyCode || '', S.settings.clock, S.settings.weekStart, S.settings.dateFmt || '', S.settings.ww || ''].join('|'), p: JSON.stringify(S.places[1]), svc: JSON.stringify(S.services), m: money(30) }));
  assert.equal(s.set, 'LB|961|$||12|1||');
  assert.equal(s.p, JSON.stringify(OLD_DATA.places[1]));
  assert.equal(s.svc, JSON.stringify(OLD_DATA.services));
  assert.equal(s.m, '$30');
  assert.deepEqual(errors, []);
  await ctx.close();
});

// ---------------------------------------------------------------- time zone

test('the practice time zone is set once and stays when the phone travels; a notice offers to switch', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => S.settings.tz), 'Asia/Beirut', 'taken from the phone when there was none');
  assert.equal(await page.$('#tz-banner'), null);
  assert.equal(await page.evaluate(() => tzCity('Asia/Calcutta') + '|' + tzCity('America/Argentina/Buenos_Aires') + '|' + tzName('Asia/Saigon')), 'Kolkata|Buenos Aires|Asia/Ho Chi Minh', 'places are called by their name of today');
  // the practice is in Dubai; this phone is (still) on Beirut time
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(400);
  await page.selectOption('#set-tz', 'Asia/Dubai');
  await page.waitForTimeout(3600);
  const main = async () => (await fakeServer(page)).records.find(r => r.kind === 'settings').data;
  assert.equal((await main()).tz, 'Asia/Dubai');
  await page.reload();
  await page.waitForTimeout(1500);
  await page.evaluate(() => cloudSync());
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => S.settings.tz), 'Asia/Dubai', 'starting the app elsewhere no longer overwrites it');
  assert.equal((await main()).tz, 'Asia/Dubai', 'nor does a sync');
  await page.evaluate(() => go('today'));
  await page.waitForTimeout(300);
  const note = await page.textContent('#tz-banner');
  assert.match(note, /Your phone is on Beirut time/);
  assert.match(note, /stay on Dubai time/);
  assert.match(note, /follow the phone’s clock/);
  await page.click('[data-act=tzKeep]');
  await page.waitForTimeout(300);
  assert.equal(await page.$('#tz-banner'), null);
  await page.reload();
  await page.waitForTimeout(1500);
  assert.equal(await page.$('#tz-banner'), null, 'kept: not asked again for the same place');
  assert.equal(await page.evaluate(() => S.settings.tz), 'Asia/Dubai');
  // asked again after the choice is cleared; switching makes the phone's zone the practice's
  await page.evaluate(() => { S.settings.tzSeen = ''; save(); render(); });
  await page.click('[data-act=tzSwitch]');
  await page.waitForTimeout(3600);
  assert.equal(await page.evaluate(() => S.settings.tz), 'Asia/Beirut');
  assert.equal((await main()).tz, 'Asia/Beirut');
  assert.equal(await page.$('#tz-banner'), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

// ---------------------------------------------------------------- money, dates, clock, week

test('money follows the currency: no decimals for yen, three for dinars, and new amounts are rounded to match', async () => {
  const kw = await openApp({ tz: 'Asia/Kuwait', locale: 'en-GB' });
  await kw.page.fill('#o-name', 'Sara');
  await kw.page.check('#o-clinic');
  await kw.page.fill('#o-place', 'Salmiya Rehab');
  await kw.page.fill('#o-cut', '30');
  await kw.page.fill('#o-fee', '7.5');
  await kw.page.fill('#o-price', '12.345');
  await kw.page.click('[data-act=onbStart]:not([data-demo])');
  await kw.page.waitForTimeout(400);
  assert.equal(await kw.page.evaluate(() => [S.settings.country, S.settings.currencyCode, curDec(), S.settings.weekStart, S.places.length, S.places[1].name, S.places[1].cut, S.places[1].fee].join('|')), 'KW|KWD|3|6|2|Salmiya Rehab|30|7.5');
  assert.equal(await kw.page.evaluate(() => money(12.345) + '; ' + money(12) + '; ' + money(1234.5)), 'KWD 12.345; KWD 12; KWD 1,234.500');
  // a booking at the clinic: its share keeps the third decimal
  await kw.page.evaluate(() => ACT.newAppt({ dataset: {} }));
  await kw.page.waitForTimeout(400);
  await kw.page.fill('#f-client', 'Noura Al Sabah');
  await kw.page.selectOption('#f-place', 'p1');
  await kw.page.fill('#f-price', '12.3456');
  await kw.page.click('.modal button[type=submit]');
  await kw.page.waitForTimeout(500);
  assert.equal(await kw.page.evaluate(() => { const a = S.appts[0]; return a.price + '|' + a.cut; }), '12.346|3.704');
  await kw.ctx.close();

  const jp = await openApp({ tz: 'Asia/Tokyo', locale: 'ja-JP' });
  await jp.page.fill('#o-price', '5500.6');
  assert.equal(await jp.page.getAttribute('#o-price', 'placeholder'), 'e.g. 5000', 'the example is in yen, not in dollars');
  await jp.page.click('[data-act=onbStart]:not([data-demo])');
  await jp.page.waitForTimeout(400);
  assert.equal(await jp.page.evaluate(() => [S.settings.currencyCode, curDec(), S.services[0].price, money(5501), money(1234567), moneyShort(1234567)].join('|')), 'JPY|0|5501|¥5,501|¥1,234,567|¥1,234.6k');
  await jp.ctx.close();

  // the own-sign way of writing money stays for data that has it
  const ll = await old({ currency: 'LL' });
  assert.equal(await ll.page.evaluate(() => money(1500) + '; ' + money(12.5) + '; ' + rMoney(1.23456) + '; ' + moneyShort(45000)), '1,500 LL; 12.50 LL; 1.23; 45k LL');
  // ...until a currency is picked in Settings; amounts on record are not touched
  await ll.page.evaluate(() => go('setup'));
  await ll.page.waitForTimeout(400);
  assert.match(await ll.page.$eval('#set-currencyCode', e => e.selectedOptions[0].textContent), /My own sign: LL/);
  await ll.page.selectOption('#set-currencyCode', 'LBP');
  await ll.page.waitForTimeout(300);
  assert.equal(await ll.page.evaluate(() => money(1500000) + '|' + S.appts.find(a => a.id === 'a2').price + '|' + S.settings.currency), 'L£1,500,000|33.333|LL');
  assert.equal(await ll.page.$('#set-currency'), null);
  assert.deepEqual([...kw.errors, ...jp.errors, ...ll.errors], []);
  await ll.ctx.close();
});

test('a whole amount shows its currency in every country, also where the sign is the decimal mark (Cape Verde, WW-11)', async () => {
  const { page, errors, ctx } = await openApp();
  const r = await page.evaluate(() => {
    const at = c => { S.settings.country = c; S.settings.currencyCode = REGIONS[c][4]; return [money(30), money(1234.5), moneyShort(30), moneyShort(12000)]; };
    const visible = v => v.replace(/[\d\s.,'\u00a0\u066b\u066c\u200b-\u200f\u202f\u2212-]/g, '').replace(/k/g, '') !== '';
    const bare = Object.keys(REGIONS).filter(c => !at(c).every(visible));
    return { cv: at('CV'), us: at('US'), fr: at('FR'), jp: at('JP'), bare };
  });
  assert.deepEqual(r.bare, [], 'every country shows a sign or a code');
  assert.match(r.cv[0], /^30\$00/);
  assert.match(r.cv[1], /^1234\$50/);
  assert.match(r.cv[3], /^12\$0k/);
  assert.deepEqual([r.us[0], r.us[3], r.fr[0].replace(/\s/g, ' '), r.jp[0]], ['$30', '$12k', '30 €', '¥30'], 'the whole-amount form elsewhere is unchanged');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('dates, clock and first day of the week: from the phone and the country on a new install, changeable, and untouched for existing data', async () => {
  const us = await openApp({ tz: 'America/Chicago', locale: 'en-US' });
  await us.page.click('[data-act=onbStart]:not([data-demo])');
  await us.page.waitForTimeout(400);
  const u = await us.page.evaluate(() => ({ s: [S.settings.country, S.settings.clock, S.settings.weekStart, S.settings.dateFmt].join('|'), d: [fmtD('2026-12-10'), fmtD('2026-12-10', { day: 'numeric', month: 'short', year: 'numeric' }), monthLabel('2026-12'), fmtT('14:30'), weekStartOf('2026-12-10')].join(' | ') }));
  assert.equal(u.s, 'US|12|0|mdy');
  assert.equal(u.d, 'Thu, Dec 10 | Dec 10, 2026 | December 2026 | 2:30 pm | 2026-12-06');
  // still the user's choice
  await us.page.evaluate(() => go('setup'));
  await us.page.waitForTimeout(400);
  await us.page.selectOption('#set-dateFmt', 'dmy');
  await us.page.selectOption('#set-clock', '24');
  await us.page.selectOption('#set-weekStart', '1');
  await us.page.waitForTimeout(300);
  assert.equal(await us.page.evaluate(() => [fmtD('2026-12-10'), fmtT('14:30'), weekStartOf('2026-12-10')].join(' | ')), 'Thu 10 Dec | 14:30 | 2026-12-07');
  assert.match(await us.page.$eval('#set-remindBefore', e => [...e.options].map(o => o.textContent).join()), /The evening before, at 20:00/, 'the evening option is written with the chosen clock');
  await us.ctx.close();

  const de = await openApp({ tz: 'Europe/Berlin', locale: 'de-DE' });
  assert.equal(await de.page.evaluate(() => [S.settings.country, S.settings.clock, S.settings.weekStart, S.settings.dateFmt, fmtD('2026-12-10'), money(1234.5)].join('|')), 'DE|24|1|dmy|Thu 10 Dec|1.234,50 €', 'the screens stay in English; the numbers are German');
  await de.ctx.close();

  const eg = await openApp({ tz: 'Africa/Cairo', locale: 'ar-EG' });
  assert.equal(await eg.page.evaluate(() => [S.settings.country, S.settings.clock, S.settings.weekStart, S.settings.msgLang, money(150)].join('|')), 'EG|12|6|ar|E£150', 'Saturday starts the week in Egypt; Western digits in an English screen');
  await eg.ctx.close();

  // existing data on a phone set to American English: its saved choices stay, and so do day-first dates
  const lb = await old({}, { locale: 'en-US' });
  assert.equal(await lb.page.evaluate(() => [S.settings.clock, S.settings.weekStart, S.settings.dateFmt || '', fmtD('2026-12-10'), fmtD('2026-12-10', { weekday: 'long', day: 'numeric', month: 'long' })].join('|')), '12|1||Thu 10 Dec|Thursday 10 December');
  assert.deepEqual([...us.errors, ...de.errors, ...eg.errors, ...lb.errors], []);
  await lb.ctx.close();
});

test('the spreadsheet export uses semicolons and decimal commas where the phone writes numbers that way', async () => {
  const fr = await old({}, { locale: 'fr-FR' });
  const a = (await fr.page.evaluate(() => csvText())).split('\r\n');
  assert.equal(a[0].split(';').length, 19, 'semicolons between the columns');
  assert.match(a.find(l => l.includes('2026-01-12')), /;Done;45;33,333;9,9999;23,333\d*;0;/, 'decimals with a comma');
  assert.match(a.find(l => l.startsWith('Expense')), /;-12,5;/);
  assert.match(a.find(l => l.includes('2026-01-10')), /;Maya Khoury;71 230 914;/);
  await fr.ctx.close();
  const gb = await old();
  const b = (await gb.page.evaluate(() => csvText())).split('\r\n');
  assert.equal(b[0].split(',').length, 19);
  assert.match(b.find(l => l.includes('2026-01-12')), /,Done,45,33\.333,9\.9999,23\.333\d*,0,/, 'unchanged where numbers are written with a point');
  assert.deepEqual([...fr.errors, ...gb.errors], []);
  await gb.ctx.close();
});

// ---------------------------------------------------------------- names, wording, sample data

test('first names: titles are skipped, single names and names without spaces stay whole', async () => {
  const { page, errors, ctx } = await openApp();
  const names = { 'Maya Khoury': 'Maya', 'Dr. Ahmed Ali': 'Ahmed', 'dr ahmed ali': 'ahmed', 'Dr. Khoury': 'Dr. Khoury', 'Madonna': 'Madonna', '  Mary   Ann Smith ': 'Mary', 'Abdel Rahman Saleh': 'Abdel Rahman', 'عبد الرحمن صالح': 'عبد الرحمن',
    'Mme Claire Dubois': 'Claire', 'Prof. Dr. Hans Maier': 'Hans', '王小明': '王小明', '山田 太郎': '山田 太郎', '김 민준': '김 민준', 'Jean-Paul Martin': 'Jean-Paul', 'Maya,': 'Maya', '': '' };
  assert.deepEqual(await page.evaluate(L => L.map(n => firstName(n)), Object.keys(names)), Object.values(names));
  assert.equal(await page.evaluate(() => firstName({ name: 'Dr. Ahmed Ali' }) + '|' + firstName(null) + '|' + firstName({})), 'Ahmed||');
  // used where a name is greeted: Today, and the messages
  await page.fill('#o-name', 'Dr. Karim Haddad');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  assert.match(await page.textContent('h1'), /, Karim$/);
  const r = await page.evaluate(() => { const c = { id: 'c9', name: 'Dr. Ahmed Ali', phone: '70 111 222', program: { items: [{ n: 47, name: 'x', dose: '3 × 12' }], freq: 'Every day' } }; S.clients.push(c);
    const a = { clientId: 'c9', serviceId: 's1', placeId: 'own', date: addDays(today(), 1), time: '10:00', price: 30, method: 'Cash' };
    return [reminderText(a), receiptText(a), followText(c, 'bday'), followText(c), progMessage(c, 'L'), progText(c), waitText({ name: 'Dr. Ahmed Ali' }, a), progPayload(c).who].join('\n@@\n'); });
  assert.equal((r.match(/Ahmed/g) || []).length, 8, r);
  assert.doesNotMatch(r, /Hello Dr\.|Hi Dr\.|Dr\.!/);
  assert.equal(await page.evaluate(() => document.querySelector('script:not([src])').textContent.includes(".split(' ')[0]")), false, 'no first name is cut by hand any more');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a new install names no country and no single profession; the sample practice fits the user’s country', async () => {
  const { page, errors, ctx } = await openApp({ tz: 'Europe/London', locale: 'en-GB' });
  const sheet = await page.innerHTML('.modal');
  assert.doesNotMatch(sheet, /Karim|Hamra|03 123|961/);
  await page.fill('#o-name', 'Alex Martin');
  await page.fill('#o-price', '60');
  await page.click('[data-act=onbStart][data-demo]');
  await page.waitForTimeout(700);
  const d = await page.evaluate(() => ({ names: S.clients.map(c => c.name).join(), phones: S.clients.map(c => c.phone), wa: S.clients.map(c => waNum(c.phone)), wait: S.waitlist[0].phone, svc: S.services.map(v => v.name + ' ' + v.price).join(),
    prices: [...new Set(S.appts.map(a => a.price))].sort((a, b) => a - b).join(), clinic: S.places.find(p => !p.own), exp: S.expenses.find(e => e.note === 'Fuel').amount, pkg: getClient('demo-c0').packages[0].price,
    reminder: reminderText(S.appts.find(a => a.date > today())), consent: consentDefault(), wait1: waitText(S.waitlist[0], S.appts.find(a => a.date > today())) }));
  assert.doesNotMatch(d.names, /Haddad|Khoury|Nassar|Mansour/);
  assert.equal(d.phones[0], '07700 900 110', 'numbers from the range kept for fiction, written the British way');
  assert.ok(d.wa.every(n => /^447700900\d{3}$/.test(n)), d.wa.join());
  assert.equal(d.wait, '07700 900 130');
  assert.equal(d.svc, 'Treatment session 60,Initial assessment 60,Home visit 60,Sports massage 60');
  assert.equal(d.prices, '30,54,60', 'sessions at the user’s own price, clinic clients at half of it, and the sessions of a package of ten');
  assert.equal(d.clinic.fee + '|' + d.exp + '|' + d.pkg, '30|140|540', 'the other amounts are scaled from that price');
  assert.match(d.reminder, /just a reminder of your appointment /);
  assert.match(d.wait1, /an appointment just opened /);
  assert.doesNotMatch(d.reminder + d.consent + d.wait1, /physio/i);
  // every screen still opens
  for (const tab of ['today', 'calendar', 'clients', 'client-demo-c0', 'money', 'setup']) { await page.evaluate(t => go(t), tab); await page.waitForTimeout(250); }
  const set = await page.innerHTML('#app');
  assert.doesNotMatch(set, /Karim|Hamra|03 123 456|961 is Lebanon|Order of Physiotherapists/);
  // a search ignores accents
  await page.evaluate(() => { S.clients.push({ id: 'cj', name: 'José Álvarez', phone: '' }); save(); go('clients'); });
  await page.waitForTimeout(300);
  await page.fill('#client-q, input[data-input=clientSearch]', 'jose alv');
  await page.waitForTimeout(300);
  assert.match(await page.textContent('#client-list'), /José Álvarez/);
  assert.deepEqual(errors, []);
  await ctx.close();

  // Lebanon keeps its own sample practice and prices
  const lb = await openApp();
  assert.equal(await lb.page.$eval('#o-price', e => e.value), '30');
  await startDemo(lb.page);
  assert.equal(await lb.page.evaluate(() => S.clients[0].name + '|' + S.clients[0].phone + '|' + S.services.map(v => v.price).join() + '|' + S.expenses.find(e => e.note === 'Fuel').amount + '|' + S.settings.currencyCode + '|' + money(30)), 'Rami Haddad|03 412 558|30,40,50,35|70|USD|$30');
  assert.deepEqual(lb.errors, []);
  await lb.ctx.close();
});

// ---------------------------------------------------------------- messages to clients

test('the sample data brings its own clinic and takes it away again; a clinic the user worked at or edited stays theirs (WW-10)', async () => {
  const { page, errors, ctx } = await openApp({ tz: 'Europe/Berlin', locale: 'de-DE' });
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  const places = () => page.evaluate(() => JSON.stringify(S.places));
  const start = await places();
  assert.deepEqual(JSON.parse(start).map(p => p.id), ['own'], 'a new German install has no clinic');
  await page.evaluate(() => { loadDemo(); save(); });
  assert.deepEqual(await page.evaluate(() => S.places.map(p => p.id + (p.demo ? ':demo' : ''))), ['own', 'p1:demo']);
  assert.equal(await page.evaluate(() => localRecords().has('places:p1')), false, 'like the rest of the sample data, it is not uploaded');
  await page.evaluate(() => { S.settings.lastPlace = 'p1'; clearDemo(); save(); });
  assert.equal(await places(), start, 'removing the sample data leaves exactly the one private place');
  assert.equal(await page.evaluate(() => S.settings.lastPlace), '');

  // sample data in, a real session at the sample clinic, sample data out: the clinic stays, as the user's own
  await page.evaluate(() => { loadDemo(); S.appts.push({ id: 'real1', clientId: 'c1', serviceId: 's1', placeId: 'p1', kind: 'private', date: today(), time: '09:00', duration: 45, price: 50, cut: 15, cutPct: 30, cost: 0, status: 'scheduled', paid: false, method: 'Cash', notes: '' }); save(); });
  // the real session's clinic goes to the account with it at once, while the sample data is still on the phone
  assert.deepEqual(await page.evaluate(() => [localRecords().has('appts:real1'), localRecords().has('places:p1'), !!S.places.find(p => p.id === 'p1').demo]), [true, true, false]);
  await page.evaluate(() => { clearDemo(); save(); });
  assert.deepEqual(await page.evaluate(() => S.places.map(p => p.id + (p.demo ? ':demo' : ''))), ['own', 'p1']);
  assert.equal(await page.evaluate(() => localRecords().has('places:p1')), true, 'and it reaches the account');
  // the sample clinic, edited by the user, is theirs
  await page.evaluate(() => { S.appts = S.appts.filter(a => a.id !== 'real1'); S.places = S.places.filter(p => p.own); loadDemo(); save(); render(); });
  await page.evaluate(() => { const f = document.createElement('form'); f.dataset.id = 'p1'; const fd = new FormData(); fd.set('name', 'Praxis Mitte'); fd.set('cut', '20'); fd.set('fee', '10'); FORMS.place(f, fd); });
  await page.evaluate(() => { clearDemo(); save(); });
  assert.deepEqual(await page.evaluate(() => S.places.map(p => p.id + '|' + p.name + (p.demo ? ':demo' : ''))), ['own|' + JSON.parse(start)[0].name, 'p1|Praxis Mitte']);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('messages to clients are written in the chosen language, with the day and the time in that language', async () => {
  const { page, errors, ctx } = await openApp();
  await page.fill('#o-name', 'Karim Haddad');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  const all = await page.evaluate(() => {
    const c = { id: 'c1', name: 'Maya Khoury', phone: '71 230 914', program: { items: [{ n: 47, name: 'Cat and camel', dose: '3 × 12' }, { name: 'Foam roller', dose: '2 × 1 min, each side', rx: { sets: 2, secs: 60, side: 'both', junk: 'x', reps: -3 } }], freq: 'Twice a day', note: '' } };
    S.clients.push(c);
    const a = { clientId: 'c1', serviceId: 's1', placeId: 'own', date: '2026-12-17', time: '14:30', price: 30, method: 'Card' }, tom = { ...a, date: addDays(today(), 1) }, out = {};
    for (const l of MSG_LANGS) { S.settings.msgLang = l; out[l] = { far: reminderText(a), tom: reminderText(tom), today: reminderText({ ...a, date: today() }), receipt: receiptText(a), bday: followText(c, 'bday'), check: followText(c), prog: progMessage(c, 'https://site.example/p/#t=abc'), text: progText(c), wait: waitText({ name: 'Omar Saab' }, a), lang: progPayload(c).lang }; }
    S.settings.clock = '24'; S.settings.msgLang = 'de'; out.de24 = reminderText(a); S.settings.msgLang = 'es'; out.es24 = reminderText({ ...a, time: '13:00' });
    S.settings.clock = '12'; out.es1 = reminderText({ ...a, time: '13:00' }); S.settings.msgLang = 'pt'; out.pt1 = reminderText({ ...a, time: '13:05' }); out.ptSat = reminderText({ ...a, date: '2026-12-19' });
    S.settings.msgLang = 'en'; out.payload = progPayload(c);
    return out;
  });
  assert.equal(all.en.far, 'Hello Maya, just a reminder of your appointment on Thursday 17 December at 2:30 pm. See you soon!');
  assert.equal(all.en.tom, 'Hello Maya, just a reminder of your appointment tomorrow at 2:30 pm. See you soon!');
  assert.equal(all.en.receipt, 'Receipt\nTreatment session\nThursday, 17 December 2026, 2:30 pm\nAmount: $30\nPaid by: Card\n\nThank you, Maya!\nKarim Haddad');
  assert.equal(all.en.bday, 'Happy birthday Maya! Wishing you a healthy year ahead. Karim Haddad');
  assert.equal(all.en.wait, 'Hello Omar, an appointment just opened on Thursday 17 December at 2:30 pm. Would you like it? Reply to confirm. Karim Haddad');
  assert.match(all.en.prog, /^Hi Maya, here are your home exercises\. .*:\nhttps:\/\/site\.example\/p\/#t=abc\n\nHow often: Twice a day\.\nStop any exercise that causes sharp pain and tell me\.\nKarim Haddad$/s);
  assert.equal(all.fr.far, 'Bonjour Maya, petit rappel de votre rendez-vous le jeudi 17 décembre à 2:30 PM. À bientôt !');
  assert.equal(all.fr.tom, 'Bonjour Maya, petit rappel de votre rendez-vous demain à 2:30 PM. À bientôt !');
  assert.match(all.fr.today, /rendez-vous aujourd’hui à/);
  assert.match(all.fr.receipt, /^Reçu\nTreatment session\nJeudi 17 décembre 2026, 2:30 PM\nMontant : \$30\nMode de paiement : carte\n\nMerci, Maya !/);
  assert.match(all.fr.prog, /Fréquence : deux fois par jour\.\nArrêtez tout exercice/);
  assert.match(all.es.far, /^Hola Maya, le recuerdo su cita el jueves, 17 de diciembre a las 2:30/);
  assert.match(all.es.tom, /su cita mañana a las/);
  assert.match(all.de.far, /^Guten Tag Maya, ich möchte Sie an Ihren Termin am Donnerstag, 17\. Dezember um 2:30 PM erinnern\. Bis bald!$/);
  assert.equal(all.de24, 'Guten Tag Maya, ich möchte Sie an Ihren Termin am Donnerstag, 17. Dezember um 14:30 Uhr erinnern. Bis bald!');
  assert.match(all.pt.far, /^Olá Maya, este é um lembrete da sua consulta na quinta-feira, 17 de dezembro às 2:30/);
  assert.match(all.ptSat, /consulta no sábado, 19 de dezembro/);
  assert.match(all.ar.far, /^مرحبًا Maya، نذكّركم بموعدكم يوم الخميس/);
  assert.match(all.ar.far, /17/, 'Western digits, to match the time and the phone number');
  assert.match(all.ar.tom, /موعدكم غدًا الساعة/);
  assert.equal(all.es24, 'Hola Maya, le recuerdo su cita el jueves, 17 de diciembre a la 13:00. ¡Hasta pronto!'.replace('a la 13', 'a las 13'));
  assert.match(all.es1, /a la 1:00/, 'one o’clock takes the singular in Spanish');
  assert.doesNotMatch(all.es1, /\.\./);
  assert.match(all.pt1, / à 1:05/);
  for (const l of ['en', 'ar', 'fr', 'es', 'de', 'pt']) {
    assert.equal(all[l].lang, l, 'the exercise page is told the language');
    for (const k of ['far', 'receipt', 'bday', 'check', 'prog', 'text', 'wait']) { assert.ok(all[l][k].includes('Maya') || k === 'wait', l + ' ' + k); assert.doesNotMatch(all[l][k], k === 'text' ? /\{\w+\}|undefined/ : /\{\w+\}|undefined|  /, l + ' ' + k); }
    if (l !== 'en') for (const k of ['far', 'bday', 'check', 'wait']) assert.notEqual(all[l][k], all.en[k], l + ' ' + k + ' is translated');
  }
  // the exercise page gets the language, the dose text as before and, where an item has one, the dose in numbers
  assert.deepEqual(all.payload.items, [{ n: 47, d: '3 × 12' }, { name: 'Foam roller', d: '2 × 1 min, each side', rx: { sets: 2, secs: 60, side: 'both' } }]);   // the numbers go only with the text that was written from them
  assert.equal(all.payload.v + all.payload.lang + all.payload.who + all.payload.freq, '1enMayaTwice a day');

  // Settings: choose the language; the reminder field shows the standard wording of that language
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(400);
  assert.equal(await page.$eval('#set-reminder', e => e.value), 'Hello {name}, just a reminder of your appointment {day} at {time}. See you soon!');
  await page.selectOption('#set-msgLang', 'fr');
  await page.waitForTimeout(300);
  assert.equal(await page.$eval('#set-reminder', e => e.value), 'Bonjour {name}, petit rappel de votre rendez-vous {day} à {time}. À bientôt !');
  assert.equal(await page.evaluate(() => S.settings.reminder), '', 'nothing is stored as "my own text" by looking at it');
  // the therapist's own wording is kept in every language, with the day in the chosen one
  await page.fill('#set-reminder', 'Rappel pour {name} : {day}, {time}. Karim');
  await page.dispatchEvent('#set-reminder', 'change');
  await page.waitForTimeout(300);
  await page.selectOption('#set-msgLang', 'es');
  await page.waitForTimeout(300);
  assert.equal(await page.$eval('#set-reminder', e => e.value), 'Rappel pour {name} : {day}, {time}. Karim');
  assert.match(await page.evaluate(() => reminderText({ clientId: 'c1', placeId: 'own', date: addDays(today(), 1), time: '10:00' })), /^Rappel pour Maya : mañana, 10:00/);
  await page.click('[data-act=remStd]');
  await page.waitForTimeout(300);
  assert.match(await page.$eval('#set-reminder', e => e.value), /^Hola \{name\}/);
  assert.deepEqual(errors, []);
  await ctx.close();

  // existing data: its own reminder text stays, and the wording earlier versions came with stays while messages are English
  const o = await old({ reminder: 'Salut {name}, à {day} {time} !' });
  assert.equal(await o.page.evaluate(() => reminderText({ clientId: 'c1', placeId: 'own', date: addDays(today(), 1), time: '10:00' })), 'Salut Maya, à tomorrow 10:00 am !');
  assert.equal(await o.page.evaluate(() => { S.settings.msgLang = 'fr'; return reminderText({ clientId: 'c1', placeId: 'own', date: addDays(today(), 1), time: '10:00' }); }), 'Salut Maya, à demain 10:00 AM !');
  assert.equal(await o.page.evaluate(() => { S.settings.reminder = OLD_REMINDER; return reminderText({ clientId: 'c1', placeId: 'own', date: addDays(today(), 1), time: '10:00' }); }), 'Bonjour Maya, petit rappel de votre rendez-vous demain à 10:00 AM. À bientôt !',
    'the old English default does not go out to clients who are written to in French');
  assert.equal(await o.page.evaluate(() => S.settings.reminder), OLD_DATA.settings.reminder, 'and it is still there if they switch back');
  assert.deepEqual(o.errors, []);
  await o.ctx.close();
});

test('choosing the standard reminder wording on data from before stores the words, so an older copy on another phone never sends an empty reminder (UPG-7)', async () => {
  const o = await old({ reminder: 'Salut {name}, à {day} {time} !', msgLang: 'fr' });
  await o.page.evaluate(() => go('setup'));
  await o.page.waitForTimeout(400);
  await o.page.click('[data-act=remStd]');
  await o.page.waitForTimeout(300);
  const r = await o.page.evaluate(() => ({ stored: S.settings.reminder, std: MSG.fr.reminder, own: reminderOwn(), tpl: reminderTpl() }));
  assert.equal(r.stored, r.std, 'the standard wording itself is stored, not an empty text');
  assert.equal(r.own, false, 'and it counts as the standard wording');
  assert.equal(r.tpl, r.std);
  assert.doesNotMatch(r.stored, /\{(?!name\}|day\}|time\})\w+\}/, 'only the fields an older copy fills');
  assert.equal(await o.page.$$eval('[data-act=remStd]', b => b.length), 0, 'the button goes');
  // it still follows the message language
  assert.match(await o.page.evaluate(() => { S.settings.msgLang = 'es'; return reminderTpl(); }), /^Hola \{name\}/);
  // typing the standard wording in the field: stored as the words too
  await o.page.evaluate(() => { S.settings.msgLang = 'fr'; save(); render(); });
  await o.page.waitForTimeout(300);
  await o.page.fill('#set-reminder', 'Mon texte {name}');
  await o.page.dispatchEvent('#set-reminder', 'change');
  await o.page.waitForTimeout(200);
  await o.page.fill('#set-reminder', r.std);
  await o.page.dispatchEvent('#set-reminder', 'change');
  await o.page.waitForTimeout(200);
  assert.equal(await o.page.evaluate(() => S.settings.reminder), r.std);
  assert.deepEqual(o.errors, []);
  await o.ctx.close();
  // a new install keeps storing nothing for the standard wording
  const { page, errors, ctx } = await openApp();
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  await page.evaluate(() => { S.settings.reminder = 'My own {name}'; save(); go('setup'); });
  await page.waitForTimeout(400);
  await page.click('[data-act=remStd]');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => S.settings.ww + '|' + S.settings.reminder), '1|');
  await page.fill('#set-reminder', 'Mine again {name}');
  await page.dispatchEvent('#set-reminder', 'change');
  await page.waitForTimeout(200);
  await page.fill('#set-reminder', await page.evaluate(() => MSG[msgLang()].reminder));
  await page.dispatchEvent('#set-reminder', 'change');
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => S.settings.reminder), '');
  assert.deepEqual(errors, []);
  await ctx.close();
});

// ---------------------------------------------------------------- invoices

test('invoices: a tax number, a tax line and address lines when they are filled in, and nothing new when they are empty', async () => {
  const { page, errors, ctx } = await old();
  const make = () => page.evaluate(async () => { const real = renderDoc; let doc = null; window.renderDoc = async d => { doc = d; return real(d); };
    await makeInvoice(getClient('c1'), S.appts.filter(a => a.id === 'a1')); window.renderDoc = real; closeModal(); return doc; });
  let d = await make();
  assert.deepEqual(d.blocks[0].table.totals, [['Total', '$30', 1]], 'as it always was');
  assert.deepEqual(d.left, [['BILLED TO', 'Maya Khoury'], ['PHONE', '71 230 914']]);
  // fill them in Settings
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(400);
  await page.fill('#set-docTaxLabel', 'VAT'); await page.dispatchEvent('#set-docTaxLabel', 'change');
  await page.fill('#set-docTaxId', 'GB123456789'); await page.dispatchEvent('#set-docTaxId', 'change');
  await page.fill('#set-taxRate', '20'); await page.dispatchEvent('#set-taxRate', 'change');
  await page.fill('#set-docAddress', '12 High Street\nLondon N1 9GU'); await page.dispatchEvent('#set-docAddress', 'change');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => [S.settings.docTaxLabel, S.settings.docTaxId, S.settings.taxRate, S.settings.docAddress].join('|')), 'VAT|GB123456789|20|12 High Street\nLondon N1 9GU');
  await page.evaluate(() => { getClient('c1').address = '5 Park Lane'; S.settings.currencyCode = 'GBP'; S.settings.country = 'GB'; });
  d = await make();
  assert.deepEqual(d.blocks[0].table.totals, [['Before VAT', '£25'], ['VAT 20%', '£5'], ['Total (GBP)', '£30', 1]]);
  assert.deepEqual(d.left, [['BILLED TO', 'Maya Khoury'], ['ADDRESS', '5 Park Lane'], ['PHONE', '71 230 914']]);
  // the drawn page carries the tax number and both address lines (they are drawn as text: check the words the page was given)
  const drawn = await page.evaluate(async () => { const seen = []; const real = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, ...r) { seen.push(String(t)); return real.call(this, t, ...r); };
    await renderDoc({ title: 'INVOICE', number: 'INV-1', blocks: [] }); CanvasRenderingContext2D.prototype.fillText = real; return seen.join('\n'); });
  assert.match(drawn, /VAT GB123456789/);
  assert.match(drawn, /12 High Street\nLondon N1 9GU\nThank you/);
  assert.match(drawn, /Physiotherapist/, 'the title older documents carried is still printed for this practice');
  // an odd rate is not kept
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  await page.fill('#set-taxRate', '250'); await page.dispatchEvent('#set-taxRate', 'change');
  assert.equal(await page.evaluate(() => S.settings.taxRate), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

// ---------------------------------------------------------------- the words layer

test('screens can be translated: t() and tn() fall back to English, plural forms follow the language, logic never reads the words', async () => {
  // a stand-in language file, as www/lang/pl.js would be: loaded before the app, filling window.PD_T
  const lang = () => { window.PD_T = { pl: { _name: 'Polski', 'Welcome to Junctura': 'Witamy w Junctura', 'Start': 'Zaczynamy', 'Junctura is locked': 'Junctura jest zablokowana', 'Enter your 4-digit PIN': 'Wpisz 4-cyfrowy PIN',
    'Unlimited clients': 'Bez limitu klientów', 'Free plan: up to {n} clients. Your existing clients and notes always stay.': 'Plan darmowy: do {n} klientów.', 'Today': 'Dziś', 'Tomorrow': 'Jutro', 'Hold': 'Trzymaj',
    '{n} seconds': { one: '{n} sekunda', few: '{n} sekundy', many: '{n} sekund', other: '{n} sekundy' }, '{n} more tries before you have to wait.': { one: 'Jeszcze {n} próba.', few: 'Jeszcze {n} próby.', many: 'Jeszcze {n} prób.' } } }; };
  const { page, errors, ctx } = await openApp({ init: [lang] });
  // English is the key and the fallback
  assert.equal(await page.textContent('.modal h2'), 'Welcome to Junctura');
  assert.equal(await page.evaluate(() => [uiLang(), t('Start'), t('No such text {x}', { x: 5 }), tn(1, '{n} second', '{n} seconds'), tn(5, '{n} second', '{n} seconds'), document.documentElement.lang].join('|')), 'en|Start|No such text 5|1 second|5 seconds|en');
  await page.evaluate(() => { S.settings.lang = 'pl'; saveQuiet(); closeModal(); });
  await page.waitForTimeout(400);
  await page.evaluate(() => { welcome(); render(); });
  await page.waitForTimeout(300);
  assert.equal(await page.textContent('.modal h2'), 'Witamy w Junctura');
  assert.equal(await page.textContent('.modal [data-act=onbStart]:not([data-demo])'), 'Zaczynamy');
  assert.equal(await page.textContent('.modal [data-act=onbStart][data-demo]'), 'Try it with sample data', 'what the file does not have stays English');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'pl');
  // plural forms: Polish has one / few / many
  assert.deepEqual(await page.evaluate(() => [1, 2, 5, 22, 25].map(n => tn(n, '{n} second', '{n} seconds'))), ['1 sekunda', '2 sekundy', '5 sekund', '22 sekundy', '25 sekund']);
  assert.equal(await page.evaluate(() => tn(1, '{n} minute', '{n} minutes') + '|' + tn(3, '{n} minute', '{n} minutes')), '1 minute|3 minutes');
  // the day is a code for the logic and a word for the screen
  assert.deepEqual(await page.evaluate(() => [relDay(today()), relDay(addDays(today(), 1)), relDay(addDays(today(), -1)), relDay('2020-01-01'), relLabel(today()), relLabel(addDays(today(), 1)), relLabel(addDays(today(), -1)), relLabel('2026-12-10')]),
    ['today', 'tomorrow', 'yesterday', '', 'Dziś', 'Jutro', 'Yesterday', 'Thu 10 Dec']);
  // a reminder still says "tomorrow" in the language of the client, whatever the language of the screen
  assert.match(await page.evaluate(() => { S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' }); return reminderText({ clientId: 'c1', placeId: 'own', date: addDays(today(), 1), time: '10:00' }); }), /your appointment tomorrow at 10:00 am/);
  // the exercise caption: "is this a hold?" is asked of the movement, so it works with translated words
  const hold = await page.evaluate(() => { const out = []; for (const key of Object.keys(PhysioAnim.motions)) for (let p = 0; p < 1; p += .05) { const ph = PhysioAnim.phase(key, p), w = stepWord(key, p);
    if (stepHolds(key, p) !== (ph.kind !== 'loop' && ph.step === 'hold')) out.push(key); if (stepHolds(key, p) && ph.kind === 'iso' && w.split(' · ')[0] !== 'Trzymaj') out.push(key + ':' + w); } return [...new Set(out)]; });
  assert.deepEqual(hold, []);
  assert.equal(await page.evaluate(() => /Hold\|Pause/.test(document.querySelector('script:not([src])').textContent)), false, 'no logic tests the English caption any more');
  // lock screen
  await page.evaluate(async () => { closeModal(); S.settings.onboarded = true; S.settings.pinHash = await hashPin('1234'); saveQuiet(); lockNow(); });
  await page.waitForTimeout(300);
  assert.equal(await page.textContent('#lock-root .h2'), 'Junctura jest zablokowana');
  assert.equal(await page.textContent('#pin-sub'), 'Wpisz 4-cyfrowy PIN');
  for (let i = 0; i < 3; i++) { for (const k of '9999') await page.click(`#lock-root .pad [data-k="${k}"]`); await page.waitForTimeout(250); }
  assert.equal(await page.textContent('#pin-sub'), 'Wrong PIN. Jeszcze 2 próby.');
  for (const k of '1234') await page.click(`#lock-root .pad [data-k="${k}"]`);
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => LOCKED), false);
  // paywall
  await page.evaluate(() => paywall('clients'));
  await page.waitForTimeout(400);
  const pw = await page.textContent('.paywall');
  assert.match(pw, /Bez limitu klientów/);
  assert.match(pw, /Plan darmowy: do 20 klientów\./);
  assert.match(pw, /Client exercise pages/, 'untranslated lines stay English');
  // back to English with one setting, and the choice shows in Settings only because a language file is there
  await page.evaluate(() => closeModal(() => go('setup')));
  await page.waitForTimeout(400);
  assert.equal(await page.$eval('#set-lang', e => [...e.options].map(o => o.value + ':' + o.textContent).join()), 'en:English,pl:Polski');
  await page.selectOption('#set-lang', 'en');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => uiLang() + relLabel(today()) + document.documentElement.lang), 'enTodayen');
  assert.deepEqual(errors, []);
  await ctx.close();

  // without a language file nothing is offered and an unknown saved language is English
  const en = await old({ lang: 'zz' });
  await en.page.evaluate(() => go('setup'));
  await en.page.waitForTimeout(300);
  assert.equal(await en.page.$('#set-lang'), null);
  assert.equal(await en.page.evaluate(() => uiLang() + '|' + t('Start')), 'en|Start');
  assert.deepEqual(en.errors, []);
  await en.ctx.close();
});

test('a name that is too long for its row is cut at its end in any writing: the given name of an Arabic name stays', async () => {
  const { page, errors, ctx } = await openApp();
  await page.fill('#o-name', 'Karim Haddad');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const names = ['محمد عبد الله الخطيب', 'فاطمة الزهراء حسن', 'Maximilian Alexander von Hohenberg'];
    names.forEach((name, i) => {
      S.clients.push({ id: 'c' + i, name, phone: '71 230 91' + i });
      const ap = (id, date, time, status) => S.appts.push({ id, clientId: 'c' + i, serviceId: S.services[0].id, placeId: 'own', kind: 'private', date, time, duration: 45, price: 30, cut: 0, cost: 0, status, paid: status === 'done', method: 'Cash', notes: '' });
      ap('d' + i, addDays(today(), -1), '0' + (8 + i) + ':00', 'done'); ap('t' + i, today(), '0' + (8 + i) + ':00', 'scheduled');
    });
    S.clients.push({ id: 'cx', name: 'Rami Saad' });
    S.notes.push({ id: 'n1', at: new Date().toISOString(), clientId: 'cx', apptId: '', date: addDays(today(), -30), pain: '', text: 'An unrelated note.', by: 'Karim Haddad' });
    save(); go('today');
  });
  // where the first word of each name lies, against the box of the element that prints the name
  const firstWords = sel => page.evaluate(sel => [...document.querySelectorAll(sel)].map(b => {
    const tn = b.firstChild, word = tn.data.split(' ')[0], r = document.createRange(); r.setStart(tn, 0); r.setEnd(tn, word.length);
    const w = r.getBoundingClientRect(), box = b.getBoundingClientRect();
    return { name: tn.data, cut: b.scrollWidth > b.clientWidth, dir: b.getAttribute('dir'), inside: w.width > 0 && w.left >= box.left - 1 && w.right <= box.right + 1, room: Math.round(box.width) };
  }), sel);
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => { go('today'); render(); });
    await page.waitForTimeout(400);
    const due = await firstWords('#notes-due .row .info b'), day = await firstWords('#app section.card:not(#notes-due) .row .info b');
    assert.equal(due.length, 3); assert.ok(day.length >= 3);
    for (const x of [...due, ...day]) { assert.equal(x.dir, 'auto'); assert.ok(x.inside, `${width}px: the first word of "${x.name}" is outside its ${x.room}px box`); }
    assert.ok(due.every(x => x.room >= 95), `${width}px: the name has room in "Notes to write": ${due.map(x => x.room)}`);
    assert.ok(due.some(x => x.cut), 'a long name is still cut, at its end');
    // the Write button is its icon here and keeps its name for a screen reader
    assert.deepEqual(await page.$eval('#notes-due [data-act=newNote]', b => [b.getAttribute('aria-label'), getComputedStyle(b.querySelector('.wr')).display]), ['Write a note', 'none']);
    await page.evaluate(() => go('clients'));
    await page.waitForTimeout(300);
    for (const x of await firstWords('#client-list .row .info b')) { assert.equal(x.dir, 'auto'); assert.ok(x.inside, `${width}px, client list: "${x.name}"`); }
    await page.evaluate(() => { UI.calMode = 'day'; UI.calDate = today(); go('calendar'); render(); });
    await page.waitForTimeout(300);
    const blocks = await firstWords('.blk b');
    assert.ok(blocks.length >= 3);
    for (const x of blocks) { assert.equal(x.dir, 'auto'); assert.ok(x.inside, `${width}px, calendar: "${x.name}"`); }
  }
  // the name in the middle of the dial
  assert.equal(await page.evaluate(() => { const A = [{ id: 'z', clientId: 'c0', serviceId: S.services[0].id, placeId: 'own', date: today(), time: fromMin(Math.min(nowMin() + 5, 1439)), duration: 30, status: 'scheduled' }]; const d = document.createElement('div'); d.innerHTML = dayDial(A); const b = d.querySelector('.dial-center b'); return b ? b.getAttribute('dir') : 'no name shown'; }), 'auto');
  // and under it the time and the place, with a space on both sides of the dot
  assert.match(await page.evaluate(() => { const A = [{ id: 'z', clientId: 'c0', serviceId: S.services[0].id, placeId: 'own', date: today(), time: fromMin(Math.min(nowMin() + 5, 1439)), duration: 30, status: 'scheduled' }]; const d = document.createElement('div'); d.innerHTML = dayDial(A); const b = d.querySelector('.dial-center b + span'); return b ? b.textContent : 'nothing shown'; }), /^\S.* · \S/);
  // on a wide screen the button has its word
  await page.setViewportSize({ width: 900, height: 800 });
  await page.evaluate(() => go('today'));
  await page.waitForTimeout(300);
  assert.equal(await page.$eval('#notes-due [data-act=newNote]', b => b.textContent.trim()), 'Write');
  assert.notEqual(await page.$eval('#notes-due .wr', e => getComputedStyle(e).display), 'none');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('amounts are never cut off: a day of the month shows a short bare number, and a client’s tiles shrink their type to fit', async () => {
  const { page, errors, ctx } = await old();
  assert.deepEqual(await page.evaluate(() => [0, 30, 116, 999, 999.6, 1000, 1250, 9940, 9960, 12500, 350000, 999400, 999600, 2700000, 10500000, 81000000, 1e9, 4.2e12, -45].map(monthAmt)),
    ['0', '30', '116', '999', '1k', '1k', '1.3k', '9.9k', '10k', '13k', '350k', '999k', '1M', '2.7M', '11M', '81M', '1B', '4.2T', '45']);
  // one client with forty done sessions this month; the price and the currency change below
  await page.evaluate(() => {
    S.appts = [];
    for (let i = 0; i < 40; i++) S.appts.push({ id: 'm' + i, clientId: 'c1', serviceId: 's1', placeId: 'own', kind: 'private', date: today().slice(0, 8) + String(1 + (i % 20)).padStart(2, '0'), time: i < 20 ? '09:00' : '10:00', duration: 45, price: 30, cut: 0, cutPct: 0, cost: 0, status: 'done', paid: i % 2 === 0, method: 'Cash', notes: '' });
    save();
  });
  const cut = sel => page.evaluate(sel => [...document.querySelectorAll(sel)].filter(e => e.scrollWidth > e.clientWidth || e.getBoundingClientRect().right > e.parentElement.getBoundingClientRect().right + .5).map(e => e.textContent), sel);
  const cases = [
    { name: 'the sign of before', set: { currencyCode: '', currency: '$' }, price: 625, cell: '1.3k' },           // a day of $1,250
    { name: 'the sign of before, small days', set: { currencyCode: '', currency: '$' }, price: 58, cell: '116' },
    { name: 'a written currency of before', set: { currencyCode: '', currency: 'LBP' }, price: 1350000, cell: '2.7M' },
    { name: 'SAR', set: { currencyCode: 'SAR', country: 'SA' }, price: 100, cell: '200' },
    { name: 'IDR', set: { currencyCode: 'IDR', country: 'ID' }, price: 350000, cell: '700k' },
    { name: 'CHF', set: { currencyCode: 'CHF', country: 'CH' }, price: 120, cell: '240' },
  ];
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    for (const c of cases) {
      await page.evaluate(c => { Object.assign(S.settings, c.set); for (const a of S.appts) a.price = c.price; UI.calMode = 'month'; UI.calDate = today(); if (route().tab === 'calendar') render(); else go('calendar'); }, c);
      await page.waitForTimeout(250);
      const cells = await page.$$eval('.month .m', L => L.map(e => e.textContent));
      assert.ok(cells.length >= 20 && cells.every(x => x === c.cell), `${c.name}: ${cells[0]}`);
      assert.deepEqual(await cut('.month .m'), [], `${width}px, ${c.name}: a day's amount is cut`);
      assert.equal(await page.$eval('.month .m', e => getComputedStyle(e).textOverflow), 'clip', 'and nothing can end in "…"');
      // the month's total, with its currency, is on the line under the grid
      assert.match(await page.textContent('.day-sum'), new RegExp(await page.evaluate(() => money(stats(today().slice(0, 8) + '01', today().slice(0, 8) + '31').income).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))));
      await page.evaluate(() => go('client-c1'));
      await page.waitForTimeout(250);
      const tiles = await page.$$eval('.stat4 b', L => L.map(e => e.textContent));
      assert.equal(tiles.length, 4);
      assert.deepEqual(await cut('.stat4 b'), [], `${width}px, ${c.name}: a client tile is cut (${tiles.join(' | ')})`);
      assert.ok(await page.$$eval('.stat4 b', L => L.every(e => parseFloat(getComputedStyle(e).fontSize) >= 10)), 'still readable');
    }
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});
