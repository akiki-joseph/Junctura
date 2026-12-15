// The account is the safety net: these tests check that a phone in trouble (interrupted download, full storage,
// unreadable data, another person's data, an old backup) can never empty or overwrite it by accident.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openApp, signUp, fakeServer, closeBrowser } = require('./helpers');

after(closeBrowser);

const start = async (opts = {}) => {
  const o = await openApp({ cloud: true, ...opts });
  await signUp(o.page);
  await o.page.click('[data-act=onbStart]:not([data-demo])');
  await o.page.waitForTimeout(400);
  return o;
};
const synced = async page => { await page.evaluate(() => cloudSync()); await page.waitForTimeout(700); };
const signOut = async page => {
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  await page.click('[data-act=signOut]');
  await page.waitForTimeout(700);
  await page.click('.modal [data-act=askBtn]');
  await page.waitForTimeout(1000);
};
const signIn = async (page, email = 'karim@example.com', pass = 'secret123') => {
  await page.fill('#au-email', email);
  await page.fill('#au-pass', pass);
  await page.click('#au-go');
  await page.waitForTimeout(1500);
};
// a change made on another device: edits the row in the fake cloud and gives it a newer time
const otherDevice = (page, id, patch) => page.evaluate(([id, patch]) => {
  const s = JSON.parse(localStorage.getItem('fakeServer')); s.t++;
  const r = s.records.find(x => x.id === id); r.data = { ...r.data, ...patch }; r.updated_at = new Date(1700000000000 + s.t * 1000).toISOString();
  localStorage.setItem('fakeServer', JSON.stringify(s));
}, [id, patch]);
const row = (srv, id) => srv.records.find(r => r.id === id);
const addClients = (page, n, from = 1) => page.evaluate(([n, from]) => {
  for (let i = from; i < from + n; i++) S.clients.push({ id: 'c' + i, name: 'Client ' + String(i).padStart(2, '0'), phone: '' });
  save();
}, [n, from]);

