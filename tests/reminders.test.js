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
  assert.match(decodeURIComponent(url.split('text=')[1]), /Hello Rana, just a reminder of your physiotherapy session tomorrow at 10:00/);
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
