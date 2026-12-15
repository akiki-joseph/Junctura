// Clinical records a clinician can trust: treatment notes with an audit trail (CLIN-02) and structure (CLIN-06),
// clinical alerts (CLIN-04), consent history (CLIN-13), plan of care details (CLIN-14) and body chart history (CLIN-11).
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openApp, closeBrowser } = require('./helpers');

after(closeBrowser);

// data as an earlier version of the app stored it (no country asked, one-box notes)
const seed = data => ({ 'physiodesk.v1': JSON.stringify(data) });

// a new install with one client and three done sessions, the last one today
const begin = async (page, name = 'Karim Haddad') => {
  await page.fill('#o-name', name);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' });
    const done = (id, date) => S.appts.push({ id, clientId: 'c1', serviceId: 's1', placeId: 'own', kind: 'private', date, time: '08:00', duration: 45, price: 30, cut: 0, status: 'done', paid: true });
    done('a1', addDays(today(), -14)); done('a2', addDays(today(), -3)); done('a3', today());
    getClient('c1').plan = { diag: 'Right patellofemoral pain', start: addDays(today(), -20), total: 8, every: 6, goals: [], flags: [], status: 'active' };
    save(); go('client-c1');
  });
  await page.waitForTimeout(400);
};
const note = (page, id) => page.evaluate(i => S.notes.find(n => i ? n.id === i : true), id);

