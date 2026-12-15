// Outcome measures: the right signal for every kind (CLIN-08), standard tests and score-only questionnaires
// with change since baseline against a threshold (CLIN-09), and a sheet per series to correct or remove a reading (CLIN-05).
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openApp, signUp, fakeServer, closeBrowser } = require('./helpers');

after(closeBrowser);

const begin = async page => {
  await page.fill('#o-name', 'Karim Haddad');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(300);
  await page.evaluate(() => { S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' }); save(); go('client-c1'); });
  await page.waitForTimeout(400);
};
// adds one reading through the form, the way the therapist does
const add = async (page, kind, value, o = {}) => {
  await page.click('section.card [data-act=addMeasure]');
  await page.waitForTimeout(350);
  await page.selectOption('#ms-kind', kind);
  if (o.name != null) await page.fill('#ms-name', o.name);
  if (o.date) await page.fill('#ms-date', o.date);
  if (o.unit != null) await page.fill('#ms-unit-in', o.unit);
  if (o.mdc != null) await page.fill('#ms-mdc', String(o.mdc));
  if (o.lower != null) await page.setChecked('#ms-lower', o.lower);
  await page.fill('#ms-val', String(value));
  await page.click('.modal form[data-form=measure] button[type=submit]');
  await page.waitForTimeout(450);
};
const day = (page, n) => page.evaluate(n => addDays(today(), n), n);
// what the card says about a series
const row = (page, name) => page.evaluate(name => {
  const r = [...document.querySelectorAll('.mrow')].find(x => x.querySelector('b').textContent === name); if (!r) return null;
  const v = r.querySelector('.verd'), ch = r.querySelector('.end .small'), line = r.querySelector('polyline');
  const ys = line ? line.getAttribute('points').split(' ').map(p => +p.split(',')[1]) : [];
  return { verdict: v ? v.textContent : '', colour: v ? v.style.color : '', value: r.querySelector('.amt').textContent, change: ch ? ch.textContent : '', changeColour: ch ? ch.style.color : '', ys, stroke: line ? line.getAttribute('stroke') : '', sub: r.querySelector('.info span').textContent };
}, name);

test('a measure the therapist describes herself: lower can be better, it has its own unit, and a value above 100 still draws a line', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  const d1 = await day(page, -14);
  await add(page, 'custom', 42, { name: 'Knee girth', unit: 'cm', lower: true, date: d1 });
  await add(page, 'custom', 39, { name: 'knee  girth' });   // same series, typed differently; direction and unit come back by themselves
  assert.equal(await page.evaluate(() => measureSeries('c1').length), 1, 'one series whatever the capitals and spaces');
  let r = await row(page, 'Knee girth');
  assert.equal(r.value, '39 cm');
  assert.equal(r.change, '-3 cm');
  assert.equal(r.verdict, 'Improved');
  assert.equal(r.colour, 'var(--ok)', 'a falling girth is progress, not red');
  assert.equal(r.stroke, 'var(--ok)');
  assert.deepEqual(await page.evaluate(() => S.measures.map(m => [m.name, m.lower, m.unit])), [['Knee girth', true, 'cm'], ['Knee girth', true, 'cm']]);

  // the same change counted the usual way round is a worsening
  await add(page, 'custom', 350, { name: 'Steps to the gate', date: d1 });
  await add(page, 'custom', 420, { name: 'Steps to the gate' });
  r = await row(page, 'Steps to the gate');
  assert.equal(r.verdict, 'Improved');
  assert.ok(r.ys[0] - r.ys[1] > 15, `values above 100 are not a flat line at the top (${r.ys})`);

  // a threshold of her own: below it the change is not coloured
  await add(page, 'custom', 20, { name: 'Sit and reach', unit: 'cm', mdc: 4, date: d1 });
  await add(page, 'custom', 22, { name: 'Sit and reach' });
  r = await row(page, 'Sit and reach');
  assert.equal(r.verdict, 'Smaller than a meaningful change');
  assert.equal(r.colour, '');
  assert.equal(r.stroke, 'var(--muted)');
  await add(page, 'custom', 25, { name: 'Sit and reach' });
  r = await row(page, 'Sit and reach');
  assert.equal(r.verdict, 'Meaningful improvement');
  assert.equal(r.colour, 'var(--ok)');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('pain and range of motion: a change inside measurement error is not coloured, a minus value is accepted, and a deficit can be lower-is-better', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  const d1 = await day(page, -21), d2 = await day(page, -7);
  await add(page, 'pain', 6, { date: d1 });
  await add(page, 'pain', 5, { date: d2 });
  let r = await row(page, 'Pain');
  assert.equal(r.verdict, 'Smaller than a meaningful change', 'one point of pain is inside the error of the scale');
  assert.equal(r.changeColour, 'var(--muted)');
  assert.equal(r.sub.startsWith('2 readings'), true, 'the type is not repeated when it is the name');
  await add(page, 'pain', 3);
  r = await row(page, 'Pain');
  assert.equal(r.verdict, 'Meaningful improvement');
  assert.equal(r.colour, 'var(--ok)');
  assert.equal(r.change, '-3');
  await add(page, 'pain', 9);
  assert.equal((await row(page, 'Pain')).verdict, 'Meaningful worsening');
  assert.equal((await row(page, 'Pain')).colour, 'var(--bad)');

  // +2 degrees is not progress yet
  await add(page, 'rom', 110, { name: 'Right knee flexion', date: d1 });
  await add(page, 'rom', 112, { name: 'Right knee flexion' });
  assert.equal((await row(page, 'Right knee flexion')).verdict, 'Smaller than a meaningful change');
  // an extension deficit: minus values, and less is better
  await add(page, 'rom', 15, { name: 'Right knee extension lag', lower: true, date: d1 });
  await add(page, 'rom', -3, { name: 'Right knee extension lag' });
  r = await row(page, 'Right knee extension lag');
  assert.equal(r.value, '-3°');
  assert.equal(r.verdict, 'Meaningful improvement');
  assert.ok(r.ys[1] > r.ys[0] && r.ys[1] <= 30, `the line goes down to the minus value and stays in the box (${r.ys})`);
  // out of range is refused with the real range
  await page.click('section.card [data-act=addMeasure]');
  await page.waitForTimeout(350);
  await page.fill('#ms-val', '11');
  await page.click('.modal form[data-form=measure] button[type=submit]');
  await page.waitForTimeout(300);
  assert.match(await page.textContent('#toast'), /Enter a value from 0 to 10/);
  assert.equal(await page.evaluate(() => S.measures.filter(m => m.kind === 'pain').length), 4);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('PSFS: each activity is a series and the average of the day is worked out, with its own threshold', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  const d1 = await day(page, -28);
  await add(page, 'psfs', 3, { name: 'Climbing stairs', date: d1 });
  await add(page, 'psfs', 4, { name: 'Running', date: d1 });
  await add(page, 'psfs', 2, { name: 'Lifting a child', date: d1 });
  await add(page, 'psfs', 5, { name: 'Climbing stairs' });
  await add(page, 'psfs', 6, { name: 'Running' });
  await add(page, 'psfs', 5, { name: 'Lifting a child' });
  const avg = await row(page, 'PSFS average');
  assert.equal(avg.value, '5.3/10');
  assert.equal(avg.change, '+2.3');
  assert.equal(avg.verdict, 'Meaningful improvement', '2 points on the average');
  assert.equal((await row(page, 'Climbing stairs')).verdict, 'Smaller than a meaningful change', '3 points for a single activity');
  assert.equal((await row(page, 'Lifting a child')).verdict, 'Meaningful improvement');
  assert.equal(await page.evaluate(() => S.measures.length), 6, 'the average is never stored');
  // the average's sheet explains itself and offers nothing to edit
  await page.locator('.mrow', { hasText: 'PSFS average' }).click();
  await page.waitForTimeout(400);
  const sheet = await page.innerText('.modal');
  assert.match(sheet, /3 → 5\.3|3\/10 → 5\.3\/10/);
  assert.match(sheet, /average of 3 activities/);
  assert.equal(await page.locator('.modal [data-act=editMeasure], .modal [data-act=delMeasure], .modal [data-act=addMeasure]').count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('standard tests: units, direction and the usual threshold; change since baseline says whether it passes', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  // every kind is complete enough to draw and to explain itself
  const defs = await page.evaluate(() => MEASURES.map(m => ({ k: m.k, ok: !!m.label && typeof m.max === 'number' && !!m.hint && (m.k === 'custom' || !!m.why) && typeof m.unit === 'string', lower: !!m.lower })));
  assert.deepEqual(defs.filter(d => !d.ok), []);
  for (const k of ['tug', 'cst30', 'sts5', '6mwt', '10mwt', 'sls', 'grip', 'rmdq', 'odi', 'ndi', 'qdash', 'koos', 'groc']) assert.ok(defs.some(d => d.k === k), k);
  assert.deepEqual(defs.filter(d => d.lower).map(d => d.k).sort(), ['ndi', 'odi', 'pain', 'qdash', 'rmdq', 'sts5', 'tug']);

  const d1 = await day(page, -30);
  await add(page, 'tug', 18, { date: d1 });
  await add(page, 'tug', 14.5);
  let r = await row(page, 'Timed Up and Go');
  assert.equal(r.value, '14.5 s');
  assert.equal(r.change, '-3.5 s');
  assert.equal(r.verdict, 'Meaningful improvement');
  assert.equal(r.colour, 'var(--ok)', 'a faster timed test is green');
  assert.ok(r.ys[1] > r.ys[0], 'the line shows the fall in seconds');

  await add(page, '10mwt', 0.8, { date: d1 });
  await add(page, '10mwt', 0.86);
  r = await row(page, '10-metre walk speed');
  assert.equal(r.value, '0.86 m/s', 'two decimals are kept for a speed');
  assert.equal(r.verdict, 'Smaller than a meaningful change');
  await add(page, '10mwt', 0.95);
  assert.equal((await row(page, '10-metre walk speed')).verdict, 'Meaningful improvement');

  await add(page, '6mwt', 350, { date: d1 });
  await add(page, '6mwt', 372);
  r = await row(page, '6-minute walk');
  assert.equal(r.change, '+22 m');
  assert.equal(r.verdict, 'Smaller than a meaningful change');

  await add(page, 'cst30', 9, { date: d1 });
  await add(page, 'cst30', 12);
  assert.equal((await row(page, '30-second chair stand')).verdict, 'Meaningful improvement');
  assert.equal((await row(page, '30-second chair stand')).value, '12 stands');

  // a test with no agreed threshold says "Improved", not "meaningful"
  await add(page, 'sls', 8, { date: d1 });
  await add(page, 'sls', 15);
  r = await row(page, 'Single-leg stance, right');
  assert.equal(r.verdict, 'Improved');
  await add(page, 'grip', 22, { name: 'Grip strength, left', date: d1 });
  await add(page, 'grip', 24, { name: 'Grip strength, left' });
  assert.equal((await row(page, 'Grip strength, left')).verdict, 'Smaller than a meaningful change');

  // the sheet of a series: baseline, change, threshold and where it comes from
  await page.locator('.mrow', { hasText: 'Timed Up and Go' }).click();
  await page.waitForTimeout(400);
  const sheet = await page.innerText('.modal');
  assert.match(sheet, /18 s → 14\.5 s/);
  assert.match(sheet, /-3\.5 s since the baseline of/);
  assert.match(sheet, /Meaningful improvement/);
  assert.match(sheet, /Meaningful change: 3 s or more/);
  assert.match(sheet, /stroke/i);
  assert.match(sheet, /Lower is better/);

  // the letter to the doctor carries the same verdict
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const rows = await page.evaluate(async () => {
    const real = renderDoc; let got; renderDoc = async d => { got = d; return real(d); }; shareImage = () => {};
    await FORMS.letter({ dataset: { id: 'c1', kind: 'progress', ep: '' } }, new FormData());
    renderDoc = real; return got.blocks.find(b => b.table).table.rows;
  });
  const tug = rows.find(x => x[0] === 'Timed Up and Go');
  assert.match(tug[1], /18 s \(.*\) → 14\.5 s \(.*\)\. Meaningful improvement\./);
  assert.equal(tug[2], '-3.5 s');
  assert.match(rows.find(x => x[0] === '6-minute walk')[1], /Smaller than a meaningful change\./);
  assert.doesNotMatch(rows.find(x => x[0] === 'Single-leg stance, right')[1], /meaningful/i);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('questionnaires are a total score only: name, range and threshold, never the questions', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  await page.click('section.card [data-act=addMeasure]');
  await page.waitForTimeout(350);
  const groups = await page.evaluate(() => [...document.querySelectorAll('#ms-kind optgroup')].map(g => [g.label, [...g.children].map(o => o.value).join()]));
  assert.deepEqual(groups.map(g => g[0]), ['Basics', 'Timed and performance tests', 'Questionnaire scores (total only)']);
  assert.equal(groups[2][1], 'rmdq,odi,ndi,qdash,koos,groc');
  for (const k of ['odi', 'ndi', 'qdash', 'koos']) {
    await page.selectOption('#ms-kind', k);
    assert.match(await page.textContent('#ms-hint'), /the form itself is licensed and is not in the app/, k);
    assert.equal(await page.locator('.modal form[data-form=measure] input:visible').count(), k === 'koos' ? 3 : 2, 'a date and one number' + (k === 'koos' ? ', and which part' : ''));
  }
  await page.selectOption('#ms-kind', 'rmdq');
  assert.match(await page.textContent('#ms-hint'), /number of statements ticked, 0 to 24/);
  assert.equal(await page.textContent('#ms-unit'), '(out of 24)');
  // no questionnaire wording is shipped anywhere in the app
  const html = await page.evaluate(() => document.documentElement.outerHTML);
  for (const item of [/I stay at home most of the time because of/i, /Pain intensity[\s\S]{0,80}I can tolerate the pain/i, /Open a tight or new jar/i, /How often do you experience knee pain/i]) assert.doesNotMatch(html, item);
  // out of range
  await page.fill('#ms-val', '30');
  await page.click('.modal form[data-form=measure] button[type=submit]');
  await page.waitForTimeout(300);
  assert.match(await page.textContent('#toast'), /Enter a value from 0 to 24/);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  const d1 = await day(page, -42);
  await add(page, 'rmdq', 14, { date: d1 });
  await add(page, 'rmdq', 11);
  let r = await row(page, 'Roland-Morris (back)');
  assert.equal(r.value, '11/24');
  assert.equal(r.verdict, 'Smaller than a meaningful change', '30% of 14 is 4.2 points');
  await add(page, 'rmdq', 9);
  assert.equal((await row(page, 'Roland-Morris (back)')).verdict, 'Meaningful improvement');
  await add(page, 'odi', 44, { date: d1 });
  await add(page, 'odi', 30);
  r = await row(page, 'Oswestry (back)');
  assert.equal(r.value, '30/100');
  assert.equal(r.verdict, 'Meaningful improvement');
  assert.equal(r.colour, 'var(--ok)', 'a falling disability score is green');
  await add(page, 'koos', 55, { name: 'KOOS Pain', date: d1 });
  await add(page, 'koos', 60, { name: 'KOOS Pain' });
  assert.equal((await row(page, 'KOOS Pain')).verdict, 'Smaller than a meaningful change');
  // global rating of change is itself a change: one reading is enough, and it may be negative
  await add(page, 'groc', 3);
  r = await row(page, 'Global rating of change');
  assert.equal(r.value, '+3');
  assert.equal(r.verdict, 'Meaningful improvement');
  await add(page, 'groc', -1);
  r = await row(page, 'Global rating of change');
  assert.equal(r.value, '-1');
  assert.equal(r.verdict, 'No meaningful change');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Roland-Morris: one tick more or less is never "meaningful"; an improvement counts from 30% of the first score (2 to 5 points), a worsening from 5 points', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  // what the app says for a first and a latest score
  const says = (kind, a, b) => page.evaluate(([kind, a, b]) => verdictText(serInfo({ kind, name: '', pts: [{ date: '2026-01-01', value: a }, { date: '2026-02-01', value: b }] })), [kind, a, b]);
  const SMALL = 'Smaller than a meaningful change', UP = 'Meaningful improvement', DOWN = 'Meaningful worsening';
  const cases = [[3, 4, SMALL], [4, 3, SMALL], [4, 2, UP], [18, 13, UP], [14, 11, SMALL], [14, 9, UP], [20, 16, SMALL], [20, 15, UP], [2, 0, UP], [1, 0, SMALL],
    [3, 7, SMALL], [3, 8, DOWN], [10, 14, SMALL], [10, 15, DOWN]];
  for (const [a, b, want] of cases) assert.equal(await says('rmdq', a, b), want, `Roland-Morris ${a} to ${b}`);
  // the other questionnaires keep their one figure in both directions
  assert.equal(await says('qdash', 50, 42), UP);
  assert.equal(await says('qdash', 50, 43), SMALL);
  assert.equal(await says('qdash', 42, 50), DOWN);
  assert.equal(await says('odi', 30, 40), DOWN);
  assert.equal(await says('odi', 30, 39), SMALL);
  // on screen: the card and the sheet of the series say which figure was used
  await add(page, 'rmdq', 3, { date: await day(page, -42) });
  await add(page, 'rmdq', 4);
  assert.equal((await row(page, 'Roland-Morris (back)')).verdict, SMALL);
  await page.evaluate(() => { const s = measureSeries('c1').find(x => x.kind === 'rmdq'); openModal(seriesHtml(getClient('c1'), s)); });
  await page.waitForTimeout(300);
  const text = await page.textContent('.modal');
  assert.match(text, /Meaningful improvement: 2 points or more\. Worsening: 5 points or more\./);
  assert.match(text, /30% of the first score, at least 2 and at most 5 points \(Jordan 2006, Ostelo 2008\)/);
  assert.doesNotMatch(text, /Meaningful worsening/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a series opens a sheet with its readings: one can be corrected or deleted, on the phone and in the account', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await page.evaluate(() => {
    S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' });
    S.measures.push({ id: 'm1', clientId: 'c1', kind: 'rom', name: 'Right knee flexion', value: 95, date: addDays(today(), -20) }, { id: 'm2', clientId: 'c1', kind: 'rom', name: 'Right knee flexion', value: 150, date: addDays(today(), -10) }, { id: 'm3', clientId: 'c1', kind: 'rom', name: 'Right knee flexion', value: 118, date: today() },
      { id: 'm4', clientId: 'c1', kind: 'pain', name: 'Pain', value: 6, date: addDays(today(), -20) }, { id: 'm5', clientId: 'c1', kind: 'steps', name: 'Daily steps', value: 4000, date: today() });
    S.notes.push({ id: 'n1', clientId: 'c1', date: today(), text: 'Better', pain: 3 });
    save(); go('client-c1');
  });
  await page.waitForTimeout(3400);
  await page.locator('.mrow', { hasText: 'Right knee flexion' }).click();
  await page.waitForTimeout(400);
  assert.equal(await page.locator('.modal #ms-readings .row').count(), 3);
  assert.match(await page.locator('.modal #ms-readings .row').last().innerText(), /95°[\s\S]*baseline/);
  // the typing mistake: 150 should have been 115
  await page.click('.modal [data-act=editMeasure][data-mid=m2]');
  await page.waitForTimeout(400);
  assert.match(await page.textContent('.modal h2'), /Change a reading/);
  assert.equal(await page.inputValue('#ms-val'), '150');
  assert.equal(await page.$('#ms-kind'), null, 'only the date and the value of a reading are changed');
  await page.fill('#ms-val', '115');
  await page.click('.modal form[data-form=measure] button[type=submit]');
  await page.waitForTimeout(500);
  assert.match(await page.textContent('.modal h2'), /Right knee flexion/, 'back on the list of readings');
  assert.deepEqual(await page.evaluate(() => { const m = S.measures.find(x => x.id === 'm2'); return [m.value, m.name, m.kind, typeof m.updatedAt]; }), [115, 'Right knee flexion', 'rom', 'string']);
  // Back from the form changes nothing
  await page.click('.modal [data-act=editMeasure][data-mid=m1]');
  await page.waitForTimeout(300);
  await page.fill('#ms-val', '1');
  await page.click('.modal form[data-form=measure] [data-act=measureSeries]');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => S.measures.find(x => x.id === 'm1').value), 95);
  // delete asks first; Cancel keeps it
  await page.click('.modal [data-act=delMeasure][data-mid=m3]');
  await page.waitForTimeout(300);
  assert.match(await page.textContent('.modal'), /Delete this reading\?[\s\S]*118°[\s\S]*from your account too/);
  await page.click('.modal [data-act=askBtn]');
  await page.waitForTimeout(500);
  assert.deepEqual(await page.evaluate(() => S.measures.filter(m => m.name === 'Right knee flexion').map(m => m.id)), ['m1', 'm2']);
  assert.equal(await page.locator('.modal #ms-readings .row').count(), 2, 'the sheet stays open on what is left');
  // a new reading from the sheet joins the same series
  await page.click('.modal [data-act=addMeasure]');
  await page.waitForTimeout(400);
  assert.equal(await page.inputValue('#ms-kind'), 'rom');
  assert.equal(await page.inputValue('#ms-name'), 'Right knee flexion');
  await page.fill('#ms-val', '121');
  await page.click('.modal form[data-form=measure] button[type=submit]');
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.modal #ms-readings .row').count(), 3);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  assert.equal((await row(page, 'Right knee flexion')).value, '121°', 'the card behind is up to date');

  // a pain score that lives in a treatment note is shown but changed in the note
  await page.locator('.mrow', { hasText: 'Pain' }).first().click();
  await page.waitForTimeout(400);
  assert.equal(await page.locator('.modal #ms-readings .row').count(), 2);
  assert.equal(await page.locator('.modal [data-act=editMeasure]').count(), 1);
  assert.match(await page.innerText('.modal'), /from the treatment note[\s\S]*changed in that note/);
  // deleting the last reading of a series closes the sheet
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  // a kind recorded by a newer version of the app reads as "Other" and can still be corrected
  await page.locator('.mrow', { hasText: 'Daily steps' }).click();
  await page.waitForTimeout(400);
  assert.match(await page.innerText('.modal'), /OTHER|Other/);
  await page.click('.modal [data-act=delMeasure][data-mid=m5]');
  await page.waitForTimeout(300);
  await page.click('.modal [data-act=askBtn]');
  await page.waitForTimeout(700);
  assert.equal(await page.locator('.modal').count(), 0, 'nothing left to show');
  assert.equal(await row(page, 'Daily steps'), null);

  await page.waitForTimeout(3400);
  const srv = await fakeServer(page), rec = id => srv.records.find(r => r.id === id);
  assert.equal(rec('m3').deleted, true, 'gone from the account');
  assert.equal(rec('m5').deleted, true);
  assert.equal(rec('m2').deleted, false);
  assert.equal(rec('m2').data.value, 115, 'the correction reached the account');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('direction, unit and threshold of a series are changed on its sheet and apply to every reading; older readings without them still load', async () => {
  const stored = { settings: { therapist: 'Karim', onboarded: true }, services: [], places: [], clients: [{ id: 'c1', name: 'Maya Khoury' }], appts: [], expenses: [], notes: [], waitlist: [],
    measures: [{ id: 'm1', clientId: 'c1', kind: 'custom', name: 'Calf girth', value: 41, date: '2026-11-01', at: '2026-11-01T09:00:00.000Z' }, { id: 'm2', clientId: 'c1', kind: 'custom', name: 'Calf girth', value: 38, date: '2026-12-01', at: '2026-12-01T09:00:00.000Z' }] };
  const { page, errors, ctx } = await openApp({ store: { 'physiodesk.v1': JSON.stringify(stored) } });
  assert.deepEqual(await page.evaluate(() => S.measures), stored.measures, 'readings saved by the earlier version are read as they are');
  await page.evaluate(() => go('client-c1'));
  await page.waitForTimeout(400);
  assert.equal((await row(page, 'Calf girth')).verdict, 'Worse', 'as before, until the therapist says which way is better');
  await page.locator('.mrow', { hasText: 'Calf girth' }).click();
  await page.waitForTimeout(400);
  await page.check('.modal form[data-form=serSet] input[name=lower]');
  await page.waitForTimeout(300);
  assert.equal(await page.textContent('#ms-verdict'), 'Improved');
  await page.fill('.modal form[data-form=serSet] input[name=unit]', 'cm');
  await page.fill('.modal form[data-form=serSet] input[name=mdc]', '2');
  await page.locator('.modal form[data-form=serSet] input[name=mdc]').blur();
  await page.waitForTimeout(300);
  assert.equal(await page.textContent('#ms-verdict'), 'Meaningful improvement');
  assert.match(await page.textContent('#ms-why'), /Meaningful change: 2 cm or more \(set by you\)/);
  assert.match(await page.innerText('.modal'), /41 cm → 38 cm/);
  assert.deepEqual(await page.evaluate(() => S.measures.map(m => [m.lower, m.unit, m.mdc])), [[true, 'cm', 2], [true, 'cm', 2]]);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const r = await row(page, 'Calf girth');
  assert.equal(r.colour, 'var(--ok)');
  assert.equal(r.change, '-3 cm');
  // what a doctored copy could carry is tidied on load
  const tidied = await page.evaluate(() => tidy('measures', { id: 'mx', clientId: 'c1', kind: 'custom', name: 'X', value: 1, date: '2026-12-01', lower: 'yes', unit: '<img src=x>cm and much too long', mdc: -4 }));
  assert.equal(tidied.lower, true);
  assert.equal(tidied.unit.length <= 12 && !/[<>]/.test(tidied.unit), true);
  assert.equal('mdc' in tidied, false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a returning patient: each letter shows the readings of its own plan of care, with the year, and the file starts again from the new baseline', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  const made = await page.evaluate(() => {
    const d = n => addDays(today(), n), c = getClient('c1');
    // last year: an ankle sprain, pain 8 then 1, discharged; this month: low back pain, 6 then 7, and an Oswestry score
    c.planHistory = [{ diag: 'Right ankle sprain', start: d(-340), total: 8, status: 'discharged', dischargedAt: d(-290), goals: [] }];
    c.plan = { diag: 'Low back pain', start: d(-20), total: 10, status: 'active', goals: [] };
    const note = (id, n, pain) => S.notes.push({ id, clientId: 'c1', date: d(n), text: 'Session', pain });
    note('n1', -340, 8); note('n2', -290, 1); note('n3', -21, 6); note('n4', -1, 7);          // n3: measured at the assessment, the day before the plan was written
    S.measures.push({ id: 'm1', clientId: 'c1', kind: 'odi', name: 'Oswestry Disability Index', value: 44, date: d(-21) },
      { id: 'm2', clientId: 'c1', kind: 'rom', name: 'Ankle dorsiflexion', value: 5, date: d(-340) }, { id: 'm3', clientId: 'c1', kind: 'rom', name: 'Ankle dorsiflexion', value: 18, date: d(-290) },
      { id: 'm4', clientId: 'c1', kind: 'rom', name: 'Lumbar flexion', value: 40, date: d(-330) }, { id: 'm5', clientId: 'c1', kind: 'rom', name: 'Lumbar flexion', value: 50, date: d(-21) }, { id: 'm6', clientId: 'c1', kind: 'rom', name: 'Lumbar flexion', value: 62, date: d(-1) });
    const ap = (id, n, status) => S.appts.push({ id, clientId: 'c1', serviceId: 's1', date: d(n), time: '10:00', duration: 45, price: 30, status, paid: false });
    ap('a1', -340, 'done'); ap('a2', -320, 'noshow'); ap('a3', -300, 'noshow'); ap('a4', -290, 'done'); ap('a5', -20, 'done'); ap('a6', -10, 'noshow'); ap('a7', -1, 'done');
    save(); render();
    return { kinds: Object.fromEntries(MEASURES.map(m => [m.k, m.label])), y1: d(-340).slice(0, 4), y2: d(-1).slice(0, 4) };
  });
  assert.ok(made.kinds.odi, 'the Oswestry index is a known measure');
  const letter = (kind, ep) => page.evaluate(async ([kind, ep]) => {
    const real = renderDoc; let got; renderDoc = async d => { got = d; return real(d); };
    await FORMS.letter({ dataset: { id: 'c1', kind, ep } }, new FormData());
    renderDoc = real; closeModal(); await new Promise(r => setTimeout(r, 450));
    const t = got.blocks.find(b => b.table), kv = got.blocks.find(b => b.kv).kv;
    return { rows: t ? t.table.rows : [], sessions: kv.find(x => x[0] === 'Sessions attended')[1] };
  }, [kind, ep]);
  // the progress report of the plan that is running
  let r = await letter('progress', '');
  assert.deepEqual(r.rows.map(x => x[0]).sort(), ['Lumbar flexion', 'Oswestry Disability Index', 'Pain']);
  assert.equal(r.rows.find(x => x[0] === 'Lumbar flexion')[2], '+12°');
  const pain = r.rows.find(x => x[0] === 'Pain');
  assert.match(pain[1], /^6\/10 \(.*\) → 7\/10 \(.*\)/, 'from this plan’s own baseline, not the 8 of last year’s ankle');
  assert.equal(pain[2], '+1');
  assert.equal((pain[1].match(new RegExp(made.y2 + '|' + String(+made.y2 - 1), 'g')) || []).length, 2, 'both dates carry their year: ' + pain[1]);
  assert.equal(r.sessions, '2 of 10 planned · 1 missed', 'missed sessions of this plan only');
  // the discharge letter of last year's episode, opened from the earlier plans
  r = await letter('discharge', '0');
  assert.deepEqual(r.rows.map(x => x[0]).sort(), ['Ankle dorsiflexion', 'Lumbar flexion', 'Pain'], 'no back score in the ankle letter');
  assert.equal(r.rows.find(x => x[0] === 'Lumbar flexion')[2], '–', 'one reading in that episode: nothing from this year is compared with it');
  const old = r.rows.find(x => x[0] === 'Pain');
  assert.match(old[1], /^8\/10 \(.*\) → 1\/10 \(.*\)/, 'the outcome of that episode');
  assert.equal(old[2], '-7');
  assert.ok(old[1].includes(made.y1), 'with the year: ' + old[1]);
  assert.equal(r.sessions, '2 of 8 planned · 2 missed');
  // the client's file: judged from this plan's baseline, every reading still listed
  await page.evaluate(() => go('client-c1'));
  await page.waitForTimeout(400);
  const card = await row(page, 'Pain');
  assert.equal(card.value, '7/10'); assert.equal(card.change, '+1'); assert.match(card.sub, /4 readings/); assert.equal(card.ys.length, 4);
  assert.equal((await row(page, 'Ankle dorsiflexion')).change, '+13°', 'a series with no reading in this plan is shown whole');
  await page.click('.mrow:has-text("Pain")');
  await page.waitForTimeout(400);
  const sheet = await page.innerText('.modal');
  assert.match(sheet, /6\/10 → 7\/10/);
  assert.equal(await page.$$eval('#ms-readings .row', L => L.length), 4);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.click('.mrow:has-text("Lumbar flexion")');
  await page.waitForTimeout(400);
  assert.match(await page.innerText('.modal'), /50° → 62°/);
  assert.equal(await page.$$eval('#ms-readings .row', L => L.length), 3, 'last year’s reading is still in the list');
  assert.equal(await page.$$eval('#ms-readings .row', L => L.filter(x => /baseline/.test(x.textContent)).map(x => x.querySelector('b').textContent).join()), '50°', 'the baseline is this plan’s first reading');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  // one plan only (most clients): the baseline measured before the plan's start date is still the baseline, and nothing else changes
  await page.evaluate(() => { const c = getClient('c1'); delete c.planHistory; S.notes = S.notes.filter(n => n.id === 'n3' || n.id === 'n4'); S.measures = S.measures.filter(m => m.id === 'm1'); S.appts = S.appts.filter(a => a.date >= c.plan.start); save(); });
  r = await letter('progress', '');
  assert.match(r.rows.find(x => x[0] === 'Pain')[1], /^6\/10 \(.*\) → 7\/10/);
  assert.equal(r.rows.find(x => x[0] === 'Oswestry Disability Index')[2], '–');
  // and a client without any plan gets every reading, as before
  await page.evaluate(() => { getClient('c1').plan = null; save(); });
  r = await letter('progress', '');
  assert.deepEqual(r.rows.map(x => x[0]).sort(), ['Oswestry Disability Index', 'Pain']);
  assert.deepEqual(errors, []);
  await ctx.close();
});
