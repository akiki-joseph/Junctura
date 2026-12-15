// The app on its own (no account): sample practice, home exercises, documents, consent, waitlist.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openApp, startDemo, closeBrowser } = require('./helpers');

after(closeBrowser);

test('sample practice opens on Today with no errors', async () => {
  const { page, errors, ctx } = await openApp();
  await startDemo(page);
  assert.match(await page.textContent('h1'), /Good (morning|afternoon|evening), Karim/);
  assert.ok(await page.evaluate(() => S.clients.length > 3 && S.appts.length > 10));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('home exercises: pick from the catalogue, search, save', async () => {
  const { page, errors, ctx } = await openApp();
  await startDemo(page);
  await page.evaluate(() => go('client-demo-c0'));
  await page.waitForTimeout(500);
  const before = await page.evaluate(() => (getClient('demo-c0').program || { items: [] }).items.length);
  await page.click('[data-act=editProg]');
  await page.waitForTimeout(400);
  await page.selectOption('#prog-cat', '11');
  await page.waitForTimeout(300);
  await page.click('#prog-lib [data-act=exInfo]');
  await page.waitForTimeout(800);
  assert.ok(await page.$('.exbig .exfigwrap svg'), 'the exercise sheet shows the animation');
  assert.ok((await page.textContent('.exstep')).length > 2, 'with a caption');
  await page.click('[data-act=exAddDetail]');
  await page.waitForTimeout(700);
  await page.fill('#prog-q', 'calf');
  await page.waitForTimeout(300);
  assert.ok(await page.$$eval('#prog-lib .ex', x => x.length) > 3, 'search finds calf exercises');
  await page.click('[data-act=progSave]');
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => getClient('demo-c0').program.items.length), before + 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('consent signature, measures, invoice and progress letter', async () => {
  const { page, errors, ctx } = await openApp();
  await startDemo(page);
  await page.evaluate(() => { S.settings.lastBackup = today(); S.settings.docTitle = 'Physiotherapist'; save(); go('client-demo-c0'); });
  await page.waitForTimeout(600);
  await page.click('[data-act=consent]');
  await page.waitForTimeout(300);
  const box = await (await page.$('#sig-c')).boundingBox();
  await page.mouse.move(box.x + 20, box.y + 60); await page.mouse.down();
  for (let i = 0; i < 20; i++) await page.mouse.move(box.x + 20 + i * 12, box.y + 60 + Math.sin(i) * 20);
  await page.mouse.up();
  await page.click('[data-act=consentSave]');
  await page.waitForTimeout(400);
  assert.ok(await page.evaluate(() => getClient('demo-c0').consent.sig.length > 100), 'signature saved');

  await page.click('[data-act=addMeasure]');
  await page.waitForTimeout(300);
  await page.selectOption('#ms-kind', 'rom');
  await page.fill('#ms-name', 'Right knee flexion');
  await page.fill('#ms-val', '120');
  await page.click('.modal button[type=submit]');
  await page.waitForTimeout(400);
  assert.ok(await page.evaluate(() => S.measures.some(m => m.clientId === 'demo-c0' && m.name === 'Right knee flexion' && m.value === 120)), 'measure saved');

  await page.click('[data-act=invoiceClient]');
  await page.waitForTimeout(300);
  await page.click('[data-act=invPick][data-k=month]');
  await page.waitForSelector('.modal img', { timeout: 8000 });
  assert.match(await page.$eval('.modal img', i => i.src), /^data:image\/png/);
  await page.evaluate(() => closeModal());
  await page.waitForTimeout(500);

  await page.click('[data-act=letter]');
  await page.waitForTimeout(300);
  await page.fill('#lt-body', 'Good progress. Continue the home program.');
  await page.click('.modal button[type=submit]');
  await page.waitForSelector('.modal img', { timeout: 8000 });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('room for the status bar: the page and sheets keep clear of it (Android edge to edge)', async () => {
  const { page, errors, ctx } = await openApp();
  await startDemo(page);
  // Capacitor 8 puts the status bar and navigation bar sizes in these CSS variables
  await page.evaluate(() => { const r = document.documentElement.style; r.setProperty('--safe-area-inset-top', '40px'); r.setProperty('--safe-area-inset-bottom', '24px'); });
  const r = await page.evaluate(() => ({
    main: getComputedStyle(document.querySelector('.main')).paddingTop,
    nav: getComputedStyle(document.querySelector('.nav')).bottom,
  }));
  assert.equal(r.main, '56px');
  assert.equal(r.nav, '34px');
  assert.equal(await page.evaluate(() => smsAvailable()), true, 'the SMS option shows outside the phone app');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Google Play version (no SMS part): reminders by notification only', async () => {
  const { getBrowser } = require('./helpers');
  const ctx = await (await getBrowser()).newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: 'window.PD_CONFIG={}' }));
  // a phone app whose native part has the calendar but not the SMS plugin
  await ctx.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {} }; });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(require('./helpers').APP);
  await page.waitForTimeout(500);
  await startDemo(page);
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(400);
  assert.equal(await page.$('#set-remindMode'), null, 'no "send an SMS automatically" choice');
  assert.match(await page.locator('section.set-list', { hasText: 'Client reminders' }).innerText(), /Tap it and WhatsApp opens/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Settings shows the version (the one in package.json) and, in an installed app, the build number', async () => {
  const version = require('../package.json').version;
  assert.match(version, /^\d+\.\d+\.\d+$/);
  const { page, errors, ctx } = await openApp();
  await startDemo(page);
  assert.equal(await page.evaluate(() => VERSION), version, 'VERSION in www/index.html must be the "version" of package.json');
  assert.equal(await page.evaluate(() => window.PD_BUILD), null, 'www/build.js as committed holds no build');
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(400);
  assert.ok((await page.textContent('#about')).startsWith('Junctura ' + version + ' · works offline'));
  // what the build workflows write into www/build.js
  await page.evaluate(() => { window.PD_BUILD = { version: '1.2.3', build: 57 }; render(); });
  assert.ok((await page.textContent('#about')).startsWith('Junctura 1.2.3 (build 57) · works offline'));
  await page.evaluate(() => { window.PD_BUILD = { version: '<b>x</b>', build: 'y' }; render(); });
  assert.ok((await page.textContent('#about')).startsWith('Junctura ' + version + ' · works offline'), 'anything odd in that file is ignored');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('choosing a file: on iPhone the picker is told which files are wanted (no camera offer); elsewhere it stays open to all', async () => {
  for (const os of ['ios', 'android']) {
    const { page, errors, ctx } = await openApp({ init: { run: p => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => p, Plugins: {} }; }, arg: os } });
    const got = await page.evaluate(() => { const i = document.querySelector('#file-in'), out = []; i.click = () => out.push(i.accept); pickFile('backup'); pickFile('ics'); return out; });
    assert.deepEqual(got, os === 'ios' ? ['.json,application/json,text/plain', '.ics,text/calendar'] : ['', ''], os);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('a long client name wraps under the sheet title: the close button stays beside the title (UX-7)', async () => {
  const { page, errors, ctx } = await openApp();
  await startDemo(page);
  await page.evaluate(() => { S.clients.push({ id: 'long', name: 'Maria-Magdalena Papadopoulou-Konstantinidou de la Santísima Trinidad', phone: '71 230 914' }); S.settings.lastBackup = today(); save(); go('client-long'); });
  await page.waitForTimeout(400);
  // the seven sheets whose head carries the client's name under the title
  const sheets = { note: ['newNote', 'client'], program: ['editProg', 'id'], measure: ['addMeasure', 'id'], plan: ['editPlan', 'id'], consent: ['consent', 'id'], invoice: ['invoiceClient', 'id'], package: ['addPkg', 'id'] };
  const out = {};
  for (const k of Object.keys(sheets)) {
    await page.evaluate(([act, key]) => ACT[act]({ dataset: { [key]: 'long' }, closest: () => null }), sheets[k]);
    await page.waitForTimeout(400);
    out[k] = await page.evaluate(() => { const s = [...document.querySelectorAll('.modal .sheet')].pop(), h = s.querySelector('.card-head h2').getBoundingClientRect(), x = s.querySelector('.card-head [data-act=close]').getBoundingClientRect();
      return x.top < h.bottom && x.left > h.left; });
    await page.evaluate(() => closeModal());
    await page.waitForTimeout(450);
  }
  assert.deepEqual(out, { note: true, program: true, measure: true, plan: true, consent: true, invoice: true, package: true });
  // the "Notes to write" card on Today keeps its Hide button beside the heading
  await page.evaluate(() => { S.appts.push({ id: 'ln1', clientId: 'long', serviceId: S.services[0].id, placeId: 'own', kind: 'private', date: addDays(today(), -1), time: '10:00', duration: 45, price: 30, cut: 0, cutPct: 0, cost: 0, status: 'done', paid: true, method: 'Cash', notes: '' }); save(); go('today'); });
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => { const h = document.querySelector('#notes-due .card-head h2').getBoundingClientRect(), b = document.querySelector('#notes-due [data-act=noteAskOff]').getBoundingClientRect(); return b.top < h.bottom; }), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('"client since" names the month and the whole year, so it cannot be read as a day (UX-10)', async () => {
  const { page, errors, ctx } = await openApp();
  await startDemo(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(() => { S.settings.lastBackup = today(); save(); go('client-demo-c0'); });
  await page.waitForTimeout(500);
  const tile = await page.evaluate(() => { const s = [...document.querySelectorAll('.stat4 div')].find(d => /client since/.test(d.textContent)), b = s.querySelector('b');
    return { text: b.textContent, fits: b.scrollWidth <= b.clientWidth }; });
  assert.match(tile.text, /^[A-Za-z]{3,5}\.? 20\d\d$/);
  assert.equal(tile.fits, true, `"${tile.text}" fits its tile`);
  assert.deepEqual(errors, []);
  await ctx.close();
});
