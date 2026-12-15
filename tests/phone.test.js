// The app as it behaves inside the two phone apps: what an iPhone shows and hides, field sizes, the phone's safe areas,
// links to other apps, the moment notifications are asked for, Android's Back button, and the basics a keyboard or a
// screen reader needs. Also the cheap speed-ups for a large practice.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openApp, signUp, startDemo, fakeServer, closeBrowser } = require('./helpers');

after(closeBrowser);

// A stand-in for the phone app. o.platform: 'ios' or 'android'; o.cal: the Android calendar part is there;
// o.notif: what the phone says about notifications ('granted', 'denied' or 'prompt' = not asked yet).
const PHONE = o => {
  const L = {};
  const P = window.__phone = { asked: 0, calAsked: 0, minimized: 0, scheduled: null, bars: [], notif: o.notif || 'granted', answer: o.answer || 'granted',
    emit: (n, e) => (L[n] || []).slice().forEach(f => f(e)), count: n => (L[n] || []).length };
  const Plugins = {
    SystemBars: { setStyle: async o => { P.bars.push(o.style); } },
    App: { addListener: (n, f) => { (L[n] = L[n] || []).push(f); return Promise.resolve({ remove: () => { L[n] = L[n].filter(x => x !== f); } }); }, getLaunchUrl: async () => null },
    LocalNotifications: { getPending: async () => ({ notifications: [] }), cancel: async () => {}, checkPermissions: async () => ({ display: P.notif }),
      requestPermissions: async () => { P.asked++; if (P.notif === 'prompt') P.notif = P.answer; return { display: P.notif }; },
      schedule: async x => { P.scheduled = x.notifications; }, addListener: (n, f) => { P.tap = f; } },
  };
  if (o.platform === 'android') Plugins.App.minimizeApp = async () => { P.minimized++; };
  if (o.cal) Plugins.PhysioCalendar = { requestAccess: async () => { P.calAsked++; return { granted: true }; },
    listCalendars: async () => ({ calendars: [{ id: '1', name: 'Work', account: 'me@gmail.com', accountType: 'com.google', writable: true, primary: true }] }),
    listInstances: async () => ({ events: [] }), createEvent: async () => ({ id: 'e1' }), updateEvent: async () => ({ updated: true }), deleteEvent: async () => ({}) };
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => o.platform, Plugins };
};
const phone = async (o, opts = {}) => {
  const app = await openApp({ ...opts, init: { run: PHONE, arg: o } });
  if (!opts.stay) { await app.page.fill('#o-name', 'Karim'); await app.page.click(o.demo ? '[data-act=onbStart][data-demo]' : '[data-act=onbStart]:not([data-demo])'); await app.page.waitForTimeout(500); }
  return app;
};
// the phone's safe areas as an iPhone reports them: only through env(), no --safe-area-inset-* variables
const insets = async (ctx, page, top = 47, bottom = 34, left = 0, right = 0) => {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, topMax: top, bottom, bottomMax: bottom, left, leftMax: left, right, rightMax: right } });
  await page.waitForTimeout(200);
};
// (a failed comparison with an element handle makes node print the whole browser connection, so presence is read as yes/no)
const has = (page, sel) => page.evaluate(s => !!document.querySelector(s), sel);
const px = (page, sel, prop) => page.evaluate(([sel, prop]) => parseFloat(getComputedStyle(document.querySelector(sel))[prop]), [sel, prop]);
const book = async (page, name) => {
  await page.evaluate(() => ACT.newAppt({ dataset: {} }));
  await page.waitForTimeout(450);
  await page.fill('#f-client', name);
  await page.evaluate(() => { document.querySelector('#f-date').value = addDays(today(), 1); });
  await page.click('.modal form[data-form=appt] button[type=submit]');
};

