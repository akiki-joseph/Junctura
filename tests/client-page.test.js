// The client exercise page: the therapist sends it, the client opens it, ticks exercises and
// runs a guided session, and the therapist sees the ticked days.
// Also here: the dose the client reads is the dose the therapist wrote, the page in six languages,
// and what the page does with a link or a program it cannot trust.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { ROOT, SITE, getBrowser, openApp, signUp, fakeServer, closeBrowser } = require('./helpers');

// the website as the publishing workflow puts it together (.github/workflows/site.yml)
let site;
before(() => {
  site = fs.mkdtempSync(path.join(os.tmpdir(), 'junctura-site-'));
  fs.cpSync(SITE, site, { recursive: true });
  for (const f of ['anim.js', 'exercises.js']) fs.copyFileSync(path.join(ROOT, 'www', f), path.join(site, f));
  fs.cpSync(path.join(ROOT, 'www', 'fonts'), path.join(site, 'fonts'), { recursive: true });
  fs.writeFileSync(path.join(site, 'config.js'), "window.PD_CONFIG={supabaseUrl:'https://x.supabase.co',supabaseKey:'k'}");
});
after(async () => { await closeBrowser(); fs.rmSync(site, { recursive: true, force: true }); });

test('send, open, tick, guided session, and the therapist sees the days', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await page.evaluate(() => {
    window.__opened = []; window.open = u => { window.__opened.push(u); return {}; };
    S.settings.onboarded = true; S.settings.docName = 'Karim Haddad'; S.settings.docTitle = 'Physiotherapist'; S.settings.docPhone = '70 123 456';
    const n = k => EX_ALL.find(r => r[5] === k)[0];
    S.clients.push({ id: 'c-maya', name: 'Maya Khoury', phone: '71 222 333', program: { items: [{ n: n('bridge'), name: 'Bridge', dose: '3 × 12' }, { n: n('heelRaise'), name: 'Heel raise', dose: '2 × 15' }, { n: n('plank'), name: 'Plank', dose: '3 × 20 s' }, { name: 'Walk 20 minutes', dose: '1 × 20 min' }], freq: 'Every day', note: 'Ice 15 minutes after.', at: today() } });
    save(); go('client-c-maya');
  });
  await page.waitForTimeout(600);
  await page.click('[data-act=progSend]');
  await page.waitForTimeout(800);
  const opened = await page.evaluate(() => window.__opened[0] || '');
  assert.match(opened, /^https:\/\/wa\.me\/96171222333\?text=/);
  const text = decodeURIComponent(opened.split('text=')[1]);
  const token = (text.match(/https:\/\/site\.example\/p\/#t=([A-Za-z0-9]{24})/) || [])[1];
  assert.ok(token, 'the message carries the page link');
  const row = (await fakeServer(page)).shares[token];
  assert.equal(row.data.who, 'Maya');
  assert.equal(row.data.items.length, 4);

  // the client's phone
  const cctx = await (await getBrowser()).newContext({ viewport: { width: 390, height: 844 } });
  const rpc = [];
  await cctx.route('https://x.supabase.co/rest/v1/rpc/*', async r => {
    const u = r.request().url(), body = JSON.parse(r.request().postData() || '{}'); rpc.push({ fn: u.split('/').pop(), body });
    if (u.endsWith('get_shared_program')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify(body.p_token === token ? { ...row.data, done: row.done } : null) });
    return r.fulfill({ status: 204, body: '' });
  });
  const c = await cctx.newPage(); const cerr = []; c.on('pageerror', e => cerr.push(e.message));
  await c.goto(`file://${site}/p/index.html#t=${token}`);
  await c.waitForTimeout(1200);
  assert.match((await c.textContent('h1')).replace(/\s+/g, ' '), /Hi Maya,\s*your home exercises/);
  assert.equal(await c.$$eval('.card', a => a.length), 4);
  assert.deepEqual(await c.$$eval('.card .chips .chip:first-child', a => a.map(x => x.textContent)), ['3 sets × 12 reps', '2 sets × 15 reps', '3 × 20 seconds', '20 minutes']);
  await c.click('.card[data-i="0"] .mark');
  await c.waitForTimeout(300);
  assert.equal(await c.textContent('#ring b'), '1/4');
  const mark = rpc.filter(x => x.fn === 'mark_program_done').pop();
  assert.deepEqual(mark.body.p_items, [0]);
  // how it felt: appears once something is done; the rating goes to the cloud
  assert.match(await c.textContent('#feel'), /How did it feel today/);
  await c.click('#feel [data-feel="3"]');
  await c.waitForTimeout(200);
  assert.equal(await c.getAttribute('#feel [data-feel="3"]', 'aria-pressed'), 'true');
  assert.deepEqual(rpc.filter(x => x.fn === 'rate_program_day').pop().body.p_pain, 3);

  await c.click('#go');
  await c.waitForTimeout(3700);
  assert.equal(await c.textContent('.play .of'), '2/4', 'starts at the first exercise not done yet');
  assert.match(await c.textContent('#pbig'), /^1/, 'counts a rep per movement');
  await c.click('[data-a=setdone]');
  await c.waitForTimeout(400);
  assert.match(await c.textContent('.rest h2'), /Set 2 of 2/);
  await c.click('[data-a=skiprest]');
  await c.click('[data-a=next]');
  await c.waitForTimeout(300);
  assert.equal(await c.textContent('#pbig'), '0:20', 'holds are timed');
  await c.click('[data-a=next]'); await c.click('[data-a=next]');
  await c.waitForTimeout(300);
  assert.ok(await c.$('.rest h2'));
  await c.click('[data-a=close]');

  await c.goto(`file://${site}/p/index.html`);
  await c.waitForTimeout(400);
  assert.match(await c.textContent('.msg p'), /needs the link/);
  assert.deepEqual(cerr, []);
  await cctx.close();

  // back in the app
  await page.evaluate(t => { const s = JSON.parse(localStorage.getItem('fakeServer')); s.shares[t].done = { [today()]: [0, 1], [addDays(today(), -2)]: [0] }; s.shares[t].feedback = { [addDays(today(), -2)]: 5, [today()]: 3 }; localStorage.setItem('fakeServer', JSON.stringify(s)); for (const k in ADH) delete ADH[k]; render(); }, token);
  await page.waitForTimeout(500);
  assert.match(await page.textContent('.adh'), /Done on 2 of the last 7 days/);
  assert.match(await page.textContent('.adh'), /Pain after exercising 3\/10 today ↓ from 5/);

  // deleting the client takes the page down
  await page.evaluate(() => ACT.deleteClient({ dataset: { id: 'c-maya' } }));
  await page.waitForTimeout(300);
  await page.click('#modal-root .btn.bad');
  await page.waitForTimeout(500);
  assert.equal((await fakeServer(page)).shares[token], undefined);
  assert.deepEqual(errors, []);
  await ctx.close();
});

