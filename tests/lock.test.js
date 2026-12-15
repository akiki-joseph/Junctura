// PIN lock: wrong tries slow down (and stay counted across a restart), a forgotten PIN has a way back for
// account users, and nothing from outside (a tapped reminder, a link) acts behind the lock screen.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openApp, signUp, startDemo, fakeServer, closeBrowser } = require('./helpers');

after(closeBrowser);

const type = async (page, pin) => { for (const k of pin) await page.click(`#lock-root .pad [data-k="${k}"]`); await page.waitForTimeout(250); };
const setPin = page => page.evaluate(async () => { S.settings.pinHash = await hashPin('1234'); save(); lockNow(); });

test('wrong PINs: a growing wait after the fifth, kept across a restart; the right PIN resets it', async () => {
  const { page, errors, ctx } = await openApp();
  await startDemo(page);
  await setPin(page);
  assert.equal(await page.evaluate(() => LOCKED), true);
  for (let i = 0; i < 3; i++) await type(page, '0000');
  assert.match(await page.textContent('#pin-sub'), /Wrong PIN\. 2 more tries before you have to wait/);
  await type(page, '0000');
  await type(page, '0000');
  assert.match(await page.textContent('#pin-sub'), /Too many wrong PINs\. Try again in (30|29) seconds/);
  await type(page, '1234');
  assert.equal(await page.evaluate(() => LOCKED), true, 'even the right PIN has to wait');
  assert.match(await page.textContent('#pin-sub'), /Try again in/);
  // closing and opening the app does not reset the count
  await page.reload();
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => LOCKED), true);
  assert.match(await page.textContent('#pin-sub'), /Too many wrong PINs/);
  await type(page, '1234');
  assert.equal(await page.evaluate(() => LOCKED), true);
  // the wait is over: one more wrong try now costs a minute
  const waitOver = () => page.evaluate(() => { const t = JSON.parse(localStorage.getItem('physiodesk.lock')); t.until = Date.now() - 1000; localStorage.setItem('physiodesk.lock', JSON.stringify(t)); });
  await waitOver();
  await page.waitForTimeout(1200);
  assert.match(await page.textContent('#pin-sub'), /Enter your 4-digit PIN/);
  await type(page, '0000');
  assert.match(await page.textContent('#pin-sub'), /Try again in (60|59) seconds/);
  await waitOver();
  await type(page, '1234');
  assert.equal(await page.evaluate(() => LOCKED), false);
  assert.equal(await page.evaluate(() => document.getElementById('lock-root').innerHTML), '');
  assert.equal(await page.evaluate(() => localStorage.getItem('physiodesk.lock')), null, 'the count starts again');
  // a copy without accounts says plainly that there is no way round the PIN
  await page.evaluate(() => lockNow());
  await page.click('#pin-forgot');
  assert.match(await page.textContent('#pin-help'), /on this phone only, so a forgotten PIN can’t be reset.*restore the backup/s);
  assert.equal(await page.$('#pin-out'), null);
  // choosing a PIN uses the same keypad but is not a lock
  await type(page, '1234');
  await page.evaluate(() => pinSetup());
  assert.equal(await page.evaluate(() => LOCKED), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('forgotten PIN with an account: sign out from the lock screen, sign in again, everything is back without the PIN', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(300);
  await page.evaluate(() => { S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '' }); save(); });
  await page.waitForTimeout(3200);
  await setPin(page);
  // a sign-in link for another account that arrives while the phone is locked does nothing
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('fakeServer')); s.users.push({ id: 'u-1', email: 'mallory@example.com', password: 'x', confirmed: true, name: 'M' }); localStorage.setItem('fakeServer', JSON.stringify(s)); });
  await page.evaluate(() => handleAuthUrl(fakeAuth.link('mallory@example.com', 'magiclink')));
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => SESSION.user.email), 'karim@example.com');
  await page.click('#pin-forgot');
  assert.match(await page.textContent('#pin-help'), /stay in your account karim@example\.com: sign in again/);
  await page.click('#pin-out');
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => document.getElementById('auth-root').hidden), false, 'the sign-in screen');
  assert.equal(await page.evaluate(() => LOCKED || !!S.settings.pinHash || S.clients.length > 0), false, 'nothing of the practice is left on the phone');
  await page.fill('#au-email', 'karim@example.com');
  await page.fill('#au-pass', 'secret123');
  await page.click('#au-go');
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => S.clients.map(c => c.name).join()), 'Maya Khoury');
  assert.equal(await page.evaluate(() => S.settings.pinHash), '');
  assert.equal((await fakeServer(page)).records.filter(r => r.deleted).length, 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a tapped reminder notification waits behind the lock and opens WhatsApp only after the PIN', async () => {
  const PHONE = () => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {
    LocalNotifications: { getPending: async () => ({ notifications: [] }), cancel: async () => {}, checkPermissions: async () => ({ display: 'granted' }), requestPermissions: async () => ({ display: 'granted' }), schedule: async () => {}, addListener: (n, f) => { window.__tap = f; } } } }; };
  const { page, errors, ctx } = await openApp({ init: PHONE });
  await ctx.route('https://wa.me/**', r => r.fulfill({ contentType: 'text/html', body: '<title>WhatsApp</title>' }));
  await page.fill('#o-name', 'Karim');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(300);
  await page.evaluate(() => { S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' }); S.appts.push({ id: 'a1', clientId: 'c1', serviceId: 's1', placeId: 'own', kind: 'private', date: addDays(today(), 1), time: '10:00', duration: 45, price: 30, cut: 0, status: 'scheduled', paid: false }); save(); });
  await setPin(page);
  await page.evaluate(() => window.__tap({ notification: { extra: { apptId: 'a1' } } }));
  await page.waitForTimeout(900);
  assert.match(page.url(), /^file:/, 'still in the app, behind the lock');
  assert.equal(await page.evaluate(() => UNLOCK_Q.length), 1);
  await type(page, '1234');
  await page.waitForURL(/wa\.me\/96171230914\?text=/, { timeout: 4000 });
  assert.deepEqual(errors, []);
  await ctx.close();
});