test('iPhone: nothing that only works on Android is offered, and no Android or Google wording', async () => {
  const { page, errors, ctx } = await phone({ platform: 'ios', notif: 'denied' });
  // Today, before any session: the calendar button brings in a file (there is no phone-calendar part on iPhone)
  const empty = await page.textContent('#app .empty');
  assert.doesNotMatch(empty, /Google|Outlook/);
  assert.match(await page.textContent('[data-act=importCal]'), /Import a calendar file/);
  const picked = await page.evaluate(() => { const i = document.querySelector('#file-in'), out = []; i.click = () => out.push(i.accept); document.querySelector('[data-act=importCal]').click(); return out; });
  assert.deepEqual(picked, ['.ics,text/calendar'], 'the button opens the file picker for calendar files');
  assert.equal(await has(page, '.modal'), false);
  // Settings
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  const set = await page.textContent('#app');
  assert.doesNotMatch(set, /Google|Gmail|Android|SMS|Phone calendar|installed app|Apps →/);
  assert.equal(await has(page, '#set-calSync'), false, 'no switch for a calendar the app cannot reach');
  assert.equal(await has(page, '#set-remindMode'), false, 'no automatic SMS');
  assert.deepEqual(await page.$$eval('#cal-card button', b => b.map(x => x.dataset.act)), ['importIcs']);
  assert.match(await page.textContent('#cal-card'), /save it to Files/);
  assert.match(set, /save to Files or iCloud Drive/);
  // a refused permission is explained with the iPhone's own path
  await page.selectOption('#set-remindBefore', '120');
  await page.waitForTimeout(300);
  assert.match(await page.textContent('#toast'), /iPhone Settings → Notifications → Junctura/);
  // the paywall does not advertise a feature that cannot be used yet
  await page.evaluate(() => paywall(''));
  await page.waitForTimeout(300);
  assert.doesNotMatch(await page.textContent('.paywall'), /Coming soon|Automatic WhatsApp reminders|Google/);
  // a calendar switch that came in with old data does nothing here
  await page.evaluate(() => { closeModal(); S.settings.calSync = true; S.settings.calId = '1'; save(); });
  await page.waitForTimeout(1300);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Android with the calendar part: the card stays, and the app explains itself before the phone asks for the calendar', async () => {
  const { page, errors, ctx } = await phone({ platform: 'android', cal: true });
  assert.match(await page.textContent('[data-act=importCal]'), /Import from my calendar/);
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  assert.match(await page.textContent('#cal-card'), /Phone calendar.*Google calendar/s);
  assert.ok(await has(page, '#set-calSync'));
  await page.click('#cal-card [data-act=importCal]');
  await page.waitForTimeout(400);
  const tell = await page.textContent('#cal-tell');
  assert.match(tell, /reads the events of the last 12 months and the next 12/);
  assert.match(tell, /client’s name, the service, the place, the phone number/);
  assert.equal(await page.evaluate(() => __phone.calAsked), 0, 'the phone has not asked yet');
  await page.click('.modal [data-act=askBtn]');
  await page.waitForTimeout(900);
  assert.equal(await page.evaluate(() => __phone.calAsked), 1);
  assert.equal(await page.evaluate(() => S.settings.calTold), true);
  assert.equal(await page.evaluate(() => 'calTold' in localRecords().get('settings:main').data), false, 'kept on this phone, not in the account');
  // the second time there is nothing left to explain
  await page.evaluate(() => { while (stack.length) { ignorePops++; finalize(); } });
  await page.click('#set-calSync');
  await page.waitForTimeout(700);
  assert.equal(await has(page, '#cal-tell'), false);
  assert.equal(await page.evaluate(() => __phone.calAsked), 2);
  assert.match(await page.textContent('.modal'), /Which calendar\?/);
  // cancelling the explanation asks for nothing
  await page.evaluate(() => { while (stack.length) { ignorePops++; finalize(); } delete S.settings.calTold; });
  await page.click('#cal-card [data-act=importCal]');
  await page.waitForTimeout(400);
  await page.click('.modal .sheet [data-act=close]');
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => __phone.calAsked), 2);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('iPhone: every field is at least 16px so the screen does not zoom in; Android keeps its sizes; nothing gets wider than the screen', async () => {
  const small = async page => page.evaluate(() => [...document.querySelectorAll('input:not([type=checkbox]):not([type=range]):not([type=radio]):not([type=hidden]):not([type=file]),select,textarea')]
    .filter(e => e.offsetParent !== null && parseFloat(getComputedStyle(e).fontSize) < 16).map(e => e.id || e.name || e.className));
  const wide = async page => page.evaluate(() => { const out = []; if (document.scrollingElement.scrollWidth > innerWidth) out.push('page'); const s = document.querySelector('.modal .sheet'); if (s && s.scrollWidth > s.clientWidth) out.push('sheet'); return out; });
  const { page, errors, ctx } = await phone({ platform: 'ios', demo: true }, { stay: true });
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('ios')), true);
  assert.deepEqual(await small(page), [], 'welcome sheet');
  await page.fill('#o-name', 'Karim'); await page.click('[data-act=onbStart][data-demo]'); await page.waitForTimeout(600);
  const cid = await page.evaluate(() => S.clients.find(c => c.program && c.program.items.length).id);
  const steps = [['settings', () => page.evaluate(() => go('setup'))], ['clients', () => page.evaluate(() => go('clients'))], ['client', () => page.evaluate(id => go('client-' + id), cid)],
    ['note', () => page.click('[data-act=newNote]')], ['program', () => page.click('[data-act=editProg]')], ['dose', async () => { await page.click('[data-act=editProg]'); await page.waitForTimeout(500); await page.click('.modal .dosebtn'); }],
    ['booking', () => page.evaluate(() => ACT.newAppt({ dataset: {} }))], ['client form', () => page.click('[data-act=editClient]')], ['library', () => page.evaluate(() => go('library'))]];
  let seen = 0;
  for (const [name, f] of steps) {
    await page.evaluate(() => { while (stack.length) { ignorePops++; finalize(); } });
    await f(); await page.waitForTimeout(500);
    seen += await page.evaluate(() => document.querySelectorAll('input,select,textarea').length);
    assert.deepEqual(await small(page), [], name);
    assert.deepEqual(await wide(page), [], name + ' fits the screen');
  }
  assert.ok(seen > 60, 'the screens were really opened');
  assert.deepEqual(errors, []);
  await ctx.close();
  const b = await phone({ platform: 'android' }, { stay: true });
  assert.equal(await px(b.page, '#o-name', 'fontSize'), 15, 'unchanged on Android');
  await b.ctx.close();
});