// ---------- helpers for the tests below: a client's phone opening a link ----------
const enc = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const num = k => { const w = {}; new Function('window', fs.readFileSync(path.join(ROOT, 'www', 'exercises.js'), 'utf8'))(w); return w.EX_ALL.find(r => r[5] === k)[0]; };
const program = (items, more = {}) => ({ v: 1, who: 'Maya', by: 'Karim Haddad', title: 'Physiotherapist', tel: '96170123456', freq: 'Every day', note: '', at: '2026-12-10', items, ...more });
// opts.cloud: what the cloud answers for the token "tokentokentokentoken1234"; otherwise the program rides in the link (#d=)
async function client(data, opts = {}) {
  const ctx = await (await getBrowser()).newContext({ viewport: { width: 390, height: 844 }, locale: opts.locale || 'en-US' });
  const rpc = [];
  await ctx.route('https://x.supabase.co/rest/v1/rpc/*', r => {
    rpc.push(r.request().url().split('/').pop());
    return r.request().url().endsWith('get_shared_program') ? r.fulfill({ contentType: 'application/json', body: JSON.stringify(opts.cloud ? data : null) }) : r.fulfill({ status: 204, body: '' });
  });
  if (opts.init) await ctx.addInitScript(opts.init);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`file://${opts.site || site}/p/index.html#` + (opts.hash != null ? opts.hash : opts.cloud ? 't=tokentokentokentoken1234' : 'd=' + enc(data)));
  await page.waitForTimeout(opts.wait || 700);
  return { ctx, page, errors, rpc };
}
const chipsOf = page => page.$$eval('.card .chips', a => a.map(x => [...x.children].map(c => c.textContent)));

test('the dose the client reads is what the therapist wrote, unless every word of it was understood', async () => {
  const n = num('bridge');
  const cases = [
    // the strings the old page misread
    ['10 reps, 5 second hold', ['10 reps', 'Hold 5 seconds']],
    ['10 × 5 s', ['10 × 5 seconds']],
    ['hold 30 seconds x 3', ['3 × 30 seconds']],
    ['3 sets of 12', ['3 sets × 12 reps']],
    ['2 x 8-12', ['2 x 8-12']],
    ['6 times a day', ['6 times a day']],
    // understood in full
    ['3 × 12', ['3 sets × 12 reps']], ['3 X 12', ['3 sets × 12 reps']], ['2x15 reps', ['2 sets × 15 reps']], ['10 reps', ['10 reps']], ['1 rep', ['1 rep']],
    ['3x30s', ['3 × 30 seconds']], ['30 sec x 3', ['3 × 30 seconds']], ['90 s', ['90 seconds']], ['1 × 20 min', ['20 minutes']], ['5 min', ['5 minutes']],
    ['3 x 10, 5 s hold', ['3 sets × 10 reps', 'Hold 5 seconds']], ['10 x 5 sec hold', ['10 reps', 'Hold 5 seconds']], ['3 sets x 10 reps with a 5 second hold', ['3 sets × 10 reps', 'Hold 5 seconds']],
    ['3 x 12 each side', ['3 sets × 12 reps', 'Each side']], ['12 reps per leg', ['12 reps', 'Each side']],
    // anything else stays word for word
    ['10 reps left', ['10 reps left']], ['3 x 12 with the red band', ['3 x 12 with the red band']], ['2-3 x 10', ['2-3 x 10']], ['12 reps, slowly', ['12 reps, slowly']],
    ['Until tired', ['Until tired']], ['999 x 999', ['999 x 999']], ['3 séries de 12', ['3 sets × 12 reps']], ['', ['As shown']],
  ];
  const { ctx, page, errors } = await client(program(cases.map(c => ({ n, d: c[0] }))));
  const got = await chipsOf(page);
  cases.forEach((c, i) => assert.deepEqual(got[i], c[1], `"${c[0]}"`));
  await ctx.close();

  // the structured dose from the app wins over the text; the text alone still works (old links)
  const rx = await client(program([
    { n, d: '3 × 10, hold 5 s, left', rx: { sets: 3, reps: 10, hold: 5, side: 'L', perDay: 2, note: 'Use the red band.' } },
    { n, d: '2 × 30 s', rx: { sets: 2, secs: 30, side: 'both', perDay: 1 } },
    { n, d: '10 × 5 s hold', rx: { hold: 20 } },
    { n, d: 'Until tired', rx: { side: 'R', perDay: 3 } },
    { n, d: '3 × 12', rx: { sets: 'many', reps: -4, hold: 1e9, side: '<b>', perDay: 99, note: 7 } },
    { name: 'Walk', d: '1 × 20 min', rx: null },
  ]));
  assert.deepEqual(await chipsOf(rx.page), [
    ['3 sets × 10 reps', 'Hold 5 seconds', 'Left side', 'Twice a day'],
    ['2 × 30 seconds', 'Each side', 'Once a day'],
    ['20 seconds'],
    ['Until tired', 'Right side', '3 times a day'],
    ['3 sets × 12 reps'],
    ['20 minutes'],
  ]);
  assert.equal(await rx.page.textContent('.card[data-i="0"] .rxnote'), 'Use the red band.');
  assert.deepEqual(errors.concat(rx.errors), []);
  await rx.ctx.close();
});