test('an interrupted first download never pushes factory settings over the account', async () => {
  const { page, errors, ctx } = await start();
  await page.evaluate(() => {
    S.settings.currency = 'EUR'; S.settings.docName = 'Karim Haddad PT'; S.settings.reminder = 'My own wording {name}';
    S.services.find(s => s.id === 's1').price = 85; S.places.push({ id: 'p1', name: 'Clinic', cut: 10, fee: 15 });   // a new account starts without a clinic
    S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '' }); save();
  });
  await page.waitForTimeout(3200);
  await signOut(page);
  // sign in on a "new phone": the first download fails once, and the sync runs again by itself later
  await page.evaluate(() => { window.__failReads = 1; });
  await signIn(page);
  assert.equal(await page.evaluate(() => CLOUD.state), 'error');
  assert.equal(await page.evaluate(() => SYNC.first), true, 'the account does not count as synced yet');
  let srv = await fakeServer(page);
  assert.equal(row(srv, 'main').data.currency, 'EUR', 'nothing was uploaded after the failed download');
  await synced(page);
  await synced(page);
  srv = await fakeServer(page);
  assert.equal(row(srv, 'main').data.currency, 'EUR');
  assert.equal(row(srv, 'main').data.docName, 'Karim Haddad PT');
  assert.equal(row(srv, 'main').data.reminder, 'My own wording {name}');
  assert.equal(row(srv, 's1').data.price, 85);
  assert.equal(row(srv, 'p1').data.cut, 10);
  assert.equal(await page.evaluate(() => S.settings.currency + '|' + S.services.find(s => s.id === 's1').price + '|' + S.clients.length), 'EUR|85|1');
  assert.equal(await page.evaluate(() => !!SYNC.first), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('storage full, then a restart: what is missing on the phone is not deleted from the account', async () => {
  const { page, errors, ctx } = await start();
  await addClients(page, 1);
  await page.waitForTimeout(3200);
  // from now on the phone refuses to store the practice data (storage full); the small sync notes still save
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === 'physiodesk.v1') throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); };
    S.clients.push({ id: 'c2', name: 'Rami Aoun', phone: '' });
    S.notes.push({ id: 'n2', clientId: 'c2', date: today(), text: 'Assessment', pain: 4 });
    save();
  });
  await page.waitForTimeout(400);
  assert.match(await page.textContent('#alerts'), /not being saved on this phone/, 'the warning is on screen');
  await page.waitForTimeout(3200);
  await page.evaluate(() => go('clients'));
  await page.waitForTimeout(300);
  assert.match(await page.textContent('#alerts'), /not being saved on this phone/, 'and stays there on every tab');
  let srv = await fakeServer(page);
  assert.equal(row(srv, 'c2').deleted, false, 'the new client reached the account');
  // restart: the phone comes back with its older copy
  await page.reload();
  await page.waitForTimeout(1800);
  await synced(page);
  srv = await fakeServer(page);
  assert.equal(row(srv, 'c2').deleted, false, 'still in the account');
  assert.equal(row(srv, 'n2').deleted, false);
  assert.equal(row(srv, 'n2').data.text, 'Assessment', 'with its content');
  assert.equal(await page.evaluate(() => S.clients.map(c => c.id).sort().join()), 'c1,c2', 'and back on the phone');
  assert.equal(await page.evaluate(() => document.getElementById('alerts').textContent), '', 'saving works again: the warning is gone');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a push that would delete a large part of the account stops and asks', async () => {
  const { page, errors, ctx } = await start();
  await addClients(page, 40);
  await page.waitForTimeout(3200);
  // 35 clients vanish from the phone without the user deleting them
  await page.evaluate(() => { S.clients = S.clients.slice(0, 5); save(); });
  await page.waitForTimeout(3200);
  let srv = await fakeServer(page);
  assert.equal(srv.records.filter(r => r.deleted).length, 0, 'nothing was deleted');
  assert.match(await page.textContent('.modal h2'), /Delete 35 records from your account\?/);
  assert.match(await page.textContent('#cloud-state'), /Sync paused/);
  await page.click('.modal [data-act=askBtn]:has-text("Keep them")');
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => S.clients.length), 40, 'they are back on the phone');
  srv = await fakeServer(page);
  assert.equal(srv.records.filter(r => r.deleted).length, 0);
  // the same again, but this time it was meant
  await page.evaluate(() => { S.clients = S.clients.slice(0, 5); save(); });
  await page.waitForTimeout(3200);
  await page.click('.modal [data-act=askBtn]:has-text("Delete them")');
  await page.waitForTimeout(1500);
  srv = await fakeServer(page);
  assert.equal(srv.records.filter(r => r.deleted).length, 35);
  // deleting one client with many sessions was confirmed already and goes through without a second question
  await page.evaluate(() => {
    for (let i = 0; i < 30; i++) S.appts.push({ id: 'a' + i, clientId: 'c1', serviceId: 's1', placeId: 'own', kind: 'private', date: '2026-01-' + String(i % 28 + 1).padStart(2, '0'), time: '10:00', duration: 45, price: 30, cut: 0, status: 'done', paid: true });
    save();
  });
  await page.waitForTimeout(3200);
  await page.evaluate(() => go('client-c1'));
  await page.waitForTimeout(300);
  await page.click('[data-act=deleteClient]');
  await page.waitForTimeout(500);
  assert.match(await page.textContent('.modal'), /on all your devices/);
  await page.click('.modal [data-act=askBtn]');
  await page.waitForTimeout(3600);
  srv = await fakeServer(page);
  assert.equal(row(srv, 'a7').deleted, true);
  assert.equal(await page.evaluate(() => CLOUD.state), 'ok');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('data on the phone that cannot be read: the copy is kept and the account is not emptied', async () => {
  const { page, errors, ctx } = await start();
  await addClients(page, 3);
  await page.waitForTimeout(3200);
  await page.evaluate(() => localStorage.setItem('physiodesk.v1', '{"clients":[{"id":"c1","na'));
  await page.reload();
  await page.waitForTimeout(1800);
  await synced(page);
  const srv = await fakeServer(page);
  assert.equal(srv.records.filter(r => r.deleted).length, 0, 'nothing deleted in the account');
  assert.equal(await page.evaluate(() => S.clients.length), 3, 'the account’s data is back on the phone');
  assert.equal(await page.evaluate(() => localStorage.getItem('physiodesk.v1.broken')), '{"clients":[{"id":"c1","na', 'the unreadable data was kept');
  assert.match(await page.textContent('#alerts'), /could not be read/);
  await page.click('[data-act=brokenDrop]');
  await page.waitForTimeout(500);
  await page.click('.modal [data-act=askBtn]');
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => localStorage.getItem('physiodesk.v1.broken')), null);
  assert.equal(await page.evaluate(() => document.getElementById('alerts').textContent), '');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('without an account: unreadable data starts empty, keeps the copy and says so', async () => {
  const { page, errors, ctx } = await openApp();
  await page.evaluate(() => localStorage.setItem('physiodesk.v1', 'not json at all'));
  await page.reload();
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => localStorage.getItem('physiodesk.v1.broken')), 'not json at all');
  await page.evaluate(() => { closeModal(); });
  await page.waitForTimeout(500);
  assert.match(await page.textContent('#alerts'), /could not be read.*Restore your latest backup/s);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('restore a backup while signed in: adds by default, replacing is a separate choice that says what goes', async () => {
  const { page, errors, ctx } = await start();
  await addClients(page, 2);
  await page.evaluate(() => { S.notes.push({ id: 'n1', clientId: 'c2', date: today(), text: 'Keep me', pain: '' }); save(); });
  await page.waitForTimeout(3200);
  const backup = JSON.stringify({ app: 'Junctura', data: { settings: { currency: 'LL', therapist: 'Old name' }, clients: [{ id: 'c1', name: 'Client 01 (from the backup)' }, { id: 'c9', name: 'Only in the backup' }], appts: [], notes: [], expenses: [] } });
  await page.evaluate(t => restoreFrom(t), backup);
  await page.waitForTimeout(500);
  const text = await page.textContent('.modal');
  assert.match(text, /on all your devices/);
  assert.match(text, /1 client, 1 note that are not in the file will be deleted/);
  assert.deepEqual(await page.$$eval('.modal [data-act=askBtn]', b => b.map(x => x.textContent)), ['Replace everything', 'Add to my account']);
  await page.click('.modal [data-act=askBtn]:has-text("Add to my account")');
  await page.waitForTimeout(3600);
  assert.equal(await page.evaluate(() => S.clients.map(c => c.id).sort().join()), 'c1,c2,c9');
  assert.equal(await page.evaluate(() => getClient('c1').name), 'Client 01', 'a client that is still here stays as it is now, not as the file has it');
  assert.equal(await page.evaluate(() => S.settings.currency), '$', 'settings stay as they are');
  let srv = await fakeServer(page);
  assert.equal(srv.records.filter(r => r.deleted).length, 0, 'nothing was removed from the account');
  assert.equal(row(srv, 'c9').data.name, 'Only in the backup');
  // replace
  await page.evaluate(t => restoreFrom(t), backup);
  await page.waitForTimeout(500);
  await page.click('.modal [data-act=askBtn]:has-text("Replace everything")');
  await page.waitForTimeout(3600);
  assert.equal(await page.evaluate(() => S.clients.map(c => c.id).sort().join()), 'c1,c9');
  srv = await fakeServer(page);
  assert.equal(row(srv, 'c2').deleted, true);
  assert.equal(row(srv, 'n1').deleted, true);
  assert.equal(row(srv, 'main').data.currency, 'LL');
  // after a restart the restored data is not mistaken for an old copy
  await page.reload();
  await page.waitForTimeout(1800);
  assert.equal(await page.evaluate(() => S.clients.map(c => c.id).sort().join()), 'c1,c9');
  // erase everything says it is about the account
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  await page.click('[data-act=eraseAll]');
  await page.waitForTimeout(500);
  assert.match(await page.textContent('.modal'), /deleted from your account karim@example\.com, on all your devices/);
  assert.match(await page.textContent('.modal [data-act=askBtn]'), /Erase from my account/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Add to my account brings back what was deleted and leaves the rest as it is now: a paid session, a signed note and today’s price are not put back', async () => {
  const { page, errors, ctx } = await start();
  await page.evaluate(() => {
    S.settings.docName = 'Karim Haddad PT';
    S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '' }, { id: 'c2', name: 'Deleted by mistake', phone: '' });
    S.appts.push({ id: 'a1', clientId: 'c1', serviceId: 's1', date: today(), time: '10:00', duration: 45, price: 30, status: 'scheduled', paid: false },
      { id: 'a2', clientId: 'c2', serviceId: 's1', date: today(), time: '11:00', duration: 45, price: 30, status: 'scheduled', paid: false },
      { id: 'a3', clientId: 'c1', serviceId: 's1', date: addDays(today(), -7), time: '10:00', duration: 45, price: 30, status: 'done', paid: false });
    S.notes.push({ id: 'n1', clientId: 'c1', apptId: 'a1', date: today(), text: 'First draft', pain: '' });
    const v = invDraft(getClient('c1'), [S.appts.find(a => a.id === 'a3')]); v.id = 'v1'; S.invoices.push(v); S.settings.invNext = 2;
    save();
  });
  await page.waitForTimeout(3200);
  const backup = await page.evaluate(() => JSON.stringify({ app: 'Junctura', data: { ...S, settings: { ...S.settings, pinHash: '' } } }));
  // the days after the backup: the session is done and paid, the note is finished and signed, a price changes, a client is deleted by mistake
  await page.evaluate(() => {
    Object.assign(S.appts.find(a => a.id === 'a1'), { status: 'done', paid: true, method: 'Cash' });
    const n = S.notes.find(x => x.id === 'n1'); n.text = 'Final wording'; n.pain = 3; signNote(n);
    S.services.find(x => x.id === 's1').price = 45;
    S.invoices.find(x => x.id === 'v1').void = { at: new Date().toISOString(), by: 'Karim Haddad PT', reason: 'wrong price' };
    S.clients = S.clients.filter(c => c.id !== 'c2'); S.appts = S.appts.filter(a => a.clientId !== 'c2');
    save();
  });
  await page.waitForTimeout(3200);
  let srv = await fakeServer(page);
  assert.equal(row(srv, 'c2').deleted, true);
  const t1 = row(srv, 'a1').updated_at, t2 = row(srv, 'n1').updated_at, t3 = row(srv, 'v1').updated_at, signedAt = row(srv, 'n1').data.signedAt;
  assert.ok(signedAt);
  assert.equal(row(srv, 'v1').data.void.reason, 'wrong price');
  await page.evaluate(t => restoreFrom(t), backup);
  await page.waitForTimeout(500);
  const text = await page.textContent('.modal');
  assert.match(text, /Add to my account brings back what is in the file and no longer in your account\. What you have now stays exactly as it is, and nothing is removed\./);
  // replacing says what it would undo: the note signed and the invoice cancelled since the backup
  assert.match(text, /Replace everything makes the account exactly like the file.*It also undoes what was done since the backup: 1 signed note goes back to its unsigned wording and 1 cancelled invoice becomes valid again\./s);
  await page.click('.modal [data-act=askBtn]:has-text("Add to my account")');
  await page.waitForTimeout(3600);
  const now = await page.evaluate(() => { const a = S.appts.find(x => x.id === 'a1'), n = S.notes.find(x => x.id === 'n1');
    return { c2: !!getClient('c2'), a2: S.appts.some(x => x.id === 'a2'), status: a.status, paid: a.paid, text: n.text, signedAt: n.signedAt, altered: noteAltered(n), price: S.services.find(x => x.id === 's1').price }; });
  assert.deepEqual(now, { c2: true, a2: true, status: 'done', paid: true, text: 'Final wording', signedAt, altered: false, price: 45 });
  srv = await fakeServer(page);
  assert.equal(row(srv, 'c2').deleted, false, 'the deleted client is back in the account');
  assert.equal(row(srv, 'a2').deleted, false);
  assert.equal(row(srv, 'a1').updated_at, t1, 'the paid session was not uploaded again');
  assert.equal(row(srv, 'n1').updated_at, t2, 'the signed note was not uploaded again');
  assert.equal(row(srv, 'a1').data.paid, true);
  assert.equal(row(srv, 'n1').data.text, 'Final wording');
  assert.equal(row(srv, 'n1').data.signedAt, signedAt);
  assert.equal(row(srv, 'v1').updated_at, t3, 'the cancelled invoice was not uploaded again');
  assert.equal(await page.evaluate(() => S.invoices.find(x => x.id === 'v1').void.reason), 'wrong price', 'and stays cancelled');
  assert.equal(srv.records.filter(r => r.deleted).length, 0, 'nothing was removed');
  // a backup that undoes nothing says nothing about it
  await page.evaluate(() => restoreFrom(JSON.stringify({ app: 'Junctura', data: S })));
  await page.waitForTimeout(500);
  assert.doesNotMatch(await page.textContent('.modal'), /It also undoes/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

// what another device did to one row of the account: f(data) returns the new data (a row that is not there yet is added)
const otherDeviceDid = (page, kind, id, f) => page.evaluate(([kind, id, f]) => {
  const s = JSON.parse(localStorage.getItem('fakeServer')); s.t++;
  let r = s.records.find(x => x.kind === kind && x.id === id);
  if (!r) { r = { user_id: s.users[0].id, kind, id, data: { id }, deleted: false }; s.records.push(r); }
  r.data = new Function('d', 'return (' + f + ')(d)')(r.data); r.updated_at = new Date(1700000000000 + s.t * 1000).toISOString();
  localStorage.setItem('fakeServer', JSON.stringify(s));
}, [kind, id, f.toString()]);

test('a note signed on another phone stays signed, with its addendum, when this phone uploads an older unsigned copy', async () => {
  const { page, errors, ctx } = await start();
  await page.evaluate(() => {
    S.settings.docName = 'Karim Haddad PT';
    S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '' });
    S.notes.push({ id: 'n1', clientId: 'c1', date: '2026-12-01', text: 'Kne pain after running', pain: 4 }, { id: 'n2', clientId: 'c1', date: '2026-12-02', text: 'Plain note', pain: '' });
    save();
  });
  await page.waitForTimeout(3200);
  // the other phone signs the note and adds to it
  const sh = await page.evaluate(() => noteHash(S.notes.find(n => n.id === 'n1')));
  await page.evaluate(sh => { window.__sh = sh; }, sh);
  await otherDeviceDid(page, 'notes', 'n1', `d => ({ ...d, signedAt: '2026-12-01T16:00:00.000Z', signedBy: 'Karim Haddad PT', sh: ${JSON.stringify(sh)}, add: [{ at: '2026-12-02T08:00:00.000Z', by: 'Karim Haddad PT', text: 'Seen by Dr. Rossi' }] })`);
  // this phone has not synced since: it corrects a typo in its unsigned copy, and an ordinary note, then syncs
  await page.evaluate(() => { S.notes.find(n => n.id === 'n1').text = 'Knee pain after running'; S.notes.find(n => n.id === 'n2').text = 'Plain note, edited'; save(); });
  await page.waitForTimeout(3600);
  await synced(page);
  let srv = await fakeServer(page);
  const want = { text: 'Kne pain after running', signedAt: '2026-12-01T16:00:00.000Z', sh, add: 1 };
  const see = d => ({ text: d.text, signedAt: d.signedAt, sh: d.sh, add: (d.add || []).length });
  assert.deepEqual(see(row(srv, 'n1').data), want, 'the account keeps the signed note');
  assert.deepEqual(see(await page.evaluate(() => S.notes.find(n => n.id === 'n1'))), want, 'and this phone now has it');
  assert.equal(await page.evaluate(() => noteAltered(S.notes.find(n => n.id === 'n1'))), false);
  assert.equal(row(srv, 'n2').data.text, 'Plain note, edited', 'an ordinary edit goes up as always');

  // the other way round: an older copy of the app (or a phone that raced) writes its unsigned copy straight into the account
  await otherDeviceDid(page, 'notes', 'n1', d => { const o = { ...d, text: 'Unsigned older copy' }; delete o.signedAt; delete o.signedBy; delete o.sh; delete o.add; return o; });
  await synced(page);
  assert.deepEqual(see(await page.evaluate(() => S.notes.find(n => n.id === 'n1'))), want, 'the phone that holds the signed note keeps it');
  await page.waitForTimeout(3600);
  srv = await fakeServer(page);
  assert.deepEqual(see(row(srv, 'n1').data), want, 'and puts it back into the account');
  // an addendum written on each of two phones: both stay; "entered in error" on the other phone stays
  await otherDeviceDid(page, 'notes', 'n1', d => ({ ...d, add: [...d.add, { at: '2026-12-03T09:00:00.000Z', by: 'K', text: 'From the other phone' }], void: { at: '2026-12-04T09:00:00.000Z', by: 'K', reason: 'wrong file' } }));
  await page.evaluate(() => { const n = S.notes.find(x => x.id === 'n1'); n.add = n.add.concat([{ at: '2026-12-03T10:00:00.000Z', by: 'K', text: 'From this phone' }]); save(); });
  await page.waitForTimeout(3600);
  await synced(page);
  await page.waitForTimeout(3200);
  srv = await fakeServer(page);
  for (const d of [row(srv, 'n1').data, await page.evaluate(() => S.notes.find(n => n.id === 'n1'))]) {
    assert.deepEqual(d.add.map(x => x.text), ['Seen by Dr. Rossi', 'From the other phone', 'From this phone']);
    assert.equal(d.void.reason, 'wrong file'); assert.equal(d.signedAt, want.signedAt);
  }
  assert.equal(srv.records.filter(r => r.deleted).length, 0);
  assert.equal(await page.evaluate(() => CLOUD.state), 'ok');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('an invoice cancelled on another phone stays cancelled when this phone, not yet synced, marks its session paid', async () => {
  const { page, errors, ctx } = await start();
  await page.evaluate(() => {
    S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '' });
    S.appts.push({ id: 'a1', clientId: 'c1', serviceId: 's1', date: today(), time: '10:00', duration: 45, price: 30, status: 'done', paid: false });
    const v = invDraft(getClient('c1'), [S.appts.find(a => a.id === 'a1')]); v.id = 'v1'; S.invoices.push(v); S.settings.invNext = 2;
    save();
  });
  await page.waitForTimeout(3200);
  let srv = await fakeServer(page);
  assert.equal(row(srv, 'v1').data.no, 'INV-0001');
  // the other phone cancels INV-0001 and bills the session again, at the corrected price, as INV-0002
  await otherDeviceDid(page, 'invoices', 'v1', d => ({ ...d, void: { at: '2026-12-10T09:00:00.000Z', by: 'K', reason: 'wrong price' } }));
  await otherDeviceDid(page, 'invoices', 'v2', d => ({ id: 'v2', no: 'INV-0002', date: '2026-12-10', clientId: 'c1', name: 'Maya Khoury', phone: '', address: '', apptIds: ['a1'], lines: [{ a: 'a1', date: '2026-12-10', text: 'Session', amount: 35 }], total: 35, rate: 0, taxName: '', cur: '$', paid: false, paidAmt: 0, methods: [] }));
  // this phone only marks the session paid; the app then brings its own copy of INV-0001 in step by itself
  await page.evaluate(() => { Object.assign(S.appts.find(a => a.id === 'a1'), { paid: true, method: 'Cash' }); save(); });
  assert.equal(await page.evaluate(() => S.invoices.find(v => v.id === 'v1').paid), true);
  await page.waitForTimeout(3600);
  await synced(page);
  srv = await fakeServer(page);
  assert.equal(row(srv, 'v1').data.void.reason, 'wrong price', 'INV-0001 is still cancelled in the account');
  assert.equal(row(srv, 'v1').data.paid, false);
  assert.equal(row(srv, 'a1').data.paid, true, 'the payment itself went up');
  const mine = await page.evaluate(() => ({ v1: !!S.invoices.find(v => v.id === 'v1').void, live: S.invoices.filter(v => !v.void).map(v => v.no), on: invOf(S.appts.find(a => a.id === 'a1')).no }));
  assert.deepEqual(mine, { v1: true, live: ['INV-0002'], on: 'INV-0002' }, 'one session, one live invoice');
  // and the phone that cancelled it puts it right when an older copy lands in the account all the same
  await otherDeviceDid(page, 'invoices', 'v1', d => { const o = { ...d, paid: true }; delete o.void; return o; });
  await synced(page);
  await page.waitForTimeout(3600);
  srv = await fakeServer(page);
  assert.equal(row(srv, 'v1').data.void.reason, 'wrong price');
  assert.equal(await page.evaluate(() => !!S.invoices.find(v => v.id === 'v1').void), true);
  assert.equal(await page.evaluate(() => CLOUD.state), 'ok');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('another account’s data left on the phone is never uploaded into the account that signs in next', async () => {
  const { page, errors, ctx } = await start();
  await page.evaluate(() => { S.clients.push({ id: 'cA', name: 'Patient of Karim', phone: '70 111 222', notes: 'Diabetes' }); S.settings.theme = 'dark'; save(); });
  await page.waitForTimeout(3200);
  // Karim's session ends without a sign-out (expired): his data is still on the phone
  await page.evaluate(() => sb().auth.signOut());
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => S.clients.length), 1);
  await signUp(page, 'Lara Saab', 'lara@example.com');
  await page.waitForTimeout(2500);
  assert.equal(await page.evaluate(() => S.clients.length), 0, 'the phone no longer shows the other account’s client');
  assert.equal(await page.evaluate(() => S.settings.theme), 'dark', 'the phone’s own settings stay');
  const srv = await fakeServer(page);
  assert.equal(srv.records.filter(r => r.user_id === 'u-1' && r.kind === 'clients').length, 0, 'nothing of it went into the new account');
  assert.equal(row(srv, 'cA').user_id, 'u-0');
  assert.equal(row(srv, 'cA').deleted, false, 'and it is still safe in its own account');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('another account signs in while the first one’s unsent work is on the phone: a question first, and nothing is erased or uploaded until it is answered', async () => {
  const { page, errors, ctx } = await start();
  await page.evaluate(() => { S.clients.push({ id: 'cSynced', name: 'Uploaded Client', phone: '' }); save(); });
  await page.waitForTimeout(3200);
  // offline work: a client and a note that never reached the account; then the session ends by itself
  await page.evaluate(() => { S.clients.push({ id: 'cOffline', name: 'Typed Offline', phone: '' }); S.notes.push({ id: 'nOffline', clientId: 'cOffline', date: today(), text: 'Never uploaded', pain: '' }); saveQuiet(); });
  assert.equal(await page.evaluate(() => unsent()), 2);
  await page.evaluate(() => sb().auth.signOut());
  await page.waitForTimeout(500);
  const state = () => page.evaluate(() => ({ clients: S.clients.map(c => c.id).sort().join(), notes: S.notes.length, signedIn: !!SESSION, asked: !!document.getElementById('lv-go'),
    covered: !document.getElementById('auth-root').hidden && document.getElementById('app').inert && document.getElementById('modal-root').inert }));
  const waiting = { clients: 'cOffline,cSynced', notes: 1, signedIn: false, asked: true, covered: true };
  await signUp(page, 'Lara Saab', 'lara@example.com');
  await page.waitForTimeout(1500);
  assert.deepEqual(await state(), waiting, 'the first account’s data is still here, behind the question, and nobody is signed in');
  const text = await page.textContent('#auth-root');
  assert.match(text, /This phone holds changes from another account/);
  assert.match(text, /2 records were entered on this phone under another account and never uploaded\. To keep them, go back and sign in to that account while online\./);
  assert.match(text, /If you continue as lara@example\.com, they are removed from this phone and can’t be brought back\./);
  assert.doesNotMatch(text, /karim@example\.com|Typed Offline/, 'the screen names neither the first account nor its clients');
  // waiting does not answer for the user: a sync that comes round, or a refreshed sign-in token, changes nothing
  await page.evaluate(async () => { window.__tokenRefreshed(); await new Promise(r => setTimeout(r, 50)); await cloudSync(); });
  await page.waitForTimeout(3200);
  assert.deepEqual(await state(), waiting);
  let srv = await fakeServer(page);
  assert.equal(srv.records.filter(r => r.user_id === 'u-1').length, 0, 'nothing went into the new account');
  assert.equal(row(srv, 'cOffline'), undefined);
  // closing the app and opening it again asks again
  await page.reload();
  await page.waitForTimeout(1500);
  assert.deepEqual(await state(), waiting, 'after a restart the question is back and the data is still here');
  // "Go back", then the first account signs in: its offline work is uploaded
  await page.click('#lv-back');
  await page.waitForTimeout(600);
  assert.equal(await page.locator('#au-email').count(), 1, 'the sign-in form is back');
  assert.equal(await page.evaluate(() => S.clients.length), 2);
  await signIn(page);
  await page.waitForTimeout(3600);
  srv = await fakeServer(page);
  assert.equal(row(srv, 'cOffline').user_id, 'u-0');
  assert.equal(row(srv, 'nOffline').data.text, 'Never uploaded');
  assert.equal(await page.evaluate(() => S.clients.map(c => c.id).sort().join()), 'cOffline,cSynced');

  // the other answer: more unsent work, the session ends, the second account signs in and chooses to continue
  await page.evaluate(() => { S.clients.push({ id: 'cLost', name: 'Given Up', phone: '' }); saveQuiet(); });
  await page.evaluate(() => sb().auth.signOut());
  await page.waitForTimeout(500);
  await signIn(page, 'lara@example.com');
  assert.match(await page.textContent('#auth-root'), /1 record was entered on this phone under another account and never uploaded\. To keep it,/);
  await page.click('#lv-go');
  await page.waitForTimeout(2500);
  assert.equal(await page.evaluate(() => S.clients.length + S.notes.length), 0, 'the second account starts with an empty phone');
  assert.equal(await page.evaluate(() => SESSION.user.email), 'lara@example.com');
  assert.equal(await page.evaluate(() => document.getElementById('auth-root').hidden && !document.getElementById('modal-root').inert), true);
  await page.waitForTimeout(3200);
  srv = await fakeServer(page);
  assert.equal(srv.records.filter(r => r.user_id === 'u-1' && ['clients', 'notes'].includes(r.kind)).length, 0, 'and its account holds nothing of the first one');
  assert.equal(row(srv, 'cLost'), undefined);
  assert.deepEqual(['cSynced', 'cOffline'].map(id => row(srv, id).user_id + row(srv, id).deleted), ['u-0false', 'u-0false'], 'the first account keeps what it had');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('data typed into the phone before any account: an empty account takes it, an account with data asks first', async () => {
  const { page, errors, ctx } = await start();
  await addClients(page, 1);
  await page.waitForTimeout(3200);
  await signOut(page);
  // the phone gets data of its own while nobody is signed in (as on a phone used before accounts existed)
  const local = () => page.evaluate(() => { S.clients.push({ id: 'cL', name: 'Typed before signing in', phone: '' }); saveQuiet(); });
  await local();
  await signIn(page);
  assert.match(await page.textContent('.modal h2'), /Add this phone’s data to your account\?/);
  let srv = await fakeServer(page);
  assert.equal(row(srv, 'cL'), undefined, 'nothing is uploaded before the answer');
  assert.equal(await page.evaluate(() => S.clients.map(c => c.id).join()), 'cL', 'and nothing was mixed in yet');
  await page.click('.modal [data-act=askBtn]:has-text("Add to my account")');
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => S.clients.map(c => c.id).sort().join()), 'c1,cL');
  srv = await fakeServer(page);
  assert.equal(row(srv, 'cL').data.name, 'Typed before signing in');
  // the other answer
  await signOut(page);
  await page.evaluate(() => { S.clients.push({ id: 'cM', name: 'Not wanted', phone: '' }); saveQuiet(); });
  await signIn(page);
  await page.click('.modal [data-act=askBtn]:has-text("Remove from this phone")');
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => S.clients.map(c => c.id).sort().join()), 'c1,cL');
  srv = await fakeServer(page);
  assert.equal(row(srv, 'cM'), undefined);
  // a new, empty account simply receives what is on the phone
  await signOut(page);
  await page.evaluate(() => { S.clients.push({ id: 'cN', name: 'First client', phone: '' }); saveQuiet(); });
  await signUp(page, 'Lara Saab', 'lara@example.com');
  await page.waitForTimeout(1500);
  srv = await fakeServer(page);
  assert.equal(row(srv, 'cN').user_id, 'u-1');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a long download in pages misses no row when another device saves in the middle of it', async () => {
  const { page, errors, ctx } = await start();
  await addClients(page, 12);
  await page.waitForTimeout(3200);
  await signOut(page);
  await page.evaluate(() => {
    PULL_PAGE = 5;
    // while the first page is being read, the other device edits a record that was on it
    let done = false;
    window.__onRead = L => { if (done || L.length < 5) return; done = true;
      const s = JSON.parse(localStorage.getItem('fakeServer')); s.t++; const r = s.records.find(x => x.id === L[1].id);
      r.data = { ...r.data, edited: true }; r.updated_at = new Date(1700000000000 + s.t * 1000).toISOString(); localStorage.setItem('fakeServer', JSON.stringify(s)); };
  });
  await signIn(page);
  await synced(page);
  const srv = await fakeServer(page);
  assert.ok(srv.records.some(r => r.data.edited), 'the other device did save during the download');
  const want = srv.records.filter(r => r.kind === 'clients').map(r => r.id).sort().join();
  assert.equal(await page.evaluate(() => S.clients.map(c => c.id).sort().join()), want, 'all 12 clients arrived');
  assert.equal(await page.evaluate(() => S.services.length + '|' + S.places.length), '4|1');   // the four services and the therapist's own place
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('two devices change different settings: both changes survive', async () => {
  const { page, errors, ctx } = await start();
  await synced(page);
  await otherDevice(page, 'main', { reminder: 'Changed on the tablet {name}' });
  await page.evaluate(() => { S.settings.clock = '24'; save(); });
  await page.waitForTimeout(3200);
  const srv = await fakeServer(page);
  assert.equal(row(srv, 'main').data.clock, '24', 'the phone’s change is in the account');
  assert.equal(row(srv, 'main').data.reminder, 'Changed on the tablet {name}', 'and the tablet’s change was not overwritten');
  assert.equal(await page.evaluate(() => S.settings.reminder), 'Changed on the tablet {name}');
  assert.equal(await page.evaluate(() => S.settings.clock), '24');
  // an edit to one record on the phone and to another on the tablet: both kept
  await addClients(page, 2);
  await page.waitForTimeout(3200);
  await otherDevice(page, 'c1', { phone: '03 111 111' });
  await page.evaluate(() => { getClient('c2').phone = '03 222 222'; save(); });
  await page.waitForTimeout(3200);
  assert.equal(await page.evaluate(() => getClient('c1').phone + '|' + getClient('c2').phone), '03 111 111|03 222 222');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('updating the app: data and sync notes saved by the previous version are read as they are, and nothing is uploaded again', async () => {
  const { page, errors, ctx } = await start();
  // a full practice (every kind of record), as the previous version stored it
  await page.evaluate(() => {
    loadDemo();
    for (const k of ['clients', 'appts', 'expenses', 'notes', 'measures', 'waitlist']) for (const r of S[k]) delete r.demo;
    save();
  });
  await page.waitForTimeout(3600);
  await synced(page);
  const strip = () => page.evaluate(() => { const d = JSON.parse(localStorage.getItem('physiodesk.v1')); delete d.rev; delete d.settings.orphansDone; return JSON.stringify(d); });
  const before = await strip();
  assert.ok(JSON.parse(before).clients.length > 3 && JSON.parse(before).measures.length > 3);
  await page.evaluate(d => {
    localStorage.setItem('physiodesk.v1', d);                                      // no save counter, no clean-up flag
    const y = JSON.parse(localStorage.getItem('physiodesk.sync'));
    localStorage.setItem('physiodesk.sync', JSON.stringify({ uid: y.uid, lastPull: y.lastPull, hashes: y.hashes }));   // the old sync notes
  }, before);
  await page.reload();
  await page.waitForTimeout(2200);
  await synced(page);
  await page.waitForTimeout(3000);
  assert.equal(await page.evaluate(() => window.__upserts || 0), 0, 'nothing was uploaded again');
  assert.equal(await strip(), before, 'every record is exactly as it was');
  assert.equal((await fakeServer(page)).records.filter(r => r.deleted).length, 0);
  assert.equal(await page.evaluate(() => CLOUD.state), 'ok');
  // the screens open on it
  for (const tab of ['today', 'calendar', 'clients', 'client-demo-c0', 'money', 'setup']) { await page.evaluate(t => go(t), tab); await page.waitForTimeout(250); }
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the one-time clean-up after the update never removes the history of a client the account still has', async () => {
  const { page, errors, ctx } = await start();
  await page.evaluate(() => {
    S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '' }, { id: 'c2', name: 'Still in the account', phone: '' });
    for (let i = 0; i < 6; i++) S.appts.push({ id: 'a' + i, clientId: i < 5 ? 'c2' : 'c1', serviceId: 's1', date: '2026-11-0' + (i + 1), time: '10:00', duration: 45, price: 30, status: 'done', paid: true });
    S.notes.push({ id: 'n1', clientId: 'c2', date: '2026-11-01', text: 'First visit', pain: 5 }, { id: 'n2', clientId: 'c1', date: '2026-11-06', text: 'Before the edit', pain: '' });
    S.measures.push({ id: 'm1', clientId: 'c2', date: '2026-11-01', kind: 'custom', name: 'Knee flexion', value: 95 });
    S.waitlist.push({ id: 'w1', clientId: 'c2', name: 'Still in the account', added: '2026-11-01' });
    save();
  });
  await page.waitForTimeout(3600);
  await synced(page);
  // weeks go by (the fake cloud's clock moves on), and the phone syncs a later change
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('fakeServer')); s.t += 5000; localStorage.setItem('fakeServer', JSON.stringify(s)); getClient('c1').phone = '03 123 456'; save(); });
  await page.waitForTimeout(3600);
  await synced(page);
  const live = srv => srv.records.filter(r => !r.deleted).length;
  const had = live(await fakeServer(page));
  // The phone as the previous version could leave it: one client never arrived (its download skipped a row), the client's
  // sessions and notes did; a measurement of a client deleted long ago is still there; the clean-up has not run yet.
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('physiodesk.v1')); delete d.settings.orphansDone;
    d.clients = d.clients.filter(c => c.id !== 'c2');
    d.measures.push({ id: 'm9', clientId: 'longgone', date: '2025-01-01', kind: 'custom', name: 'Old leftover', value: 1 });
    d.notes.find(n => n.id === 'n2').text = 'Edited on this phone, not uploaded yet';
    d.rev = (+d.rev || 0) + 1;
    localStorage.setItem('physiodesk.v1', JSON.stringify(d));
    const y = JSON.parse(localStorage.getItem('physiodesk.sync')); delete y.hashes['clients:c2'];
    localStorage.setItem('physiodesk.sync', JSON.stringify(y));
  });
  await page.reload();
  await page.waitForTimeout(2200);
  await synced(page);
  await page.waitForTimeout(3600);
  const now = await page.evaluate(() => ({ c2: !!getClient('c2'), appts: S.appts.filter(a => a.clientId === 'c2').length, notes: S.notes.filter(n => n.clientId === 'c2').length,
    measures: S.measures.map(m => m.id).join(), wait: S.waitlist.length, done: S.settings.orphansDone, n2: S.notes.find(n => n.id === 'n2').text }));
  assert.deepEqual(now, { c2: true, appts: 5, notes: 1, measures: 'm1', wait: 1, done: true, n2: 'Edited on this phone, not uploaded yet' });
  const srv = await fakeServer(page);
  assert.equal(live(srv), had, 'the account has as many records as before');
  assert.equal(srv.records.filter(r => r.deleted && r.id !== 'm9').length, 0, 'nothing of the account was deleted');
  assert.equal(row(srv, 'n2').data.text, 'Edited on this phone, not uploaded yet', 'the edit made on this phone went up and was not overwritten');
  assert.equal(await page.evaluate(() => CLOUD.state), 'ok');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('after the update, a setting changed on this phone is kept when another phone changed a different one (UPG-3)', async () => {
  const { page, errors, ctx } = await start();
  await page.evaluate(() => { S.settings.goal = 3000; S.settings.slot = 45; save(); });
  await page.waitForTimeout(3200);
  await synced(page);
  // the update: the data stays, the sync notes are the previous version's (no copy of the account's settings)
  await page.evaluate(() => {
    const y = JSON.parse(localStorage.getItem('physiodesk.sync'));
    localStorage.setItem('physiodesk.sync', JSON.stringify({ uid: y.uid, lastPull: y.lastPull, hashes: y.hashes }));
  });
  await page.reload();
  await page.waitForTimeout(2200);
  await synced(page);
  assert.equal(await page.evaluate(() => window.__upserts || 0), 0, 'nothing is uploaded at the first start');
  // another phone changes the session length; this phone changes the monthly goal before its next sync
  await otherDevice(page, 'main', { slot: 60 });
  await page.evaluate(() => { S.settings.goal = 5000; save(); });
  await page.waitForTimeout(3200);
  await synced(page);
  assert.equal(await page.evaluate(() => S.settings.goal + '|' + S.settings.slot), '5000|60', 'both changes are on this phone');
  const srv = await fakeServer(page);
  assert.equal(row(srv, 'main').data.goal, 5000, 'this phone’s change reached the account');
  assert.equal(row(srv, 'main').data.slot, 60, 'the other phone’s change stays in the account');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a phone left by the previous version in the middle of its first download does not overwrite the account (UPG-8)', async () => {
  const { page, errors, ctx } = await start();
  await page.evaluate(() => {
    S.settings.currency = 'L.L.'; S.settings.therapist = 'Karim Haddad'; S.settings.goal = 3000; S.settings.reminder = 'My own wording {name}';
    S.services.find(s => s.id === 's1').price = 85; S.places.push({ id: 'p1', name: 'Clinic', cut: 20, fee: 10 });   // the previous version's blank phone has p1 at 30 / 15
    S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '' }); save();
  });
  await page.waitForTimeout(3200);
  await synced(page);
  const acct = JSON.stringify((await fakeServer(page)).records.filter(r => !r.deleted).map(r => [r.kind, r.id, r.data]));
  // a second phone on the previous version: signed in, the download cut off before anything arrived, the phone still blank
  await page.evaluate(() => {
    const y = JSON.parse(localStorage.getItem('physiodesk.sync'));
    const d = defaults(); d.settings.onboarded = true;
    localStorage.setItem('physiodesk.v1', JSON.stringify(d));
    localStorage.setItem('physiodesk.sync', JSON.stringify({ uid: y.uid, lastPull: '', hashes: {} }));
  });
  await page.reload();
  await page.waitForTimeout(2200);
  await synced(page);
  await page.waitForTimeout(3200);
  const now = JSON.stringify((await fakeServer(page)).records.filter(r => !r.deleted).map(r => [r.kind, r.id, r.data]));
  assert.equal(now, acct, 'the account is exactly as it was');
  assert.equal(await page.evaluate(() => S.settings.currency + '|' + S.settings.therapist + '|' + S.services.find(s => s.id === 's1').price + '|' + S.clients.length), 'L.L.|Karim Haddad|85|1', 'the phone has the account’s data');
  assert.equal(await page.evaluate(() => S.places.find(p => p.id === 'p1').cut), 20);
  assert.equal(await page.evaluate(() => !!SYNC.first), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('after "Keep them", an edit made on this phone is kept and uploaded (UPG-8)', async () => {
  const { page, errors, ctx } = await start();
  await addClients(page, 40);
  await page.waitForTimeout(3200);
  await synced(page);
  // 30 clients vanish from this phone (not deleted by the user), and one that is left is edited
  await page.evaluate(() => { S.clients = S.clients.filter(c => +c.id.slice(1) > 30); getClient('c35').phone = '03 555 555'; save(); });
  await page.waitForTimeout(3200);
  await page.waitForSelector('.modal [data-act=askBtn]:has-text("Keep them")');
  await page.click('.modal [data-act=askBtn]:has-text("Keep them")');
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForTimeout(2200);
  await synced(page);
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => S.clients.length), 40, 'the missing clients came back');
  assert.equal(await page.evaluate(() => getClient('c35').phone), '03 555 555', 'the edit on this phone is kept');
  const srv = await fakeServer(page);
  assert.equal(row(srv, 'c35').data.phone, '03 555 555', 'and uploaded');
  assert.equal(srv.records.filter(r => r.deleted).length, 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});