test('a new note: four SOAP boxes, tags, a quick phrase and the session number; the text is always filled', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  await page.click('[data-act=newNote]');
  await page.waitForTimeout(400);
  assert.equal(await page.inputValue('#n-mode'), 'soap', 'a new install starts in SOAP');
  assert.ok(await page.isVisible('#n-s') && await page.isHidden('#n-text'));
  await page.fill('#n-s', 'Knee better on stairs.');
  await page.fill('#n-o', 'Flexion 120°.\nNo swelling.');
  // the box grows with its text
  const h = await page.evaluate(() => { const b = document.querySelector('#n-o'); b.value += '\nline\nline\nline\nline'; const was = b.offsetHeight; b.dispatchEvent(new Event('input', { bubbles: true })); const now = b.offsetHeight; b.value = 'Flexion 120°.\nNo swelling.'; return [was, now]; });
  assert.ok(h[1] > h[0], 'the box grew: ' + h);
  await page.fill('#n-a', 'Improving.');
  // a quick phrase goes where the cursor was last
  await page.click('#n-p');
  await page.click('#n-phr button:has-text("Continue as per plan of care.")');
  await page.click('#n-phr button:has-text("Review at next session.")');
  assert.equal(await page.inputValue('#n-p'), 'Continue as per plan of care. Review at next session.');
  await page.check('input[name=tx][value="Manual therapy"]', { force: true });
  await page.check('input[name=tx][value="Taping"]', { force: true });
  await page.click('form[data-form=note] button[value=save]');
  await page.waitForTimeout(500);
  const n = await note(page);
  assert.equal(n.text, 'S: Knee better on stairs.\nO: Flexion 120°.\nNo swelling.\nA: Improving.\nP: Continue as per plan of care. Review at next session.');
  assert.deepEqual([n.s, n.o, n.a, n.p], ['Knee better on stairs.', 'Flexion 120°.\nNo swelling.', 'Improving.', 'Continue as per plan of care. Review at next session.']);
  assert.deepEqual(n.tx, ['Manual therapy', 'Taping']);
  assert.equal(n.by, 'Karim Haddad');
  assert.equal(n.sn, 3, 'third done session of the plan');
  assert.ok(!isNaN(Date.parse(n.at)) && !n.signedAt && !n.updatedAt && !n.rev);
  const row = await page.textContent('.note');
  assert.match(row, /Session 3/);
  assert.match(row, /Manual therapy/);
  assert.match(row, /Not signed · Karim Haddad/);
  assert.match(row, /S: Knee better on stairs\./);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('every saved change keeps the earlier version; a signed note is locked, takes addenda and can only be voided', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  await page.click('[data-act=newNote]');
  await page.waitForTimeout(400);
  await page.click('[data-act=noteMode][data-v=free]');
  await page.uncheck('#n-nopain');
  await page.evaluate(() => { const r = document.querySelector('#n-pain'); r.value = 7; r.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.fill('#n-text', 'First wording.');
  await page.click('form[data-form=note] button[value=save]');
  await page.waitForTimeout(500);
  const id = (await note(page)).id;
  // edit it: the first wording is kept
  await page.click('[data-act=editNote]');
  await page.waitForTimeout(400);
  assert.equal(await page.inputValue('#n-mode'), 'free');
  await page.fill('#n-text', 'Second wording.');
  await page.click('form[data-form=note] button[value=save]');
  await page.waitForTimeout(500);
  let n = await note(page, id);
  assert.equal(n.text, 'Second wording.');
  assert.equal(n.rev.length, 1);
  assert.deepEqual({ text: n.rev[0].text, pain: n.rev[0].pain, by: n.rev[0].by, at: n.rev[0].at }, { text: 'First wording.', pain: 7, by: 'Karim Haddad', at: n.at });
  assert.ok(n.updatedAt >= n.at);
  // a save that changes nothing adds no version
  await page.click('[data-act=editNote]');
  await page.waitForTimeout(400);
  await page.click('form[data-form=note] button[value=save]');
  await page.waitForTimeout(500);
  assert.equal((await note(page, id)).rev.length, 1);
  // "edited" opens the earlier versions
  await page.click('.note .audit [data-act=noteHistory]');
  await page.waitForTimeout(400);
  assert.match(await page.textContent('.modal'), /Earlier versions[\s\S]*First wording\./);
  await page.click('.modal .card-head [data-act=close]');
  await page.waitForTimeout(400);

  // sign from the form
  await page.click('[data-act=editNote]');
  await page.waitForTimeout(400);
  await page.click('form[data-form=note] button[value=sign]');
  await page.waitForTimeout(500);
  n = await note(page, id);
  assert.ok(!isNaN(Date.parse(n.signedAt)));
  assert.equal(n.signedBy, 'Karim Haddad');
  assert.match(await page.textContent('.note .audit'), /Signed .* · Karim Haddad/);
  // locked: the pencil is a lock, the sheet has no text box, and the form handler refuses
  await page.click('[data-act=editNote]');
  await page.waitForTimeout(400);
  assert.match(await page.textContent('.modal h2'), /Signed note/);
  assert.equal(await page.$('#n-text'), null);
  await page.evaluate(i => { const f = document.createElement('form'); f.dataset.id = i; f.dataset.client = 'c1'; f.innerHTML = '<input name="date" value="2020-01-01"><textarea name="text">Rewritten</textarea><input name="mode" value="free">'; FORMS.note(f, new FormData(f)); }, id);
  n = await note(page, id);
  assert.equal(n.text, 'Second wording.');
  assert.equal(n.rev.length, 1);
  // deleting is not offered; the delete action itself leads to "entered in error"
  assert.equal(await page.$('.modal [data-act=deleteNote]'), null);
  // addendum
  await page.fill('#ad-text', 'Correction: left knee, not right.');
  await page.click('form[data-form=addendum] button[type=submit]');
  await page.waitForTimeout(500);
  n = await note(page, id);
  assert.equal(n.add.length, 1);
  assert.deepEqual({ text: n.add[0].text, by: n.add[0].by }, { text: 'Correction: left knee, not right.', by: 'Karim Haddad' });
  assert.ok(!isNaN(Date.parse(n.add[0].at)));
  assert.match(await page.textContent('.note .adden'), /Addendum · .* · Karim Haddad[\s\S]*Correction: left knee/);
  assert.equal(n.text, 'Second wording.', 'the signed text itself is untouched');
  // the pain score counts while the note stands
  assert.equal(await page.evaluate(() => measureSeries('c1').find(s => s.kind === 'pain').pts.length), 1);

  // void: asks for a reason, keeps the note struck through, and its pain score no longer counts
  await page.click('[data-act=editNote]');
  await page.waitForTimeout(400);
  await page.click('.modal [data-act=voidNote]');
  await page.waitForTimeout(300);
  await page.fill('#vn-why', 'Written in the wrong file');
  await page.click('form[data-form=voidNote] button[type=submit]');
  await page.waitForTimeout(500);
  n = await note(page, id);
  assert.equal(n.void.reason, 'Written in the wrong file');
  assert.equal(n.void.by, 'Karim Haddad');
  assert.equal(n.text, 'Second wording.', 'kept');
  assert.equal(await page.evaluate(() => S.notes.length), 1);
  assert.ok(await page.$('.note.void'));
  assert.equal(await page.$eval('.note.void > p', p => getComputedStyle(p).textDecorationLine), 'line-through');
  assert.match(await page.textContent('.note.void'), /Entered in error[\s\S]*Reason: Written in the wrong file/);
  assert.equal(await page.evaluate(() => measureSeries('c1').length), 0, 'a voided pain score is in no chart or letter');
  // a voided note opens read only, with nothing left to do to it
  await page.click('[data-act=editNote]');
  await page.waitForTimeout(400);
  assert.equal(await page.$('.modal #ad-text'), null);
  assert.equal(await page.$('.modal [data-act=voidNote]'), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a note that was never signed can be deleted after a confirmation; signing needs a name', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page, '');
  await page.evaluate(() => { S.notes.push({ id: 'n1', at: new Date().toISOString(), clientId: 'c1', apptId: '', date: today(), pain: '', text: 'Draft', by: '' }); save(); render(); });
  // no name in Settings: the note is saved but not signed, and says why
  await page.click('.note .audit [data-act=signNote]');
  await page.waitForTimeout(300);
  await page.click('.modal [data-act=askBtn]');
  await page.waitForTimeout(500);
  assert.equal((await note(page, 'n1')).signedAt, undefined);
  assert.match(await page.textContent('#toast'), /type your name in Settings/);
  await page.evaluate(() => { S.settings.therapist = 'Lina Aoun'; save(); });
  await page.click('[data-act=editNote]');
  await page.waitForTimeout(400);
  await page.click('.modal [data-act=deleteNote]');
  await page.waitForTimeout(300);
  assert.match(await page.textContent('.modal'), /Delete this note\?[\s\S]*never signed/);
  assert.equal(await page.evaluate(() => S.notes.length), 1, 'nothing happens before the confirmation');
  await page.click('.modal [data-act=askBtn]');
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => S.notes.length), 0);
  // signing from the list
  await page.evaluate(() => { S.notes.push({ id: 'n2', at: new Date().toISOString(), clientId: 'c1', apptId: '', date: today(), pain: 4, text: 'To sign', by: 'Lina Aoun' }); save(); render(); });
  await page.click('.note .audit [data-act=signNote]');
  await page.waitForTimeout(300);
  await page.click('.modal [data-act=askBtn]');
  await page.waitForTimeout(500);
  const n = await note(page, 'n2');
  assert.equal(n.signedBy, 'Lina Aoun');
  // the signed note cannot be deleted through the old action either: it leads to "entered in error"
  await page.evaluate(() => ACT.deleteNote({ dataset: { id: 'n2' } }));
  await page.waitForTimeout(300);
  assert.match(await page.textContent('.modal'), /Mark this note as entered in error\?/);
  assert.equal(await page.evaluate(() => S.notes.length), 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('notes written before this version look as they did, open in one box, and survive an older app on another phone', async () => {
  const old = { v: 1, settings: { therapist: 'Karim Haddad', onboarded: true, countryAsked: true, country: 'LB' },
    clients: [{ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' }], appts: [], expenses: [], measures: [], waitlist: [],
    notes: [{ id: 'n-old', at: '2026-11-02T09:15:00.000Z', clientId: 'c1', apptId: '', date: '2026-11-02', pain: 6, text: 'Old style note.' }] };
  const { page, errors, ctx } = await openApp({ store: seed(old) });
  await page.evaluate(() => go('client-c1'));
  await page.waitForTimeout(400);
  // exactly the markup the list always had: date, pain chip, pencil, text
  const html = await page.$eval('.note', e => [...e.children].map(x => x.tagName + '.' + x.className).join(' '));
  assert.equal(html, 'DIV.meta P.');
  assert.equal(await page.$('.note .audit'), null);
  assert.equal(await page.$eval('.note [data-act=editNote]', b => b.getAttribute('aria-label')), 'Edit note');
  assert.doesNotMatch(await page.textContent('.note'), /Session|Not signed|edited/);
  assert.equal(JSON.stringify(await note(page, 'n-old')), JSON.stringify(old.notes[0]), 'loading changes nothing in the record');
  // an account from before opens a new note in one box, as it always did
  await page.click('[data-act=newNote]');
  await page.waitForTimeout(400);
  assert.equal(await page.inputValue('#n-mode'), 'free');
  assert.ok(await page.isVisible('#n-text') && await page.isHidden('#n-s'));
  // free text with S/O/A/P headings moves into the boxes and back without losing anything
  await page.fill('#n-text', 'Came limping.\nS: Pain at night\nO: Swelling ++\nstill warm\nP: Ice');
  await page.click('[data-act=noteMode][data-v=soap]');
  assert.deepEqual(await page.evaluate(() => ['s', 'o', 'a', 'p'].map(k => document.querySelector('#n-' + k).value)), ['Came limping.\nPain at night', 'Swelling ++\nstill warm', '', 'Ice']);
  await page.click('[data-act=noteMode][data-v=free]');
  assert.equal(await page.inputValue('#n-text'), 'S: Came limping.\nPain at night\nO: Swelling ++\nstill warm\nP: Ice');
  await page.click('[data-act=noteMode][data-v=soap]');
  await page.click('form[data-form=note] button[value=save]');
  await page.waitForTimeout(500);
  const id = await page.evaluate(() => S.notes.find(n => n.id !== 'n-old').id);
  assert.equal(await page.evaluate(i => noteSoap(S.notes.find(n => n.id === i)), id), true);
  // an older version of the app on another phone edits the text alone (it does not know the boxes)
  await page.evaluate(i => { const n = S.notes.find(x => x.id === i); Object.assign(n, { clientId: n.clientId, apptId: n.apptId, date: n.date, pain: n.pain, text: 'Rewritten on the old phone.' }); save(); render(); }, id);
  assert.equal(await page.evaluate(i => noteSoap(S.notes.find(n => n.id === i)), id), false, 'the boxes no longer count');
  assert.match(await page.textContent(`.note[data-note="${id}"]`), /Rewritten on the old phone\./);
  await page.click(`.note[data-note="${id}"] [data-act=editNote]`);
  await page.waitForTimeout(400);
  assert.equal(await page.inputValue('#n-mode'), 'free');
  assert.equal(await page.inputValue('#n-text'), 'Rewritten on the old phone.');
  await page.click('form[data-form=note] button[value=save]');
  await page.waitForTimeout(500);
  let n = await note(page, id);
  assert.equal(n.text, 'Rewritten on the old phone.');
  assert.equal(n.s, undefined, 'the stale boxes are gone once it is saved as free text');
  // the same on a signed note: the app says the text was changed after signing
  await page.evaluate(i => { const n = S.notes.find(x => x.id === i); signNote(n); n.text = 'Changed behind the lock.'; save(); render(); }, id);
  assert.match(await page.textContent(`.note[data-note="${id}"] .audit`), /changed after signing/);
  await page.click(`.note[data-note="${id}"] [data-act=editNote]`);
  await page.waitForTimeout(400);
  assert.match(await page.textContent('.modal'), /This note was changed after it was signed/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('copy last note, templates and the phrase list in Settings', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  await page.evaluate(() => {
    const n = { id: 'n1', at: '2026-01-01T10:00:00.000Z', clientId: 'c1', apptId: 'a2', date: S.appts.find(a => a.id === 'a2').date, pain: 5, s: 'Felt sore.', o: 'Flexion 110°.', a: 'On track.', p: 'Bridges 3 × 10.', tx: ['Exercise therapy'], by: 'Karim Haddad' };
    n.text = soapText(n); S.notes.push(n);
    S.notes.push({ id: 'n0', at: '2025-12-01T10:00:00.000Z', clientId: 'c1', apptId: '', date: addDays(today(), -14), pain: '', text: 'Older free note', void: { at: 'x', by: '', reason: 'test' } });
    save(); render();
  });
  await page.click('.card-head [data-act=newNote]');
  await page.waitForTimeout(400);
  await page.fill('#n-s', 'Better today.');
  await page.click('[data-act=noteCopy]');
  assert.deepEqual(await page.evaluate(() => ['s', 'o', 'a', 'p'].map(k => document.querySelector('#n-' + k).value)), ['Better today.', 'Flexion 110°.', 'On track.', 'Bridges 3 × 10.'], 'what the client says today is not copied; the rest is');
  assert.equal(await page.isChecked('input[name=tx][value="Exercise therapy"]'), true);
  await page.click('.modal .card-head [data-act=close]');
  await page.waitForTimeout(400);
  // templates fill only the boxes that are still empty
  await page.click('.card-head [data-act=newNote]');
  await page.waitForTimeout(400);
  assert.deepEqual(await page.$$eval('#n-tpl option', o => o.map(x => x.textContent)), ['Template', 'Initial assessment', 'Follow-up']);
  await page.fill('#n-a', 'My own assessment.');
  await page.selectOption('#n-tpl', 'initial');
  const v = await page.evaluate(() => ['s', 'o', 'a', 'p'].map(k => document.querySelector('#n-' + k).value));
  assert.match(v[0], /Main complaint: \nHistory of this problem: \nAggravating factors: /);
  assert.match(v[1], /Range of motion: [\s\S]*Special tests: [\s\S]*Neurological screen: /);
  assert.equal(v[2], 'My own assessment.');
  assert.match(v[3], /Treatment today: /);
  await page.click('form[data-form=note] button[value=save]');
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => S.notes.find(n => n.tpl).tpl), 'initial');

  // Settings: the phrases are the therapist's own list; emptying it brings the standard list back
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(400);
  assert.match(await page.inputValue('#set-phrases'), /^Reports improvement since last session\.\n/);
  await page.fill('#set-phrases', 'HEP reviewed\n\n  Tolerated well  ');
  await page.dispatchEvent('#set-phrases', 'change');
  assert.equal(await page.evaluate(() => S.settings.phrases), 'HEP reviewed\nTolerated well');
  await page.selectOption('#set-noteMode', 'free');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => S.settings.noteMode), 'free');
  await page.evaluate(() => go('client-c1'));
  await page.waitForTimeout(400);
  await page.click('.card-head [data-act=newNote]');
  await page.waitForTimeout(400);
  assert.equal(await page.inputValue('#n-mode'), 'free');
  assert.deepEqual(await page.$$eval('#n-phr button', b => b.map(x => x.textContent)), ['HEP reviewed', 'Tolerated well']);
  await page.click('#n-phr button >> nth=0');
  assert.equal(await page.inputValue('#n-text'), 'HEP reviewed');
  await page.click('.modal .card-head [data-act=close]');
  await page.waitForTimeout(400);
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(400);
  await page.fill('#set-phrases', '');
  await page.dispatchEvent('#set-phrases', 'change');
  assert.equal(await page.evaluate(() => S.settings.phrases), '');
  assert.equal(await page.evaluate(() => phrases().length), 14);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Today lists done sessions of the last week that have no note, once the practice writes notes', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  await page.evaluate(() => go('today'));
  await page.waitForTimeout(400);
  assert.equal(await page.locator('#notes-due').count(), 0, 'nothing is asked of a practice that writes no notes');
  await page.evaluate(() => {
    S.clients.push({ id: 'c2', name: 'Rami Haddad' });
    S.appts.push({ id: 'b1', clientId: 'c2', serviceId: 's1', placeId: 'own', kind: 'private', date: addDays(today(), -1), time: '09:00', duration: 45, price: 30, cut: 0, status: 'done', paid: true });
    S.appts.push({ id: 'b2', clientId: 'c2', serviceId: 's1', placeId: 'own', kind: 'private', date: addDays(today(), -2), time: '09:00', duration: 45, price: 30, cut: 0, status: 'noshow', paid: false });
    S.notes.push({ id: 'n1', at: new Date().toISOString(), clientId: 'c1', apptId: 'a2', date: addDays(today(), -3), pain: '', text: 'Written', by: 'Karim Haddad' });
    save(); render();
  });
  // a2 has its note, a1 is older than a week, b2 was a no-show: a3 (today) and b1 (yesterday) are left
  assert.deepEqual(await page.evaluate(() => notesDue().map(a => a.id)), ['a3', 'b1']);
  assert.match(await page.textContent('#notes-due'), /Notes to write[\s\S]*2 sessions from the last 7 days have no treatment note yet/);
  // the day comes first: the card sits under "Today's sessions"
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#app h2')].map(h => h.textContent).filter(x => /Today's sessions|Notes to write/.test(x))), ["Today's sessions", 'Notes to write']);
  await page.click('#notes-due [data-act=newNote] >> nth=0');
  await page.waitForTimeout(400);
  assert.match(await page.textContent('.modal .card-head'), /Maya Khoury · Session 3/);
  await page.fill('#n-s', 'Fine.');
  await page.click('form[data-form=note] button[value=save]');
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => S.notes.find(n => n.apptId === 'a3').sn), 3);
  assert.deepEqual(await page.evaluate(() => notesDue().map(a => a.id)), ['b1']);
  // the Note button of that appointment opens the note it already has, not a second one
  await page.evaluate(() => ACT.openAppt({ dataset: { id: 'a3' } }));
  await page.waitForTimeout(400);
  await page.click('.modal [data-act=newNote]');
  await page.waitForTimeout(400);
  assert.match(await page.textContent('.modal h2'), /Edit note/);
  assert.equal(await page.inputValue('#n-s'), 'Fine.');
  await page.click('form[data-form=note] button[value=save]');
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => S.notes.filter(n => n.apptId === 'a3').length), 1);
  // a voided note does not document the session
  await page.evaluate(() => { S.notes.find(n => n.apptId === 'a3').void = { at: new Date().toISOString(), by: '', reason: 'x' }; });
  assert.deepEqual(await page.evaluate(() => notesDue().map(a => a.id)), ['a3', 'b1']);
  await page.evaluate(() => { delete S.notes.find(n => n.apptId === 'a3').void; render(); });
  // "no note needed" for one session
  await page.click('#notes-due [data-act=noNote]');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => S.appts.find(a => a.id === 'b1').noNote), true);
  assert.equal(await page.locator('#notes-due').count(), 0);
  // and the whole card can be switched off, and on again in Settings
  await page.evaluate(() => { delete S.appts.find(a => a.id === 'b1').noNote; save(); render(); });
  await page.click('#notes-due [data-act=noteAskOff]');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#notes-due').count(), 0);
  assert.equal(await page.evaluate(() => S.settings.noteAsk), false);
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(400);
  assert.equal(await page.isChecked('#set-noteAsk'), false);
  await page.check('#set-noteAsk');
  assert.equal(await page.evaluate(() => notesDue().length), 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('data from before the "Notes to write" card: Today keeps its cards as they were until the card is switched on in Settings', async () => {
  const d = n => { const x = new Date(Date.now() + n * 864e5); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  const ap = (id, date, status) => ({ id, clientId: 'c1', serviceId: 's1', placeId: 'own', kind: 'private', date, time: '08:00', duration: 45, price: 30, cut: 0, cost: 0, status, paid: status === 'done', method: 'Cash', notes: '' });
  // a practice that writes notes, with done sessions of this week that have none, and one booked late tonight (never yet
  // past, whatever the time of the run: a booked session that is over would bring "How did these go?" to the top)
  const old = { v: 1, settings: { therapist: 'Karim Haddad', onboarded: true, countryAsked: true, country: 'LB' },
    clients: [{ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' }], appts: [ap('a1', d(-3), 'done'), ap('a2', d(-2), 'done'), { ...ap('a3', d(0), 'scheduled'), time: '23:30' }], expenses: [], measures: [], waitlist: [],
    notes: [{ id: 'n-old', at: '2026-11-02T09:15:00.000Z', clientId: 'c1', apptId: '', date: '2026-11-02', pain: 6, text: 'Old style note.' }] };
  const { page, errors, ctx } = await openApp({ store: seed(old) });
  await page.waitForTimeout(300);
  const heads = () => page.evaluate(() => [...document.querySelectorAll('#app section.card h2')].map(h => h.textContent));
  assert.equal(await page.locator('#notes-due').count(), 0, 'no new card above or below the day’s list');
  assert.equal((await heads())[0], "Today's sessions");
  assert.equal(await page.evaluate(() => 'noteAsk' in S.settings), false, 'and nothing was written into the settings for it');
  // Settings shows the switch as it is (off), and ticking it brings the card, under the day's list
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(400);
  assert.equal(await page.isChecked('#set-noteAsk'), false);
  await page.check('#set-noteAsk');
  await page.evaluate(() => go('today'));
  await page.waitForTimeout(400);
  assert.equal(await page.locator('#notes-due').count(), 1);
  assert.deepEqual((await heads()).slice(0, 2), ["Today's sessions", 'Notes to write']);
  assert.deepEqual(await page.evaluate(() => notesDue().map(a => a.id)), ['a2', 'a1']);
  // Hide switches it off again
  await page.click('#notes-due [data-act=noteAskOff]');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#notes-due').count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('note history, addenda and the entered-in-error mark from a backup or the cloud cannot break the file', async () => {
  const X = '<img src=x onerror="window.__xss=1">';
  const bad = { v: 1, settings: { therapist: 'K', onboarded: true, countryAsked: true, country: 'LB', noteMode: { a: 1 }, phrases: [X], noteAsk: 'no' },
    clients: [{ id: 'c1', name: 'Maya' }], appts: [], expenses: [], measures: [], waitlist: [],
    notes: [
      { id: 'n1', clientId: 'c1', date: '2026-11-02', text: 'A', by: X, signedAt: X, signedBy: X, sh: 5, updatedAt: { x: 1 }, sn: X, tx: [X, 3, null], s: 7, tpl: [X],
        rev: [{ at: X, by: X, text: X, pain: X }, 'junk', null, { text: { a: 1 } }], add: [{ at: 4, by: X, text: X }, 7], void: { at: X, by: X, reason: X } },
      { id: 'n2', clientId: 'c1', date: '2026-11-03', text: 'B', rev: X, add: { 0: X }, void: X, tx: X }] };
  const { page, errors, ctx } = await openApp({ store: seed(bad) });
  await page.evaluate(() => go('client-c1'));
  await page.waitForTimeout(400);
  const n = await page.evaluate(() => S.notes);
  assert.deepEqual(n[0].tx, [X]);
  assert.equal(n[0].sn, undefined);
  assert.equal(n[0].rev.length, 2);
  assert.equal(n[0].add.length, 1);
  assert.deepEqual([n[1].rev, n[1].add, n[1].tx, n[1].void], [[], [], [], undefined]);
  assert.equal(await page.evaluate(() => typeof S.settings.phrases + '|' + S.settings.noteMode + '|' + S.settings.noteAsk), 'undefined|undefined|true');
  for (const f of [() => ACT.editNote({ dataset: { id: 'n1' } }), () => ACT.noteHistory({ dataset: { id: 'n1' } }), () => ACT.editNote({ dataset: { id: 'n2' } }), () => go('today'), () => go('setup')]) {
    await page.evaluate(f); await page.waitForTimeout(250);
    await page.evaluate(() => { while (stack.length) finalize(); });
  }
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  assert.equal(await page.$('img[src=x]'), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('clinical alerts: written once on the client, shown in red on the file, the appointment and the booking form', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  await page.evaluate(() => { getClient('c1').notes = 'Old free text: takes ibuprofen.'; S.appts.push({ id: 'up', clientId: 'c1', serviceId: 's1', placeId: 'own', kind: 'private', date: addDays(today(), 1), time: '10:00', duration: 45, price: 30, cut: 0, status: 'scheduled', paid: false }); save(); render(); });
  assert.equal(await page.$('.banner.clin'), null, 'nothing is shown while nothing is filled');
  await page.click('[data-act=editClient]');
  await page.waitForTimeout(400);
  assert.equal(await page.$eval('#c-alerts', d => d.open), false, 'folded away until used');
  assert.equal(await page.inputValue('#c-notes'), 'Old free text: takes ibuprofen.', 'the medical notes stay where they were');
  await page.click('#c-alerts summary');
  await page.click('[data-act=alertPick][data-v="Pacemaker or implant"]');
  await page.click('[data-act=alertPick][data-v="Anticoagulants"]');
  await page.click('[data-act=alertPick][data-v="Anticoagulants"]');
  assert.equal(await page.inputValue('#c-al-prec'), 'Pacemaker or implant, Anticoagulants');
  await page.fill('#c-al-contra', 'No electrotherapy');
  await page.fill('#c-al-allergy', 'Latex <b>gloves</b>');
  await page.click('form[data-form=client] button[type=submit]');
  await page.waitForTimeout(500);
  assert.deepEqual(await page.evaluate(() => getClient('c1').alerts), { prec: 'Pacemaker or implant, Anticoagulants', contra: 'No electrotherapy', allergy: 'Latex <b>gloves</b>' });
  // at the top of the file, above the buttons; the old notes are still under Details
  const top = await page.textContent('section.card >> nth=0');
  assert.match(top, /Precautions: Pacemaker or implant, Anticoagulants[\s\S]*Contraindications: No electrotherapy[\s\S]*Allergies: Latex <b>gloves<\/b>[\s\S]*Book/);
  assert.doesNotMatch(top, /Relevant medical history/);
  assert.match(await page.textContent('dl.kv'), /Medical notes\s*Old free text: takes ibuprofen\./);
  // on the appointment sheet
  await page.evaluate(() => ACT.openAppt({ dataset: { id: 'up' } }));
  await page.waitForTimeout(400);
  assert.match(await page.textContent('.modal .banner.clin'), /Precautions: Pacemaker[\s\S]*Allergies: Latex/);
  await page.click('.modal .detail-top [data-act=close]');
  await page.waitForTimeout(400);
  // in the booking form: at once for a known client, and as soon as the name typed is theirs
  await page.click('[data-act=newAppt][data-client=c1]');
  await page.waitForTimeout(400);
  assert.match(await page.textContent('#f-alerts'), /Contraindications: No electrotherapy/);
  await page.fill('#f-client', 'Someone New');
  assert.equal(await page.textContent('#f-alerts'), '');
  assert.equal(await page.isVisible('#f-alerts'), false);
  await page.fill('#f-client', 'maya khoury');
  assert.match(await page.textContent('#f-alerts'), /Precautions: Pacemaker/);
  await page.click('.modal .card-head [data-act=close]');
  await page.waitForTimeout(400);
  // never in lists
  for (const tab of ['clients', 'today', 'calendar']) { await page.evaluate(t => go(t), tab); await page.waitForTimeout(300); assert.doesNotMatch(await page.textContent('#app'), /Pacemaker|electrotherapy|Latex/, tab); }
  // emptied again: the alert goes
  await page.evaluate(() => { go('client-c1'); });
  await page.waitForTimeout(300);
  await page.click('[data-act=editClient]');
  await page.waitForTimeout(400);
  assert.equal(await page.$eval('#c-alerts', d => d.open), true);
  for (const k of ['prec', 'contra', 'allergy']) await page.fill('#c-al-' + k, '');
  await page.click('form[data-form=client] button[type=submit]');
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => 'alerts' in getClient('c1')), false);
  assert.equal(await page.$('.banner.clin'), null);
  // alerts of the wrong shape from a file or the cloud are dropped or made text
  assert.deepEqual(await page.evaluate(() => [tidy('clients', { id: 'x', name: 'A', alerts: 'boom' }).alerts, tidy('clients', { id: 'x', name: 'A', alerts: { prec: 5, pmh: { a: 1 } } }).alerts]), [undefined, { prec: '5', pmh: '' }]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('red-flag screening records "none found" and the day, and what was done about a flag', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  const before = await page.evaluate(() => JSON.stringify(getClient('c1').plan));
  // saving an older plan without touching the screening invents no screening
  await page.click('[data-act=editPlan]');
  await page.waitForTimeout(400);
  await page.click('form[data-form=plan] button[type=submit]');
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => JSON.stringify(getClient('c1').plan)), before);
  assert.equal(await page.$('#flags-none'), null);
  // screened, nothing found
  await page.click('[data-act=editPlan]');
  await page.waitForTimeout(400);
  await page.check('#pl-none');
  await page.click('form[data-form=plan] button[type=submit]');
  await page.waitForTimeout(500);
  let p = await page.evaluate(() => getClient('c1').plan);
  assert.deepEqual([p.flags, p.flagsNone, p.flagsAt], [[], true, await page.evaluate(() => today())]);
  assert.match(await page.textContent('#flags-none'), /Red flags screened on .*: none found/);
  // the date stays when the plan is saved again for another reason
  await page.evaluate(() => { getClient('c1').plan.flagsAt = addDays(today(), -5); save(); render(); });
  await page.click('[data-act=editPlan]');
  await page.waitForTimeout(400);
  await page.fill('#pl-diag', 'Left patellofemoral pain');
  await page.click('form[data-form=plan] button[type=submit]');
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => getClient('c1').plan.flagsAt), await page.evaluate(() => addDays(today(), -5)));
  // a flag found later: "none" no longer holds, today is recorded, and the action is kept
  await page.click('[data-act=editPlan]');
  await page.waitForTimeout(400);
  await page.check('input[name=flag] >> nth=4');
  await page.fill('#pl-action', 'Referred to the emergency department the same day');
  await page.click('form[data-form=plan] button[type=submit]');
  await page.waitForTimeout(500);
  p = await page.evaluate(() => getClient('c1').plan);
  assert.deepEqual([p.flags, p.flagsNone, p.flagsAt, p.flagAction], [['Numbness in the saddle area'], undefined, await page.evaluate(() => today()), 'Referred to the emergency department the same day']);
  assert.match(await page.textContent('.banner[style*=bad-soft]'), /1 red flag noted · [\s\S]*Numbness in the saddle area[\s\S]*Action taken: Referred to the emergency department/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const sign = async page => {
  const box = await (await page.$('#sig-c')).boundingBox();
  await page.mouse.move(box.x + 20, box.y + 60); await page.mouse.down();
  for (let i = 0; i < 20; i++) await page.mouse.move(box.x + 20 + i * 12, box.y + 60 + Math.sin(i) * 20);
  await page.mouse.up();
};

test('consent keeps every signing: time, wording version and who signed; the single consent of before is the first entry', async () => {
  const first = { at: '2026-03-04', sig: SIG, text: 'The wording of March.' };
  const old = { v: 1, settings: { therapist: 'Karim Haddad', onboarded: true, countryAsked: true, country: 'LB', consent: 'The wording of March.' },
    clients: [{ id: 'c1', name: 'Maya Khoury', phone: '71 230 914', consent: first }, { id: 'c2', name: 'Jad Khoury', dob: '2015-05-05' }], appts: [], expenses: [], measures: [], waitlist: [], notes: [] };
  const { page, errors, ctx } = await openApp({ store: seed(old) });
  await page.evaluate(() => go('client-c1'));
  await page.waitForTimeout(400);
  assert.equal(JSON.stringify(await page.evaluate(() => getClient('c1'))), JSON.stringify(old.clients[0]), 'loading changes nothing in the record');
  assert.match(await page.textContent('[data-act=consentView]'), /Consent signed 4 Mar 2026/);
  await page.click('[data-act=consentView]');
  await page.waitForTimeout(400);
  assert.match(await page.textContent('#cs-latest'), /4 March 2026[\s\S]*Signed by Maya Khoury[\s\S]*The wording of March\./);
  assert.equal(await page.$('.cs-old'), null);
  // "New consent" is an ordinary button now, and signing again keeps the first one
  assert.equal(await page.$eval('[data-act=consentRedo]', b => b.textContent + '|' + b.classList.contains('bad')), 'New consent|false');
  await page.click('[data-act=consentRedo]');
  await page.waitForTimeout(300);
  assert.equal(await page.inputValue('#cs-by'), 'client', 'an adult signs for herself unless told otherwise');
  await page.click('[data-act=consentBy][data-v=guardian]');
  await sign(page);
  await page.click('[data-act=consentSave]');
  assert.match(await page.textContent('#toast'), /name of the parent or guardian/);
  assert.equal(await page.evaluate(() => getClient('c1').consents), undefined, 'nothing saved without the name');
  await page.fill('#cs-name', 'Rima Khoury');
  await page.fill('#cs-rel', 'mother');
  await page.click('[data-act=consentSave]');
  await page.waitForTimeout(500);
  let c = await page.evaluate(() => getClient('c1'));
  assert.equal(c.consents.length, 2);
  assert.deepEqual(c.consents[0], first, 'the consent of before is the first entry, untouched');
  const two = c.consents[1];
  assert.match(two.at, /^\d{4}-\d{2}-\d{2}$/, 'the date stays a plain date, which older versions of the app can print');
  assert.ok(!isNaN(Date.parse(two.ts)) && two.ts.includes('T'));
  assert.deepEqual({ by: two.by, byName: two.byName, relation: two.relation, ver: two.ver, text: two.text }, { by: 'guardian', byName: 'Rima Khoury', relation: 'mother', ver: 1, text: 'The wording of March.' });
  assert.ok(two.sig.startsWith('data:image/png;base64,') && two.sig.length > 100);
  assert.deepEqual(c.consent, two, 'the latest is still where the older version looks for it');

  // new wording in Settings is a new version; earlier signings keep theirs
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(400);
  await page.fill('#set-consent', 'The wording of December.');
  await page.dispatchEvent('#set-consent', 'change');
  await page.dispatchEvent('#set-consent', 'change');
  assert.equal(await page.evaluate(() => S.settings.consentVer), 2, 'one change, one version');
  // an older version of the app on another phone signs again: it only knows the single consent
  await page.evaluate(sig => { getClient('c1').consent = { at: '2026-12-01', sig: sig + 'AA', text: 'Signed on the old phone.' }; save(); go('client-c1'); }, SIG.slice(0, -2));
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => consentsOf(getClient('c1')).length), 3, 'it is counted although it is not in the list yet');
  await page.click('[data-act=consentView]');
  await page.waitForTimeout(400);
  await page.click('[data-act=consentRedo]');
  await page.waitForTimeout(300);
  await sign(page);
  await page.click('[data-act=consentSave]');
  await page.waitForTimeout(500);
  c = await page.evaluate(() => getClient('c1'));
  assert.deepEqual(c.consents.map(x => x.text), ['The wording of March.', 'The wording of March.', 'Signed on the old phone.', 'The wording of December.']);
  assert.deepEqual(c.consents.map(x => x.ver), [undefined, 1, undefined, 2]);
  assert.equal(c.consents[3].by, 'client');
  // the sheet shows the latest in full and the earlier ones folded, newest first
  await page.click('[data-act=consentView]');
  await page.waitForTimeout(400);
  assert.match(await page.textContent('.modal .card-head'), /signed 4 times, all kept/);
  assert.match(await page.textContent('#cs-latest'), /wording version 2[\s\S]*Signed by Maya Khoury[\s\S]*The wording of December\./);
  assert.equal(await page.$$eval('.cs-old', d => d.length), 3);
  assert.match(await page.textContent('.cs-old >> nth=1'), /wording version 1[\s\S]*Signed by Rima Khoury \(mother\), for Maya Khoury/);
  // a copy of one consent as a document
  await page.click('.cs-old >> nth=1 >> summary');
  await page.click('.cs-old >> nth=1 >> [data-act=consentShare]');
  await page.waitForTimeout(900);
  assert.match(await page.textContent('.modal h2'), /Consent Maya Khoury/);
  assert.ok(await page.$eval('.modal img', i => i.src.startsWith('data:image/png') && i.naturalHeight > 600));
  await page.click('.modal .card-head [data-act=close]');
  await page.waitForTimeout(400);

  // a child: the parent or guardian is asked for from the start
  await page.evaluate(() => go('client-c2'));
  await page.waitForTimeout(400);
  await page.click('[data-act=consent]');
  await page.waitForTimeout(300);
  assert.equal(await page.inputValue('#cs-by'), 'guardian');
  assert.ok(await page.isVisible('#cs-name'));
  // lists of the wrong shape from a file or the cloud
  assert.deepEqual(await page.evaluate(() => tidy('clients', { id: 'x', name: 'A', consents: [{ at: 'never', sig: 'javascript:1', text: 4, ver: 'x', by: {} }, 'junk'] }).consents), [{ at: '', sig: '', text: '4', ver: 0, by: '' }]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('plan of care: diagnosis code, side, onset and surgery dates, referrer; a correction keeps a met goal; review also by date', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  await page.evaluate(() => { const c = getClient('c1'); c.plan.goals = [{ id: 'g1', t: 'Climb stiars without pain', done: true, doneAt: '2026-12-01' }, { id: 'g2', t: 'Run 5 km', done: false }]; c.referral = 'A friend'; save(); render(); });
  const before = await page.evaluate(() => JSON.stringify(getClient('c1').plan));
  assert.equal(await page.$('#plan-facts'), null, 'nothing new on the card while nothing is filled');
  await page.click('[data-act=editPlan]');
  await page.waitForTimeout(400);
  assert.equal(await page.$eval('#pl-more', d => d.open), false, 'folded away: the quick path stays quick');
  // saving untouched leaves the stored plan exactly as it was
  await page.click('form[data-form=plan] button[type=submit]');
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => JSON.stringify(getClient('c1').plan)), before);

  await page.click('[data-act=editPlan]');
  await page.waitForTimeout(400);
  await page.fill('#pl-goals', 'Climb stairs without pain\nRun 5 km\nSquat to 90°');     // typo corrected, one goal added
  await page.click('#pl-more summary');
  await page.fill('#pl-icd', 'M22.2');
  await page.selectOption('#pl-side', 'R');
  await page.fill('#pl-onset', await page.evaluate(() => addDays(today(), -90)));
  await page.fill('#pl-surgery', await page.evaluate(() => addDays(today(), -44)));
  await page.fill('#pl-ref', 'Dr. Elena Rossi, orthopaedics');
  await page.fill('#pl-refc', 'rossi@example.com');
  await page.fill('#pl-weeks', '4');
  await page.fill('#pl-every', '0');
  await page.click('form[data-form=plan] button[type=submit]');
  await page.waitForTimeout(500);
  let p = await page.evaluate(() => getClient('c1').plan);
  assert.deepEqual(p.goals.map(g => [g.id, g.t, g.done, g.doneAt]), [['g1', 'Climb stairs without pain', true, '2026-12-01'], ['g2', 'Run 5 km', false, undefined], [p.goals[2].id, 'Squat to 90°', false, undefined]]);
  assert.deepEqual([p.icd, p.side, p.refName, p.refContact, p.reviewWeeks], ['M22.2', 'R', 'Dr. Elena Rossi, orthopaedics', 'rossi@example.com', 4]);
  const facts = await page.textContent('#plan-facts');
  assert.match(facts, /Code M22\.2 · Right side · Onset .* · Surgery .* \(6 weeks after surgery\) · Referred by Dr\. Elena Rossi, orthopaedics, rossi@example\.com/);
  // the code is offered again in the next plan
  await page.click('[data-act=editPlan]');
  await page.waitForTimeout(400);
  assert.equal(await page.$eval('#pl-more', d => d.open), true);
  assert.deepEqual(await page.$$eval('#pl-icd-list option', o => o.map(x => x.value)), ['M22.2']);
  await page.click('.modal .card-head [data-act=close]');
  await page.waitForTimeout(400);

  // review by date: the plan started 20 days ago, reviews every 4 weeks, none by session count
  assert.equal(await page.evaluate(() => reviewDue(getClient('c1'))), false);
  await page.evaluate(() => { getClient('c1').plan.start = addDays(today(), -29); save(); render(); });
  assert.equal(await page.evaluate(() => reviewWhy(getClient('c1'))), '4 weeks since the plan started');
  assert.match(await page.textContent('.banner:has([data-act=planReviewed])'), /Progress review due\s*4 weeks since the plan started\./);
  await page.evaluate(() => go('today'));
  await page.waitForTimeout(300);
  assert.match(await page.textContent('#app'), /Maya Khoury\s*Progress review due · 4 weeks since the plan started/);
  await page.evaluate(() => go('client-c1'));
  await page.waitForTimeout(300);
  await page.click('[data-act=planReviewed]');
  await page.waitForTimeout(300);
  p = await page.evaluate(() => getClient('c1').plan);
  assert.equal(p.reviewedAt, await page.evaluate(() => today()));
  assert.equal(await page.evaluate(() => reviewDue(getClient('c1'))), false);
  await page.evaluate(() => { const p = getClient('c1').plan; p.start = addDays(today(), -60); p.reviewedAt = addDays(today(), -30); });
  assert.equal(await page.evaluate(() => reviewWhy(getClient('c1'))), '4 weeks since the last review');
  // by sessions still works as before, and a plan without any session is never "due"
  await page.evaluate(() => { const p = getClient('c1').plan; delete p.reviewWeeks; p.every = 2; p.reviewed = 0; });
  assert.equal(await page.evaluate(() => reviewWhy(getClient('c1'))), '3 sessions done');
  await page.evaluate(() => { const p = getClient('c1').plan; p.reviewWeeks = 1; p.every = 0; p.start = addDays(today(), -40); S.appts = []; });
  assert.equal(await page.evaluate(() => reviewDue(getClient('c1'))), false);
  // fields of the wrong type from a file or the cloud
  assert.deepEqual(await page.evaluate(() => { const c = tidy('clients', { id: 'x', name: 'A', plan: { diag: 'd', icd: 7, side: {}, onset: 'soon', surgeryAt: 5, reviewWeeks: 'x', refName: ['a'] } }); return [c.plan.icd, c.plan.side, c.plan.onset, c.plan.surgeryAt, c.plan.reviewWeeks, c.plan.refName]; }), ['7', '', '', '', 0, '']);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('progress letter carries the new fields when they are filled, and nothing new when they are not', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  // what goes on the page is collected from renderDoc
  await page.evaluate(() => { const real = renderDoc; window.__docs = []; renderDoc = async d => { window.__docs.push(JSON.parse(JSON.stringify(d, (k, v) => k === 'im' ? undefined : v))); return real(d); }; });
  const letter = async () => {
    await page.evaluate(() => letterModal(getClient('c1'), 'progress'));
    await page.waitForTimeout(400);
    const body = await page.inputValue('#lt-body'), to = await page.inputValue('#lt-to'), tick = await page.$('#lt-alerts');
    await page.click('form[data-form=letter] button[type=submit]');
    await page.waitForTimeout(1200);
    await page.evaluate(() => { while (stack.length) finalize(); });
    const d = await page.evaluate(() => window.__docs.pop());
    return { body, to, tick: !!tick, text: JSON.stringify(d.blocks), d };
  };
  let r = await letter();
  assert.deepEqual(r.d.blocks.filter(b => b.h).map(b => b.h), ['Patient'], 'an empty file gives the letter it always gave');
  assert.equal(r.body, '');
  assert.equal(r.tick, false);
  assert.deepEqual(r.d.blocks[1].kv.map(x => x[0]), ['Name', 'Date of birth', 'Diagnosis', 'Treatment since', 'Sessions attended']);

  await page.evaluate(() => {
    const c = getClient('c1');
    Object.assign(c.plan, { icd: 'M22.2', side: 'R', onset: addDays(today(), -90), surgeryAt: addDays(today(), -44), refName: 'Dr. Elena Rossi', refContact: '01 234 567', flags: [], flagsNone: true, flagsAt: addDays(today(), -20) });
    c.alerts = { prec: 'Anticoagulants', allergy: 'Latex' };
    const n = { id: 'n1', at: new Date().toISOString(), clientId: 'c1', apptId: 'a3', date: today(), pain: 3, s: 'Better.', o: 'Flexion 120°.', a: 'Improving steadily.', p: 'Progress loading; review in 2 weeks.', by: 'Karim Haddad' };
    n.text = soapText(n); S.notes.push(n);
    S.notes.push({ id: 'n2', at: new Date().toISOString(), clientId: 'c1', apptId: '', date: today(), pain: 9, text: 'Wrong file', signedAt: new Date().toISOString(), void: { at: new Date().toISOString(), by: 'K', reason: 'wrong client' } });
    save();
  });
  r = await letter();
  assert.equal(r.to, 'Dr. Elena Rossi', 'addressed to the referrer of the plan');
  assert.equal(r.body, 'Improving steadily.\nProgress loading; review in 2 weeks.', 'assessment and plan come from the latest note');
  assert.equal(r.tick, true);
  const kv = Object.fromEntries(r.d.blocks[1].kv);
  assert.equal(kv['Diagnosis code'], 'M22.2');
  assert.equal(kv['Affected side'], 'Right side');
  assert.ok(kv.Onset && kv.Surgery);
  assert.equal(kv['Referred by'], 'Dr. Elena Rossi, 01 234 567');
  assert.deepEqual(r.d.blocks.filter(b => b.h).map(b => b.h), ['Patient', 'Red-flag screening', 'Clinical alerts', 'Outcome measures', 'Assessment and plan']);
  assert.match(r.text, /Screened: none found\. Recorded on /);
  assert.match(r.text, /\["Precautions","Anticoagulants"\],\["Allergies","Latex"\]/);
  assert.match(r.text, /"3\/10 \(/, 'the pain score of the note that stands');
  assert.doesNotMatch(r.text, /9\/10|Wrong file/, 'nothing of the note entered in error');
  // the alerts are left out when the box is unticked
  await page.evaluate(() => letterModal(getClient('c1'), 'progress'));
  await page.waitForTimeout(400);
  await page.uncheck('#lt-alerts');
  await page.click('form[data-form=letter] button[type=submit]');
  await page.waitForTimeout(1200);
  assert.doesNotMatch(await page.evaluate(() => JSON.stringify(window.__docs.pop().blocks)), /Anticoagulants|Clinical alerts/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('body chart: the chart of an earlier day is kept when it is changed, can be looked at again, and goes into the letter', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  await page.evaluate(() => { const c = getClient('c1'); c.map = { 'b-abdomen': 3, 'b-hip-R': 2 }; c.mapAt = addDays(today(), -12); save(); render(); });
  const day1 = await page.evaluate(() => addDays(today(), -12));
  assert.equal(await page.$('.map-hist'), null, 'nothing extra while there is one chart');
  // first change today: the chart of day 1 is filed as it was
  await page.click('#bodymap [data-act=mapView][data-v=b]');
  await page.click('#bodymap [data-r="b-abdomen"]');           // 3 -> cleared
  await page.click('#bodymap [data-r="b-hip-R"]');             // 2 -> 3
  let c = await page.evaluate(() => getClient('c1'));
  assert.deepEqual(c.mapLog, [{ at: day1, map: { 'b-abdomen': 3, 'b-hip-R': 2 } }], 'filed once, however many taps follow');
  assert.deepEqual(c.map, { 'b-hip-R': 3 });
  assert.equal(c.mapAt, await page.evaluate(() => today()));
  // look at the earlier chart: it is shown, and tapping it changes nothing
  assert.deepEqual(await page.$$eval('.map-hist button', b => b.map(x => x.className)), ['', 'on']);
  await page.click('.map-hist button >> nth=0');
  assert.match(await page.textContent('#map-sub'), /As it was on .*Kept, not changed\./);
  assert.match(await page.textContent('#bodymap .map-list'), /Lower back · Severe[\s\S]*Right buttock · Moderate/);
  assert.equal(await page.$('#bodymap [data-act=mapClear]'), null);
  await page.click('#bodymap [data-r="b-abdomen"]');
  c = await page.evaluate(() => getClient('c1'));
  assert.deepEqual([c.mapLog[0].map, c.map], [{ 'b-abdomen': 3, 'b-hip-R': 2 }, { 'b-hip-R': 3 }]);
  await page.click('.map-hist button:has-text("Now")');
  assert.match(await page.textContent('#bodymap .map-list'), /Right buttock · Severe/);
  // clearing a chart made on an earlier day keeps it too
  await page.evaluate(() => { const c = getClient('c1'); c.mapAt = addDays(today(), -1); save(); render(); });
  await page.click('#bodymap [data-act=mapClear]');
  c = await page.evaluate(() => getClient('c1'));
  assert.deepEqual(c.mapLog.map(x => x.map), [{ 'b-abdomen': 3, 'b-hip-R': 2 }, { 'b-hip-R': 3 }]);
  assert.deepEqual(c.map, {});
  // never more than 24 kept, and the first one always stays
  assert.deepEqual(await page.evaluate(() => { const c = { id: 'z', map: { 'f-head': 1 }, mapLog: [] }; for (let i = 60; i > 0; i--) { c.mapAt = addDays(today(), -i); keepMap(c); } return [c.mapLog.length, c.mapLog[0].at === addDays(today(), -60), c.mapLog[23].at === addDays(today(), -1)]; }), [24, true, true]);

  // the letter draws the first chart of this plan beside the one of today
  await page.evaluate(() => { const c = getClient('c1'); c.map = { 'b-hip-R': 1 }; c.mapAt = today(); save();
    const real = renderDoc; window.__docs = []; renderDoc = async d => { window.__docs.push(JSON.parse(JSON.stringify(d))); return (window.__cv = await real(d)); };
    letterModal(c, 'progress'); });
  await page.waitForTimeout(400);
  await page.click('form[data-form=letter] button[type=submit]');
  await page.waitForTimeout(1200);
  const d = await page.evaluate(() => window.__docs.pop());
  const i = d.blocks.findIndex(b => b.h === 'Body chart');
  assert.ok(i > 0);
  assert.deepEqual(d.blocks[i + 1].chart.map(e => [e.t.split(':')[0], e.map]), [['First', { 'b-abdomen': 3, 'b-hip-R': 2 }], ['Latest', { 'b-hip-R': 1 }]]);
  assert.equal(d.blocks[i + 2].p, 'Mild: Right buttock.');
  // the figures are really on the page: the severe red of the first chart and the mild yellow of the latest
  const seen = await page.evaluate(() => { const doc = window.__cv; let red = 0, yellow = 0;   // a document is now a set of pages: look on each
    for (let n = 0; n < doc.count; n++) { const cv = doc.page(n), px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; for (let i = 0; i < px.length; i += 4) { if (px[i] === 224 && px[i + 1] === 56 && px[i + 2] === 62) red++; if (px[i] === 255 && px[i + 1] === 201 && px[i + 2] === 77) yellow++; } }
    return [red > 500, yellow > 300]; });
  assert.deepEqual(seen, [true, true]);
  // a chart log of the wrong shape from a file or the cloud
  assert.deepEqual(await page.evaluate(() => tidy('clients', { id: 'x', name: 'A', mapLog: [{ at: 'x', map: { 'f-head': 9, '<b>': 1, 'f-neck': 2 } }, { at: '2026-01-01' }, 'junk'] }).mapLog), [{ at: '', map: { 'f-neck': 2 } }]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a discharged plan of care is closed: its goals are shown, not ticked or unticked', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  await page.evaluate(() => { getClient('c1').plan.goals = [{ id: 'g1', t: 'Walk 5 km', done: false, doneAt: '' }, { id: 'g2', t: 'Stairs without pain', done: true, doneAt: addDays(today(), -9) }]; save(); render(); });
  // while the plan runs, a goal is one tap
  assert.equal(await page.locator('button.goal-row[data-act=toggleGoal]').count(), 2);
  await page.click('.goal-row >> nth=0');
  assert.deepEqual(await page.evaluate(() => { const g = getClient('c1').plan.goals[0]; return [g.done, g.doneAt === today()]; }), [true, true]);
  await page.click('.goal-row >> nth=0');
  // discharged two days ago
  const before = await page.evaluate(() => { const p = getClient('c1').plan; p.status = 'discharged'; p.dischargedAt = addDays(today(), -2); save(); render(); return JSON.stringify(p.goals); });
  assert.equal(await page.locator('.goal-row').count(), 2, 'the goals are still shown');
  assert.equal(await page.locator('button.goal-row, .goal-row[data-act]').count(), 0, 'as plain rows');
  assert.equal(await page.locator('.goal-row.on').count(), 1, 'the met one still reads as met');
  await page.click('.goal-row >> nth=0');
  await page.click('.goal-row >> nth=1');
  // nor by a tap that was already on its way when the plan was closed (a button drawn before the discharge)
  await page.evaluate(() => { ACT.toggleGoal({ dataset: { id: 'c1', g: 'g1' } }); ACT.toggleGoal({ dataset: { id: 'c1', g: 'g2' } }); ACT.toggleGoal({ dataset: { id: 'c1', g: 'gone' } }); ACT.toggleGoal({ dataset: { id: 'nobody', g: 'g1' } }); });
  assert.equal(await page.evaluate(() => JSON.stringify(getClient('c1').plan.goals)), before);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a note that was started is not thrown away by Back, Esc or a tap outside: the app asks first', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  const sheets = () => page.evaluate(() => stack.length);
  const settle = () => page.waitForTimeout(650);
  // nothing written: Back closes at once, as before
  await page.click('[data-act=newNote]'); await settle();
  await page.goBack(); await settle();
  assert.equal(await sheets(), 0);
  // text typed, then the phone's Back: the sheet stays, with a question on top, and the text is still there
  await page.click('[data-act=newNote]'); await settle();
  await page.fill('#n-s', 'Knee better on stairs.');
  await page.fill('#n-o', 'Flexion 120°.');
  await page.goBack(); await settle();
  assert.equal(await sheets(), 2);
  assert.match(await page.textContent('#leave-ask'), /Leave without saving\?[\s\S]*Discard[\s\S]*Keep writing/);
  assert.equal(await page.inputValue('#n-s'), 'Knee better on stairs.');
  // Back once more is "keep writing": never a way to lose the text
  await page.goBack(); await settle();
  assert.equal(await sheets(), 1);
  assert.equal(await page.inputValue('#n-o'), 'Flexion 120°.');
  // Esc asks too; Keep writing returns to the text
  await page.keyboard.press('Escape'); await settle();
  assert.equal(await sheets(), 2);
  await page.click('#leave-ask [data-act=close]'); await settle();
  assert.equal(await sheets(), 1);
  assert.equal(await page.inputValue('#n-s'), 'Knee better on stairs.');
  // a tap on the dimmed strip above the sheet asks; Discard closes both and saves nothing
  await page.mouse.click(195, 8); await settle();
  assert.equal(await sheets(), 2);
  await page.click('[data-act=dropSheet]'); await settle(); await settle();
  assert.equal(await sheets(), 0);
  assert.equal(await page.evaluate(() => S.notes.length), 0);
  assert.equal(await page.evaluate(() => document.querySelector('#app').inert || document.body.classList.contains('noscroll')), false, 'the page is usable again');
  // a quick phrase counts as writing, although no key was pressed
  await page.click('[data-act=newNote]'); await settle();
  await page.click('#n-phr button >> nth=0');
  await page.goBack(); await settle();
  assert.equal(await sheets(), 2);
  await page.click('#leave-ask [data-act=close]'); await settle();
  // Cancel and the × stay immediate, and Save saves without a question
  await page.click('form[data-form=note] .sheet-actions [data-act=close]'); await settle();
  assert.equal(await sheets(), 0);
  await page.click('[data-act=newNote]'); await settle();
  await page.fill('#n-s', 'Fine.');
  await page.click('form[data-form=note] button[value=save]'); await settle();
  assert.equal(await sheets(), 0);
  assert.equal(await page.evaluate(() => S.notes.length), 1);
  // an existing note: opened and left untouched, Back closes; changed, it asks; the Android app's Back button does the same
  await page.click('[data-act=editNote]'); await settle();
  await page.goBack(); await settle();
  assert.equal(await sheets(), 0);
  await page.click('[data-act=editNote]'); await settle();
  await page.fill('#n-s', 'Fine. Slept well.');
  await page.goBack(); await settle();
  assert.equal(await sheets(), 2);
  await page.click('[data-act=dropSheet]'); await settle(); await settle();
  assert.equal(await page.evaluate(() => S.notes[0].text), 'S: Fine.');
  // the addendum of a signed note
  await page.evaluate(() => { signNote(S.notes[0]); save(); render(); });
  await page.click('[data-act=editNote]'); await settle();
  await page.fill('#ad-text', 'Also taped the knee.');
  await page.keyboard.press('Escape'); await settle();
  assert.equal(await sheets(), 2);
  await page.click('#leave-ask [data-act=close]'); await settle();
  assert.equal(await page.inputValue('#ad-text'), 'Also taped the knee.');
  // "Entered in error" replaces the sheet with its own question: that one closes without asking
  await page.click('[data-act=voidNote]'); await settle();
  await page.goBack(); await settle();
  assert.equal(await sheets(), 0);
  // other sheets never ask
  await page.evaluate(() => ACT.openAppt({ dataset: { id: 'a3' } })); await settle();
  await page.keyboard.press('Escape'); await settle();
  assert.equal(await sheets(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});