test('guided session: reps with a hold, words it cannot count, short holds, and seconds that stay seconds', async () => {
  const n = num('bridge');
  const { ctx, page, errors } = await client(program([{ n, d: '2 reps, 1 second hold' }, { n, d: '2 x 8-12' }, { n, d: '10 × 5 s' }, { n, d: '1 × 20 s' }]));
  await page.click('#go');
  // each rep: into position, hold for the seconds, out again
  await page.waitForTimeout(600);
  assert.equal(await page.textContent('#pset'), 'Rep 1 of 2');
  assert.equal(await page.textContent('#pbig'), '0:01');
  assert.equal(await page.textContent('#pstep'), 'Move slowly');
  await page.waitForTimeout(1400);
  assert.equal(await page.textContent('#pstep'), 'Pause', 'the hold is named while it lasts');
  assert.ok(await page.$('#pstep.hold'));
  await page.waitForTimeout(2600);
  assert.equal(await page.textContent('#pset'), 'Rep 2 of 2', 'the first rep is counted after its hold');
  assert.equal(await page.$('.rest'), null, 'one rep does not end the exercise');
  await page.waitForTimeout(4400);
  assert.match(await page.textContent('.rest h2'), /Next exercise/, 'the exercise ends after the last rep');
  assert.equal(await page.textContent('#ring b'), '1/4');
  await page.click('[data-a=skiprest]');

  // a dose the page cannot count: the therapist's words, a plain count, and no ending by itself
  await page.waitForTimeout(3700);
  assert.equal(await page.textContent('.play .of'), '2/4');
  assert.equal(await page.textContent('#pset'), '2 x 8-12');
  assert.equal(await page.textContent('#pbig'), '1');
  await page.waitForTimeout(3300);
  assert.equal(await page.textContent('#pbig'), '2');
  assert.equal(await page.$('.rest'), null, 'nothing finishes by itself');
  assert.equal(await page.textContent('#ring b'), '1/4');
  await page.click('[data-a=setdone]');
  await page.waitForTimeout(200);
  assert.equal(await page.textContent('#ring b'), '2/4', 'the client says when it is done');
  await page.click('[data-a=skiprest]');

  // ten holds of five seconds: the pause between them is five seconds, not thirty
  await page.waitForTimeout(200);
  assert.equal(await page.textContent('#pset'), '1 of 10');
  assert.equal(await page.textContent('#pbig'), '0:05');
  await page.click('[data-a=setdone]');
  await page.waitForTimeout(200);
  assert.match(await page.textContent('.rest h2'), /2 of 10 next/);
  assert.equal(await page.textContent('#restnum'), '5');
  await page.click('[data-a=skiprest]');
  await page.click('[data-a=next]');

  // slow motion slows the figure, not the clock
  await page.waitForTimeout(200);
  assert.equal(await page.textContent('#pbig'), '0:20');
  await page.click('[data-a=slow]');
  await page.waitForTimeout(2300);
  assert.match(await page.textContent('#pbig'), /^0:1[78]$/);
  // paused means paused
  await page.click('[data-a=pause]');
  const at = await page.textContent('#pbig');
  await page.waitForTimeout(1500);
  assert.equal(await page.textContent('#pbig'), at);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('guided session: "each side" is done on both sides before the exercise is ticked', async () => {
  // Runs one exercise of a two-exercise program on a clock the test moves, skipping every rest. Returns
  // the seconds of exercise until it was ticked, the titles of the rests, what the counter line said,
  // and the number of holds (for doses with a hold).
  const run = async (item, lang = 'en') => {
    const ctx = await (await getBrowser()).newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' });
    await ctx.clock.install();
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`file://${site}/p/index.html#d=` + enc(program([item, { name: 'Walk', d: 'as told' }], { lang })));
    await page.clock.runFor(1200);
    await page.click('#go'); await page.clock.runFor(200);
    const out = { active: 0, rests: [], lines: [], holds: 0, steps: [], ticked: false };
    let holding = false;
    for (let k = 0; k < 1200 && !out.ticked; k++) {
      await page.clock.fastForward(250);   // one frame of the session per quarter second: it counts time, not frames
      const st = await page.evaluate(() => { const q = s => document.querySelector('.play ' + s); const tx = s => (q(s) ? q(s).textContent.trim() : '');
        return { rest: tx('#restbox h2'), line: tx('#pset'), step: tx('#pstep'), hold: !!q('#pstep.hold'), ring: document.querySelector('#ring b').textContent }; });
      if (st.ring.startsWith('1/')) { out.ticked = true; break; }
      if (st.rest) { out.rests.push(st.rest); holding = false; await page.click('[data-a=skiprest]'); await page.clock.fastForward(20); continue; }
      out.active += .25;
      if (st.hold && !holding) out.holds++;
      holding = st.hold;
      for (const [list, v] of [[out.lines, st.line.replace(/^Rep \d+ of \d+ · /, '')], [out.steps, st.step]]) if (v && !list.includes(v)) list.push(v);
    }
    assert.deepEqual(errors, []);
    await ctx.close();
    return out;
  };
  const near = (got, want, what) => assert.ok(Math.abs(got - want) <= 2, `${what}: ${got} seconds of exercise, expected about ${want}`);
  const stretch = num('ham'), oneSided = num('sideAbd'), alternating = num('birdDog');

  // a stretch at the catalogue's usual dose with "Each side": three holds, the other side, three more
  let r = await run({ n: stretch, d: '3 × 30 s, each side', rx: { sets: 3, secs: 30, side: 'both' } });
  assert.ok(r.ticked);
  near(r.active, 180, '3 × 30 s each side');
  assert.deepEqual(r.rests, ['2 of 3 next', '3 of 3 next', 'Now the other side', '2 of 3 next', '3 of 3 next']);
  assert.deepEqual(r.lines, ['1 of 3 · Side 1 of 2', '2 of 3 · Side 1 of 2', '3 of 3 · Side 1 of 2', '1 of 3 · Side 2 of 2', '2 of 3 · Side 2 of 2', '3 of 3 · Side 2 of 2']);
  // the same written as words by an older copy of the app
  r = await run({ n: stretch, d: '2 x 3 s each leg' });
  near(r.active, 12, '2 x 3 s each leg');
  assert.deepEqual(r.rests, ['2 of 2 next', 'Now the other side', '2 of 2 next']);

  // reps with a hold: every rep on one side, then every rep on the other
  r = await run({ n: oneSided, d: '10 × 5 s hold, each side', rx: { reps: 10, hold: 5, side: 'both' } });
  assert.equal(r.holds, 20, 'ten holds a side');
  assert.deepEqual(r.rests, ['Now the other side']);
  assert.deepEqual(r.lines, ['Side 1 of 2', 'Side 2 of 2']);
  // counted reps on a figure that shows one side: twice the reps of the same dose without "each side"
  r = await run({ n: oneSided, d: '2 × 2, each side', rx: { sets: 2, reps: 2, side: 'both' } });
  assert.deepEqual(r.rests, ['Set 2 of 2 next', 'Now the other side', 'Set 2 of 2 next']);
  assert.deepEqual(r.lines, ['Set 1 of 2 · Side 1 of 2', 'Set 2 of 2 · Side 1 of 2', 'Set 1 of 2 · Side 2 of 2', 'Set 2 of 2 · Side 2 of 2']);
  const eight = r.active;
  r = await run({ n: oneSided, d: '2 × 2', rx: { sets: 2, reps: 2 } });
  assert.deepEqual([r.rests, r.lines], [['Set 2 of 2 next'], ['Set 1 of 2', 'Set 2 of 2']]);
  near(eight, 2 * r.active, 'counted reps each side');

  // a figure that alternates sides by itself: one counted rep is already both sides, so nothing is doubled
  r = await run({ n: alternating, d: '2 reps each side', rx: { sets: 1, reps: 2, side: 'both' } });
  assert.deepEqual([r.rests, r.lines], [[], ['Reps · Each side']]);
  const two = r.active;
  r = await run({ n: alternating, d: '2 reps', rx: { sets: 1, reps: 2 } });
  near(two, r.active, 'an alternating figure, with and without "each side"');
  // ...and with a hold, one rep is one hold on each side, named on the screen
  r = await run({ n: alternating, d: '2 × 1 s hold', rx: { reps: 2, hold: 1 } });
  assert.equal(r.holds, 4, 'two holds a side');
  assert.deepEqual([r.rests, r.lines], [[], ['Each side']]);
  assert.ok(r.steps.some(x => / · other side$/.test(x)), 'the second hold of a rep says it is the other side');

  // one named side stays one side
  r = await run({ n: stretch, d: '2 × 3 s, left', rx: { sets: 2, secs: 3, side: 'L' } });
  near(r.active, 6, '2 × 3 s, left side');
  assert.deepEqual([r.rests, r.lines], [['2 of 2 next'], ['1 of 2 · Left side', '2 of 2 · Left side']]);
  r = await run({ n: oneSided, d: '2 × 1 s hold, right', rx: { reps: 2, hold: 1, side: 'R' } });
  assert.equal(r.holds, 2);
  assert.deepEqual([r.rests, r.lines], [[], ['Right side']]);

  // the words exist in all six languages, and Arabic says them in Arabic
  const src = fs.readFileSync(path.join(SITE, 'p', 'index.html'), 'utf8');
  for (const key of ['sideNext', 'sideOf']) assert.equal(src.split(`${key}:'`).length - 1, 6, `${key} is not in all six languages`);
  r = await run({ n: stretch, d: '2 × 2 s', rx: { sets: 2, secs: 2, side: 'both' } }, 'ar');
  assert.ok(r.rests.includes('الآن الجانب الآخر'));
  assert.ok(r.lines.every(x => !/[A-Za-z{}]/.test(x)), 'no English and no unfilled placeholder in the counter line: ' + r.lines.join(' | '));
});

test('the page speaks the language the therapist chose: six languages, right to left for Arabic', async () => {
  const n = num('bridge');
  const items = [{ n, d: '3 × 12' }, { n, d: 'Avec élastique rouge', rx: { sets: 2, reps: 10, hold: 5, side: 'both', perDay: 2 } }, { name: 'Marche', d: '1 × 20 min' }];
  const want = {
    en: { dir: 'ltr', h1: /Hi Maya,\s*your home exercises/, chips: ['3 sets × 12 reps'], go: 'Start today’s exercises', mark: 'Mark as done', safety: /Stop any exercise/, by: 'From Karim Haddad, Physiotherapist · Twice a day' },
    fr: { dir: 'ltr', h1: /Bonjour Maya,\s*voici vos exercices à domicile/, chips: ['3 séries × 12 répétitions'], go: 'Commencer les exercices du jour', mark: 'Marquer comme fait', safety: /Arrêtez tout exercice/, by: 'De la part de Karim Haddad, Physiotherapist · Deux fois par jour' },
    es: { dir: 'ltr', h1: /Hola, Maya:\s*estos son sus ejercicios en casa/, chips: ['3 series × 12 repeticiones'], go: 'Empezar los ejercicios de hoy', mark: 'Marcar como hecho', safety: /Detenga cualquier ejercicio/, by: 'De Karim Haddad, Physiotherapist · Dos veces al día' },
    de: { dir: 'ltr', h1: /Hallo Maya,\s*hier sind Ihre Übungen für zu Hause/, chips: ['3 Sätze × 12 Wiederholungen'], go: 'Heutige Übungen starten', mark: 'Als erledigt markieren', safety: /Brechen Sie jede Übung ab/, by: 'Von Karim Haddad, Physiotherapist · Zweimal täglich' },
    pt: { dir: 'ltr', h1: /Olá, Maya,\s*aqui estão seus exercícios em casa/, chips: ['3 séries × 12 repetições'], go: 'Começar os exercícios de hoje', mark: 'Marcar como feito', safety: /Pare qualquer exercício/, by: 'De Karim Haddad, Physiotherapist · Duas vezes por dia' },
    ar: { dir: 'rtl', h1: /مرحبًا Maya،\s*هذه تمارينك المنزلية/, chips: null, go: 'ابدأ تمارين اليوم', mark: 'تحديد كمُنجَز', safety: /توقف عن أي تمرين/, by: null },
  };
  // English wording that must not be left over in another language (exercise names and cues are a later content project)
  const english = ['Mark as done', 'Start today', 'Stop any exercise', 'Each side', 'Made with', 'Works:', 'Slow', 'Today', 'to go', 'From ', 'updated', 'Message', 'sets', 'reps', 'seconds', 'Twice a day', 'Hold', 'Move slowly'];
  for (const lang of Object.keys(want)) {
    const w = want[lang];
    const { ctx, page, errors } = await client(program(items, { lang, freq: 'Twice a day', note: 'Glace 15 minutes.' }), { cloud: true });
    const html = await page.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir, title: document.title }));
    assert.equal(html.lang, lang); assert.equal(html.dir, w.dir);
    assert.match((await page.textContent('h1')).replace(/\s+/g, ' '), w.h1);
    assert.equal((await page.textContent('#go')).trim(), w.go);
    assert.equal((await page.textContent('.card[data-i="0"] .mark')).trim(), w.mark);
    assert.match(await page.textContent('.safety'), w.safety);
    if (w.by) assert.equal(await page.textContent('.hero .by'), w.by);
    const chips = await chipsOf(page);
    if (w.chips) assert.deepEqual(chips[0], w.chips);
    assert.equal(chips[1].length, 4, 'sets and reps, the hold, the side, times a day');
    // numbers, dates and weekday letters come from Intl in that language
    const intl = await page.evaluate(l => ({
      week: [6, 5, 4, 3, 2, 1, 0].map(i => { const d = new Date(); d.setDate(d.getDate() - i); return d.toLocaleDateString(l, { weekday: 'narrow' }); }),
      date: new Date('2026-12-10').toLocaleDateString(l, { day: 'numeric', month: 'short' }), twenty: new Intl.NumberFormat(l, { style: 'unit', unit: 'minute', unitDisplay: 'long' }).format(20), n: new Intl.NumberFormat(l).format(3),
    }), lang);
    assert.deepEqual(await page.$$eval('#week i', a => a.map(x => x.textContent)), intl.week);
    assert.ok((await page.textContent('.foot')).includes(intl.date), `${lang}: the date reads ${intl.date}`);
    assert.deepEqual(chips[2], [intl.twenty]);
    assert.equal(await page.textContent('.card[data-i="2"] .num'), `${intl.n} / ${intl.n}`);
    const body = await page.evaluate(() => { const c = document.body.cloneNode(true); c.querySelectorAll('h2,.cue,.note,.hero .by b,script,style').forEach(x => x.remove()); return c.textContent; });
    if (lang !== 'en') for (const e of english) assert.ok(!body.includes(e), `${lang}: "${e}" is still in English`);
    assert.ok(!/\{\w+\}/.test(body), `${lang}: an unfilled placeholder is showing`);
    // the guided session, and the finish screen, in the same language
    await page.click('#go');
    await page.waitForTimeout(300);
    const play = await page.textContent('.play');
    if (lang !== 'en') for (const e of ['Set ', 'Reps', 'Done', 'Rest']) assert.ok(!play.replace(await page.textContent('.play .info'), '').includes(e), `${lang}: the session says "${e}"`);
    await page.click('[data-a=next]'); await page.click('[data-a=next]'); await page.click('[data-a=next]');
    await page.waitForTimeout(200);
    assert.ok(!/\{\w+\}/.test(await page.textContent('.play')));
    if (lang === 'fr') assert.match(await page.textContent('.play'), /Séance terminée.*Exercices faits : 0 sur 3\. Bravo, Maya\..*Dire à Karim comment cela s’est passé/s);
    // ...and with one exercise done: the count never stands in front of a plural it does not fit ("1 exercices faits")
    if (lang === 'fr') {
      await page.click('[data-a=close]');
      await page.click('.card[data-i="0"] .mark');
      await page.click('#go');
      for (let i = 0; i < 4 && !/Séance terminée/.test(await page.textContent('.play')); i++) await page.click('[data-a=next]');
      assert.match(await page.textContent('.play'), /Exercices faits : 1 sur 3\. Bravo, Maya\./);
    }
    assert.deepEqual(errors, [], lang);
    await ctx.close();
  }

  // Arabic lays out right to left: the counter pill sits at the right, the done badge at the left
  const ar = await client(program(items, { lang: 'ar' }));
  const box = await ar.page.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); const st = r('.card .stage'); document.querySelector('.card .done-badge').hidden = false; return { num: st.right - r('.card .num').right, badge: r('.card .done-badge').left - st.left, tools: r('.card .tools').left - st.left, cap: st.right - r('.card .step').right, scroll: document.documentElement.scrollWidth - innerWidth }; });
  assert.equal(Math.round(box.num), 12); assert.equal(Math.round(box.badge), 12); assert.equal(Math.round(box.tools), 12); assert.equal(Math.round(box.cap), 12);
  assert.ok(box.scroll <= 0, 'nothing sticks out sideways');
  // exercise names and the therapist's own words keep their own direction
  assert.equal(await ar.page.$eval('.card h2', e => getComputedStyle(e).direction), 'ltr');
  assert.deepEqual(ar.errors, []);
  await ar.ctx.close();
});

