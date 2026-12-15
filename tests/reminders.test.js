// Client reminders: the free one-tap list, and the automatic WhatsApp reminders setting (Pro).
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openApp, startDemo, signUp, fakeServer, closeBrowser } = require('./helpers');

after(closeBrowser);

const bookTomorrow = page => page.evaluate(() => {
  S.clients.push({ id: 'c-r1', name: 'Rana Haddad', phone: '71 111 222' }, { id: 'c-r2', name: 'Omar Saab', phone: '03 333 444' }, { id: 'c-r3', name: 'No Phone' });
  const t = addDays(today(), 1);
  for (const [i, c] of ['c-r1', 'c-r2', 'c-r3'].entries())
    S.appts.push({ id: 'a-r' + i, clientId: c, serviceId: 's1', placeId: 'own', kind: 'private', date: t, time: '1' + i + ':00', duration: 45, price: 30, cut: 0, status: 'scheduled', paid: false, method: 'Cash' });
  save(); go('today');
});

test('Reminders to send: one tap opens WhatsApp with the message, then it leaves the list', async () => {
  const { page, errors, ctx } = await openApp();
  await startDemo(page);
  await page.evaluate(() => { S.appts = S.appts.filter(a => a.date !== addDays(today(), 1)); window.__opened = []; window.open = u => { window.__opened.push(u); return {}; }; });
  await bookTomorrow(page);
  await page.waitForTimeout(400);
  const ids = await page.$$eval('#rem-card [data-act=remSend]', b => b.map(x => x.dataset.id));
  assert.deepEqual(ids, ['a-r0', 'a-r1'], 'tomorrow’s sessions with a phone number');
  assert.match(await page.textContent('#rem-card'), /2 sessions tomorrow/);
  await page.click('#rem-card [data-act=remSend][data-id=a-r0]');
  await page.waitForTimeout(700);
  const url = await page.evaluate(() => window.__opened[0]);
  assert.match(url, /^https:\/\/wa\.me\/96171111222\?text=/);
  assert.match(decodeURIComponent(url.split('text=')[1]), /Hello Rana, just a reminder of your appointment tomorrow at 10:00/);
  assert.deepEqual(await page.$$eval('#rem-card [data-act=remSend]', b => b.map(x => x.dataset.id)), ['a-r1']);
  await page.click('#rem-card [data-act=remSkip]');
  await page.waitForTimeout(300);
  assert.equal(await page.$('#rem-card'), null, 'all done: the card goes away');
  await page.evaluate(() => openModal(apptDetail(S.appts.find(a => a.id === 'a-r0'))));
  await page.waitForTimeout(300);
  assert.match(await page.textContent('.modal .kv'), /Reminder\s*Sent/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('automatic WhatsApp reminders: turned on, saved to the account with the time zone, and shown as sent', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(300);
  await bookTomorrow(page);
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(400);
  await page.check('#set-autoRemind');
  await page.waitForTimeout(3800);
  const set = (await fakeServer(page)).records.find(r => r.kind === 'settings').data;
  assert.equal(set.autoRemind, true);
  assert.equal(set.autoBefore, 'eve');
  assert.equal(set.tz, 'Asia/Beirut', 'the phone’s time zone goes with it');
  assert.ok(await page.$('#set-autoBefore'));
  assert.match(await page.textContent('#auto-rem'), /Add your phone number/);
  assert.equal(await page.$('#set-remindBefore'), null, 'the phone’s own reminder options step aside');
  assert.match(await page.locator('section.set-list', { hasText: 'Client reminders' }).innerText(), /phone's own reminders are off/);

  // the Today list steps aside: the server sends these
  await page.evaluate(() => go('today'));
  await page.waitForTimeout(300);
  assert.equal(await page.$('#rem-card'), null);

  // the server reports one sent and one refused
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('fakeServer')), uid = SESSION.user.id, t = addDays(today(), 1), now = new Date().toISOString();
    s.remlog = [{ user_id: uid, appt_id: 'a-r0', appt_key: t + ' 10:00', status: 'sent', sent_at: now }, { user_id: uid, appt_id: 'a-r1', appt_key: t + ' 11:00', status: 'failed', error: 'Not a WhatsApp number', sent_at: now }];
    localStorage.setItem('fakeServer', JSON.stringify(s));
  });
  await page.evaluate(() => cloudSync());
  await page.waitForTimeout(800);
  for (const [id, re] of [['a-r0', /WhatsApp sent by Junctura/], ['a-r1', /Not sent: Not a WhatsApp number/]]) {
    await page.evaluate(id => openModal(apptDetail(S.appts.find(a => a.id === id))), id);
    await page.waitForTimeout(300);
    assert.match(await page.textContent('.modal .kv'), re);
    await page.evaluate(() => closeModal());
    await page.waitForTimeout(400);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

// The phone schedules its own reminders ahead of time (direct version: SMS; otherwise a notification). The text is
// written when the list is scheduled but read when it goes out, so "today"/"tomorrow" must be counted from then.
const PHONE = () => {
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {
    PhysioSms: { check: async () => ({ granted: true }), requestAccess: async () => ({ granted: true }), cancelAll: async () => {}, takeLog: async () => ({ log: [] }),
      schedule: async o => { window.__sms = o.items; } },
    LocalNotifications: { getPending: async () => ({ notifications: [] }), cancel: async () => {}, checkPermissions: async () => ({ display: 'granted' }), requestPermissions: async () => ({ display: 'granted' }),
      schedule: async o => { window.__notifs = o.notifications; }, addListener: (n, f) => { window.__tap = f; } } } };
};
test('scheduled SMS and notifications use the day word as read at send time', async () => {
  const { page, errors, ctx } = await openApp({ init: PHONE });
  await page.fill('#o-name', 'Karim');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' });
    const a = (id, d) => S.appts.push({ id, clientId: 'c1', serviceId: 's1', placeId: 'own', kind: 'private', date: addDays(today(), d), time: '10:00', duration: 45, price: 30, cut: 0, status: 'scheduled', paid: false });
    a('a1', 1); a('a3', 3);
    S.settings.remindMode = 'sms'; S.settings.remindBefore = '60'; save();
  });
  await page.waitForTimeout(1600);
  let sms = await page.evaluate(() => window.__sms.map(x => [x.apptId, new Date(x.at).getHours(), x.text]));
  // one hour before: the SMS for tomorrow's session leaves tomorrow at 9, when the session is "today"
  assert.deepEqual(sms[0].slice(0, 2), ['a1', 9]);
  assert.match(sms[0][2], /your appointment today at 10:00 am/);
  assert.match(sms[1][2], /appointment today at 10:00 am/);
  // the evening before: it leaves the day before at 8 pm, when the session is "tomorrow"
  await page.evaluate(() => { S.settings.remindBefore = 'eve'; save(); });
  await page.waitForTimeout(1600);
  sms = await page.evaluate(() => window.__sms.map(x => [x.apptId, new Date(x.at).getHours(), x.text]));
  const a3 = sms.find(x => x[0] === 'a3');
  assert.equal(a3[1], 20);
  assert.match(a3[2], /appointment tomorrow at 10:00 am/);
  // the same for the notification that asks the therapist to send the WhatsApp message
  await page.evaluate(() => { S.settings.remindMode = 'whatsapp'; S.settings.remindBefore = '60'; save(); });
  await page.waitForTimeout(1600);
  let titles = await page.evaluate(() => window.__notifs.map(n => n.title));
  assert.deepEqual(titles, ['Remind Maya Khoury · 10:00 am', 'Remind Maya Khoury · 10:00 am'], 'shown on the day itself: no "Tomorrow"');
  await page.evaluate(() => { S.settings.remindBefore = 'eve'; save(); });
  await page.waitForTimeout(1600);
  titles = await page.evaluate(() => window.__notifs.map(n => n.title));
  assert.ok(titles.includes('Remind Maya Khoury · Tomorrow 10:00 am'), titles.join(' | '));
  // read now, the same message still says what is true now
  assert.match(await page.evaluate(() => reminderText(S.appts[0])), /appointment tomorrow at/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the switch left on where the server cannot send yet, on a copy without phone reminders: one button switches it off and the one-tap list stays', async () => {
  const NOT_LIVE = "window.PD_CONFIG={supabaseUrl:'https://x.supabase.co',supabaseKey:'k',siteUrl:'https://site.example/',autoRemindLive:false}";
  const { page, errors, ctx } = await openApp({ cloud: true, config: NOT_LIVE });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' });
    S.appts.push({ id: 'a1', clientId: 'c1', serviceId: 's1', placeId: 'own', kind: 'private', date: addDays(today(), 1), time: '10:00', duration: 45, price: 30, cut: 0, status: 'scheduled', paid: false });
    S.settings.autoRemind = true; save(); go('today'); render();
  });
  await page.waitForTimeout(300);
  assert.match(await page.textContent('#auto-hold'), /Automatic WhatsApp reminders are not available yet.*Switch it off for now: the reminders to send are listed on Today/s);
  assert.deepEqual(await page.$$eval('#auto-hold button', b => b.map(x => x.textContent.trim())), ['Switch it off']);
  await page.click('#auto-hold [data-act=autoHold]');
  await page.waitForTimeout(3600);
  assert.deepEqual(await page.evaluate(() => [S.settings.autoRemind, S.settings.remindBefore, !!document.getElementById('auto-hold'), !!document.getElementById('rem-card')]), [false, '60', false, true]);
  assert.equal((await fakeServer(page)).records.find(r => r.kind === 'settings').data.autoRemind, false);
  assert.deepEqual(errors, []);
  await ctx.close();
});
