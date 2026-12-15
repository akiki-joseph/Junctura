// Money (MONEY-1): an old session keeps the clinic share it was booked with, a package that is not paid is a debt and
// not income already collected, and a clinic's own client is not invoiced for the fee the clinic pays.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openApp, closeBrowser } = require('./helpers');

after(closeBrowser);

const begin = async page => {
  await page.fill('#o-name', 'Karim Haddad');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    S.places.push({ id: 'p1', name: 'Hamra Clinic', cut: 30, fee: 15 });
    S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' }, { id: 'c2', name: 'Omar Saad', phone: '70 111 222' });
    save();
  });
};
const edit = async (page, id, change) => {
  await page.evaluate(id => openModal(apptForm(S.appts.find(a => a.id === id), false), updateSplit), id);
  await page.waitForTimeout(350);
  if (change) await change();
  await page.click('.modal form[data-form=appt] button[type=submit]');
  await page.waitForTimeout(450);
};
const appt = (page, id) => page.evaluate(id => { const a = S.appts.find(x => x.id === id); return JSON.parse(JSON.stringify({ price: a.price, cut: a.cut, cutPct: a.cutPct, placeId: a.placeId, kind: a.kind, notes: a.notes, method: a.method })); }, id);

test('editing an old session leaves its clinic share alone; only a new price, place or "whose client" works it out again', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  await page.evaluate(() => {
    const old = addDays(today(), -200);
    // booked when the clinic kept 30%; a2 comes from an app version that did not store the percentage
    S.appts.push({ id: 'a1', clientId: 'c1', serviceId: 's1', placeId: 'p1', kind: 'private', date: old, time: '10:00', duration: 45, price: 40, cut: 12, cutPct: 30, cost: 0, status: 'done', paid: true, method: 'Cash', notes: '' },
      { id: 'a2', clientId: 'c1', serviceId: 's1', placeId: 'p1', kind: 'private', date: old, time: '11:00', duration: 45, price: 40, cut: 12, cost: 0, status: 'done', paid: true, method: 'Card', notes: '' },
      { id: 'a3', clientId: 'c1', serviceId: 's1', placeId: 'p1', kind: 'private', date: old, time: '12:00', duration: 45, price: 33.333, cut: 9.9999, cutPct: 30, cost: 0, status: 'done', paid: true, method: 'Cash', notes: '' });
    // since then the clinic's terms changed
    S.places.find(p => p.id === 'p1').cut = 45;
    save();
  });
  const before = await page.evaluate(() => { const y = stats('2000-01-01', '2999-12-31'); return [y.gross, y.share, y.income]; });
  // fixing a typo in the notes changes no amount
  await edit(page, 'a1', async () => {
    assert.match(await page.textContent('#f-split'), /Hamra Clinic keeps 30% \(\$12\), you get \$28\. This session keeps the 30% it was booked with; Hamra Clinic is now set to 45%\./);
    await page.fill('#f-notes', 'bring the MRI report');
  });
  assert.deepEqual(await appt(page, 'a1'), { price: 40, cut: 12, cutPct: 30, placeId: 'p1', kind: 'private', notes: 'bring the MRI report', method: 'Cash' });
  await edit(page, 'a2', () => page.fill('#f-notes', 'x'));
  assert.deepEqual(await appt(page, 'a2'), { price: 40, cut: 12, placeId: 'p1', kind: 'private', notes: 'x', method: 'Card' }, 'a session without a stored percentage is left as it was');
  await edit(page, 'a3', () => page.fill('#f-notes', 'x'));
  assert.deepEqual(await appt(page, 'a3'), { price: 33.333, cut: 9.9999, cutPct: 30, placeId: 'p1', kind: 'private', notes: 'x', method: 'Cash' }, 'amounts with more decimals than the form shows are not rounded by an edit');
  assert.deepEqual(await page.evaluate(() => { const y = stats('2000-01-01', '2999-12-31'); return [y.gross, y.share, y.income]; }), before, 'the totals of that month did not move');
  // a new price uses the percentage the session was booked with, also when it was never stored
  await edit(page, 'a1', () => page.fill('#f-price', '50'));
  assert.deepEqual(await appt(page, 'a1'), { price: 50, cut: 15, cutPct: 30, placeId: 'p1', kind: 'private', notes: 'bring the MRI report', method: 'Cash' });
  await edit(page, 'a2', () => page.fill('#f-price', '60'));
  assert.deepEqual(await appt(page, 'a2'), { price: 60, cut: 18, cutPct: 30, placeId: 'p1', kind: 'private', notes: 'x', method: 'Card' });
  // moving the session to another place, or to the clinic's own clients, is a new arrangement
  await edit(page, 'a1', () => page.selectOption('#f-place', 'own'));
  assert.deepEqual(await appt(page, 'a1'), { price: 50, cut: 0, cutPct: 0, placeId: 'own', kind: 'private', notes: 'bring the MRI report', method: 'Cash' });
  await edit(page, 'a1', async () => { await page.selectOption('#f-place', 'p1'); assert.match(await page.textContent('#f-split'), /keeps 45% \(\$22\.50\)/); });
  assert.deepEqual(await appt(page, 'a1'), { price: 50, cut: 22.5, cutPct: 45, placeId: 'p1', kind: 'private', notes: 'bring the MRI report', method: 'Cash' });
  // a new booking takes today's terms
  await page.evaluate(() => { closeModal(); go('client-c1'); });
  await page.waitForTimeout(500);
  await page.click('[data-act=newAppt]');
  await page.waitForTimeout(350);
  assert.match(await page.textContent('#f-split'), /keeps 45%/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a package that is not paid is owed, and its sessions are not counted as collected until it is', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  await page.evaluate(() => {
    const d = n => addDays(today(), n);
    const done = (id, cid, date, o = {}) => S.appts.push({ id, clientId: cid, serviceId: 's1', placeId: 'own', kind: 'private', date, time: '10:00', duration: 45, price: 30, cut: 0, cutPct: 0, cost: 0, status: 'done', paid: false, method: 'Cash', notes: '', ...o });
    // Maya bought 10 sessions for 270 and has not paid; Omar's package is paid
    getClient('c1').packages = [{ id: 'k1', name: '10 sessions', sessions: 10, price: 270, paid: false, method: 'Cash', bought: d(-20) }];
    getClient('c2').packages = [{ id: 'k2', name: '5 sessions', sessions: 5, price: 125, paid: true, method: 'Card', bought: d(-20) }];
    done('a1', 'c1', d(-9)); done('a2', 'c1', d(-8)); done('b1', 'c2', d(-7)); done('b2', 'c2', d(-6), { paid: true, pkg: '' });
    save();
  });
  const sums = () => page.evaluate(() => { const y = stats('2000-01-01', '2999-12-31'), m = clientStats('c1'), o = clientStats('c2'); return { income: y.income, collected: y.collected, unpaid: y.unpaid, maya: [m.paid, m.owed], omar: [o.paid, o.owed], a1: [S.appts[0].pkg, S.appts[0].paid, S.appts[0].price] }; });
  // the sessions were counted off the packages as before
  assert.deepEqual(await sums(), { income: 27 + 27 + 25 + 30, collected: 25 + 30, unpaid: 54, maya: [0, 270], omar: [55, 0], a1: ['k1', true, 27] });
  await page.evaluate(() => go('money'));
  await page.waitForTimeout(400);
  const owed = await page.textContent('section.card:has(h2:text-is("Owed to you"))');
  assert.match(owed, /All months · \$270 in total/);
  assert.match(owed, /Maya Khoury10 sessions · \$270 · 2 of 10 used/);
  assert.doesNotMatch(owed, /before the clinic/, 'a package used at no clinic owes its whole price');
  assert.doesNotMatch(owed, /Omar/);
  await page.evaluate(() => go('today'));
  await page.waitForTimeout(300);
  assert.match(await page.textContent('.kpi.warn'), /Owed to you\s*\$270/);
  // on the client's file: what she owes, the badge on the sessions, one button for everything
  await page.evaluate(() => go('client-c1'));
  await page.waitForTimeout(400);
  assert.match(await page.textContent('.stat4'), /\$0paid\s*\$270owes/);
  assert.equal(await page.$$eval('.row.done .badge.b-unpaid', b => b.map(x => x.textContent).join()), 'Package unpaid,Package unpaid');
  await page.click('.row.done >> nth=0');
  await page.waitForTimeout(350);
  assert.match(await page.textContent('.modal dl.kv'), /Package10 sessions · not paid yet/);
  assert.match(await page.textContent('.modal [data-act=invoiceAppt]'), /Invoice/, 'not a receipt');
  await page.evaluate(() => closeModal());
  await page.waitForTimeout(400);
  await page.click('[data-act=payAllClient]');
  await page.waitForTimeout(300);
  assert.match(await page.textContent('.modal'), /Mark \$270 as paid\?[\s\S]*1 package for Maya Khoury/);
  await page.click('.modal [data-act=askBtn]');
  await page.waitForTimeout(400);
  assert.deepEqual(await sums(), { income: 109, collected: 109, unpaid: 0, maya: [54, 0], omar: [55, 0], a1: ['k1', true, 27] });
  assert.equal(await page.evaluate(() => getClient('c1').packages[0].paid), true);
  // editing a session that came off a package keeps it "paid by package"
  await page.evaluate(() => openModal(apptForm(S.appts.find(a => a.id === 'a1'), false), updateSplit));
  await page.waitForTimeout(300);
  await page.fill('#f-notes', 'x');
  await page.click('.modal form[data-form=appt] button[type=submit]');
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => S.appts.find(a => a.id === 'a1').method), 'Package');
  // at a clinic that keeps a share, the debt is the package less the clinic's share of what was used
  await page.evaluate(() => {
    getClient('c2').packages[0].sessions = 1;
    getClient('c2').packages.push({ id: 'k3', name: '4 sessions', sessions: 4, price: 100, paid: false, method: 'Cash', bought: today() });
    S.appts.push({ id: 'b3', clientId: 'c2', serviceId: 's1', placeId: 'p1', kind: 'private', date: today(), time: '08:00', duration: 45, price: 30, cut: 9, cutPct: 30, cost: 0, status: 'done', paid: false, method: 'Cash', notes: '' });
    save();
  });
  assert.deepEqual(await page.evaluate(() => { const a = S.appts.find(x => x.id === 'b3'); return [a.pkg, a.price, a.cut, clientStats('c2').owed]; }), ['k3', 25, 7.5, 92.5]);
  // the Money page says that this figure is before the clinic's share of the sessions still to come (CLIN-10)
  await page.evaluate(() => go('money'));
  await page.waitForTimeout(400);
  const owedNow = await page.textContent('section.card:has(h2:text-is("Owed to you"))');
  assert.match(owedNow, /Omar Saad4 sessions · \$92\.50 before the clinic's share of the 3 sessions not yet done · 1 of 4 used/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the sessions of a package add up to its price, and so does its receipt (CLIN-9)', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  const r = await page.evaluate(() => {
    const d = n => addDays(today(), n), out = {};
    const done = (id, cid, date, o = {}) => S.appts.push({ id, clientId: cid, serviceId: 's1', placeId: 'own', kind: 'private', date, time: '10:00', duration: 45, price: 30, cut: 0, cutPct: 0, cost: 0, status: 'done', paid: false, method: 'Cash', notes: '', ...o });
    for (const [price, n] of [[100, 3], [100, 7], [50, 3]]) {
      const cid = 'p' + price + '-' + n;
      S.clients.push({ id: cid, name: 'Client ' + cid, phone: '', packages: [{ id: 'k' + cid, name: n + ' sessions', sessions: n, price, paid: true, method: 'Cash', bought: d(-30) }] });
      for (let i = 0; i < n; i++) done(cid + 'a' + i, cid, d(-20 + i));
      save();
      const A = S.appts.filter(a => a.clientId === cid), v = invDraft(getClient(cid), A);
      out[cid] = { sum: Math.round(A.reduce((t, a) => t + a.price, 0) * 100) / 100, used: A.every(a => a.pkg === 'k' + cid), total: money(v.total), prices: A.map(a => a.price) };
    }
    out.collected = Math.round(stats('2000-01-01', '2999-12-31').collected * 100) / 100;
    // a package with a session of the clinic's own client: that one keeps its own price, the others plain shares
    S.places.find(p => p.id === 'p1').fee = 15;
    S.clients.push({ id: 'cl', name: 'Clinic client', phone: '', packages: [{ id: 'kcl', name: '3 sessions', sessions: 3, price: 100, paid: true, method: 'Cash', bought: d(-30) }] });
    done('cl0', 'cl', d(-9), { placeId: 'p1', kind: 'clinic', price: 15 }); done('cl1', 'cl', d(-8)); done('cl2', 'cl', d(-7));
    save();
    out.clinic = S.appts.filter(a => a.clientId === 'cl').map(a => a.price);
    return out;
  });
  assert.deepEqual(r['p100-3'], { sum: 100, used: true, total: '$100', prices: [33.33, 33.33, 33.34] });
  assert.deepEqual([r['p100-7'].sum, r['p100-7'].total, r['p100-7'].used], [100, '$100', true]);
  assert.deepEqual([r['p50-3'].sum, r['p50-3'].total, r['p50-3'].used], [50, '$50', true]);
  assert.equal(r.collected, 250, 'what was collected is what the clients paid');
  assert.deepEqual(r.clinic, [15, 33.33, 33.33]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('sessions counted off a package by an earlier version keep their price (CLIN-9)', async () => {
  const pk = { id: 'k1', name: '3 sessions', sessions: 3, price: 100, paid: true, method: 'Cash', bought: '2026-01-01' };
  const a = (id, date, o = {}) => ({ id, clientId: 'c1', serviceId: 's1', placeId: 'own', kind: 'private', date, time: '10:00', duration: 45, price: 33.33, cut: 0, cutPct: 0, cost: 0, status: 'done', paid: true, method: 'Package', pkg: 'k1', notes: '', createdAt: date, ...o });
  const data = { settings: { therapist: 'Karim', currency: '$', cc: '961', onboarded: true }, services: [{ id: 's1', name: 'Session', price: 30, duration: 45 }], places: [{ id: 'own', name: 'Private (no clinic)', cut: 0, fee: 0, own: true }],
    clients: [{ id: 'c1', name: 'Maya Khoury', phone: '71 230 914', packages: [pk] }], appts: [a('a1', '2026-01-05'), a('a2', '2026-01-06'), a('a3', '2026-01-07')], expenses: [], notes: [], measures: [], waitlist: [] };
  const { page, errors, ctx } = await openApp({ store: { 'physiodesk.v1': JSON.stringify(data) } });
  await page.waitForTimeout(300);
  assert.deepEqual(await page.evaluate(() => { save(); return S.appts.map(a => a.price); }), [33.33, 33.33, 33.33]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a clinic’s own client is not invoiced for the fee the clinic pays', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  await page.evaluate(() => {
    const done = (id, kind, price) => S.appts.push({ id, clientId: 'c1', serviceId: 's1', placeId: 'p1', kind, date: today(), time: id === 'a1' ? '08:00' : '09:00', duration: 45, price, cut: kind === 'clinic' ? 0 : 9, cutPct: kind === 'clinic' ? 0 : 30, cost: 0, status: 'done', paid: false, method: 'Cash', notes: '' });
    done('a1', 'clinic', 15); done('a2', 'private', 30); save(); go('client-c1');
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => openModal(apptDetail(S.appts[0])));
  await page.waitForTimeout(300);
  assert.equal(await page.$('.modal [data-act=invoiceAppt]'), null, 'no invoice for the clinic’s client');
  await page.evaluate(() => replaceModal(apptDetail(S.appts[1])));
  assert.ok(await page.$('.modal [data-act=invoiceAppt]'));
  await page.evaluate(() => closeModal());
  await page.waitForTimeout(400);
  await page.click('[data-act=invoiceClient]');
  await page.waitForTimeout(350);
  assert.match(await page.textContent('.modal [data-k=unpaid]'), /1 session · \$30/, 'only the session the client pays for');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a charged no-show goes on an invoice as a missed appointment, not as a treatment session', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  const r = await page.evaluate(() => {
    const mk = (id, date, status) => S.appts.push({ id, clientId: 'c1', serviceId: S.services[0].id, placeId: 'own', kind: 'private', date, time: '08:00', duration: 45, price: 30, cut: 0, cost: 0, status, paid: true, method: 'Cash', notes: '' });
    mk('a1', addDays(today(), -2), 'done'); mk('a2', addDays(today(), -1), 'noshow'); save();
    const svc = S.services[0].name, v = invDraft(getClient('c1'), S.appts.filter(a => a.clientId === 'c1')), d = invDoc(v);
    v.at = new Date().toISOString(); S.invoices.push(v);
    // an invoice kept before this version: two lines, no mark, one of them for a no-show
    const old = { id: 'old1', no: 'INV-0099', date: today(), clientId: 'c1', name: 'Maya Khoury', phone: '', address: '', apptIds: ['a1', 'a2'], lines: [{ a: 'a1', date: addDays(today(), -2), text: svc, amount: 30 }, { a: 'a2', date: addDays(today(), -1), text: svc, amount: 30 }], total: 60, rate: 0, taxName: '', cur: v.cur, paid: true, paidAmt: 60, methods: ['Cash'] };
    const oldWas = JSON.stringify(old), od = invDoc(tidy('invoices', JSON.parse(oldWas)));
    return { svc, lines: v.lines, total: v.total, right: d.right, title: d.title, rows: d.blocks[0].table.rows.map(x => x[1]),
      tidied: tidy('invoices', JSON.parse(JSON.stringify(v))).lines, junk: tidy('invoices', { id: 'x', date: today(), lines: [{ a: 'a', text: 't', amount: 1, ns: 'yes' }] }).lines[0].ns,
      oldSame: JSON.stringify(tidy('invoices', JSON.parse(oldWas))) === oldWas, oldRight: od.right, oldRows: od.blocks[0].table.rows.map(x => x[1]) };
  });
  assert.deepEqual(r.lines.map(l => [l.a, l.text, l.amount, l.ns]), [['a1', r.svc, 30, undefined], ['a2', 'Missed appointment (' + r.svc + ')', 30, true]]);
  assert.deepEqual(r.rows, [r.svc, 'Missed appointment (' + r.svc + ')']);
  assert.equal(r.total, 60, 'the charge is still on it');
  assert.equal(r.title, 'RECEIPT');
  assert.deepEqual(r.right[1], ['SESSIONS', '1'], 'one session took place');
  assert.deepEqual(r.tidied, r.lines, 'the mark survives a backup or the cloud');
  assert.equal(r.junk, true, 'and is yes/no whatever arrives');
  // the kept invoice of before: nothing added, and it prints as it did
  assert.ok(r.oldSame);
  assert.deepEqual(r.oldRight[1], ['SESSIONS', '2']);
  assert.deepEqual(r.oldRows, [r.svc, r.svc]);
  // the list of invoices says the same
  await page.evaluate(() => { save(); go('client-c1'); });
  await page.waitForTimeout(400);
  assert.match(await page.evaluate(() => invRow(S.invoices[0])), /1 session · 1 missed · \$60/);
  assert.match(await page.evaluate(() => invRow({ id: 'o', no: 'INV-1', date: today(), name: 'x', lines: [{}, {}], total: 60 })), /2 sessions · \$60/);
  assert.deepEqual(errors, []);
  await ctx.close();
});