// what a Bluetooth keyboard or a screen reader (TalkBack, VoiceOver) gets from the page
const reach = async (ctx, page) => {
  const cdp = await ctx.newCDPSession(page);
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  await cdp.detach();
  const named = nodes.filter(n => !n.ignored && n.name && /Maya Khoury|Hiba Mansour/.test(String(n.name.value || ''))).length;
  let tabbed = 0;
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate(() => { const a = document.activeElement; return !!(a && a.closest('#app,#modal-root')); })) tabbed++;
  }
  const inert = await page.evaluate(() => [document.getElementById('app').inert, document.getElementById('modal-root').inert].join());
  return { inert, named, tabbed };
};

test('behind the PIN screen nothing can be read by a screen reader or reached with a keyboard, also when a sheet was open', async () => {
  const { page, errors, ctx } = await openApp();
  await startDemo(page);
  assert.ok((await reach(ctx, page)).named > 0, 'unlocked, the screen reader reads the client names');
  await page.evaluate(async () => { S.settings.pinHash = await hashPin('1234'); save(); go('today'); render(); openModal(apptDetail(S.appts[0])); lockNow(); });
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => LOCKED), true);
  assert.deepEqual(await reach(ctx, page), { inert: 'true,true', named: 0, tabbed: 0 }, 'locked, with a sheet open behind the lock');
  // the sheet closes behind the lock (Android Back, or its own timer): the page stays out of reach
  await page.evaluate(() => closeModal());
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => stack.length), 0);
  assert.deepEqual(await reach(ctx, page), { inert: 'true,true', named: 0, tabbed: 0 }, 'still out of reach after the sheet closed');
  assert.equal(await page.evaluate(() => location.hash.includes('client')), false, 'no key press opened a client');
  await type(page, '1234');
  assert.equal(await page.evaluate(() => LOCKED), false);
  let r = await reach(ctx, page);
  assert.equal(r.inert, 'false,false');
  assert.ok(r.named > 0 && r.tabbed > 0, 'after the PIN everything works again');
  // a sheet opened now covers the page behind it only
  await page.evaluate(() => openModal(apptDetail(S.appts[0])));
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => [document.getElementById('app').inert, document.getElementById('modal-root').inert].join()), 'true,false');
  await page.evaluate(() => closeModal());
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => [document.getElementById('app').inert, document.getElementById('modal-root').inert].join()), 'false,false');
  // choosing a PIN uses the same keypad over the whole screen
  await page.evaluate(() => pinSetup());
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.getElementById('app').inert), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('behind the sign-in screen, after a session ended by itself, the data still on the phone cannot be read or reached', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  assert.equal(await page.evaluate(() => document.getElementById('app').inert), true, 'the sign-in screen at start covers the app');
  await signUp(page);
  assert.equal(await page.evaluate(() => [document.getElementById('app').inert, document.getElementById('modal-root').inert].join()), 'true,false', 'the welcome sheet can be used');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  await page.evaluate(() => { S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '' }); save(); go('clients'); render(); });
  await page.waitForTimeout(300);
  let r = await reach(ctx, page);
  assert.equal(r.inert, 'false,false');
  assert.ok(r.named > 0 && r.tabbed > 0);
  // the session ends without a sign-out: the data stays on the phone, behind the sign-in screen
  await page.evaluate(() => sb().auth.signOut());
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => S.clients.length), 1);
  assert.deepEqual(await reach(ctx, page), { inert: 'true,true', named: 0, tabbed: 0 });
  await page.fill('#au-email', 'karim@example.com');
  await page.fill('#au-pass', 'secret123');
  await page.click('#au-go');
  await page.waitForTimeout(1500);
  r = await reach(ctx, page);
  assert.equal(r.inert, 'false,false', 'signed in again, the app is back');
  assert.ok(r.named > 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});