// The caption under a figure changes while it plays ("Langsam bewegen · andere Seite"). Beside a long one the speed button
// used to be squeezed until its one word broke in the middle ("Langsa/m"). The caption is what wraps; the button never does.
test('the speed button keeps its word on one line beside a long caption, on a narrow phone, in every language', async () => {
  const w = {}; new Function('window', fs.readFileSync(path.join(ROOT, 'www', 'exercises.js'), 'utf8'))(w);
  const items = [...new Set(w.EX_ALL.map(r => r[5]).filter(Boolean))].slice(0, 6).map(k => ({ n: num(k), d: 'x', rx: { sets: 2, reps: 10, side: 'both' } }));
  for (const lang of ['de', 'fr', 'pt', 'es', 'en', 'ar']) {
    const { ctx, page, errors } = await client(program(items, { lang }), { wait: 300 });
    for (const width of [360, 320]) {
      await page.setViewportSize({ width, height: 640 });
      const r = await page.evaluate(() => new Promise(done => {
        const btns = [...document.querySelectorAll('.chipbtn')], step = document.querySelector('.card .cap .step'), was = step.textContent;
        // one line: the button beside a caption of one letter; then beside a caption too long for any phone
        step.textContent = 'x'; const line = btns[0].offsetHeight;
        step.textContent = 'Gleichmäßigen Rhythmus halten · andere Seite · ' + was; const forced = btns[0].offsetHeight, stepLines = Math.round(step.offsetHeight / line);
        step.textContent = was;
        // and as the figures really play, for a second and a half
        let max = 0; const t0 = performance.now();
        (function look() { for (const b of btns) max = Math.max(max, b.offsetHeight); if (performance.now() - t0 < 1500) requestAnimationFrame(look); else done({ n: btns.length, line, forced, stepLines, max, wide: document.documentElement.scrollWidth > innerWidth, inside: btns.every(b => { const a = b.getBoundingClientRect(), s = b.closest('.stage').getBoundingClientRect(); return a.left >= s.left && a.right <= s.right; }) }); })();
      }));
      assert.equal(r.n, 6, 'every figure has its speed button');
      assert.ok(r.line > 20 && r.line < 36, `one line is about 31px (${r.line})`);
      assert.equal(r.forced, r.line, `${lang} ${width}: beside a long caption the button is still one line high`);
      assert.ok(r.stepLines >= 2, `${lang} ${width}: the long caption is what wraps`);
      assert.equal(r.max, r.line, `${lang} ${width}: and it stays so while the figures play`);
      assert.ok(!r.wide && r.inside, `${lang} ${width}: nothing sticks out of the picture or the page`);
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('a link sent before the app knew languages stays in English; the voice reads in the page’s language', async () => {
  const n = num('bridge');
  const old = program([{ n, d: '3 × 12' }]);   // no lang: sent before the app knew languages
  // Those pages were English, with English exercise names, cues and advice from the therapist: they stay
  // English whatever the phone speaks, stored in the cloud or carried in the link
  for (const cloud of [true, false]) for (const locale of ['ar-LB', 'fr-FR']) {
    const was = await client(old, { locale, cloud });
    assert.deepEqual(await was.page.evaluate(() => [document.documentElement.lang, document.documentElement.dir]), ['en', 'ltr'], `${locale}, ${cloud ? 'stored page' : 'program in the link'}`);
    assert.deepEqual((await chipsOf(was.page))[0], ['3 sets × 12 reps']);
    assert.match(await was.page.textContent('h1'), /Hi Maya,\s*your home exercises/);
    assert.equal((await was.page.textContent('#go')).trim(), 'Start today’s exercises');
    assert.deepEqual(was.errors, []);
    await was.ctx.close();
  }
  const fake = () => {
    window.__said = [];
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, speak(u) { window.__said.push({ text: u.text, lang: u.lang, voice: u.voice && u.voice.name }); }, getVoices: () => [{ name: 'Alice', lang: 'en-US' }, { name: 'Amélie', lang: 'fr_CA' }, { name: 'Thomas', lang: 'fr-FR' }] } });
  };
  const fr = await client({ ...old, lang: 'fr' }, { locale: 'fr-CA', init: fake });
  // the therapist's choice wins over the phone's language; a language the page does not have is English
  const de = await client({ ...old, lang: 'de' }, { locale: 'fr-FR' });
  assert.equal(await de.page.evaluate(() => document.documentElement.lang), 'de');
  await de.ctx.close();
  const ja = await client({ ...old, lang: 'xx' }, { locale: 'ja-JP' });
  assert.equal(await ja.page.evaluate(() => document.documentElement.lang), 'en');
  assert.deepEqual((await chipsOf(ja.page))[0], ['3 sets × 12 reps']);
  await ja.ctx.close();
  // only what is shown before a program is open follows the phone: the message for a page that cannot open
  const none = await client(null, { locale: 'es-MX', hash: '' });
  assert.match(await none.page.textContent('.msg'), /No se puede abrir este programa.*Esta página se abre con el enlace/s);
  assert.deepEqual(fr.errors.concat(de.errors, ja.errors, none.errors), []);
  await none.ctx.close();
});

test('a translated exercise catalogue is used when one is published, and only then', async () => {
  const n = num('bridge');
  const tr = fs.mkdtempSync(path.join(os.tmpdir(), 'junctura-site-fr-'));
  fs.cpSync(site, tr, { recursive: true });
  fs.writeFileSync(path.join(tr, 'exercises.fr.js'), `window.EX_L10N=window.EX_L10N||{};window.EX_L10N.fr={${n}:['Pont fessier','Serrez les fessiers et soulevez le bassin.']};`);
  const items = [{ n, d: '3 × 12' }, { n: num('plank'), d: '3 × 20 s' }];
  // the file alone is not loaded: the list of published catalogues says which exist
  const off = await client(program(items, { lang: 'fr' }), { site: tr });
  assert.notEqual(await off.page.textContent('.card[data-i="0"] h2'), 'Pont fessier');
  await off.ctx.close();
  fs.writeFileSync(path.join(tr, 'exercise-langs.js'), "window.EX_LANGS=['fr'];");
  const on = await client(program(items, { lang: 'fr' }), { site: tr });
  assert.equal(await on.page.textContent('.card[data-i="0"] h2'), 'Pont fessier');
  assert.equal(await on.page.textContent('.card[data-i="0"] .cue'), 'Serrez les fessiers et soulevez le bassin.');
  assert.match(await on.page.textContent('.card[data-i="1"] h2'), /plank/i, 'an exercise the catalogue does not have keeps its English name');
  // another language does not load it; a list that names a missing file does no harm
  const es = await client(program(items, { lang: 'es' }), { site: tr });
  assert.notEqual(await es.page.textContent('.card[data-i="0"] h2'), 'Pont fessier');
  fs.writeFileSync(path.join(tr, 'exercise-langs.js'), "window.EX_LANGS=['fr','de'];");
  const de = await client(program(items, { lang: 'de' }), { site: tr });
  assert.equal(await de.page.$$eval('.card', a => a.length), 2);
  assert.deepEqual(off.errors.concat(on.errors, es.errors, de.errors), []);
  await on.ctx.close(); await es.ctx.close(); await de.ctx.close();
  fs.rmSync(tr, { recursive: true, force: true });
  // the publishing workflow lists the catalogues it finds
  const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'site.yml'), 'utf8');
  assert.match(yml, /exercise-langs\.js/);
  assert.match(fs.readFileSync(path.join(SITE, 'exercise-langs.js'), 'utf8'), /window\.EX_LANGS=\[\];/);
});

