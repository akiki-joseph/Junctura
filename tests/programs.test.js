// Home programs: the dose is kept as numbers and written as text from them (CLIN-03, contract 3), new items start with
// the usual dose of that kind of exercise, and "Teach in clinic first" is said when such an exercise goes home (CLIN-12).
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openApp, signUp, closeBrowser } = require('./helpers');

after(closeBrowser);

const begin = async page => {
  await page.fill('#o-name', 'Karim Haddad');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(300);
  await page.evaluate(() => { S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914', condition: 'ACL reconstruction' }); save(); go('client-c1'); });
  await page.waitForTimeout(400);
};
const builder = async page => { await page.click('[data-act=editProg]'); await page.waitForTimeout(500); };
const addN = async (page, n) => { await page.fill('#prog-q', String(n)); await page.waitForTimeout(250); await page.click(`#prog-lib [data-act=progAdd][data-n="${n}"]`); await page.waitForTimeout(350); };
const step = async (page, i, k, d, times = 1) => { for (let t = 0; t < times; t++) await page.click(`[data-act=rxStep][data-i="${i}"][data-k=${k}][data-d="${d}"]`); };
const items = page => page.evaluate(() => getClient('c1').program.items);

test('the dose in words is written from the numbers, in the six message languages, and plain text is read back into numbers', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  const r = await page.evaluate(() => ({
    text: [{ sets: 3, reps: 12 }, { reps: 12 }, { sets: 1, reps: 1 }, { reps: 10, hold: 5 }, { sets: 3, reps: 10, hold: 5 }, { sets: 3, secs: 30 }, { secs: 300 }, { secs: 90 }, { sets: 2, secs: 120 }, { sets: 3, hold: 30 },
      { sets: 3, reps: 12, side: 'both', perDay: 2, note: 'red band' }, { sets: 2, secs: 30, side: 'L', perDay: 1 }, { sets: 99, reps: 12 }, { side: 'both' }, null, 'x'].map(x => doseText(x)),
    langs: MSG_LANGS.map(l => doseText({ sets: 3, reps: 10, hold: 5, side: 'both', perDay: 3 }, l)),
    one: MSG_LANGS.map(l => doseText({ reps: 1 }, l)),
    parse: ['3 × 12', '3x12', '3 X 12 reps', '10 reps', '3x30s', '3 × 30 seconds', '2 x 1 min', '5min', '5 minutes', '45 s', '10x5s hold', '10 × 5 s hold', '3 × 10, 5 s hold', '3 x 10 with a 5 second hold', '3 × 12, each side', '3 × 12 each leg',
      '2 x 8-12', '6 times a day', 'As shown', '', '0 × 12', '3 × 12 with the red band'].map(t => rxParse(t)),
    round: [{ sets: 3, reps: 12 }, { sets: 1, reps: 12 }, { sets: 1, reps: 10, hold: 5 }, { sets: 3, reps: 10, hold: 5 }, { sets: 3, secs: 30 }, { sets: 1, secs: 300 }, { sets: 1, secs: 90 }, { sets: 3, reps: 12, side: 'both' }].map(x => { const back = rxParse(doseText(x)); return doseText(back) === doseText(x); }),
  }));
  assert.deepEqual(r.text, ['3 × 12', '12 reps', '1 rep', '10 × 5 s hold', '3 × 10, 5 s hold', '3 × 30 s', '5 min', '90 s', '2 × 2 min', '3 × 30 s',
    '3 × 12, each side, twice a day (red band)', '2 × 30 s, left side, once a day', '12 reps', '', '', '']);
  assert.deepEqual(r.langs, ['3 × 10, 5 s hold, each side, 3 times a day', '3 × 10, اثبت 5 ث, لكل جانب, 3 مرات يوميًا', '3 × 10, tenir 5 s, de chaque côté, 3 fois par jour', '3 × 10, mantener 5 s, cada lado, 3 veces al día', '3 × 10, 5 s halten, jede Seite, 3-mal täglich', '3 × 10, manter 5 s, cada lado, 3 vezes por dia']);
  assert.deepEqual(r.one, ['1 rep', 'تكرار واحد', '1 répétition', '1 repetición', '1 Wiederholung', '1 repetição']);
  assert.deepEqual(r.parse, [{ sets: 3, reps: 12 }, { sets: 3, reps: 12 }, { sets: 3, reps: 12 }, { reps: 10 }, { sets: 3, secs: 30 }, { sets: 3, secs: 30 }, { sets: 2, secs: 60 }, { secs: 300 }, { secs: 300 }, { secs: 45 }, { reps: 10, hold: 5 }, { reps: 10, hold: 5 },
    { sets: 3, reps: 10, hold: 5 }, { sets: 3, reps: 10, hold: 5 }, { sets: 3, reps: 12, side: 'both' }, { sets: 3, reps: 12, side: 'both' }, null, null, null, null, null, null]);
  assert.deepEqual(r.round, r.round.map(() => true));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a new item starts with the usual dose of that kind of exercise, not 3 × 12 for everything', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  const r = await page.evaluate(() => {
    const name = n => EXN[n][2], d = n => doseText(exRx(n));
    return {
      bad: EX_ALL.filter(x => x[6] != null && !rxParse(x[6])).map(x => x[0]), marked: EX_ALL.filter(x => x[6]).length, forms: [...new Set(EX_ALL.map(x => x[6]).filter(Boolean))].sort(),
      doses: [785, 15, 547, 74, 248, 11, 579, 761, 543, 537, 326, 390, 263, 706, 645].map(n => `${name(n)}: ${d(n)}`),
      // a stretch is never counted in repetitions and a strengthening move is never timed by default
      stretchReps: EX_ALL.filter(x => /\bstretch\b/i.test(x[2]) && x[1] !== 35 && x[0] !== 732 && exRx(x[0]).reps).map(x => x[0]),
      isoPlain: EX_ALL.filter(x => /isometric/i.test(x[2]) && !exRx(x[0]).hold).map(x => x[0]),
      nerve: EX_ALL.filter(x => x[1] === 35 && x[6]).map(x => x[0]),
    };
  });
  assert.deepEqual(r.bad, [], 'every usual dose in the catalogue can be read');
  assert.ok(r.marked > 150 && r.marked < 260, `${r.marked} rows carry a usual dose`);
  assert.deepEqual(r.forms, ['10min', '10x5s hold', '2min', '3min', '3x20s', '3x30s', '5min']);
  assert.deepEqual(r.doses, ['Standing calf stretch: 3 × 30 s', 'Upper trapezius stretch: 3 × 30 s', 'Wall sit hold: 3 × 20 s', 'Full front plank: 3 × 20 s', 'Quadriceps setting: 10 × 5 s hold', 'Neck flexion isometric: 10 × 5 s hold',
    'Walking with a frame or sticks: 5 min', 'Deep breathing with rib expansion: 3 min', 'Prone hang for knee straightening: 2 min', 'Stationary bike cycling: 10 min', 'Unsupported single leg stance: 3 × 30 s',
    'Sit to stand without hands: 3 × 12', 'Supported free squat: 3 × 12', 'Slump stretch: 3 × 12', 'Ankle hops: 3 × 12']);
  assert.deepEqual(r.stretchReps, []);
  assert.deepEqual(r.isoPlain, []);
  assert.deepEqual(r.nerve, [], 'nerve mobility keeps the plain default: a nerve is not held like a muscle stretch');

  // in the builder
  await builder(page);
  await addN(page, 785);
  await addN(page, 248);
  await addN(page, 263);
  await page.fill('#prog-custom', 'Foam roller, IT band');
  await page.click('[data-act=progCustom]');
  await page.waitForTimeout(300);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#prog-items .dosebtn')].map(b => b.textContent)), ['3 × 30 s', '10 × 5 s hold', '3 × 12', '3 × 12']);
  // the exercise's own sheet names its usual dose
  await page.click('#prog-lib [data-act=exInfo] >> nth=0');
  await page.waitForTimeout(400);
  assert.match(await page.innerText('.modal:last-child'), /Usual dose: /);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.click('[data-act=progSave]');
  await page.waitForTimeout(500);
  assert.deepEqual(await items(page), [{ n: 785, name: 'Standing calf stretch', rx: { sets: 3, secs: 30 }, dose: '3 × 30 s' }, { n: 248, name: 'Quadriceps setting', rx: { reps: 10, hold: 5 }, dose: '10 × 5 s hold' },
    { n: 263, name: 'Supported free squat', rx: { sets: 3, reps: 12 }, dose: '3 × 12' }, { name: 'Foam roller, IT band', rx: { sets: 3, reps: 12 }, dose: '3 × 12' }]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the program builder sets the dose with steppers; the text, the message, the letter and the client page payload all follow', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  await builder(page);
  await addN(page, 263);                       // Supported free squat, 3 × 12
  await addN(page, 785);                       // Standing calf stretch, 3 × 30 s
  assert.equal(await page.locator('.rxed').count(), 0, 'the steppers stay folded until asked for');
  await page.click('.dosebtn >> nth=0');
  await page.waitForTimeout(200);
  assert.equal(await page.locator('.rxed').count(), 1);
  await step(page, 0, 'sets', -1);             // 2 sets
  await step(page, 0, 'reps', 1, 3);           // 15 reps
  await step(page, 0, 'hold', 1, 2);           // hold 3 s
  await step(page, 0, 'perDay', 1, 2);         // twice a day
  await page.click('[data-act=rxSide][data-i="0"][data-v=both]');
  await page.fill('.rxnote', 'slow on the way down');
  assert.equal(await page.textContent('#rx-dose-0'), '2 × 15, 3 s hold, each side, twice a day (slow on the way down)');
  assert.equal(await page.inputValue('.rxnote'), 'slow on the way down', 'typing the note does not redraw the field away');
  // limits: sets never below 1, hold back to none
  await step(page, 0, 'sets', -1, 5);
  assert.equal(await page.textContent('#rx-sets-0'), '1');
  await step(page, 0, 'sets', 1);
  await step(page, 0, 'hold', -1, 4);
  assert.equal(await page.textContent('#rx-hold-0'), '–');
  await step(page, 0, 'hold', 1, 2);
  // the stretch: timed, and it can be turned into repetitions and back without losing the time
  await page.click('.dosebtn >> nth=1');
  await page.waitForTimeout(200);
  assert.equal(await page.locator('.rxed [data-act=rxKind].on').textContent(), 'Timed');
  assert.equal(await page.locator('[data-act=rxStep][data-k=reps]').count(), 0);
  await step(page, 1, 'secs', 1);              // 45 s
  await step(page, 1, 'sets', -1);             // 2
  await page.click('[data-act=rxKind][data-i="1"][data-v=reps]');
  assert.equal(await page.textContent('#rx-dose-1'), '2 × 12');
  await page.click('[data-act=rxKind][data-i="1"][data-v=time]');
  assert.equal(await page.textContent('#rx-dose-1'), '2 × 45 s');
  await page.click('[data-act=rxSide][data-i="1"][data-v=L]');
  await page.selectOption('#prog-freq', '3 times a day');
  await page.click('[data-act=progSave]');
  await page.waitForTimeout(500);
  const saved = await items(page);
  assert.deepEqual(saved, [{ n: 263, name: 'Supported free squat', rx: { sets: 2, reps: 15, hold: 3, perDay: 2, side: 'both', note: 'slow on the way down' }, dose: '2 × 15, 3 s hold, each side, twice a day (slow on the way down)' },
    { n: 785, name: 'Standing calf stretch', rx: { sets: 2, secs: 45, side: 'L' }, dose: '2 × 45 s, left side' }]);
  // the card on the client's file
  const card = await page.locator('section.card', { hasText: 'Home exercises' }).innerText();
  assert.match(card, /2 × 15, 3 s hold, each side, twice a day \(slow on the way down\)/);
  assert.match(card, /2 × 45 s, left side/);
  const out = await page.evaluate(() => {
    const c = getClient('c1'), en = progText(c), pay = progPayload(c); S.settings.msgLang = 'fr'; const fr = progText(c), payFr = progPayload(c); S.settings.msgLang = 'en';
    return { en, fr, pay, payFr };
  });
  // contract 3: d always, rx beside it, lang
  assert.deepEqual(out.pay.items, [{ n: 263, d: saved[0].dose, rx: saved[0].rx }, { n: 785, d: saved[1].dose, rx: saved[1].rx }]);
  assert.equal(out.pay.lang, 'en');
  assert.equal(out.pay.freq, '3 times a day');
  assert.equal(out.payFr.lang, 'fr');
  assert.equal(out.payFr.items[0].d, saved[0].dose, 'the stored text stays as it is; the page words the numbers itself');
  assert.match(out.en, /1\. Supported free squat: 2 × 15, 3 s hold, each side, twice a day \(slow on the way down\)/);
  assert.match(out.fr, /1\. Supported free squat: 2 × 15, tenir 3 s, de chaque côté, 2 fois par jour \(slow on the way down\)/);
  assert.match(out.fr, /2\. Standing calf stretch: 2 × 45 s, côté gauche/);
  // reopening shows the same numbers, and Cancel changes nothing
  await builder(page);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#prog-items .dosebtn')].map(b => b.textContent)), [saved[0].dose, saved[1].dose]);
  await page.click('.dosebtn >> nth=0');
  await step(page, 0, 'reps', 1, 5);
  await page.click('.modal .sheet-actions [data-act=close]');
  await page.waitForTimeout(500);
  assert.deepEqual(await items(page), saved);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a program from before keeps its dose as text: still editable as text, turned into numbers only when asked, and never re-read wrongly', async () => {
  const old = { items: [{ n: 47, name: 'Cat and camel', dose: '3 × 12' }, { n: 72, name: 'Dead bug', dose: '2 x 8-12 with the red band' }, { name: 'Walk', dose: '20 min' }, { n: 224, name: 'Bridge', dose: '2 × 8', rx: { sets: 3, reps: 12 } }], freq: 'Every day', note: '', at: '2026-11-20' };
  const stored = { settings: { therapist: 'Karim', onboarded: true }, services: [], places: [], clients: [{ id: 'c1', name: 'Maya Khoury', phone: '71 230 914', program: old }], appts: [], expenses: [], notes: [], measures: [], waitlist: [] };
  const { page, errors, ctx } = await openApp({ store: { 'physiodesk.v1': JSON.stringify(stored) } });
  assert.deepEqual(await items(page), old.items, 'read as it was saved');
  await page.evaluate(() => go('client-c1'));
  await page.waitForTimeout(400);
  // the page gets the text only; numbers that no longer match the text (an older app on another phone changed the text) are not sent
  assert.deepEqual(await page.evaluate(() => progPayload(getClient('c1')).items), [{ n: 47, d: '3 × 12' }, { n: 72, d: '2 x 8-12 with the red band' }, { name: 'Walk', d: '20 min' }, { n: 224, d: '2 × 8' }]);
  assert.match(await page.locator('section.card', { hasText: 'Home exercises' }).innerText(), /2 x 8-12 with the red band[\s\S]*20 min[\s\S]*2 × 8/);
  await builder(page);
  assert.equal(await page.locator('#prog-items .dosebtn').count(), 0);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#prog-items input[data-input=progDose]')].map(i => i.value)), ['3 × 12', '2 x 8-12 with the red band', '20 min', '2 × 8']);
  // still editable as text
  await page.fill('#prog-items input[data-input=progDose] >> nth=2', '25 min, flat ground');
  // plain text becomes the same numbers
  await page.click('[data-act=rxOn][data-i="0"]');
  await page.waitForTimeout(200);
  assert.equal(await page.textContent('#rx-dose-0'), '3 × 12');
  assert.equal(await page.locator('.rxed .hint').count(), 0);
  // text the app cannot read gets the usual dose and shows what it said
  await page.click('[data-act=rxOn][data-i="1"]');
  await page.waitForTimeout(200);
  assert.match(await page.textContent('.rxed .hint'), /It said “2 x 8-12 with the red band”/);
  assert.equal(await page.textContent('#rx-dose-1'), '3 × 12');
  // and back to text
  await page.click('[data-act=rxOff][data-i="1"]');
  await page.waitForTimeout(200);
  await page.fill('#prog-items input[data-input=progDose] >> nth=0', '2 × 8 to 12, red band');
  await page.click('[data-act=progSave]');
  await page.waitForTimeout(500);
  assert.deepEqual(await items(page), [{ n: 47, name: 'Cat and camel', dose: '3 × 12', rx: { sets: 3, reps: 12 } }, { n: 72, name: 'Dead bug', dose: '2 × 8 to 12, red band' }, { name: 'Walk', dose: '25 min, flat ground' }, { n: 224, name: 'Bridge', dose: '2 × 8' }]);
  // what a doctored copy could carry is tidied on load
  const t = await page.evaluate(() => tidy('clients', { id: 'cx', name: 'X', program: { items: [{ name: 'A', dose: '3 × 12', rx: 'no' }, { name: 'B', dose: 7, rx: { sets: '3', reps: {}, side: 5, note: ['x'] } }] } }).program.items);
  assert.equal('rx' in t[0], false);
  assert.deepEqual(await page.evaluate(x => rxOf(x), t[1]), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a long dose written as text gets a line of its own to be read and edited; a short one stays beside the name (UX-8)', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  await page.evaluate(() => { const rx = { sets: 3, reps: 10, hold: 5, side: 'each', perDay: 2 }; getClient('c1').program = { items: [{ n: 47, name: 'Cat and camel', dose: '3 × 12' }, { n: 224, name: 'Bridge', dose: doseText(rx), rx }], freq: 'Every day', note: '', at: today() }; save(); });
  await builder(page);
  const box = i => page.evaluate(i => { const r = document.querySelectorAll('#prog-items .pex')[i], f = r.querySelector('input[data-input=progDose]'), b = r.querySelector('.info b').getBoundingClientRect(), x = f.getBoundingClientRect();
    return { w: f.clientWidth, beside: x.top < b.bottom, fits: f.scrollWidth <= f.clientWidth }; }, i);
  // the dose set with numbers, then written as text: the whole text can be seen
  await page.click('[data-act=rxOpen][data-i="1"]');
  await page.waitForTimeout(200);
  await page.click('[data-act=rxOff][data-i="1"]');
  await page.waitForTimeout(200);
  assert.equal(await page.inputValue('#prog-items input[data-input=progDose] >> nth=1'), await page.evaluate(() => doseText({ sets: 3, reps: 10, hold: 5, side: 'each', perDay: 2 })));
  const long = await box(1);
  assert.ok(long.w >= 200, `the field is ${long.w}px wide`);
  assert.deepEqual([long.beside, long.fits], [false, true]);
  // an old short dose keeps its small box on the name's line
  assert.deepEqual(await box(0), { w: await page.evaluate(() => document.querySelector('#prog-items input[data-input=progDose]').clientWidth), beside: true, fits: true });
  assert.ok((await box(0)).w < 120);
  // typing a longer text widens the field without a redraw (the cursor stays in it)
  await page.click('#prog-items input[data-input=progDose] >> nth=0');
  await page.keyboard.type(', slowly, both directions');
  assert.ok((await box(0)).w >= 200);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.i), '0');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('“Teach in clinic first”: the app asks before such an exercise goes into a home program and keeps saying so', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  await builder(page);
  await page.selectOption('#prog-cat', '35');          // nerve mobility: all marked
  await page.waitForTimeout(300);
  assert.match(await page.locator('#prog-lib .ex >> nth=0').innerText(), /teach in clinic first/);
  assert.doesNotMatch(await page.innerText('#prog-lib'), /needs supervision/i);
  const first = await page.evaluate(() => EX_ALL.filter(x => x[1] === 35).slice(0, 2).map(x => [x[0], x[2]]));
  await page.click(`#prog-lib [data-act=progAdd][data-n="${first[0][0]}"]`);
  await page.waitForTimeout(400);
  assert.match(await page.innerText('.modal:last-child'), new RegExp(`Teach this one in the clinic first[\\s\\S]*${first[0][1]}[\\s\\S]*only once the client has done it safely with you`));
  await page.click('.modal:last-child [data-act=close]');   // Not now
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => PROG.items.length), 0, 'nothing is added without a yes');
  assert.equal(await page.locator('#prog-items').count(), 1, 'the builder is still there');
  await page.click(`#prog-lib [data-act=progAdd][data-n="${first[0][0]}"]`);
  await page.waitForTimeout(400);
  await page.click('.modal:last-child [data-act=progAddOk]');
  await page.waitForTimeout(500);
  assert.deepEqual(await page.evaluate(() => PROG.items.map(x => x.n)), [first[0][0]]);
  assert.match(await page.innerText('#prog-items .pex'), /Teach in clinic first/);
  // the second one of the same program: no question, a short message instead
  await page.click(`#prog-lib [data-act=progAdd][data-n="${first[1][0]}"]`);
  await page.waitForTimeout(300);
  assert.equal(await page.locator('.modal').count(), 1);
  // on the builder the row has just appeared with its mark: the message is short and covers nothing (UX-9)
  assert.equal((await page.textContent('#toast')).trim(), 'Teach it in the clinic first.');
  // from the exercise's own sheet the same question would be asked in a new program; here it says what the mark means
  await page.click(`#prog-lib [data-act=exInfo][data-n="${first[1][0]}"]`);
  await page.waitForTimeout(400);
  assert.match(await page.innerText('.modal:last-child'), /Teach in clinic first[\s\S]*before it becomes homework/);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  // an advanced exercise is added with a word of caution and stays marked
  const adv = await page.evaluate(() => EX_ALL.find(x => x[4] === 'A')[0]);
  await addN(page, adv);
  assert.equal((await page.textContent('#toast')).trim(), 'Advanced stage: check the client is ready.');
  assert.match(await page.locator('#prog-items .pex >> nth=2').innerText(), /Advanced stage/);
  await page.click('[data-act=progSave]');
  await page.waitForTimeout(500);
  const card = await page.locator('section.card', { hasText: 'Home exercises' }).innerText();
  assert.match(card, new RegExp(`Teach in the clinic first\\s*${first[0][1]}, ${first[1][1]}\\. Send the program once Maya has done them safely with you\\.`));

  // asked from the detail sheet too, in a program that has none yet
  await page.evaluate(() => { S.clients.push({ id: 'c2', name: 'Rami Aoun' }); save(); go('client-c2'); });
  await page.waitForTimeout(400);
  await builder(page);
  await page.fill('#prog-q', String(first[0][0]));
  await page.waitForTimeout(250);
  await page.click(`#prog-lib [data-act=exInfo][data-n="${first[0][0]}"]`);
  await page.waitForTimeout(400);
  await page.click('.modal:last-child [data-act=exAddDetail]');
  await page.waitForTimeout(400);
  assert.match(await page.innerText('.modal:last-child'), /Teach this one in the clinic first/);
  await page.click('.modal:last-child [data-act=progAddOk]');
  await page.waitForTimeout(600);
  assert.equal(await page.locator('.modal').count(), 1, 'back on the builder');
  assert.deepEqual(await page.evaluate(() => PROG.items.map(x => x.n)), [first[0][0]]);
  // the library page uses the same words
  assert.deepEqual(await page.evaluate(() => { const h = libGrid(EX_ALL.filter(x => x[4])); return [/supervis/i.test(h), /teach in clinic first/.test(h), /advanced stage/.test(h)]; }), [false, true, true]);
  // an unmarked exercise is never questioned
  await addN(page, 263);
  assert.equal(await page.locator('.modal').count(), 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the check-in message keeps the capitals of an abbreviation in the condition', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  const r = await page.evaluate(() => ['ACL reconstruction', 'Lower back pain (L4-L5)', 'L4-L5 disc', 'Frozen shoulder'].map(cond => followText({ name: 'Maya Khoury', condition: cond }, 'checkin')));
  assert.match(r[0], /since your last session for your ACL reconstruction\?/);
  assert.match(r[1], /for your lower back pain \(L4-L5\)\?/);
  assert.match(r[2], /for your L4-L5 disc\?/);
  assert.match(r[3], /for your frozen shoulder\?/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a client who reports strong pain after the home exercises is first on Today until the therapist has seen it', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  const tokens = await page.evaluate(async () => {
    const mk = (id, name, phone) => { const c = { id, name, phone, program: { items: [{ n: 47, name: 'Cat and camel', dose: '3 × 12' }], freq: 'Every day', note: '', at: today(), token: newToken() } }; S.clients.push(c); return c; };
    const a = mk('c1', 'Maya Khoury', '71 230 914'), b = mk('c2', 'Rami Aoun', ''), c = mk('c3', 'Lina Saad', '70 111 222'), d = mk('c4', 'Omar Fakih', '70 333 444');
    save(); for (const x of [a, b, c, d]) await progPublish(x);
    return [a, b, c, d].map(x => x.program.token);
  });
  // what the clients tapped on their pages
  const feed = (i, f) => page.evaluate(([tk, f]) => { const s = JSON.parse(localStorage.getItem('fakeServer')); s.shares[tk].feedback = f; localStorage.setItem('fakeServer', JSON.stringify(s)); }, [tokens[i], f]);
  const days = await page.evaluate(() => [0, -1, -2, -5].map(n => addDays(today(), n)));
  await feed(0, { [days[2]]: 4, [days[0]]: 8 });      // 8 today
  await feed(1, { [days[1]]: 10 });                   // 10 yesterday, no phone
  await feed(2, { [days[0]]: 6 });                    // 6 is not an alarm
  await feed(3, { [days[3]]: 9 });                    // too long ago
  await page.evaluate(() => go('today'));
  await page.evaluate(() => { FEEL.at = 0; return cloudSync(); });
  await page.waitForTimeout(900);
  const card = page.locator('section.card', { hasText: 'Reach out' });
  const rows = await card.locator('.painrow').allInnerTexts();
  assert.equal(rows.length, 2);
  assert.match(rows[0], /Maya Khoury\s*Pain 8\/10 after the home exercises · today/);
  assert.match(rows[1], /Rami Aoun\s*Pain 10\/10 after the home exercises · yesterday/);
  assert.match(await card.innerText(), /High pain after exercising/);
  assert.equal(await card.locator('.painrow >> nth=0').locator('a[href^="https://wa.me/96171230914"]').count(), 1, 'one tap to message her');
  assert.equal(await card.locator('.painrow >> nth=1').locator('a[href^="https://wa.me/"]').count(), 0);
  assert.equal(await card.locator('.row', { hasText: 'Lina Saad' }).count() + await card.locator('.row', { hasText: 'Omar Fakih' }).count(), 0);
  // Seen: gone, and it stays gone after the next reading of the pages
  await card.locator('.painrow >> nth=0').locator('[data-act=painSeen]').click();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('.painrow').count(), 1);
  assert.equal(await page.evaluate(() => getClient('c1').painSeen), days[0]);
  await page.evaluate(() => loadFeel(true).then(render));
  await page.waitForTimeout(300);
  assert.equal(await page.locator('.painrow', { hasText: 'Maya' }).count(), 0);
  // a lower score the next day does not bring it back; nothing but whole numbers from 0 to 10 counts
  await feed(1, { [days[1]]: '10', [days[0]]: 99, junk: 8 });
  await page.evaluate(() => loadFeel(true).then(render));
  await page.waitForTimeout(300);
  assert.equal(await page.locator('.painrow').count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a home program that was changed is not thrown away by Back, Esc or a tap outside: the app asks first', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  const sheets = () => page.evaluate(() => stack.length);
  const settle = () => page.waitForTimeout(650);
  // opened and left as it was: Back closes at once
  await builder(page);
  await page.goBack(); await settle();
  assert.equal(await sheets(), 0);
  // two exercises added, then the phone's Back: the builder stays, with a question on top
  await builder(page);
  await addN(page, 263);
  await addN(page, 785);
  await page.goBack(); await settle();
  assert.equal(await sheets(), 2);
  assert.match(await page.textContent('#leave-ask'), /Leave without saving\?/);
  assert.equal(await page.locator('#prog-items .dosebtn').count(), 2, 'the exercises are still in the builder');
  await page.click('#leave-ask [data-act=close]'); await settle();
  assert.equal(await sheets(), 1);
  // Esc and a tap on the dimmed strip ask too
  await page.keyboard.press('Escape'); await settle();
  assert.equal(await sheets(), 2);
  await page.goBack(); await settle();
  assert.equal(await sheets(), 1, 'Back on the question is "keep writing"');
  await page.mouse.click(195, 8); await settle();
  assert.equal(await sheets(), 2);
  // Discard closes both and keeps nothing
  await page.click('[data-act=dropSheet]'); await settle(); await settle();
  assert.equal(await sheets(), 0);
  assert.equal(await page.evaluate(() => !!getClient('c1').program), false);
  // Save saves without a question; the saved program opened again and left alone closes at once
  await builder(page);
  await addN(page, 263);
  await page.click('[data-act=progSave]'); await settle();
  assert.equal(await sheets(), 0);
  assert.equal((await items(page)).length, 1);
  await builder(page);
  await page.fill('#prog-q', 'bridge'); await page.waitForTimeout(250);      // searching the catalogue is not a change
  await page.goBack(); await settle();
  assert.equal(await sheets(), 0);
  // a changed dose or a changed advice line is a change; Cancel stays immediate
  await builder(page);
  await page.click('.dosebtn >> nth=0'); await page.waitForTimeout(200);
  await step(page, 0, 'sets', -1);
  await page.keyboard.press('Escape'); await settle();
  assert.equal(await sheets(), 2);
  await page.click('#leave-ask [data-act=close]'); await settle();
  await page.click('.modal .sheet-actions [data-act=close]'); await settle();
  assert.equal(await sheets(), 0);
  assert.equal((await items(page))[0].dose, '3 × 12', 'nothing was saved');
  await builder(page);
  await page.fill('#prog-note', 'Ice 15 min after');
  await page.goBack(); await settle();
  assert.equal(await sheets(), 2);
  await page.click('[data-act=dropSheet]'); await settle(); await settle();
  assert.equal(await page.evaluate(() => getClient('c1').program.note), '');
  assert.deepEqual(errors, []);
  await ctx.close();
});