test('safe areas: with only the insets an iPhone reports, the screens, sheets, lock and paywall keep clear of the notch and the home bar', async () => {
  const { page, errors, ctx } = await phone({ platform: 'ios', demo: true });
  await insets(ctx, page);
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--safe-area-inset-top')), '', 'no Capacitor variable here');
  assert.equal(await px(page, '.main', 'paddingTop'), 16 + 47);
  assert.equal(await px(page, '.main', 'paddingBottom'), 120 + 34);
  assert.equal(await px(page, '.nav', 'bottom'), 10 + 34);
  assert.equal(await px(page, '#toast', 'bottom'), 96 + 34);
  assert.equal(await page.evaluate(() => getComputedStyle(document.body, '::before').height), '47px', 'a strip behind the clock and battery, so the page does not scroll through them');
  // the last thing on the page can be scrolled clear of the bottom bar
  const clear = await page.evaluate(() => { window.scrollTo(0, 1e6); const last = document.querySelector('.wrap').lastElementChild.getBoundingClientRect(), nav = document.querySelector('.nav').getBoundingClientRect(); return nav.top - last.bottom; });
  assert.ok(clear >= 20, 'gap above the bar: ' + clear);
  // a long sheet: below the notch, padded above the home bar, and its buttons' bar reaches the sheet's edge while scrolling
  await page.evaluate(() => go('client-' + S.clients[0].id)); await page.waitForTimeout(300);
  await page.click('[data-act=newNote]'); await page.waitForTimeout(500);
  assert.equal(await px(page, '.modal .sheet', 'paddingBottom'), 20 + 34);
  const sh = await page.evaluate(() => { const s = document.querySelector('.modal .sheet'); s.scrollTo(0, 200); const r = s.getBoundingClientRect(), a = s.querySelector('.sheet-actions').getBoundingClientRect(), btn = s.querySelector('.sheet-actions .btn').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, bar: a.bottom, btn: btn.bottom, more: s.scrollHeight - s.clientHeight }; });
  assert.ok(sh.more > 250, 'the sheet scrolls');
  assert.ok(sh.top >= 47 + 0.08 * 844 - 1, 'the sheet starts below the notch: ' + sh.top);
  assert.equal(Math.round(sh.bar), Math.round(sh.bottom), 'nothing shows under the buttons');
  assert.ok(sh.bottom - sh.btn >= 34, 'the buttons stay above the home bar');
  // paywall: its dark top band still meets the sheet's edges
  await page.evaluate(() => { while (stack.length) { ignorePops++; finalize(); } paywall(''); }); await page.waitForTimeout(400);
  const pw = await page.evaluate(() => { const s = document.querySelector('.modal .sheet').getBoundingClientRect(), h = document.querySelector('.pay-hero').getBoundingClientRect(); return [h.left - s.left, s.right - h.right, h.top - s.top]; });
  assert.deepEqual(pw.map(Math.round), [0, 0, 0]);
  // lock screen
  await page.evaluate(async () => { while (stack.length) { ignorePops++; finalize(); } S.settings.pinHash = await hashPin('1234'); save(); lockNow(); }); await page.waitForTimeout(300);
  assert.equal(await px(page, '.lock', 'paddingTop'), 24 + 47);
  assert.equal(await px(page, '.lock', 'paddingBottom'), 24 + 34);
  // held sideways: the notch side is kept clear too
  await page.evaluate(() => { document.querySelector('#lock-root').innerHTML = ''; LOCKED = false; });
  await insets(ctx, page, 0, 21, 59, 59);
  assert.equal(await px(page, '.main', 'paddingLeft'), 59);
  assert.equal(await px(page, '.nav', 'left'), 59);
  // Android: Capacitor's own variable, where it exists, is what counts
  await page.evaluate(() => document.documentElement.style.setProperty('--safe-area-inset-top', '30px'));
  assert.equal(await px(page, '.main', 'paddingTop'), 16 + 30);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('links to other apps leave through the system on a phone; a tapped reminder opens the session and waits until the app is in front', async () => {
  const { page, errors, ctx } = await phone({ platform: 'ios' });
  await ctx.route('https://wa.me/**', r => r.fulfill({ contentType: 'text/html', body: '<title>WhatsApp</title>' }));
  await page.evaluate(() => { S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' }); S.appts.push({ id: 'a1', clientId: 'c1', serviceId: 's1', placeId: 'own', kind: 'private', date: addDays(today(), 1), time: '10:00', duration: 45, price: 30, cut: 0, status: 'scheduled', paid: false }); save(); go('clients'); });
  await page.waitForTimeout(300);
  // the app is still coming forward when the tap arrives
  await page.evaluate(() => { document.hasFocus = () => false; __phone.tap({ notification: { extra: { apptId: 'a1' } } }); });
  await page.waitForTimeout(700);
  assert.match(page.url(), /^file:/, 'no jump yet');
  assert.equal(await page.evaluate(() => route().tab), 'today');
  const sheet = await page.textContent('.modal .sheet');
  assert.match(sheet, /Maya Khoury/);
  assert.ok(await has(page, '.modal a[data-ext][href^="https://wa.me/96171230914?text="]'), 'the Remind button is there if the jump does not happen');
  await page.evaluate(() => __phone.emit('appStateChange', { isActive: true }));
  await page.waitForURL(/wa\.me\/96171230914\?text=/, { timeout: 3000 });
  await ctx.close();

  // an ordinary tap on a WhatsApp button, and the phone gives no sign at all: the jump is still tried
  const b = await phone({ platform: 'ios' });
  await b.ctx.route('https://wa.me/**', r => r.fulfill({ contentType: 'text/html', body: '<title>WhatsApp</title>' }));
  await b.page.evaluate(() => { S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '+33 6 12 34 56 78' }); S.appts.push({ id: 'a1', clientId: 'c1', serviceId: 's1', placeId: 'own', kind: 'private', date: addDays(today(), 1), time: '10:00', duration: 45, price: 30, cut: 0, status: 'scheduled', paid: false }); save(); });
  await b.page.evaluate(() => { document.hasFocus = () => false; __phone.tap({ notification: { extra: { apptId: 'a1' } } }); });
  await b.page.waitForURL(/wa\.me\/33612345678\?text=/, { timeout: 4000 });
  await b.page.goBack();
  await b.page.waitForTimeout(600);
  await b.page.evaluate(() => go('client-c1'));
  await b.page.waitForTimeout(300);
  assert.equal(await b.page.getAttribute('a[data-ext][href^="tel:"]', 'href'), 'tel:+33612345678');
  await b.page.click('a[data-ext][href^="https://wa.me/"]');
  await b.page.waitForURL(/wa\.me\/33612345678/, { timeout: 3000 });
  assert.deepEqual(errors.concat(b.errors), []);
  await b.ctx.close();
});

test('notifications are asked for when reminders start to matter, not at start-up; Today says when they cannot be shown', async () => {
  const { page, errors, ctx } = await phone({ platform: 'ios', notif: 'prompt' });
  await page.waitForTimeout(2200);
  assert.equal(await page.evaluate(() => __phone.asked), 0, 'nothing is asked at start-up');
  assert.equal(await has(page, '#notif-banner'), false, 'and nothing is said while there is no session to remind about');
  // the first booked session: the app explains, then the phone asks
  await book(page, 'Maya Khoury');
  await page.waitForSelector('#notif-ask', { timeout: 3000 });
  assert.match(await page.textContent('#notif-ask'), /Junctura can notify you 1 hour before each session/);
  assert.equal(await page.evaluate(() => __phone.asked), 0);
  await page.click('#notif-ask [data-act=notifAllow]');
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => __phone.asked), 1);
  assert.equal(await page.evaluate(() => (__phone.scheduled || []).length), 1, 'the reminder is scheduled once allowed');
  assert.equal(await has(page, '#notif-ask'), false);
  assert.equal(await has(page, '#notif-banner'), false);
  await book(page, 'Rami Haddad');
  await page.waitForTimeout(1200);
  assert.equal(await has(page, '#notif-ask'), false, 'asked once only');
  assert.equal(await page.evaluate(() => __phone.asked), 1);
  assert.deepEqual(errors, []);
  await ctx.close();

  // "Not now": Today keeps a quiet notice with the way to allow them later
  const b = await phone({ platform: 'ios', notif: 'prompt', answer: 'denied' });
  await book(b.page, 'Maya Khoury');
  await b.page.waitForSelector('#notif-ask', { timeout: 3000 });
  await b.page.click('#notif-ask [data-act=close]');
  await b.page.waitForTimeout(700);
  assert.equal(await b.page.evaluate(() => __phone.asked), 0);
  assert.match(await b.page.textContent('#notif-banner'), /Allow notifications to get your session reminders/);
  await b.page.click('#notif-banner [data-act=notifAllow]');
  await b.page.waitForTimeout(700);
  assert.equal(await b.page.evaluate(() => __phone.asked), 1);
  // refused on the phone: the notice says where to change it, in the iPhone's words, and can be hidden for good
  const ban = await b.page.textContent('#notif-banner');
  assert.match(ban, /Your session reminders cannot be shown/);
  assert.match(ban, /iPhone Settings → Notifications → Junctura/);
  assert.equal(await has(b.page, '#notif-banner [data-act=notifAllow]'), false);
  await b.page.click('#notif-banner [data-act=notifHide]');
  await b.page.waitForTimeout(300);
  assert.equal(await has(b.page, '#notif-banner'), false);
  await b.page.evaluate(() => render());
  assert.equal(await has(b.page, '#notif-banner'), false);
  // allowed later in the phone's settings: coming back to the app picks it up
  await b.page.evaluate(() => { delete S.settings.notifHide; __phone.notif = 'granted'; document.dispatchEvent(new Event('visibilitychange')); });
  await b.page.waitForTimeout(1500);
  assert.equal(await has(b.page, '#notif-banner'), false);
  assert.equal(await b.page.evaluate(() => (__phone.scheduled || []).length), 1);
  assert.deepEqual(b.errors, []);
  await b.ctx.close();
});

