// Clinical records: a discharged plan of care stays a record (CLIN-01), and deleting a client removes
// everything that belongs to them, on the phone and in the account (CLIN-05).
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openApp, signUp, fakeServer, closeBrowser } = require('./helpers');

after(closeBrowser);

const begin = async page => {
  await page.fill('#o-name', 'Karim Haddad');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' });
    const done = (id, date) => S.appts.push({ id, clientId: 'c1', serviceId: 's1', placeId: 'own', kind: 'private', date, time: '10:00', duration: 45, price: 30, cut: 0, status: 'done', paid: true });
    done('a1', addDays(today(), -30)); done('a2', addDays(today(), -20)); done('a3', addDays(today(), -10));
    save(); go('client-c1');
  });
  await page.waitForTimeout(400);
};

test('a discharged plan of care is kept: Edit changes only the summary, a new plan files it under Previous episodes', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  // first episode
  await page.click('[data-act=editPlan]');
  await page.waitForTimeout(400);
  await page.fill('#pl-diag', 'Right patellofemoral pain');
  await page.fill('#pl-start', await page.evaluate(() => addDays(today(), -31)));
  await page.fill('#pl-goals', 'Climb stairs without pain\nRun 5 km');
  await page.check('input[name=flag] >> nth=1');
  await page.click('form[data-form=plan] button[type=submit]');
  await page.waitForTimeout(500);
  await page.click('[data-act=toggleGoal] >> nth=0');
  await page.click('[data-act=discharge]');
  await page.waitForTimeout(400);
  await page.fill('#dc-sum', 'Full recovery. Keep the home program for 6 weeks.');
  await page.uncheck('#dc-letter');
  await page.click('form[data-form=discharge] button[type=submit]');
  await page.waitForTimeout(600);
  // pretend the discharge was a week ago, to see that editing leaves the date alone
  const dis = await page.evaluate(() => { const c = getClient('c1'); c.plan.dischargedAt = addDays(today(), -7); save(); render(); return c.plan.dischargedAt; });
  const before = await page.evaluate(() => JSON.stringify(getClient('c1').plan));

  // Edit on a discharged plan: only the summary
  await page.click('[data-act=editDischarge]');
  await page.waitForTimeout(400);
  assert.match(await page.textContent('.modal h2'), /Edit discharge summary/);
  assert.equal(await page.$('#pl-diag'), null, 'not the blank plan form');
  await page.fill('#de-sum', 'Full recovery. Keep the home program for 8 weeks.');
  await page.click('form[data-form=dischargeEdit] button[type=submit]');
  await page.waitForTimeout(500);
  let plan = await page.evaluate(() => getClient('c1').plan);
  assert.equal(plan.summary, 'Full recovery. Keep the home program for 8 weeks.');
  assert.deepEqual({ ...plan, summary: '' }, { ...JSON.parse(before), summary: '' }, 'diagnosis, goals, flags and dates are untouched');
  assert.equal(plan.dischargedAt, dis);

  // New plan, then Cancel: nothing changes and the discharged plan is still on the card
  await page.click('[data-act=newPlan]');
  await page.waitForTimeout(400);
  assert.match(await page.textContent('.modal h2'), /New plan of care/);
  await page.click('.modal button[data-act=close] >> nth=0');
  await page.waitForTimeout(500);
  await page.evaluate(() => { save(); render(); });
  assert.equal(await page.evaluate(() => getClient('c1').plan.status), 'discharged');
  assert.equal(await page.evaluate(() => (getClient('c1').planHistory || []).length), 0);

  // New plan, saved: the closed episode moves to the history and is shown
  await page.evaluate(() => { S.appts.push({ id: 'a4', clientId: 'c1', serviceId: 's1', placeId: 'own', kind: 'private', date: addDays(today(), -1), time: '10:00', duration: 45, price: 30, cut: 0, status: 'done', paid: true }); save(); render(); });
  await page.click('[data-act=newPlan]');
  await page.waitForTimeout(400);
  await page.fill('#pl-diag', 'Left ankle sprain');
  await page.fill('#pl-start', await page.evaluate(() => addDays(today(), -2)));
  await page.click('form[data-form=plan] button[type=submit]');
  await page.waitForTimeout(500);
  const c = await page.evaluate(() => getClient('c1'));
  assert.equal(c.plan.diag, 'Left ankle sprain');
  assert.equal(c.plan.status, 'active');
  assert.equal(c.planHistory.length, 1);
  assert.deepEqual(c.planHistory[0], plan, 'the whole discharge record is kept');
  const card = await page.locator('section.card', { hasText: 'Previous episodes' }).innerText();
  assert.match(card, /PREVIOUS EPISODES/i);
  assert.match(card, /Right patellofemoral pain/);
  assert.match(card, /3 sessions · 1 of 2 goals met · 1 red flag/, 'the episode counts only its own sessions');
  assert.match(card, /Keep the home program for 8 weeks/);
  assert.match(card, /1 of 8 sessions|1 of 8 session/, 'the new plan counts from its own start');
  // each past episode has its own discharge letter, with its own summary and session count
  await page.click('.episode [data-act=letter]');
  await page.waitForTimeout(500);
  assert.equal(await page.inputValue('#lt-body'), 'Full recovery. Keep the home program for 8 weeks.');
  assert.equal(await page.evaluate(() => document.querySelector('form[data-form=letter]').dataset.ep), '0');
  await page.evaluate(() => closeModal());
  await page.waitForTimeout(400);
  // survives a restart
  await page.reload();
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => getClient('c1').planHistory[0].diag), 'Right patellofemoral pain');
  // an episode hidden by the old "New plan, then Cancel" (plan emptied, history filled) shows again
  await page.evaluate(() => { const c = getClient('c1'); c.planHistory.push({ ...c.plan, status: 'discharged', dischargedAt: today() }); c.plan = null; save(); go('client-c1'); render(); });
  await page.waitForTimeout(300);
  assert.match(await page.locator('section.card', { hasText: 'Plan of care' }).first().innerText(), /Start a plan[\s\S]*Left ankle sprain[\s\S]*Right patellofemoral pain/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('deleting a client removes their measurements and waitlist entry too, on the phone and in the account', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await begin(page);
  await page.evaluate(() => {
    S.clients.push({ id: 'c2', name: 'Rami Aoun', phone: '' });
    S.measures.push({ id: 'm1', clientId: 'c1', kind: 'rom', name: 'Right knee flexion', value: 110, date: today() }, { id: 'm2', clientId: 'c2', kind: 'pain', name: 'Pain', value: 4, date: today() });
    S.notes.push({ id: 'n1', clientId: 'c1', date: today(), text: 'Note', pain: '' });
    S.waitlist.push({ id: 'w1', clientId: 'c1', name: 'Maya Khoury', phone: '71 230 914', added: today() }, { id: 'w2', clientId: '', name: 'Someone new', phone: '03 000 000', added: today() });
    save(); render();
  });
  await page.waitForTimeout(3200);
  await page.click('[data-act=deleteClient]');
  await page.waitForTimeout(500);
  assert.match(await page.textContent('.modal'), /3 sessions, treatment notes, measurements and waitlist entry/);
  await page.click('.modal [data-act=askBtn]');
  await page.waitForTimeout(3600);
  assert.deepEqual(await page.evaluate(() => [S.measures.map(m => m.id).join(), S.waitlist.map(w => w.id).join(), S.notes.length, S.appts.length]), ['m2', 'w2', 0, 0]);
  const srv = await fakeServer(page), del = id => srv.records.find(r => r.id === id).deleted;
  assert.deepEqual(['c1', 'm1', 'w1', 'n1', 'a1'].map(del), [true, true, true, true, true]);
  assert.deepEqual(['c2', 'm2', 'w2'].map(del), [false, false, false]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('leftovers of clients deleted earlier are cleaned once, and only after a complete download', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await begin(page);
  await page.waitForTimeout(3200);
  // an older version deleted client cGone and left a measurement; another device added a note for them.
  // The upload works but the download keeps failing: nothing is cleaned meanwhile
  await page.evaluate(() => {
    window.__failReads = 99; S.settings.orphansDone = false;
    S.measures.push({ id: 'mOld', clientId: 'cGone', kind: 'rom', name: 'Left knee flexion', value: 90, date: today() }, { id: 'mOk', clientId: 'c1', kind: 'rom', name: 'Right knee flexion', value: 110, date: today() });
    S.notes.push({ id: 'nOld', clientId: 'cGone', date: today(), text: 'Orphan', pain: '' });
    save();
  });
  await page.waitForTimeout(3200);
  let srv = await fakeServer(page);
  assert.equal(srv.records.find(r => r.id === 'mOld').deleted, false, 'uploaded like any record');
  assert.equal(await page.evaluate(() => CLOUD.state), 'error');
  assert.equal(await page.evaluate(() => S.measures.length), 2, 'no clean-up while the download is incomplete');
  // after a complete one, the leftovers go, here and in the account; records of existing clients stay
  await page.evaluate(() => { window.__failReads = 0; return cloudSync(); });
  await page.waitForTimeout(3600);
  assert.deepEqual(await page.evaluate(() => [S.measures.map(m => m.id).join(), S.notes.length, S.appts.length, S.settings.orphansDone]), ['mOk', 0, 3, true]);
  srv = await fakeServer(page);
  assert.equal(srv.records.find(r => r.id === 'mOld').deleted, true);
  assert.equal(srv.records.find(r => r.id === 'nOld').deleted, true);
  assert.equal(srv.records.find(r => r.kind === 'settings').data.orphansDone, undefined, 'the flag stays on the phone');
  assert.deepEqual(errors, []);
  await ctx.close();
});
