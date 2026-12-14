// Where the practice data lives on the phone: the second copy in a file (installed app), the storage warnings,
// smaller signatures, and the wording about where the data is kept.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openApp, signUp, fakeServer, closeBrowser, FAKE_FILES, fakeFiles } = require('./helpers');

after(closeBrowser);

const FILE = 'DATA/junctura-data.json';
const fileData = async page => { const f = await fakeFiles(page); return f[FILE] ? JSON.parse(f[FILE]) : null; };
const PERSIST = () => { Object.defineProperty(navigator, 'storage', { configurable: true, value: { persist: async () => { localStorage.setItem('persistAsked', String(+(localStorage.getItem('persistAsked') || 0) + 1)); return true; } } }); };

test('installed app without an account: the data is copied to a file and comes back when the storage was emptied', async () => {
  const { page, errors, ctx } = await openApp({ init: [FAKE_FILES, PERSIST] });
  await page.fill('#o-name', 'Karim Haddad');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => localStorage.getItem('persistAsked')), '1', 'the system was asked to keep the storage');
  await page.evaluate(() => { S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' }); S.settings.pinHash = 'abc'; save(); });
  assert.equal(await fileData(page), null, 'the copy is written a moment after the save, not on every keystroke');
  await page.waitForTimeout(2600);
  let f = await fileData(page);
  assert.equal(f.data.clients[0].name, 'Maya Khoury');
  // the phone empties the web view's storage
  await page.evaluate(() => { localStorage.removeItem('physiodesk.v1'); localStorage.removeItem('physiodesk.sync'); });
  await page.reload();
  await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => S.clients.map(c => c.name).join()), 'Maya Khoury', 'restored before the first screen');
  assert.equal(await page.evaluate(() => S.settings.therapist), 'Karim Haddad');
  assert.equal(await page.evaluate(() => LOCKED), true, 'the PIN lock came back with it');
  assert.ok(await page.evaluate(() => !!localStorage.getItem('physiodesk.v1')), 'and it is in the storage again');
  // when the storage has data, the file is never used instead
  await page.evaluate(() => { const fs = JSON.parse(localStorage.getItem('fakeFS')); const j = JSON.parse(fs['DATA/junctura-data.json']); j.data.clients = [{ id: 'cX', name: 'From the file' }]; fs['DATA/junctura-data.json'] = JSON.stringify(j); localStorage.setItem('fakeFS', JSON.stringify(fs)); });
  await page.reload();
  await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => S.clients.map(c => c.name).join()), 'Maya Khoury');
  // erase everything: the file no longer holds the clients
  await page.evaluate(() => { document.getElementById('lock-root').innerHTML = ''; LOCKED = false; go('setup'); });
  await page.waitForTimeout(300);
  await page.click('[data-act=eraseAll]');
  await page.waitForTimeout(500);
  assert.match(await page.textContent('.modal'), /on this phone are deleted/);
  await page.click('.modal [data-act=askBtn]');
  await page.waitForTimeout(2900);
  f = await fileData(page);
  assert.equal(f.data.clients.length, 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('installed app with an account: the file never holds the sign-in, and sign-out, another user and deleting the account remove it', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true, init: FAKE_FILES });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  await page.evaluate(() => { S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' }); save(); });
  await page.waitForTimeout(5200);
  let files = await fakeFiles(page);
  assert.match(files[FILE], /Maya Khoury/);
  assert.doesNotMatch(files[FILE], /access_token|refresh_token|secret123/, 'no sign-in token or password in the file');
  assert.equal(JSON.parse(files[FILE]).sync.uid, 'u-0', 'the sync notes travel with the data');
  // the session ends without a sign-out and the phone empties the storage: the file brings Karim's data back behind the sign-in screen
  await page.evaluate(() => sb().auth.signOut());
  await page.waitForTimeout(400);
  await page.evaluate(() => { localStorage.removeItem('physiodesk.v1'); localStorage.removeItem('physiodesk.sync'); });
  await page.reload();
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => S.clients.length), 1);
  assert.equal(await page.evaluate(() => document.getElementById('auth-root').hidden), false);
  // another person signs in on this phone: none of it is shown, uploaded or left in the file
  await signUp(page, 'Lara Saab', 'lara@example.com');
  await page.waitForTimeout(4200);
  assert.equal(await page.evaluate(() => S.clients.length), 0);
  files = await fakeFiles(page);
  assert.doesNotMatch(files[FILE] || '', /Maya Khoury/);
  let srv = await fakeServer(page);
  assert.equal(srv.records.filter(r => r.user_id === 'u-1' && r.kind === 'clients').length, 0);
  // sign out removes the file
  await page.evaluate(() => { if (stack.length) closeModal(); });
  await page.waitForTimeout(500);
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  await page.click('[data-act=signOut]');
  await page.waitForTimeout(700);
  await page.click('.modal [data-act=askBtn]');
  await page.waitForTimeout(1200);
  files = await fakeFiles(page);
  assert.ok(!files[FILE] || !/"clients":\[\{/.test(files[FILE]), 'no client data is left in the file after sign-out');
  // Karim signs in again, then deletes his account
  await page.fill('#au-email', 'karim@example.com');
  await page.fill('#au-pass', 'secret123');
  await page.click('#au-go');
  await page.waitForTimeout(4200);
  assert.match((await fakeFiles(page))[FILE], /Maya Khoury/);
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  await page.click('[data-act=deleteAccount]');
  await page.fill('#da-c', 'DELETE');
  await page.click('.modal button[type=submit]');
  await page.waitForTimeout(3200);
  files = await fakeFiles(page);
  assert.doesNotMatch(files[FILE] || '', /Maya Khoury/, 'deleting the account removes the copy');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('new signatures are stored smaller, in the same form as before', async () => {
  const { page, errors, ctx } = await openApp();
  await page.fill('#o-name', 'Karim Haddad');
  await page.click('[data-act=onbStart][data-demo]');
  await page.waitForTimeout(600);
  await page.evaluate(() => go('client-demo-c0'));
  await page.waitForTimeout(400);
  await page.evaluate(() => { const c = getClient('demo-c0'); delete c.consent; render(); });
  await page.click('[data-act=consent]');
  await page.waitForTimeout(500);
  await page.evaluate(() => { const cv = document.getElementById('sig-c'), x = cv.getContext('2d'); x.beginPath(); x.moveTo(15, 20); x.bezierCurveTo(300, 290, 500, 10, 885, 270); x.stroke(); cv.dataset.empty = '0'; });
  await page.click('[data-act=consentSave]');
  await page.waitForTimeout(500);
  const sig = await page.evaluate(() => getClient('demo-c0').consent.sig);
  assert.match(sig, /^data:image\/png;base64,/);
  const size = await page.evaluate(src => new Promise(res => { const i = new Image(); i.onload = () => res([i.width, i.height]); i.src = src; }), sig);
  assert.ok(size[0] <= 450 && size[0] > 400, 'at most 450 px wide, was up to 900: ' + size);
  assert.ok(sig.length < 20000, 'a few thousand characters: ' + sig.length);
  // it is still shown and still survives a restart
  await page.reload();
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => getClient('demo-c0').consent.sig.length), sig.length);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Settings shows the storage used; a nearly full storage warns on every tab; wording matches where the data is', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  assert.match(await page.textContent('#store-used'), /Junctura uses \d+\.\d+ MB of about 5 MB of storage on this phone/);
  const body = await page.textContent('#app');
  assert.match(body, /Your data is saved in your account and on this phone/);
  assert.doesNotMatch(body, /on this phone only/, 'an account user is not told the data is on the phone only');
  await page.evaluate(() => { STORED = 4.1e6; go('today'); });
  await page.waitForTimeout(300);
  assert.match(await page.textContent('#alerts'), /almost full.*4\.1 of about 5 MB/s);
  assert.deepEqual(errors, []);
  await ctx.close();
  // without accounts the old wording is still true
  const o = await openApp();
  await o.page.fill('#o-name', 'Karim');
  await o.page.click('[data-act=onbStart]:not([data-demo])');
  await o.page.waitForTimeout(300);
  await o.page.evaluate(() => go('setup'));
  await o.page.waitForTimeout(300);
  assert.match(await o.page.textContent('#app'), /Your data is stored on this phone only/);
  assert.deepEqual(o.errors, []);
  await o.ctx.close();
});