test('Android Back: sheets close first, other screens go back, and on Today it leaves the app', async () => {
  const { page, errors, ctx } = await phone({ platform: 'android', demo: true });
  const back = canGoBack => page.evaluate(c => __phone.emit('backButton', { canGoBack: c }), canGoBack);
  const state = () => page.evaluate(() => [route().tab, stack.length, __phone.minimized]);
  assert.equal(await page.evaluate(() => __phone.count('backButton')), 1);
  await back(false);
  assert.deepEqual(await state(), ['today', 0, 1], 'on Today the app goes to the background');
  await page.click('.nav a[href="#clients"]'); await page.waitForTimeout(250);
  await page.click('#client-list a.row'); await page.waitForTimeout(250);
  await page.click('[data-act=newNote]'); await page.waitForTimeout(450);
  await page.evaluate(() => ask('Sure?', '', [{ label: 'Yes', run: () => {} }])); await page.waitForTimeout(200);
  assert.deepEqual(await state(), ['client', 1, 1]);
  await back(true); await page.waitForTimeout(600);
  assert.deepEqual(await state(), ['client', 0, 1], 'the sheet closes, the screen stays');
  // a note that was started: Back asks instead of closing it, and Back again goes back to the text
  await page.click('[data-act=newNote]'); await page.waitForTimeout(450);
  await page.fill('.modal form[data-form=note] textarea:visible >> nth=0', 'Knee better.');
  await back(true); await page.waitForTimeout(600);
  assert.deepEqual(await state(), ['client', 2, 1]);
  assert.match(await page.textContent('#leave-ask'), /Leave without saving\?/);
  await back(true); await page.waitForTimeout(600);
  assert.deepEqual(await state(), ['client', 1, 1]);
  assert.equal(await page.inputValue('.modal form[data-form=note] textarea:visible >> nth=0'), 'Knee better.');
  await back(true); await page.waitForTimeout(600);
  await page.click('[data-act=dropSheet]'); await page.waitForTimeout(1200);
  assert.deepEqual(await state(), ['client', 0, 1]);
  await back(true); await page.waitForTimeout(400);
  assert.deepEqual(await state(), ['clients', 0, 1], 'back to the list');
  await back(true); await page.waitForTimeout(400);
  assert.deepEqual(await state(), ['today', 0, 1]);
  await back(true); await page.waitForTimeout(300);
  assert.deepEqual(await state(), ['today', 0, 2], 'Today always leaves, whatever was open before');
  // a screen opened with nothing behind it goes to Today
  await page.evaluate(() => { location.replace('#money'); }); await page.waitForTimeout(300);
  await back(false); await page.waitForTimeout(400);
  assert.deepEqual(await state(), ['today', 0, 2]);
  // behind the lock nothing is navigated
  await page.evaluate(async () => { go('clients'); S.settings.pinHash = await hashPin('1234'); save(); lockNow(); }); await page.waitForTimeout(300);
  await back(true); await page.waitForTimeout(300);
  assert.deepEqual(await state(), ['clients', 0, 3]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the phone’s clock and battery are light on dark screens (dark theme, PIN screen) and dark on light ones', async () => {
  const { page, errors, ctx } = await phone({ platform: 'ios', demo: true });
  await page.emulateMedia({ colorScheme: 'light' });
  const last = () => page.evaluate(() => __phone.bars[__phone.bars.length - 1]);
  await page.evaluate(() => applyTheme());
  assert.equal(await last(), 'LIGHT');
  await page.evaluate(async () => { S.settings.pinHash = await hashPin('1234'); save(); lockNow(); }); await page.waitForTimeout(300);
  assert.equal(await last(), 'DARK', 'the PIN screen is dark in both themes');
  for (const k of '1234') await page.click(`#lock-root .pad [data-k="${k}"]`);
  await page.waitForTimeout(500);
  assert.equal(await last(), 'LIGHT');
  await page.evaluate(() => { S.settings.theme = 'dark'; applyTheme(); });
  assert.equal(await last(), 'DARK');
  await page.evaluate(() => { S.settings.theme = 'auto'; applyTheme(); });
  assert.equal(await last(), 'LIGHT');
  await page.emulateMedia({ colorScheme: 'dark' }); await page.waitForTimeout(200);
  assert.equal(await last(), 'DARK', 'follows the phone when the phone changes');
  // Today's dial: its words are never cut ("Nothing boo…")
  await page.evaluate(() => { S.appts = []; save(); go('today'); render(); });
  assert.deepEqual(await page.evaluate(() => { const b = document.querySelector('.dial-center b'); return [b.textContent, b.scrollWidth <= b.clientWidth]; }), ['Nothing booked', true]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a sheet is a dialog: it takes the focus, is named by its heading, keeps Tab inside, and the page behind is out of reach', async () => {
  const { page, errors, ctx } = await openApp();
  await startDemo(page);
  await page.evaluate(() => go('clients')); await page.waitForTimeout(300);
  assert.equal(await page.getAttribute('#client-q', 'aria-label'), 'Search clients');
  await page.focus('[data-act=newClient]');
  await page.keyboard.press('Enter'); await page.waitForTimeout(450);
  const d = await page.evaluate(() => { const s = document.querySelector('.modal .sheet'); return { role: s.getAttribute('role'), name: document.getElementById(s.getAttribute('aria-labelledby')).textContent, inside: s.contains(document.activeElement), inert: document.querySelector('#app').inert }; });
  assert.deepEqual(d, { role: 'dialog', name: 'New client', inside: true, inert: true });
  for (let i = 0; i < 40; i++) { await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => document.querySelector('.modal .sheet').contains(document.activeElement)), true, 'Tab ' + i); }
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(() => document.querySelector('.modal .sheet').contains(document.activeElement)), true);
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  assert.deepEqual(await page.evaluate(() => [stack.length, document.querySelector('#app').inert, document.activeElement.dataset.act]), [0, false, 'newClient'], 'focus returns to the button that opened it');
  // a sheet without a field of its own takes the focus itself, so no phone keyboard comes up
  await page.evaluate(() => ask('Remove the sample data?', '', [{ label: 'Remove', run: () => {} }])); await page.waitForTimeout(300);
  assert.deepEqual(await page.evaluate(() => { const s = document.querySelector('.modal .sheet'); return [document.activeElement === s, document.getElementById(s.getAttribute('aria-labelledby')).textContent]; }), [true, 'Remove the sample data?']);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Cancel');
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  // the fields that have no visible label of their own are named for a screen reader
  await page.evaluate(() => ACT.newAppt({ dataset: {} })); await page.waitForTimeout(450);
  assert.equal(await page.getAttribute('#f-client', 'aria-label'), 'Client');
  await page.evaluate(() => { closeModal(); }); await page.waitForTimeout(500);
  await page.click('#client-list a.row'); await page.waitForTimeout(250);
  await page.click('[data-act=newNote]'); await page.waitForTimeout(450);
  assert.match(await page.getAttribute('#n-pain', 'aria-label'), /Pain score/);
  const unnamed = await page.evaluate(() => [...document.querySelectorAll('input:not([type=hidden]),select,textarea')].filter(e => !e.hidden && !(e.getAttribute('aria-label') || e.closest('label') || (e.id && document.querySelector('label[for="' + e.id + '"]')))).map(e => e.id || e.name));
  assert.deepEqual(unnamed, []);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('small and muted text is readable in both themes (contrast of at least 4.5 to 1)', async () => {
  const LOW = () => {
    const lum = c => { const a = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * a[0] + .7152 * a[1] + .0722 * a[2]; };
    const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const parse = s => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = s; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
    const over = (f, b) => [0, 1, 2].map(i => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
    const bgOf = el => { const ch = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c[3] > 0) { ch.push(c); if (c[3] === 1) break; } } let b = [255, 255, 255, 1]; for (let i = ch.length - 1; i >= 0; i--) b = over(ch[i], b); return b; };
    const out = [];
    for (const el of document.querySelectorAll('.muted,.hint,.eyebrow,.badge,.painchip,.row .info span,.kpi .s,.fld>span,.date-sep,.btn.bad,.btn.ok,.btn.soft,.av,.strip .dn,.audit')) {
      const r = el.getBoundingClientRect(); if (!r.width || !el.textContent.trim() || el.closest('.today-hero,.kpi.hero')) continue;
      const s = getComputedStyle(el); let fg = parse(s.color), bg = bgOf(el); fg = over(fg, bg);
      const a = lum(fg), b = lum(bg), k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      if (k < 4.5) out.push(k.toFixed(2) + ' ' + el.className + ' ' + el.textContent.trim().slice(0, 24));
    }
    return [...new Set(out)];
  };
  for (const theme of ['light', 'dark']) {
    const { page, errors, ctx } = await openApp();
    await page.emulateMedia({ colorScheme: theme });
    await startDemo(page);
    let n = 0;
    for (const where of ['today', 'clients', 'client-' + await page.evaluate(() => S.clients[0].id), 'money', 'calendar', 'setup']) {
      await page.evaluate(h => go(h), where); await page.waitForTimeout(300);
      n += await page.evaluate(() => document.querySelectorAll('.muted,.hint,.badge').length);
      assert.deepEqual(await page.evaluate(LOW), [], theme + ' ' + where);
    }
    assert.ok(n > 80, 'text was looked at');
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('iPhone: the app’s text follows the text size chosen on the phone, up to one and a half times', async () => {
  const { page, errors, ctx } = await phone({ platform: 'ios', demo: true });
  const adj = () => page.evaluate(() => [document.documentElement.style.getPropertyValue('--text-scale'), document.documentElement.style.webkitTextSizeAdjust || document.documentElement.style.textSizeAdjust]);
  assert.deepEqual(await adj(), ['1', '100%'], 'standard size: nothing changes');
  await page.evaluate(() => textScale(23 / 17));
  assert.deepEqual(await adj(), ['1.35', '135%']);
  await page.evaluate(() => textScale(3));
  assert.deepEqual(await adj(), ['1.5', '150%']);
  await page.evaluate(() => textScale(0.8));
  assert.deepEqual(await adj(), ['1', '100%'], 'a smaller setting leaves the app as designed');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('figures in the small tiles are never broken over two lines: the type shrinks to fit', async () => {
  const { page, errors, ctx } = await openApp();
  await startDemo(page);
  const tiles = () => page.evaluate(() => [...document.querySelectorAll('.hero-stats b,.kpi .v')].map(e => ({ t: e.textContent, lines: Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)), cut: e.scrollWidth > e.clientWidth, px: parseFloat(getComputedStyle(e).fontSize), full: e.matches('.kpi .v') ? 26 : 19 })));
  let T = await tiles();
  assert.ok(T.length >= 7);
  assert.deepEqual(T.filter(x => x.lines > 1 || x.cut), []);
  // a practice with large amounts in a currency with a long sign
  await page.evaluate(() => { S.settings.currencyCode = 'LBP'; S.settings.country = 'LB'; for (const a of S.appts) a.price = 2750000; save(); render(); });
  T = await tiles();
  assert.deepEqual(T.filter(x => x.lines > 1 || x.cut).map(x => x.t), []);
  assert.ok(T.some(x => x.px < x.full), 'long figures were made smaller');
  assert.ok(T.every(x => x.px >= 10), 'but stay readable');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('large practice: a screen is drawn with one pass over the sessions, and the figures are the same as before', async () => {
  const { page, errors, ctx } = await openApp();
  await startDemo(page);
  const same = await page.evaluate(() => {
    const pick = st => JSON.stringify([st.A.map(a => a.id), st.done, st.noshow, st.paid, st.owed, st.upcoming.map(a => a.id), st.past.map(a => a.id), st.next && st.next.id, st.last && st.last.id]);
    const plain = S.clients.map(c => pick(clientStats(c.id)) + JSON.stringify(planSessions(c).list.map(a => a.id)));
    const fast = indexed(() => S.clients.map(c => pick(clientStats(c.id)) + JSON.stringify(planSessions(c).list.map(a => a.id))));
    // a list handed out by the index can be changed by its reader without touching the next reader's
    const again = indexed(() => { clientStats(S.clients[0].id).A.reverse(); return pick(clientStats(S.clients[0].id)); });
    return [plain.length, plain.join() === fast.join(), again === pick(clientStats(S.clients[0].id)), IDX === null];
  });
  assert.deepEqual(same, [await page.evaluate(() => S.clients.length), true, true, true]);
  // nothing is remembered between two drawings: a change shows at once
  await page.evaluate(() => go('clients')); await page.waitForTimeout(300);
  const first = await page.evaluate(() => S.clients[0].name);
  await page.evaluate(() => { const c = S.clients[0]; for (const a of S.appts) if (a.clientId === c.id && countsIncome(a)) a.paid = false; save(); render(); });
  assert.match(await page.evaluate(n => [...document.querySelectorAll('#client-list .row')].find(r => r.textContent.includes(n)).textContent, first), /Owes/);
  // dates read the same as the phone's own formatting, for every shape the app uses and both date orders
  const dates = await page.evaluate(() => { const out = []; for (const f of ['dmy', 'mdy']) { S.settings.dateFmt = f; for (const o of [undefined, { day: 'numeric', month: 'short' }, { day: 'numeric', month: 'long', year: 'numeric' }, { weekday: 'long' }, { weekday: 'narrow' }, { month: 'short', year: '2-digit' }, { weekday: 'long', day: 'numeric', month: 'long' }]) for (const d of ['2026-01-05', '2026-12-31']) if (fmtD(d, o) !== pd(d).toLocaleDateString(dateLoc(), o || { weekday: 'short', day: 'numeric', month: 'short' })) out.push([f, d, JSON.stringify(o)]); } S.settings.dateFmt = 'dmy'; return out; });
  assert.deepEqual(dates, []);
  assert.equal(await page.evaluate(() => fmtD('not a date')), 'Invalid Date');
  assert.equal(await page.evaluate(() => { S.settings.currencyCode = ''; S.settings.currency = '$'; return [money(1234.5), money(30), money(-5)].join(' '); }), '$1,234.50 $30 −$5');
  // searching: the list waits for a pause in the typing, then shows the matches
  await page.evaluate(() => render());
  const all = await page.$$eval('#client-list .row', r => r.length);
  await page.type('#client-q', 'rami', { delay: 20 });
  assert.equal(await page.$$eval('#client-list .row', r => r.length), all, 'not redrawn on every letter');
  await page.waitForTimeout(300);
  const found = await page.$$eval('#client-list .row b', r => r.map(x => x.textContent));
  assert.ok(found.length >= 1 && found.length < all && found.every(n => /rami/i.test(n)), found.join());
  assert.equal(await page.evaluate(() => document.activeElement.id), 'client-q', 'the field keeps the focus');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('sync: when nothing was saved on the phone the records are not all compared again, and nothing is missed', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.evaluate(() => { S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' }); save(); });
  await page.waitForTimeout(3500);
  assert.equal((await fakeServer(page)).records.find(r => r.id === 'c1').data.name, 'Maya Khoury');
  // (with an account the top of Today also carries the sync badge: it and the Settings button stay inside the band)
  assert.deepEqual(await page.evaluate(() => { go('today'); render(); const h = document.querySelector('.today-hero').getBoundingClientRect(); return [...document.querySelectorAll('.hero-top .cloudchip,.hero-top .icon-btn')].map(e => e.getBoundingClientRect().right <= h.right - 10); }), [true, true]);
  await page.evaluate(() => { const real = localRecords; window.__scans = 0; localRecords = () => { __scans++; return real(); }; });
  const sync = () => page.evaluate(async () => { await cloudSync(); return [__scans, CLOUD.state]; });
  await sync();
  const idle = (await sync())[0];
  assert.deepEqual(await sync(), [idle, 'ok'], 'an idle sync compares nothing');
  // a change made on another device is still downloaded by an idle sync
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('fakeServer')); s.t++; const r = s.records.find(x => x.id === 'c1'); r.data = { ...r.data, phone: '03 111 111' }; r.updated_at = new Date(1700000000000 + s.t * 1000).toISOString(); localStorage.setItem('fakeServer', JSON.stringify(s)); });
  await sync();
  assert.equal(await page.evaluate(() => getClient('c1').phone), '03 111 111');
  // a change on this phone, also one made in place and saved quietly, goes up with the next sync
  await sync(); await sync();
  const before = (await sync())[0];
  await page.evaluate(() => { getClient('c1').name = 'Maya Khoury Saab'; saveQuiet(); });
  const after = await sync();
  assert.ok(after[0] > before, 'the comparison ran');
  assert.equal((await fakeServer(page)).records.find(r => r.id === 'c1').data.name, 'Maya Khoury Saab');
  // an upload that failed half-way is tried again although nothing new was saved
  await page.evaluate(() => { getClient('c1').name = 'Maya K.'; saveQuiet(); const real = sb().from; window.__failOnce = true; });
  await page.evaluate(async () => { const c = sb(), from = c.from.bind(c); c.from = t => { const q = from(t); if (t === 'records' && window.__failOnce) { const up = q.upsert.bind(q); q.upsert = (...a) => { if (window.__failOnce) { window.__failOnce = false; return Promise.resolve({ error: { message: 'offline' } }); } return up(...a); }; } return q; }; await cloudSync(); });
  assert.equal((await fakeServer(page)).records.find(r => r.id === 'c1').data.name, 'Maya Khoury Saab', 'the upload failed');
  await sync();
  assert.equal((await fakeServer(page)).records.find(r => r.id === 'c1').data.name, 'Maya K.', 'and was repeated by the next sync');
  assert.deepEqual(errors, []);
  await ctx.close();
});

// "Junctura sends them on WhatsApp" could be switched on in the app before this update, by anyone with an account. The server
// cannot send yet (config autoRemindLive is false), and the phone's own reminders were off while that switch was on.
test('update with "Junctura sends them on WhatsApp" left on: the phone sends no SMS by itself until the user has chosen', async () => {
  const DIRECT = () => {
    const log = (k, v) => { const l = JSON.parse(localStorage.getItem('plugLog') || '[]'); l.push([k, v]); localStorage.setItem('plugLog', JSON.stringify(l)); };
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {
      PhysioSms: { check: async () => ({ granted: true }), requestAccess: async () => ({ granted: true }), cancelAll: async () => { log('cancelAll', 0); }, takeLog: async () => ({ log: [] }), schedule: async o => { log('sms', o.items.length); } },
      LocalNotifications: { getPending: async () => ({ notifications: [] }), cancel: async () => {}, checkPermissions: async () => ({ display: 'granted' }), requestPermissions: async () => ({ display: 'granted' }),
        schedule: async o => { log('notif', o.notifications.length); }, addListener: () => {} } } };
  };
  const NOT_LIVE = "window.PD_CONFIG={supabaseUrl:'https://x.supabase.co',supabaseKey:'k',siteUrl:'https://site.example/',autoRemindLive:false}";
  const { page, errors, ctx } = await openApp({ cloud: true, config: NOT_LIVE, init: DIRECT });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  // the state the older app leaves: the switch on in the account, this phone set to SMS one hour before
  await page.evaluate(() => {
    S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' });
    for (const d of [1, 2]) S.appts.push({ id: 'a' + d, clientId: 'c1', serviceId: 's1', placeId: 'own', kind: 'private', date: addDays(today(), d), time: '10:00', duration: 45, price: 30, cut: 0, status: 'scheduled', paid: false });
    Object.assign(S.settings, { autoRemind: true, autoBefore: 'eve', remindMode: 'sms', remindBefore: '60', smsAsked: true, notifAsked: true });
    save();
  });
  await page.waitForTimeout(3600);
  assert.equal((await fakeServer(page)).records.find(r => r.kind === 'settings').data.autoRemind, true);
  const calls = async () => { const l = await page.evaluate(() => JSON.parse(localStorage.getItem('plugLog') || '[]')); return { sms: l.filter(x => x[0] === 'sms' && x[1] > 0).length, notif: l.filter(x => x[0] === 'notif').length, cancelled: l.some(x => x[0] === 'cancelAll') }; };
  // the updated app starts
  await page.evaluate(() => localStorage.removeItem('plugLog'));
  await page.reload();
  await page.waitForTimeout(3000);
  assert.deepEqual(await calls(), { sms: 0, notif: 0, cancelled: true }, 'no SMS and no notification is scheduled before the user has chosen');
  let text = await page.textContent('#auto-hold');
  assert.match(text, /Automatic WhatsApp reminders are not available yet/);
  assert.match(text, /no reminder goes out by itself right now/);
  assert.deepEqual(await page.$$eval('#auto-hold button', b => b.map(x => x.textContent.trim())), ['This phone sends them', 'No automatic reminders']);
  assert.equal(await has(page, '#rem-card'), true, 'the one-tap list on Today is there meanwhile');
  assert.equal(await has(page, '#notif-banner'), false);
  // Settings says the same, and does not offer the phone's own reminder settings as if they were at work
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  assert.match(await page.locator('section.set-list', { hasText: 'Client reminders' }).innerText(), /Automatic WhatsApp reminders are not available yet/);
  assert.equal(await has(page, '#set-remindBefore'), false);
  assert.equal(await has(page, '#set-autoRemind'), false);
  // the user chooses the phone: its SMS reminders start, and the switch is off in the account, so the server never starts on its own later
  await page.click('#auto-hold [data-act=autoHold][data-v=phone]');
  await page.waitForTimeout(3600);
  assert.equal((await calls()).sms, 1);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('plugLog')).filter(x => x[0] === 'sms').pop()[1]), 2, 'both sessions get their SMS');
  assert.deepEqual(await page.evaluate(() => [S.settings.autoRemind, S.settings.remindBefore, S.settings.remindMode]), [false, '60', 'sms']);
  assert.equal((await fakeServer(page)).records.find(r => r.kind === 'settings').data.autoRemind, false);
  assert.equal(await has(page, '#auto-hold'), false);
  assert.equal(await has(page, '#set-remindBefore'), true, 'the phone’s reminder settings are back');
  // the other answer: nothing is sent by anyone
  await page.evaluate(() => { S.settings.autoRemind = true; save(); localStorage.removeItem('plugLog'); go('today'); });
  await page.waitForTimeout(1500);
  assert.deepEqual(await calls(), { sms: 0, notif: 0, cancelled: true });
  await page.click('#auto-hold [data-act=autoHold][data-v=none]');
  await page.waitForTimeout(3600);
  assert.deepEqual(await calls(), { sms: 0, notif: 0, cancelled: true });
  assert.deepEqual(await page.evaluate(() => [S.settings.autoRemind, S.settings.remindBefore]), [false, '0']);
  assert.equal((await fakeServer(page)).records.find(r => r.kind === 'settings').data.autoRemind, false);
  assert.equal(await has(page, '#auto-hold'), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('where the server can send, or the switch was never on, nothing asks: reminders work as they did', async () => {
  const PH = () => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {
    PhysioSms: { check: async () => ({ granted: true }), requestAccess: async () => ({ granted: true }), cancelAll: async () => {}, takeLog: async () => ({ log: [] }), schedule: async o => { window.__sms = o.items.length; } },
    LocalNotifications: { getPending: async () => ({ notifications: [] }), cancel: async () => {}, checkPermissions: async () => ({ display: 'granted' }), requestPermissions: async () => ({ display: 'granted' }), schedule: async () => {}, addListener: () => {} } } }; };
  const NOT_LIVE = "window.PD_CONFIG={supabaseUrl:'https://x.supabase.co',supabaseKey:'k',siteUrl:'https://site.example/',autoRemindLive:false}";
  const { page, errors, ctx } = await openApp({ cloud: true, config: NOT_LIVE, init: PH });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' });
    S.appts.push({ id: 'a1', clientId: 'c1', serviceId: 's1', placeId: 'own', kind: 'private', date: addDays(today(), 1), time: '10:00', duration: 45, price: 30, cut: 0, status: 'scheduled', paid: false });
    Object.assign(S.settings, { remindMode: 'sms', remindBefore: '60', smsAsked: true, notifAsked: true });
    save();
  });
  await page.waitForTimeout(1600);
  assert.equal(await page.evaluate(() => window.__sms), 1, 'the switch was never on: the phone sends its SMS as before');
  assert.equal(await has(page, '#auto-hold'), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('deleting the account removes the sessions this phone wrote into its calendar; signing out leaves them (INT-1)', async () => {
  const run = async (how) => {
    const { page, errors, ctx } = await phone({ platform: 'android', cal: true }, { cloud: true, stay: true });
    await signUp(page);
    await page.click('[data-act=onbStart]:not([data-demo])');
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      const P = window.Capacitor.Plugins.PhysioCalendar; window.__deleted = [];
      P.deleteEvent = async ({ id }) => { window.__deleted.push(String(id)); return {}; };
      S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' });
      const base = { clientId: 'c1', serviceId: 's1', placeId: 'own', time: '10:00', duration: 45, price: 30, status: 'scheduled', paid: false };
      S.appts.push({ ...base, id: 'a1', date: addDays(today(), 1), calEventId: 'e7', calSig: 'x', calCal: '1' },
        { ...base, id: 'a2', date: addDays(today(), -40), status: 'done', calEventId: 'e8', calSig: 'x', calCal: '1' },
        { ...base, id: 'a3', date: addDays(today(), 2), calSource: 'import', calEventId: 'imp1' });
      S.calTrash.push('e9');
      save();
    });
    await page.waitForTimeout(3200);
    await page.evaluate(() => { window.__deleted = []; go('setup'); });
    await page.waitForTimeout(300);
    if (how === 'delete') {
      await page.click('[data-act=deleteAccount]');
      await page.fill('#da-c', 'DELETE');
      await page.click('.modal button[type=submit]');
    } else {
      await page.click('[data-act=signOut]');
      await page.waitForTimeout(700);
      await page.click('.modal [data-act=askBtn]');
    }
    await page.waitForTimeout(1500);
    const deleted = await page.evaluate(() => window.__deleted.slice().sort());
    assert.deepEqual(errors, []);
    await ctx.close();
    return deleted;
  };
  assert.deepEqual(await run('delete'), ['e7', 'e8', 'e9'], 'the events the app wrote go; one imported from the calendar stays');
  assert.deepEqual(await run('signout'), [], 'signing out leaves the calendar as it is');
});
