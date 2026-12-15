// Where the practice data lives on the phone: the second copy in a file (installed app), the storage warnings,
// smaller signatures, and the wording about where the data is kept.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { ROOT, APP, openApp, signUp, fakeServer, closeBrowser, FAKE_FILES, fakeFiles } = require('./helpers');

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

// the phone refuses to store the practice data while localStorage fakeFull is set (a full storage)
const FULL = () => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'physiodesk.v1' && localStorage.getItem('fakeFull')) throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; };
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('physiodesk.v1')).clients.map(c => c.id).join());

test('installed app: stored data that cannot be read is replaced by the file copy, and the good file is not overwritten by an empty start', async () => {
  const { page, errors, ctx } = await openApp({ init: FAKE_FILES });
  await page.fill('#o-name', 'Karim Haddad');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  await page.evaluate(() => { for (let i = 1; i <= 3; i++) S.clients.push({ id: 'c' + i, name: 'Client ' + i, phone: '' }); S.notes.push({ id: 'n1', clientId: 'c1', date: today(), text: 'Assessment', pain: 4 }); save(); });
  await page.waitForTimeout(2600);
  assert.equal((await fileData(page)).data.clients.length, 3);
  // the stored text is cut short (the phone was switched off in the middle of a write)
  await page.evaluate(() => { const t = localStorage.getItem('physiodesk.v1'); localStorage.setItem('physiodesk.v1', t.slice(0, t.length - 40)); });
  await page.reload();
  await page.waitForTimeout(900);
  assert.equal(await page.evaluate(() => S.clients.map(c => c.id).join()), 'c1,c2,c3', 'the clients are on screen, taken from the file');
  assert.equal(await page.evaluate(() => S.notes.length), 1);
  const text = await page.textContent('#alerts');
  assert.match(text, /The data saved on this phone could not be read/);
  assert.match(text, /Junctura went back to its own second copy on this phone\. Check that your latest entries are there\./);
  assert.doesNotMatch(text, /started empty/);
  assert.ok(await page.evaluate(() => !!localStorage.getItem('physiodesk.v1.broken')), 'the unreadable text is still kept and offered');
  await page.waitForTimeout(2800);
  assert.equal((await fileData(page)).data.clients.length, 3, 'the file still holds them');
  assert.equal(await stored(page), 'c1,c2,c3', 'and so does the storage again');
  // the next start reads the storage as usual and says nothing wrong about an empty start
  await page.reload();
  await page.waitForTimeout(900);
  assert.equal(await page.evaluate(() => S.clients.length), 3);
  assert.doesNotMatch(await page.textContent('#alerts'), /started empty/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('installed app with an account: unreadable stored data comes back from the file copy, what was not uploaded yet goes up, and nothing is deleted from the account', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true, init: FAKE_FILES });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  await page.evaluate(() => { S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '' }, { id: 'c2', name: 'Omar Haddad', phone: '' }); save(); });
  await page.waitForTimeout(5200);
  // a client entered without a connection: on the phone and in the file, not in the account
  await page.evaluate(() => { S.clients.push({ id: 'c3', name: 'Typed Offline', phone: '' }); saveQuiet(); });
  await page.waitForTimeout(2600);
  assert.equal((await fakeServer(page)).records.filter(r => r.id === 'c3').length, 0);
  await page.evaluate(() => { const t = localStorage.getItem('physiodesk.v1'); localStorage.setItem('physiodesk.v1', t.slice(0, t.length - 40)); });
  await page.reload();
  await page.waitForTimeout(4500);
  assert.equal(await page.evaluate(() => S.clients.map(c => c.id).sort().join()), 'c1,c2,c3');
  assert.match(await page.textContent('#alerts'), /Junctura went back to its own second copy on this phone and is checking it against your account\./);
  const srv = await fakeServer(page);
  assert.equal(srv.records.filter(r => r.id === 'c3' && !r.deleted).length, 1, 'the client that was only on the phone is in the account now');
  assert.equal(srv.records.filter(r => r.deleted).length, 0, 'nothing was deleted from the account');
  assert.equal(await page.evaluate(() => CLOUD.state), 'ok');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('installed app: what was entered while the storage refused to save comes back from the file copy at the next start', async () => {
  const { page, errors, ctx } = await openApp({ init: [FAKE_FILES, FULL] });
  await page.fill('#o-name', 'Karim Haddad');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  await page.evaluate(() => { S.clients.push({ id: 'c1', name: 'Saved Before', phone: '' }); save(); });
  await page.waitForTimeout(2600);
  await page.evaluate(() => { localStorage.setItem('fakeFull', '1'); S.clients.push({ id: 'c2', name: 'Typed When Full', phone: '' }); S.notes.push({ id: 'n2', clientId: 'c2', date: today(), text: 'Assessment', pain: 4 }); save(); });
  await page.waitForTimeout(2600);
  assert.match(await page.textContent('#alerts'), /Changes are not being saved on this phone/);
  assert.equal(await stored(page), 'c1', 'the storage did not take the new client');
  assert.equal((await fileData(page)).data.clients.map(c => c.id).join(), 'c1,c2', 'the file did');
  // the app is closed and opened again; the phone has room again
  await page.evaluate(() => localStorage.removeItem('fakeFull'));
  await page.reload();
  await page.waitForTimeout(900);
  assert.equal(await page.evaluate(() => S.clients.map(c => c.id).join()), 'c1,c2', 'the client typed while the storage was full is on screen');
  assert.equal(await page.evaluate(() => S.notes.map(n => n.id).join()), 'n2');
  await page.evaluate(() => { S.clients.push({ id: 'c3', name: 'Next Day', phone: '' }); save(); });
  await page.waitForTimeout(2800);
  const f = await fileData(page);
  assert.equal(f.data.clients.map(c => c.id).join(), 'c1,c2,c3', 'and stays in the file after the next save');
  assert.equal(f.data.notes.length, 1);
  assert.equal(await stored(page), 'c1,c2,c3');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('installed app with an account: a file copy that outlived a sign-out never brings the signed-out account’s clients back', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true, init: FAKE_FILES });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  await page.evaluate(() => { S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' }); save(); });
  await page.waitForTimeout(5200);
  const old = (await fakeFiles(page))[FILE];
  assert.match(old, /Maya Khoury/);
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  await page.click('[data-act=signOut]');
  await page.waitForTimeout(700);
  await page.click('.modal [data-act=askBtn]');
  await page.waitForTimeout(300);
  // the app is killed at once: the file was neither deleted nor written again, and still holds the account's data
  // (the file is put back from a page that is not the app, because the app writes its copy when it is closed normally)
  await page.goto('file://' + path.join(ROOT, 'www', 'build.js'));
  await page.evaluate(old => { const fs = JSON.parse(localStorage.getItem('fakeFS') || '{}'); fs['DATA/junctura-data.json'] = old; localStorage.setItem('fakeFS', JSON.stringify(fs)); }, old);
  await page.goto(APP);
  await page.waitForTimeout(900);
  assert.match(await page.evaluate(() => localStorage.getItem('fakeFS')), /Maya Khoury/, 'the old file was there at this start');
  assert.equal(await page.evaluate(() => S.clients.length), 0, 'the phone stays empty after the sign-out');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('physiodesk.v1')).clients.length), 0);
  await page.waitForTimeout(2800);
  assert.doesNotMatch((await fakeFiles(page))[FILE] || '', /Maya Khoury/, 'and the old file is replaced');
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
