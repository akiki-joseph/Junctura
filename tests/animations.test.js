// Every exercise in the catalogue has an animation that draws cleanly through its whole movement.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { ROOT, getBrowser, closeBrowser } = require('./helpers');

after(closeBrowser);

test('all 800 exercises animate without broken numbers, fast enough for a phone', async () => {
  const page = await (await getBrowser()).newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setContent('<div></div>');
  await page.addScriptTag({ path: path.join(ROOT, 'www', 'anim.js') });
  await page.addScriptTag({ path: path.join(ROOT, 'www', 'exercises.js') });
  const r = await page.evaluate(() => {
    const keys = [...new Set(EX_ALL.map(x => x[5]))], bad = [], missing = keys.filter(k => !PhysioAnim.has(k));
    const t0 = performance.now(); let frames = 0;
    for (const k of keys) for (let i = 0; i < 12; i++) {
      for (const guide of [false, true]) {
        const s = PhysioAnim.svgFor(k, i / 12, { guide }); frames++;
        if (/NaN|undefined|Infinity/.test(s) || !s.startsWith('<svg')) bad.push(`${k}@${i}`);
      }
    }
    return { exercises: EX_ALL.length, keys: keys.length, missing, bad, ms: (performance.now() - t0) / frames };
  });
  assert.equal(r.exercises, 800);
  assert.deepEqual(r.missing, []);
  assert.deepEqual(r.bad, []);
  assert.ok(r.ms < 3, `one frame takes ${r.ms.toFixed(2)} ms`);
  assert.deepEqual(errors, []);
  await page.close();
});

test('captions follow the movement and muscles have plain names', async () => {
  const page = await (await getBrowser()).newPage();
  await page.setContent('<div></div>');
  await page.addScriptTag({ path: path.join(ROOT, 'www', 'anim.js') });
  const r = await page.evaluate(() => ({
    steps: [0.1, 0.45, 0.6, 0.97].map(p => PhysioAnim.phase('bridge', p).step),
    stretch: PhysioAnim.phase('child', 0.1).kind,
    hold: PhysioAnim.phase('plank', 0.1).kind,
    sides: [PhysioAnim.phase('birdDog', 0.2).side, PhysioAnim.phase('birdDog', 0.7).side],
    muscles: PhysioAnim.muscles('bridge'),
  }));
  assert.deepEqual(r.steps, ['go', 'hold', 'back', 'rest']);
  assert.equal(r.stretch, 'stretch');
  assert.equal(r.hold, 'iso');
  assert.deepEqual(r.sides, [0, 1]);
  assert.ok(r.muscles.includes('Glutes'));
  await page.close();
});

test('the catalogue is consistent: labels, wording and the usual dose (CLIN-12, CLIN-03)', async () => {
  const page = await (await getBrowser()).newPage();
  await page.setContent('<div></div>');
  await page.addScriptTag({ path: path.join(ROOT, 'www', 'exercises.js') });
  const r = await page.evaluate(() => {
    const text = JSON.stringify([EX_CATS, EX_ALL]);
    return {
      shape: EX_ALL.filter(x => !(x.length === 6 || x.length === 7) || typeof x[0] !== 'number' || typeof x[2] !== 'string' || typeof x[5] !== 'string').map(x => x[0]),
      labels: [...new Set(EX_ALL.map(x => x[4]))].sort(),
      // the same pelvic floor exercise carries the same label in both halves of the catalogue
      pelvic: EX_ALL.filter(x => /^pf(Sit|Quick|Sup|Stand|Cough|Butterfly|Child)$/.test(x[5]) && x[4] !== 'S').map(x => x[0]),
      // an exercise whose own wording depends on the surgeon's limits is one to teach in the clinic first
      surgeon: EX_ALL.filter(x => x[0] > 500 && /surgeon|precaution|when cleared|within limits|when allowed/i.test(x[2] + ' ' + x[3]) && !x[4]).map(x => x[0]),
      shoulderEarly: [581, 584, 585, 586, 588, 589, 590, 591].filter(n => EX_ALL.find(x => x[0] === n)[4] !== 'S'),
      names: EX_ALL.map(x => x[2].toLowerCase()).filter((n, i, a) => a.indexOf(n) !== i),
      british: (text.match(/stabilis|centred|mobilis|programme/gi) || []).length,
      trademark: /mckenzie|\bMDT\b/i.test(text),
      cat34: EX_CATS[34],
      doses: [...new Set(EX_ALL.map(x => x[6]).filter(x => x !== undefined))].filter(d => !/^(\d{1,2}x\d{1,3}s( hold)?|\d{1,2}min)$/.test(d)),
      // a position that is kept (a stretch outside nerve mobility, a relaxation or rest position, a sustained contraction,
      // a hold, a carry) does not start at 3 x 12 repetitions
      kept: EX_ALL.filter(x => x[6] === undefined && ((x[1] !== 35 && /stretch/i.test(x[2])) || /relaxation|rest position|sustained|carry/i.test(x[2]) || [480, 740].includes(x[0]))).map(x => x[0]),
    };
  });
  assert.deepEqual(r.shape, []);
  assert.deepEqual(r.labels, ['', 'A', 'S']);
  assert.deepEqual(r.pelvic, []);
  assert.deepEqual(r.surgeon, []);
  assert.deepEqual(r.shoulderEarly, []);
  assert.deepEqual(r.names, [], 'no two exercises share a name');
  assert.equal(r.british, 0, 'one spelling in the file (American)');
  assert.equal(r.trademark, false, 'no trademarked method name');
  assert.equal(r.cat34, 'Directional preference and spinal stabilization');
  assert.deepEqual(r.doses, [], 'every usual dose is written in one of the known short forms');
  assert.deepEqual(r.kept, [], 'a position that is kept starts with a time or a hold');
  await page.close();
});