test('a link or a program the page cannot trust: nothing runs, nothing breaks, nobody is steered to a stranger', async () => {
  const n = num('bridge');
  const evil = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>';
  // a link that carries its own program could be written by anyone
  const d = await client(program([{ n, d: evil }, { name: evil, d: '3 × 12', rx: { note: evil, side: evil } }], { who: evil + ' Maya', by: evil, title: evil, note: evil, freq: evil, tel: '96170123456' }));
  assert.equal(await d.page.evaluate(() => window.__pwned), undefined);
  assert.equal(await d.page.$('#app img, #app script, #app iframe'), null, 'text stays text');
  assert.match(await d.page.textContent('.direct'), /carried inside the link itself\. Junctura cannot confirm who sent it/);
  assert.equal(await d.page.$('a[href*="wa.me"]'), null, 'no button to message a number that came with the link');
  assert.equal(await d.page.$$eval('a[href]', a => a.length), 0);
  await d.page.click('.card[data-i="0"] .mark');
  await d.page.waitForTimeout(200);
  assert.doesNotMatch(await d.page.textContent('#feel'), /sees it/, 'a rating on such a link reaches nobody, and the page does not say it does');
  assert.deepEqual(d.rpc, [], 'and nothing is sent anywhere');
  await d.ctx.close();

  // far too long
  const long = await client(program(Array.from({ length: 300 }, () => ({ name: 'N'.repeat(5000), d: 'D'.repeat(5000), rx: { note: 'R'.repeat(5000) } })), { who: 'W'.repeat(5000), by: 'B'.repeat(5000), note: 'T'.repeat(9000), freq: 'F'.repeat(900) }), { hash: 'd=' + enc(program(Array.from({ length: 20 }, () => ({ name: 'N'.repeat(500), d: 'D'.repeat(500), rx: { note: 'R'.repeat(900) } })), { who: 'W'.repeat(500), by: 'B'.repeat(500), note: 'T'.repeat(9000), freq: 'F'.repeat(900) })) });
  const len = await long.page.evaluate(() => ({ h1: document.querySelector('h1').textContent.length, by: document.querySelector('.by').textContent.length, note: document.querySelector('.note').textContent.length, name: document.querySelector('.card h2').textContent.length, chip: document.querySelector('.chip').textContent.length, rx: document.querySelector('.rxnote').textContent.length, wide: document.documentElement.scrollWidth - innerWidth }));
  assert.ok(len.h1 < 120 && len.by < 200 && len.note <= 1500 && len.name <= 80 && len.chip <= 120 && len.rx <= 200, JSON.stringify(len));
  assert.ok(len.wide <= 0, 'long words do not push the page sideways');
  await long.ctx.close();
  const many = await client(program(Array.from({ length: 300 }, (_, i) => ({ name: 'Exercise ' + i, d: '3 × 12' }))));
  assert.equal(await many.page.$$eval('.card', a => a.length), 60);
  await many.ctx.close();

  // links that are not a program at all end on the plain message, never on "Loading"
  for (const hash of ['d=' + enc({ items: 'nope' }), 'd=' + enc({ who: 'Maya' }), 'd=' + enc([1, 2]), 'd=' + enc('text'), 'd=' + enc(null), 'd=%%%', 'd=AAAA', 'd=' + 'A'.repeat(130000)]) {
    const bad = await client(null, { hash, wait: 400 });
    assert.match(await bad.page.textContent('.msg'), /Can’t open this program.*This link is incomplete\. Ask your therapist to send it again\./s, hash.slice(0, 30));
    assert.deepEqual(bad.errors, []);
    await bad.ctx.close();
  }
  for (const hash of ['t=short', 't=<script>alert(1)</script>', 't=../../etc/passwd', 'x=1']) {
    const bad = await client(null, { hash, wait: 400 });
    assert.match(await bad.page.textContent('.msg'), /needs the link your therapist sent you/);
    assert.deepEqual(bad.rpc, [], 'a code that cannot be a code is not sent to the server');
    await bad.ctx.close();
  }

  // the cloud's answer is checked the same way
  const odd = await client({ v: 1, who: { a: 1 }, by: ['x'], title: 7, tel: 'javascript:alert(1)//', freq: null, note: { html: evil }, at: 'yesterday', lang: ['fr'], done: { '2026-12-10': 'all', nope: [0], '2026-12-09': [0, 0, 5, -1, '1', 1.5] }, feedback: { '2026-12-10': 'bad', '2026-12-09': 99 },
    items: [null, 5, 'x', [], { n: 'abc' }, { n: 1e9 }, { n: -3, name: {} }, { n, d: { x: 1 }, rx: 'no' }, { name: 'Walk', d: 7, rx: [1] }, { n: 99998, d: '3 × 12' }] }, { cloud: true });
  assert.deepEqual(odd.errors, []);
  assert.equal(await odd.page.$$eval('.card', a => a.length), 3, 'only items that are items');
  assert.deepEqual(await chipsOf(odd.page), [['As shown'], ['7'], ['3 sets × 12 reps']]);
  assert.equal(await odd.page.textContent('.card[data-i="2"] h2'), 'Exercise 3', 'a catalogue number this page does not know');
  assert.equal(await odd.page.$('a[href]'), null, 'a phone number that is not a number gives no button');
  assert.equal((await odd.page.textContent('h1')).trim(), 'Your home exercises');
  assert.equal(await odd.page.textContent('.hero .by'), 'Every day');
  assert.equal(await odd.page.textContent('.foot'), 'Made with Junctura');
  await odd.page.click('#go'); await odd.page.click('[data-a=next]'); await odd.page.click('[data-a=next]'); await odd.page.click('[data-a=next]');
  assert.deepEqual(odd.errors, []);
  await odd.ctx.close();
  for (const answer of [{ items: {} }, 'hello', 42, [], { who: 'Maya' }]) {
    const bad = await client(answer, { cloud: true, wait: 400 });
    assert.match(await bad.page.textContent('.msg'), /This link is incomplete/);
    assert.deepEqual(bad.errors, []);
    await bad.ctx.close();
  }

  // a real cloud program keeps its message button, and the link is built from digits only
  const ok = await client(program([{ n, d: '3 × 12' }], { tel: '+961 (70) 123-456' }), { cloud: true });
  assert.deepEqual(await ok.page.$$eval('a[href]', a => a.map(x => [x.getAttribute('href'), x.getAttribute('rel'), x.textContent.trim()])), [['https://wa.me/96170123456', 'noopener noreferrer', 'Message Karim']]);
  assert.equal(await ok.page.$('.direct'), null);
  await ok.page.click('.card[data-i="0"] .mark');
  await ok.page.waitForTimeout(200);
  assert.match(await ok.page.textContent('#feel'), /Karim sees it/);
  for (const tel of ['12345', '1'.repeat(16), '', 'abc', { a: 1 }]) {
    const no = await client(program([{ n, d: '3 × 12' }], { tel }), { cloud: true, wait: 400 });
    assert.equal(await no.page.$('a[href]'), null, `no button for ${JSON.stringify(tel)}`);
    await no.ctx.close();
  }
  // what this phone kept from an earlier visit is not trusted either
  await ok.page.evaluate(() => { localStorage.setItem('jx.done.tokentokentokentoken1234', '{"2026-12-01":"x","bad":[0],"' + new Date().toISOString().slice(0, 10) + '":[0,7,"a"]}'); localStorage.setItem('jx.feel.tokentokentokentoken1234', '[1,2]'); localStorage.setItem('jx.voice', '"<b>"'); });
  await ok.page.reload();
  await ok.page.waitForTimeout(600);
  assert.equal(await ok.page.$$eval('.card', a => a.length), 1);
  assert.deepEqual(ok.errors, []);
  await ok.ctx.close();
});

