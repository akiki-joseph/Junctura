// Plans: the 30-day trial, the free plan's limits, the paywall, and buying Pro through the store.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { APP, getBrowser, openApp, signUp, closeBrowser } = require('./helpers');

after(closeBrowser);

// ends the account's trial on the (fake) server and reloads the plan
// closes every open sheet, one at a time (each close steps the history back)
async function closeAll(page) {
  for (let i = 0; i < 5 && await page.evaluate(() => stack.length); i++) { await page.evaluate(() => closeModal()); await page.waitForTimeout(450); }
}
const endTrial = page => page.evaluate(async () => {
  const s = JSON.parse(localStorage.getItem('fakeServer'));
  s.profiles.find(p => p.id === SESSION.user.id).trial_ends = new Date(Date.now() - 864e5).toISOString();
  localStorage.setItem('fakeServer', JSON.stringify(s));
  await loadProfile(); render();
});

test('trial: everything open, and Settings shows the days left', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.evaluate(() => { loadProfile().then(() => go('setup')); });
  await page.waitForTimeout(600);
  assert.match(await page.textContent('.plan-row'), /Free trial · 30 days left/);
  assert.equal(await page.evaluate(() => isPro()), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('free plan: 20 clients, then the paywall; Pro features ask to upgrade', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await endTrial(page);
  assert.equal(await page.evaluate(() => isPro()), false);
  await page.evaluate(() => { for (let i = 0; i < 20; i++) S.clients.push({ id: 'c' + i, name: 'Client ' + i, phone: '71 000 0' + String(i).padStart(2, '0') }); save(); go('clients'); });
  await page.waitForTimeout(300);
  await page.evaluate(() => ACT.newClient());
  await page.waitForTimeout(400);
  await page.fill('#c-name', 'Client 21');
  await page.click('.modal button[type=submit]');
  await page.waitForTimeout(600);
  assert.ok(await page.$('.paywall'), 'the paywall opens');
  assert.match(await page.textContent('.paywall'), /Free accounts keep up to 20 clients/);
  assert.match(await page.textContent('.paywall'), /Pro is sold in the Google Play version/, 'no store in this copy');
  assert.equal(await page.evaluate(() => S.clients.length), 20, 'the 21st client was not added');
  await closeAll(page);

  // exercise pages and documents
  await page.evaluate(() => { S.clients[0].program = { items: [{ n: 1, name: 'x', dose: '3 × 12' }], freq: 'Every day', at: today() }; save(); go('client-c0'); });
  await page.waitForTimeout(400);
  await page.click('[data-act=progShare]');
  await page.waitForTimeout(500);
  assert.match(await page.textContent('.paywall'), /Client exercise pages are part of Pro/);
  await closeAll(page);
  await page.click('[data-act=invoiceClient]');
  await page.waitForTimeout(500);
  assert.match(await page.textContent('.paywall'), /Invoices, receipts and letters are part of Pro/);
  await closeAll(page);

  // automatic reminders can't be switched on
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  assert.match(await page.textContent('.plan-row'), /Free plan/);
  await page.click('#set-autoRemind');
  await page.waitForTimeout(500);
  assert.ok(await page.$('.paywall'), 'automatic reminders need Pro');
  assert.equal(await page.isChecked('#set-autoRemind'), false);
  assert.equal(await page.evaluate(() => S.settings.autoRemind), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('buying Pro in the Google Play version: store prices, purchase, Pro straight away', async () => {
  const ctx = await (await getBrowser()).newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Beirut' });
  await ctx.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: "window.PD_CONFIG={supabaseUrl:'https://x.supabase.co',supabaseKey:'k',siteUrl:'https://site.example/',revenuecatKey:'goog_test',autoRemindLive:true}" }));
  await ctx.route('**/vendor/supabase.js', r => r.fulfill({ contentType: 'text/javascript', path: require('node:path').join(__dirname, 'fake-supabase.js') }));
  // a phone app with a fake RevenueCat plugin
  await ctx.addInitScript(() => {
    const pkg = (id, type, price) => ({ identifier: id, packageType: type, product: { priceString: price, title: id } });
    window.__rc = { calls: [], cancelNext: false };
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { Purchases: {
      configure: async o => { __rc.calls.push(['configure', o.appUserID]); },
      logIn: async o => { __rc.calls.push(['logIn', o.appUserID]); },
      getOfferings: async () => ({ current: { availablePackages: [pkg('$rc_annual', 'ANNUAL', 'LBP 4,500,000'), pkg('$rc_monthly', 'MONTHLY', 'LBP 560,000')] } }),
      purchasePackage: async ({ aPackage }) => {
        __rc.calls.push(['buy', aPackage.identifier]);
        if (__rc.cancelNext) { __rc.cancelNext = false; throw Object.assign(new Error('Purchase was cancelled.'), { code: '1', userCancelled: true }); }
        return { customerInfo: { entitlements: { active: { pro: { expirationDate: '2027-01-03T10:00:00Z' } } } } };
      },
      restorePurchases: async () => ({ customerInfo: { entitlements: { active: {} } } }),
    } } };
  });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP); await page.waitForTimeout(500);
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])', { timeout: 2000 }).catch(() => {});
  await endTrial(page);
  await page.evaluate(() => paywall(''));
  await page.waitForTimeout(600);
  assert.match(await page.textContent('.paywall'), /LBP 4,500,000 \/ year/, 'prices come from the store');
  assert.match(await page.textContent('.paywall'), /Billed by Google Play/);
  const uid = await page.evaluate(() => SESSION.user.id);
  assert.deepEqual(await page.evaluate(() => __rc.calls[0]), ['configure', uid], 'the store knows the account');

  await page.click('[data-act=payPick][data-k=monthly]');
  await page.evaluate(() => { __rc.cancelNext = true; });
  await page.click('[data-act=payBuy]');
  await page.waitForTimeout(500);
  assert.ok(await page.$('.paywall'), 'cancelling leaves the paywall open');
  assert.doesNotMatch(await page.textContent('#toast'), /did not go through/);

  await page.click('[data-act=payBuy]');
  await page.waitForTimeout(900);
  assert.equal(await page.$('.paywall'), null);
  assert.equal(await page.evaluate(() => isPro()), true);
  assert.deepEqual(await page.evaluate(() => __rc.calls.filter(c => c[0] === 'buy').map(c => c[1])), ['$rc_monthly', '$rc_monthly']);
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  assert.match(await page.textContent('.plan-row'), /Junctura Pro/);
  assert.match(await page.textContent('.plan-row'), /3 January 2027/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('before launch: Play version says Pro is coming soon, and automatic reminders stay hidden', async () => {
  const { getBrowser, APP } = require('./helpers');
  const ctx = await (await getBrowser()).newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Beirut' });
  // the real config as shipped today: no store key yet, WhatsApp sending not set up
  await ctx.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: "window.PD_CONFIG={supabaseUrl:'https://x.supabase.co',supabaseKey:'k',siteUrl:'https://site.example/',revenuecatKey:'',autoRemindLive:false}" }));
  await ctx.route('**/vendor/supabase.js', r => r.fulfill({ contentType: 'text/javascript', path: require('node:path').join(__dirname, 'fake-supabase.js') }));
  await ctx.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { Purchases: {} } }; });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP); await page.waitForTimeout(500);
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])', { timeout: 2000 }).catch(() => {});
  await page.evaluate(() => paywall(''));
  await page.waitForTimeout(400);
  const pw = await page.textContent('.paywall');
  assert.match(pw, /Pro is coming soon/);
  assert.match(pw, /every Pro feature is open in your trial/);
  assert.match(pw, /\$14\.99 \/ month/);
  assert.match(pw, /Coming soon\. Sent for you/);
  await closeAll(page);
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  assert.equal(await page.$('#set-autoRemind'), null, 'no automatic reminders switch yet');
  assert.deepEqual(errors, []);
  await ctx.close();
});
