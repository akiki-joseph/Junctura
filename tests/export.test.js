// A client's whole record for an access request or a handover (CLIN-10): as a PDF and as a data file that holds this
// client and nobody else; and the spreadsheet with its clinical columns kept apart from the one for the accountant.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { openApp, closeBrowser } = require('./helpers');

after(closeBrowser);

const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const begin = async page => {
  await page.fill('#o-name', 'Karim Haddad');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(300);
  await page.evaluate(SIG => {
    const d = n => addDays(today(), n), iso = n => new Date(Date.now() + n * 864e5).toISOString();
    S.places.push({ id: 'p1', name: 'Hamra Clinic', cut: 30, fee: 15 });
    S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914', email: 'maya@example.com', dob: '1990-05-01', condition: 'Knee pain', notes: 'Asthma', alerts: { allergy: 'Latex' },
      plan: { diag: 'Right patellofemoral pain', icd: 'M22.2', side: 'R', start: d(-30), total: 10, goals: [{ id: 'g1', t: 'Climb stairs without pain', done: true, doneAt: d(-5) }, { id: 'g2', t: 'Run 5 km', done: false }], flags: [], flagsNone: true, flagsAt: d(-30), status: 'active' },
      planHistory: [{ diag: 'Ankle sprain', start: '2025-01-10', status: 'discharged', dischargedAt: '2025-03-01', summary: 'Full recovery.', goals: [], flags: [] }],
      consent: { at: d(-30), ts: iso(-30), text: 'I agree to assessment and treatment.', sig: SIG, ver: 1 },
      program: { items: [{ name: 'Wall sit', dose: '3 × 20 s' }], freq: 'Every day', at: d(-10), note: 'Stop if it hurts.' }, map: { knee_r_f: 2 }, mapAt: d(-30) },
      { id: 'c2', name: 'Omar Saad', phone: '70 111 222', condition: 'Shoulder' });
    const appt = (id, cid, n, o = {}) => S.appts.push({ id, clientId: cid, serviceId: 's1', placeId: 'p1', kind: 'private', date: d(n), time: '10:00', duration: 45, price: 40, cut: 12, cutPct: 30, cost: 5, status: 'done', paid: true, method: 'Card', notes: '', calEventId: 'ev1', ...o });
    appt('a1', 'c1', -20); appt('a2', 'c1', -10); appt('a3', 'c1', 3, { status: 'scheduled', paid: false }); appt('b1', 'c2', -10);
    S.notes.push({ id: 'n1', clientId: 'c1', apptId: 'a1', date: d(-20), text: 'First visit: swelling, flexion 110.', pain: 7, at: iso(-20), by: 'Karim Haddad', sn: 1, signedAt: iso(-20), signedBy: 'Karim Haddad', add: [{ text: 'X-ray was clear.', at: iso(-19), by: 'Karim Haddad' }], tx: ['Manual therapy'] },
      { id: 'n2', clientId: 'c1', apptId: 'a2', date: d(-10), text: 'Second visit: better.', pain: 4, at: iso(-10), by: 'Karim Haddad', updatedAt: iso(-9), rev: [{ text: 'Second visit: beter.', at: iso(-10), by: 'Karim Haddad', pain: 4 }] },
      { id: 'n3', clientId: 'c1', date: d(-8), text: 'Phone call about the brace.', pain: '', at: iso(-8), by: 'Karim Haddad' },
      { id: 'n4', clientId: 'c1', date: d(-7), text: 'Wrong client.', pain: 9, at: iso(-7), by: 'Karim Haddad', signedAt: iso(-7), signedBy: 'Karim Haddad', void: { at: iso(-6), by: 'Karim Haddad', reason: 'written in the wrong file' } },
      { id: 'm1', clientId: 'c2', apptId: 'b1', date: d(-10), text: 'OMAR-ONLY shoulder note.', pain: 5, at: iso(-10), by: 'Karim Haddad' });
    S.measures.push({ id: 'ms1', clientId: 'c1', kind: 'rom', name: 'Right knee flexion', value: 110, date: d(-20) }, { id: 'ms2', clientId: 'c1', kind: 'rom', name: 'Right knee flexion', value: 130, date: d(-10) }, { id: 'ms3', clientId: 'c2', kind: 'rom', name: 'OMAR-ONLY abduction', value: 90, date: d(-10) });
    S.waitlist.push({ id: 'w1', clientId: 'c1', name: 'Maya Khoury', phone: '71 230 914', pref: 'mornings', added: d(-1) }, { id: 'w2', clientId: 'c2', name: 'Omar Saad', phone: '', pref: '', added: d(-1) });
    const v = invDraft(getClient('c1'), S.appts.filter(a => a.id === 'a1')); v.at = iso(-20); S.invoices.push(v);
    const w = invDraft(getClient('c2'), S.appts.filter(a => a.id === 'b1')); w.at = iso(-10); S.invoices.push(w);
    S.expenses.push({ id: 'e1', date: d(-3), amount: 12.5, category: 'Supplies', note: 'tape' });
    save(); go('client-c1');
  }, SIG);
  await page.waitForTimeout(400);
};