// ---------- a lot of pain: stop for today and reach the therapist ----------
const hurtOf = page => page.evaluate(() => { const q = s => document.querySelector(s), a = q('#feel a[data-hurt]');
  return { hurt: q('#feel .hurt') ? q('#feel .hurt').textContent.trim() : '', feel: q('#feel') ? q('#feel').textContent.replace(/\s+/g, ' ').trim() : '',
    href: a ? a.getAttribute('href') : '', label: a ? a.textContent.trim() : '', rel: a ? a.getAttribute('rel') : '', links: document.querySelectorAll('a[href]').length }; });
const rate = async (page, n) => { await page.click(`#feel [data-feel="${n}"]`); await page.waitForTimeout(150); return hurtOf(page); };

test('a pain rating of 7 or more: the page says to stop for today and message the therapist, and never offers a number that came with the link', async () => {
  const n = num('bridge'), items = [{ n, d: '3 × 12' }];
  const ok = await client(program(items), { cloud: true });
  assert.match(await ok.page.textContent('.safety'), /Stop any exercise that causes sharp pain.*and tell Karim\..*For severe pain that does not ease with rest, chest pain or trouble breathing, get urgent medical care\./s);
  await ok.page.click('.card[data-i="0"] .mark');
  await ok.page.waitForTimeout(200);
  // up to 6: the usual thanks
  let s = await rate(ok.page, 6);
  assert.equal(s.hurt, ''); assert.equal(s.href, ''); assert.match(s.feel, /Thanks\. Karim sees it\. You can change it today\./);
  assert.equal(s.links, 1, 'only the usual message button at the foot');
  // 7, the number the app uses too: no thanks; stop, and message, with the button right there
  s = await rate(ok.page, 7);
  assert.equal(s.hurt, 'That is a lot of pain. Stop the exercises for today and message Karim.');
  assert.doesNotMatch(s.feel, /Thanks/); assert.match(s.feel, /You can change it today\./);
  assert.equal(s.label, 'Message Karim'); assert.equal(s.rel, 'noopener noreferrer');
  assert.equal(s.href, 'https://wa.me/96170123456?text=' + encodeURIComponent('My pain after today’s exercises is 7 out of 10.'));
  assert.equal(await ok.page.getAttribute('#feel .hurt', 'role'), 'alert', 'a screen reader says it when it appears');
  assert.equal(await ok.page.getAttribute('#feel [data-feel="7"]', 'aria-pressed'), 'true');
  s = await rate(ok.page, 10);
  assert.match(decodeURIComponent(s.href), /is 10 out of 10\.$/);
  assert.equal(ok.rpc.filter(x => x === 'rate_program_day').length, 3, 'the rating still goes to the therapist');
  // a slip of the finger can be put right
  s = await rate(ok.page, 2);
  assert.equal(s.hurt, ''); assert.equal(s.href, ''); assert.match(s.feel, /Thanks\./); assert.equal(s.links, 1);
  // nothing sticks out on a small phone
  await rate(ok.page, 9);
  await ok.page.setViewportSize({ width: 320, height: 640 });
  assert.ok(await ok.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#feel a[data-hurt]').getBoundingClientRect().right <= innerWidth));
  // the rating is kept: the same words when the page is opened again
  await ok.page.reload(); await ok.page.waitForTimeout(700);
  assert.match((await hurtOf(ok.page)).hurt, /That is a lot of pain/);
  assert.deepEqual(ok.errors, []);
  await ok.ctx.close();

  // a rating given on another phone arrives with the program
  const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const seen = await client(program(items, { done: { [today]: [0] }, feedback: { [today]: 8 } }), { cloud: true });
  assert.match((await hurtOf(seen.page)).hurt, /That is a lot of pain/);
  await seen.ctx.close();

  // a therapist with no phone number on the page: the words, no button. No name: "your therapist"
  const noTel = await client(program(items, { tel: '' }), { cloud: true });
  await noTel.page.click('.card[data-i="0"] .mark'); await noTel.page.waitForTimeout(200);
  s = await rate(noTel.page, 8);
  assert.equal(s.hurt, 'That is a lot of pain. Stop the exercises for today and message Karim.'); assert.equal(s.links, 0);
  await noTel.ctx.close();
  const noName = await client(program(items, { by: '' }), { cloud: true });
  await noName.page.click('.card[data-i="0"] .mark'); await noName.page.waitForTimeout(200);
  s = await rate(noName.page, 8);
  assert.equal(s.hurt, 'That is a lot of pain. Stop the exercises for today and message your therapist.'); assert.equal(s.label, 'Message your therapist');
  await noName.ctx.close();

  // a link that carries its own program: the warning is shown, but no number that came with the link can be messaged
  const direct = await client(program(items, { tel: '96170123456' }));
  await direct.page.click('.card[data-i="0"] .mark'); await direct.page.waitForTimeout(200);
  s = await rate(direct.page, 9);
  assert.match(s.hurt, /That is a lot of pain\. Stop the exercises for today/);
  assert.equal(s.href, ''); assert.equal(s.links, 0, 'no link of any kind on such a page');
  assert.equal(await direct.page.evaluate(() => document.querySelector('#app').innerHTML.includes('wa.me')), false);
  assert.deepEqual(direct.rpc, [], 'and the rating is sent nowhere');
  assert.deepEqual(direct.errors, []);
  await direct.ctx.close();
});

test('a lot of pain, in the six languages; Arabic right to left', async () => {
  const n = num('bridge');
  const want = {
    fr: { hurt: 'C’est une douleur importante. Arrêtez les exercices pour aujourd’hui et écrivez à Karim.', msg: /^Ma douleur après les exercices d’aujourd’hui est de 8 sur 10\.$/, urgent: /consultez en urgence\.$/, label: 'Écrire à Karim' },
    es: { hurt: 'Es mucho dolor. Deje los ejercicios por hoy y escriba a Karim.', msg: /^Mi dolor después de los ejercicios de hoy es de 8 sobre 10\.$/, urgent: /busque atención médica urgente\.$/, label: 'Escribir a Karim' },
    de: { hurt: 'Das sind starke Schmerzen. Hören Sie für heute mit den Übungen auf und schreiben Sie Karim.', msg: /^Mein Schmerz nach den heutigen Übungen liegt bei 8 von 10\.$/, urgent: /suchen Sie sofort ärztliche Hilfe\.$/, label: 'Nachricht an Karim' },
    pt: { hurt: 'É muita dor. Pare os exercícios por hoje e envie uma mensagem para Karim.', msg: /^Minha dor depois dos exercícios de hoje é 8 de 10\.$/, urgent: /procure atendimento médico de urgência\.$/, label: 'Enviar mensagem para Karim' },
    ar: { hurt: 'هذا ألم شديد. أوقف التمارين لهذا اليوم وراسل Karim.', msg: /^ألمي بعد تمارين اليوم 8 من 10\.$/, urgent: /فاطلب رعاية طبية عاجلة\.$/, label: 'مراسلة Karim' },
  };
  for (const lang of Object.keys(want)) {
    const w = want[lang];
    const { ctx, page, errors } = await client(program([{ n, d: '3 × 12' }], { lang }), { cloud: true });
    await page.click('.card[data-i="0"] .mark'); await page.waitForTimeout(200);
    const s = await rate(page, 8);
    assert.equal(s.hurt, w.hurt, lang); assert.equal(s.label, w.label, lang);
    assert.match(decodeURIComponent(s.href.split('?text=')[1]), w.msg, lang);
    assert.match((await page.textContent('.safety')).trim(), w.urgent, lang);
    const words = s.feel + ' ' + await page.textContent('.safety') + ' ' + decodeURIComponent(s.href);
    for (const e of ['a lot of pain', 'Stop the', 'Stop any', 'message', 'Message', 'therapist', 'urgent medical', 'My pain', 'out of', 'Thanks', 'You can']) assert.ok(!words.includes(e), `${lang}: "${e}" is still in English`);
    assert.ok(!/\{\w+\}/.test(words), `${lang}: an unfilled placeholder is showing`);
    if (lang === 'ar') {
      const box = await page.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); return { dir: getComputedStyle(document.querySelector('#feel .hurt')).direction, icon: r('#feel .hurt .ic').left, text: r('#feel .hurt p').right, scroll: document.documentElement.scrollWidth - innerWidth }; });
      assert.equal(box.dir, 'rtl'); assert.ok(box.icon >= box.text, 'the warning sign sits at the right, before the words'); assert.ok(box.scroll <= 0);
    }
    assert.deepEqual(errors, [], lang);
    await ctx.close();
  }
  // every language has every key the English page has (a missing one would show English words)
  const src = fs.readFileSync(path.join(SITE, 'p', 'index.html'), 'utf8');
  for (const key of ['painHigh', 'painHighAny', 'painMsg', 'urgent']) assert.equal(src.split(`${key}:'`).length - 1, 6, `${key} is not in all six languages`);
});

test('names on the page follow the app’s rule: titles skipped, joined names kept, some names whole', async () => {
  const n = num('bridge'), items = [{ n, d: '3 × 12' }];
  const a = await client(program(items, { who: 'Abdel Rahman', by: 'Dr. Karim Haddad' }), { cloud: true });
  assert.match((await a.page.textContent('h1')).replace(/\s+/g, ' '), /Hi Abdel Rahman,/);
  assert.equal(await a.page.textContent('.hero .by'), 'From Dr. Karim Haddad, Physiotherapist · Every day', 'the full name where the therapist is introduced');
  assert.equal((await a.page.textContent('main a[href]')).trim(), 'Message Karim');
  assert.match(await a.page.textContent('.safety'), /and tell Karim\./);
  await a.ctx.close();
  const b = await client(program(items, { who: '山田 太郎', by: 'Dr. Khoury' }), { cloud: true });
  assert.match((await b.page.textContent('h1')).replace(/\s+/g, ' '), /Hi 山田 太郎,/);
  assert.equal((await b.page.textContent('main a[href]')).trim(), 'Message Dr. Khoury');
  await b.ctx.close();
  // a link made by the app as it is on phones today carries the first word only: unchanged
  const old = await client(program(items, { who: 'Maya', by: 'Karim Haddad' }), { cloud: true });
  assert.match((await old.page.textContent('h1')).replace(/\s+/g, ' '), /Hi Maya,/);
  assert.equal((await old.page.textContent('main a[href]')).trim(), 'Message Karim');
  assert.deepEqual([...a.errors, ...b.errors, ...old.errors], []);
  await old.ctx.close();
  // the word lists are the app's and the server's, letter for letter
  const page = fs.readFileSync(path.join(SITE, 'p', 'index.html'), 'utf8'), app = fs.readFileSync(path.join(ROOT, 'www', 'index.html'), 'utf8');
  const server = fs.readFileSync(path.join(ROOT, 'supabase', 'functions', '_shared', 'reminders.js'), 'utf8');
  const one = (text, re, what) => { const m = text.match(re); assert.ok(m, what + ' not found'); return m[1]; };
  for (const list of ['NAME_TITLE', 'NAME_JOIN']) {
    const re = new RegExp('^const ' + list + ' ?= ?(/.*/i);$', 'm');
    assert.equal(one(page, re, 'page ' + list), one(app, re, 'app ' + list), list + ' differs between the client page and the app');
    assert.equal(one(server, re, 'server ' + list), one(app, re, 'app ' + list), list + ' differs between the server and the app');
  }
  assert.equal(one(page, /^const NAME_WHOLE=(\/.*\/);$/m, 'page NAME_WHOLE'), one(app, /if\((\/\[[^\]]+\]\/)\.test\(w\[i\]\)\)return full;/, 'the app’s whole-name writing systems'));
});