test('export a client’s record: a PDF with the whole file and its trail, and a data file with this client only', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  // what the PDF says
  const text = await page.evaluate(async () => {
    const seen = [], real = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t) { seen.push(String(t)); return real.apply(this, arguments); };
    const doc = await renderDoc(recordDoc(getClient('c1'))); for (let i = 1; i < doc.count; i++) doc.page(i);
    CanvasRenderingContext2D.prototype.fillText = real; return seen.join('\n');
  });
  const flat = text.replace(/\n/g, ' ');
  for (const re of [/RECORD/, /Maya Khoury/, /1 May 1990/, /maya@example\.com/, /Asthma/, /CLINICAL ALERTS\nAllergies\nLatex/, /PLAN OF CARE 1 OF 2\nDiagnosis\nAnkle sprain/, /Discharge summary\nFull recovery\./, /PLAN OF CARE 2 OF 2\nDiagnosis\nRight patellofemoral pain\nDiagnosis code\nM22\.2\nAffected side\nRight side/,
    /Red-flag screening\nScreened: none found\./, /Goals\n•\nMet on .*: Climb stairs without pain\n•\nIn progress: Run 5 km/, /TREATMENT NOTES \(4\)/, /· Session 1 · Pain 7\/10\nTreatment: Manual therapy\nFirst visit: swelling, flexion 110\.\nAddendum \(Karim Haddad, .*\):\nX-ray was clear\.\nWritten: Karim Haddad, .*\. Signed: Karim Haddad, /,
    /Second visit: better\.\nWritten: Karim Haddad, .*\. Not signed\. Changed 1 time, last on .*\. Earlier wording:\nKarim Haddad, .* · pain 4\/10: Second visit: beter\./, /Phone call about the brace\./, /· Pain 9\/10 · ENTERED IN ERROR\nWrong client\.\n.*Entered in error: Karim Haddad, .*\. Reason: written in the wrong file\./,
    /OUTCOME MEASURES\nDATE\nMEASURE\nVALUE\n.*\nRight knee flexion\n110°\n.*\nRight knee flexion\n130°/, /BODY CHART/, /HOME EXERCISE PROGRAM\nGiven on .* · Every day\n•\nWall sit \(3 × 20 s\)\nStop if it hurts\./, /CONSENT\nI agree to assessment and treatment\.\nSigned by Maya Khoury on .*Wording version 1\./,
    /SESSIONS \(3\)/, /· Treatment session · Hamra Clinic\nDone/, /\nBooked/, /INVOICES\nDATE\nINVOICE\nAMOUNT\n.*\nINV-0001 · 1 session · paid\n\$40/, /Copy of the record kept by Karim Haddad, exported on /, /Page 1 of \d/, /Karim Haddad · Record of Maya Khoury/])
    assert.match(flat, new RegExp(re.source.replace(/\\n/g, ' ')));   // a long line may wrap anywhere: compare without the line breaks
  assert.doesNotMatch(flat, /OMAR-ONLY|Omar Saad|INV-0002|Thank you|Clinic keeps|\$12\b/, 'nothing about another client, and not what the practice earns');
  // through the screen: Details > Export record > PDF opens the preview
  await page.click('[data-act=exportClient]');
  await page.waitForTimeout(350);
  assert.match(await page.textContent('.modal'), /For a client who asks for a copy of their record, or for the clinician who takes over/);
  await page.click('[data-act=exportClientPdf]');
  await page.waitForSelector('.modal #doc-sheet img', { timeout: 8000 });
  assert.match(await page.textContent('#doc-sheet h2'), /^Record Maya Khoury \d{4}-\d\d-\d\d\.pdf$/);
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=docSend]')]);
  assert.match(pdf.suggestedFilename(), /^Record Maya Khoury .*\.pdf$/);
  assert.equal(fs.readFileSync(await pdf.path()).subarray(0, 8).toString('latin1'), '%PDF-1.4');
  await page.evaluate(() => closeModal());
  await page.waitForTimeout(450);
  // the data file
  await page.click('[data-act=exportClient]');
  await page.waitForTimeout(350);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=exportClientJson]')]);
  assert.match(dl.suggestedFilename(), /^Record Maya Khoury \d{4}-\d\d-\d\d\.json$/);
  const raw = fs.readFileSync(await dl.path(), 'utf8'), j = JSON.parse(raw);
  assert.deepEqual([j.app, j.kind, j.by, j.client.id, j.client.name, j.client.plan.icd, j.client.consent.sig.length > 50], ['Junctura', 'client-record', 'Karim Haddad', 'c1', 'Maya Khoury', 'M22.2', true]);
  assert.deepEqual([j.appts.map(a => a.id), j.notes.map(n => n.id), j.measures.map(m => m.id), j.invoices.map(v => v.no), j.waitlist.map(w => w.id)], [['a1', 'a2', 'a3'], ['n1', 'n2', 'n3', 'n4'], ['ms1', 'ms2'], ['INV-0001'], ['w1']]);
  assert.deepEqual(j.notes[0].add.map(a => a.text).concat(j.notes[1].rev.map(r => r.text), j.notes[3].void.reason), ['X-ray was clear.', 'Second visit: beter.', 'written in the wrong file'], 'the trail of each note comes along');
  assert.deepEqual(Object.keys(j.appts[0]).filter(k => ['cut', 'cutPct', 'cost', 'calEventId', 'sms'].includes(k)), [], 'the clinic’s share, costs and phone-only fields are left out');
  assert.deepEqual([j.appts[0].price, j.appts[0].service, j.appts[0].place, j.appts[0].status], [40, 'Treatment session', 'Hamra Clinic', 'done']);
  assert.doesNotMatch(raw, /OMAR-ONLY|Omar Saad|c2|pinHash/);
  assert.equal(await page.evaluate(() => S.appts[0].cut), 12, 'the stored session is untouched');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the day a note was signed, or an invoice cancelled, is the day on the practice’s own clock', async () => {
  // 8:30 in the evening of 10 March in Los Angeles is already 11 March in London, where saved moments are counted
  const { page, errors, ctx } = await openApp({ tz: 'America/Los_Angeles', locale: 'en-US' });
  await page.fill('#o-name', 'Karim Haddad');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    S.clients.push({ id: 'c1', name: 'Maya Khoury' });
    S.appts.push({ id: 'a1', clientId: 'c1', serviceId: S.services[0].id, placeId: 'own', kind: 'private', date: '2026-03-10', time: '18:00', duration: 45, price: 40, cut: 0, cost: 0, status: 'done', paid: true, method: 'Card' });
    S.notes.push({ id: 'n1', clientId: 'c1', apptId: 'a1', date: '2026-03-10', text: 'Seen.', at: '2026-03-11T03:30:00.000Z', by: 'Karim Haddad', signedAt: '2026-03-11T03:30:00.000Z', signedBy: 'Karim Haddad' });
    save();
  });
  assert.match(await page.evaluate(() => csvText(false, true)), /,Seen\.,2026-03-10,/);
  assert.deepEqual(await page.evaluate(() => [isoDay('2026-03-11T03:30:00.000Z'), isoDay('2026-03-10'), isoDay(''), isoDay('nonsense')]), ['2026-03-10', '2026-03-10', '', 'nonsense']);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the record export is not a Pro feature, and the spreadsheet keeps money and clinical columns apart', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  assert.doesNotMatch(await page.evaluate(() => String(ACT.exportClient) + ACT.exportClientPdf + ACT.exportClientJson), /needPro/);
  const rows = (await page.evaluate(() => csvText(false, false))).split('\r\n').map(l => l.split(','));
  // money only: the 18 columns it always had, plus the invoice a session is on; no clinical text anywhere
  assert.deepEqual(rows[0], ['Type', 'Date', 'Time', 'Client', 'Phone', 'Service / category', 'Place', 'Client of', 'Status', 'Minutes', 'Price', 'Clinic share', 'Your income', 'Session cost', 'Profit', 'Paid', 'Payment method', 'Notes', 'Invoice']);
  assert.ok(rows.every(r => r.length === 19));
  assert.deepEqual(rows.filter(r => r[0] === 'Session').map(r => [r[3], r[8], r[10], r[11], r[15], r[18]]), [['Maya Khoury', 'Done', '40', '12', 'Yes', 'INV-0001'], ['Maya Khoury', 'Done', '40', '12', 'Yes', ''], ['Omar Saad', 'Done', '40', '12', 'Yes', 'INV-0002'], ['Maya Khoury', 'Booked', '40', '12', '', '']]);
  assert.deepEqual(rows.map(r => r[0]), ['Type', 'Session', 'Session', 'Session', 'Session', 'Expense']);
  assert.doesNotMatch(rows.join('\n'), /swelling|patellofemoral|Knee pain|flexion/);
  // with clinical columns
  const full = await page.evaluate(() => { const comma = false, lines = []; let cur = [], cell = '', q = false; const t = csvText(comma, true);
    for (let i = 0; i < t.length; i++) { const ch = t[i]; if (q) { if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; } else if (ch === '"') q = true; else if (ch === ',') { cur.push(cell); cell = ''; } else if (ch === '\r') { cur.push(cell); lines.push(cur); cur = []; cell = ''; i++; } else cell += ch; }
    cur.push(cell); lines.push(cur); return lines; });
  assert.deepEqual(full[0].slice(19), ['Diagnosis', 'Session no.', 'Pain (0-10)', 'Treatment note', 'Note signed', 'Measure', 'Value', 'Consent signed']);
  assert.ok(full.every(r => r.length === 27));
  const day = n => page.evaluate(n => addDays(today(), n), n);
  assert.deepEqual(full[1].slice(18), ['INV-0001', 'Right patellofemoral pain', '1', '7', 'First visit: swelling, flexion 110.\nAddendum: X-ray was clear.', await day(-20), '', '', await day(-30)]);
  assert.deepEqual(full[2].slice(18), ['', 'Right patellofemoral pain', '', '4', 'Second visit: better.', 'No', '', '', await day(-30)]);
  assert.deepEqual(full[3].slice(19, 23), ['Shoulder', '', '5', 'OMAR-ONLY shoulder note.']);
  assert.deepEqual(full[4].slice(19, 24), ['Right patellofemoral pain', '', '', '', ''], 'a booked session has no note');
  assert.deepEqual(full.map(r => r[0]), ['Type', 'Session', 'Session', 'Session', 'Session', 'Expense', 'Note', 'Measure', 'Measure', 'Measure']);
  assert.deepEqual([full[6][1], full[6][3], full[6][22]], [await day(-8), 'Maya Khoury', 'Phone call about the brace.']);
  assert.deepEqual(full.filter(r => r[0] === 'Measure').map(r => [r[3], r[24], r[25]]), [['Maya Khoury', 'Right knee flexion (°)', '110'], ['Maya Khoury', 'Right knee flexion (°)', '130'], ['Omar Saad', 'OMAR-ONLY abduction (°)', '90']]);
  assert.doesNotMatch(full.map(r => r.join('|')).join('\n'), /Wrong client/, 'a note entered in error is not exported as a note');
  // the button asks which one, and names the files differently
  await page.evaluate(() => go('money'));
  await page.waitForTimeout(300);
  await page.click('[data-act=exportCsv]');
  await page.waitForTimeout(300);
  assert.match(await page.textContent('.modal'), /Money only lists the sessions, payments, expenses and invoice numbers[\s\S]*holds health information: keep it to yourself/);
  const [a] = await Promise.all([page.waitForEvent('download'), page.click('.modal [data-act=askBtn]:has-text("Money only")')]);
  assert.match(a.suggestedFilename(), /^Junctura-\d{4}-\d\d-\d\d\.csv$/);
  assert.doesNotMatch(fs.readFileSync(await a.path(), 'utf8'), /swelling/);
  await page.waitForTimeout(500);
  await page.click('[data-act=exportCsv]');
  await page.waitForTimeout(300);
  const [b] = await Promise.all([page.waitForEvent('download'), page.click('.modal [data-act=askBtn]:has-text("With clinical columns")')]);
  assert.match(b.suggestedFilename(), /^Junctura-records-\d{4}-\d\d-\d\d\.csv$/);
  assert.match(fs.readFileSync(await b.path(), 'utf8'), /^﻿Type,[\s\S]*swelling/);
  assert.deepEqual(errors, []);
  await ctx.close();
});