test('iPhone Safari does not zoom the page: it has no field to type in, and one added later could not be under 16px', async () => {
  const n = num('bridge');
  const { ctx, page, errors } = await client(program([{ n, d: '3 × 12' }, { n, d: '2 × 10' }]), { cloud: true });
  const fields = () => page.evaluate(() => [...document.querySelectorAll('input, textarea, select, [contenteditable]')].map(e => e.tagName + ' ' + getComputedStyle(e).fontSize));
  assert.deepEqual(await fields(), [], 'the page of exercises');
  await page.click('.card[data-i="0"] .mark'); await page.waitForTimeout(200);
  await page.click('#feel [data-feel="8"]'); await page.waitForTimeout(150);
  assert.deepEqual(await fields(), [], 'with the pain card');
  await page.click('#go'); await page.waitForTimeout(300);
  assert.deepEqual(await fields(), [], 'the guided session');
  // the smallest text on the page is well under 16px, so a field would inherit that without the rule
  const sizes = await page.evaluate(() => ['input', 'textarea', 'select'].map(tag => { const e = document.createElement(tag); document.querySelector('.foot').appendChild(e); const px = parseFloat(getComputedStyle(e).fontSize); e.remove(); return px; }));
  assert.ok(sizes.every(px => px >= 16), 'a field would be ' + sizes.join(', ') + 'px');
  assert.ok(await page.evaluate(() => /width=device-width/.test(document.querySelector('meta[name=viewport]').content) && !/user-scalable|maximum-scale/.test(document.querySelector('meta[name=viewport]').content)), 'and the client can still pinch to zoom');
  assert.deepEqual(errors, []);
  await ctx.close();
});
