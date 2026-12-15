// Plans: the trial, the Free plan's limits, the paywall, and buying Pro through Google Play and the App Store.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openApp, signUp, closeBrowser, fakeServer } = require('./helpers');

after(closeBrowser);

const DAY = 864e5;
const cfg = extra => "window.PD_CONFIG={supabaseUrl:'https://x.supabase.co',supabaseKey:'k',siteUrl:'https://site.example/'," + extra + '}';
const LIVE = cfg("revenuecatKey:'goog_test',revenuecatKeyIos:'appl_test',autoRemindLive:true");
const NOT_LIVE = cfg("revenuecatKey:'',revenuecatKeyIos:'',autoRemindLive:false");     // www/config.js as shipped before launch

// closes every open sheet, one at a time (each close steps the history back)
async function closeAll(page) {
  for (let i = 0; i < 5 && await page.evaluate(() => stack.length); i++) { await page.evaluate(() => closeModal()); await page.waitForTimeout(450); }
}
// changes the signed-in account's row on the (fake) server, as the store's notice or the owner would
const setProfile = (page, patch) => page.evaluate(patch => {
  const s = JSON.parse(localStorage.getItem('fakeServer'));
  Object.assign(s.profiles.find(p => p.id === SESSION.user.id), patch);
  localStorage.setItem('fakeServer', JSON.stringify(s));
}, patch);
const setServer = (page, patch) => page.evaluate(patch => {
  const s = JSON.parse(localStorage.getItem('fakeServer')); Object.assign(s, patch); localStorage.setItem('fakeServer', JSON.stringify(s));
}, patch);
const readPlan = page => page.evaluate(async () => { await loadProfile(); render(); });
const iso = ms => new Date(Date.now() + ms).toISOString();
// ends the account's trial on the server and reloads the plan
const endTrial = async page => { await setProfile(page, { trial_ends: iso(-DAY) }); await readPlan(page); };
const savedPlan = page => page.evaluate(() => JSON.parse(localStorage.getItem('physiodesk.plan') || 'null'));
const addClients = (page, n) => page.evaluate(n => { for (let i = 0; i < n; i++) S.clients.push({ id: 'c' + i, name: 'Client ' + i, phone: '71 000 0' + String(i).padStart(2, '0') }); save(); }, n);

// A phone app with a stand-in for RevenueCat's plugin. What "the store" knows (each account's entitlement) is kept in
// localStorage under fakeRC, so it is still there after the app restarts. Like RevenueCat, it lists an entitlement as
// active only until its end date, and keeps it under "all" afterwards (unless the entitlement says active: true, as the real SDK does
// when it goes by the store's clock rather than the phone's). o.platform: 'android' (default) or 'ios'; o.sms: the direct
// APK, which also has the SMS plugin.
const STORE = o => {
  const get = () => JSON.parse(localStorage.getItem('fakeRC') || '{}'), put = v => localStorage.setItem('fakeRC', JSON.stringify(v));
  const ios = o.platform === 'ios';
  let user = '';
  const info = () => {
    const e = (get().ents || {})[user], on = !!e && (e.active === true || Date.parse(e.until) > Date.now());
    const pro = e ? { pro: { identifier: 'pro', isActive: on, willRenew: e.renew !== false, expirationDate: e.until, expirationDateMillis: Date.parse(e.until), store: e.store || (ios ? 'APP_STORE' : 'PLAY_STORE') } } : {};
    return { managementURL: ios ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions?sku=junctura_pro&package=com.junctura.app',
      entitlements: { active: on ? pro : {}, all: pro } };
  };
  const pkg = (identifier, packageType, priceString, price, currencyCode, subscriptionPeriod) => ({ identifier, packageType, product: { identifier, priceString, price, currencyCode, subscriptionPeriod } });
  window.__rc = { calls: [], cancelNext: false, failOfferings: 0, slow: 0, silentBuy: false,
    packages: [pkg('$rc_six_month', 'SIX_MONTH', '$69.99', 69.99, 'USD', 'P6M'), pkg('$rc_annual', 'ANNUAL', '$119.99', 119.99, 'USD', 'P1Y'), pkg('$rc_monthly', 'MONTHLY', '$14.99', 14.99, 'USD', 'P1M')] };
  const Plugins = { Purchases: {
    configure: async c => { user = c.appUserID; __rc.calls.push(['configure', c.appUserID, c.apiKey]); },
    logIn: async c => { user = c.appUserID; __rc.calls.push(['logIn', c.appUserID]); },
    getOfferings: async () => { __rc.calls.push(['offerings']); if (__rc.slow) await new Promise(r => setTimeout(r, __rc.slow)); if (__rc.failOfferings > 0) { __rc.failOfferings--; throw new Error('Network error'); } return { current: { availablePackages: __rc.packages } }; },
    purchasePackage: async ({ aPackage }) => {
      __rc.calls.push(['buy', aPackage.identifier]);
      if (__rc.cancelNext) { __rc.cancelNext = false; throw Object.assign(new Error('Purchase was cancelled.'), { code: '1', userCancelled: true }); }
      put({ ents: { ...get().ents, [user]: { until: new Date(Date.now() + (aPackage.packageType === 'ANNUAL' ? 365 : 30) * 864e5).toISOString() } } });
      return __rc.silentBuy ? {} : { customerInfo: info() };
    },
    restorePurchases: async () => { __rc.calls.push(['restore']); return { customerInfo: info() }; },
    getCustomerInfo: async () => { __rc.calls.push(['info']); return { customerInfo: info() }; },
  } };
  if (o.sms) Plugins.PhysioSms = { check: async () => ({ granted: false }), requestAccess: async () => ({ granted: false }), cancelAll: async () => {}, takeLog: async () => ({ log: [] }), schedule: async () => {} };
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => o.platform || 'android', Plugins };
};
// opens the app as a store copy, signed in to a new account whose trial is over (unless o.trial)
async function openStore(o = {}) {
  const app = await openApp({ cloud: true, config: o.config || LIVE, init: { run: STORE, arg: { platform: o.platform, sms: o.sms } } });
  await signUp(app.page);
  await app.page.click('[data-act=onbStart]:not([data-demo])', { timeout: 2000 }).catch(() => {});
  await app.page.evaluate(() => { PLAN_GAPS = [300, 600, 900]; });           // the real waits are 8 s, 30 s and 2 min
  if (!o.trial) await endTrial(app.page);
  return app;
}
// what the store holds for the signed-in account (null: nothing)
const setStore = (page, ent) => page.evaluate(ent => localStorage.setItem('fakeRC', JSON.stringify({ ents: ent ? { [SESSION.user.id]: ent } : {} })), ent);
const dateText = ms => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Beirut' }).format(new Date(Date.now() + ms));

/* ---------------- trial and Free plan ---------------- */

test('trial: everything open, and Settings shows the days left and what follows', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.evaluate(() => { loadProfile().then(() => go('setup')); });
  await page.waitForTimeout(600);
  const row = await page.textContent('.plan-row');
  assert.match(row, /Free trial · 30 days left/);
  assert.ok(row.includes('Every Pro feature is open until ' + dateText(30 * DAY)), row);
  assert.match(row, /After that you continue on the Free plan unless you subscribe/);
  assert.equal(await page.evaluate(() => isPro()), true);
  await page.evaluate(() => go('today'));
  await page.waitForTimeout(300);
  assert.equal(await page.$('#trial-banner'), null, 'no banner a month before the end');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('free plan: 20 clients, then the paywall; Pro features ask to upgrade', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await endTrial(page);
  assert.equal(await page.evaluate(() => isPro()), false);
  await addClients(page, 20);
  await page.evaluate(() => go('clients'));
  await page.waitForTimeout(300);
  await page.evaluate(() => ACT.newClient());
  await page.waitForTimeout(400);
  await page.fill('#c-name', 'Client 21');
  await page.click('.modal button[type=submit]');
  await page.waitForTimeout(600);
  assert.ok(await page.$('.paywall'), 'the paywall opens');
  const pw = await page.textContent('.paywall');
  assert.match(pw, /Free plan: up to 20 clients\. Your existing clients and notes always stay\./);
  assert.match(pw, /Pro is sold in the Google Play version/, 'no store in this copy');
  assert.match(pw, /From \$14\.99 a month or \$119\.99 a year/, 'a copy that cannot sell gives the "from" prices');
  assert.equal(await page.$('.paywall [data-act=payBuy]'), null);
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
  const row = await page.textContent('.plan-row');
  assert.match(row, /Free plan/);
  assert.match(row, /Up to 20 clients \(you have 20\)\. Your existing clients and notes always stay\./);
  await page.click('#set-autoRemind');
  await page.waitForTimeout(500);
  assert.ok(await page.$('.paywall'), 'automatic reminders need Pro');
  assert.equal(await page.isChecked('#set-autoRemind'), false);
  assert.equal(await page.evaluate(() => S.settings.autoRemind), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('free plan with 60 clients: all of them open, edit and book; only a new client asks for Pro; nothing is removed', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await addClients(page, 60);
  await page.evaluate(() => { S.notes.push({ id: 'n59', clientId: 'c59', date: today(), text: 'Shoulder is better', pain: '' }); S.waitlist = [{ id: 'w1', name: 'Walk-in Wael', phone: '', clientId: '', added: today() }]; save(); });
  await endTrial(page);
  assert.equal(await page.evaluate(() => isPro()), false);
  await page.evaluate(() => go('clients'));
  await page.waitForTimeout(400);
  assert.equal(await page.$$eval('#client-list a.row', r => r.length), 60, 'every client is listed');

  // open and edit the last one
  await page.evaluate(() => go('client-c59'));
  await page.waitForTimeout(400);
  assert.match(await page.textContent('#app'), /Client 59/);
  assert.match(await page.textContent('#app'), /Shoulder is better/);
  await page.evaluate(() => ACT.editClient({ dataset: { id: 'c59' } }));
  await page.waitForTimeout(400);
  await page.fill('#c-name', 'Client 59 edited');
  await page.click('.modal button[type=submit]');
  await page.waitForTimeout(600);
  assert.equal(await page.$('.paywall'), null, 'editing never asks for Pro');
  assert.equal(await page.evaluate(() => getClient('c59').name), 'Client 59 edited');

  // book a session for an existing client
  await page.evaluate(() => ACT.newAppt({ dataset: {} }));
  await page.waitForTimeout(500);
  await page.fill('#f-client', 'Client 41');
  await page.click('.modal form[data-form=appt] button[type=submit]');
  await page.waitForTimeout(700);
  assert.equal(await page.$('.paywall'), null, 'booking an existing client never asks for Pro');
  assert.equal(await page.evaluate(() => S.appts.filter(a => a.clientId === 'c41').length), 1);

  // a new name in the booking form, and a booking from the waitlist, would add a 61st client
  await page.evaluate(() => ACT.newAppt({ dataset: {} }));
  await page.waitForTimeout(500);
  await page.fill('#f-client', 'Somebody New');
  await page.click('.modal form[data-form=appt] button[type=submit]');
  await page.waitForTimeout(700);
  assert.match(await page.textContent('.paywall'), /Your existing clients and notes always stay/);
  await closeAll(page);
  await page.evaluate(() => ACT.waitBook({ dataset: { w: 'w1', date: today(), time: '10:00' } }));
  await page.waitForTimeout(600);
  assert.ok(await page.$('.paywall'), 'the waitlist is not a way around the limit');
  assert.equal(await page.evaluate(() => S.waitlist.length), 1, 'and the waitlist entry is still there');
  await closeAll(page);
  assert.equal(await page.evaluate(() => S.clients.length), 60);

  // restoring a backup is never stopped half-way
  const backup = JSON.stringify({ app: 'Junctura', data: { settings: {}, clients: Array.from({ length: 5 }, (_, i) => ({ id: 'b' + i, name: 'From backup ' + i })), appts: [], notes: [], expenses: [] } });
  await page.evaluate(t => restoreFrom(t), backup);
  await page.waitForTimeout(500);
  await page.click('.modal [data-act=askBtn]:has-text("Add to my account")');
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => S.clients.length), 65);
  assert.equal(await page.evaluate(() => S.notes.length), 1, 'notes are untouched');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('an exercise page is not re-published from the Free plan (the server would refuse it)', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await addClients(page, 1);
  await page.evaluate(async () => { const c = S.clients[0]; c.program = { items: [{ n: 1, name: 'x', dose: '3 × 12' }], freq: 'Every day', at: today() }; save(); await progLink(c); });
  assert.equal(await page.evaluate(() => window.__shareUps), 1, 'published during the trial');
  await endTrial(page);
  await page.evaluate(() => ACT.editProg({ dataset: { id: 'c0' } }));
  await page.waitForTimeout(400);
  await page.fill('#prog-note', 'Slowly');
  await page.click('[data-act=progSave]');
  await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => S.clients[0].program.note), 'Slowly', 'the program itself is saved');
  assert.doesNotMatch(await page.textContent('#toast'), /page is updated/);
  assert.equal(await page.evaluate(() => window.__shareUps), 1, 'no upload was tried');
  assert.ok(await page.evaluate(() => !!S.clients[0].program.token), 'the page already sent stays');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the trial is explained where it matters: a banner in its last days, and one sheet when it has ended', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await setProfile(page, { trial_ends: iso(3 * DAY - 60000) });
  await readPlan(page);
  await page.evaluate(() => go('today'));
  await page.waitForTimeout(300);
  const b = await page.textContent('#trial-banner');
  assert.match(b, /Your free trial ends in 3 days/);
  assert.match(b, /After that you continue on the Free plan: up to 20 clients, and everything you entered stays/);
  await page.click('[data-act=trialHide]');
  await page.waitForTimeout(300);
  assert.equal(await page.$('#trial-banner'), null, '"Not now" hides it for the day');
  await page.evaluate(() => { PLAN.seen.trialHide = '2000-01-01'; render(); });
  assert.ok(await page.$('#trial-banner'), 'and it is back the next day');

  // the trial ends
  await setProfile(page, { trial_ends: iso(-3600000) });
  await page.evaluate(async () => { await loadProfile(); planShown(); });
  await page.waitForTimeout(500);
  const s = await page.textContent('#plan-ended');
  assert.match(s, /Your free trial has ended/);
  assert.match(s, /Nothing was deleted and nothing is locked/);
  assert.match(s, /Stays free[\s\S]*Every client, session and note you entered[\s\S]*Reminders with one tap on WhatsApp/);
  assert.match(s, /Paused until you subscribe[\s\S]*New clients beyond 20[\s\S]*Automatic WhatsApp reminders[\s\S]*Invoices, receipts and letters/);
  assert.equal(await page.$('#trial-banner'), null);
  await page.click('[data-act=planEndedPro]');
  await page.waitForTimeout(900);
  assert.ok(await page.$('.paywall'), '"See Junctura Pro" opens the paywall');
  await closeAll(page);
  await page.evaluate(() => planShown());
  await page.waitForTimeout(400);
  assert.equal(await page.$('#plan-ended'), null, 'shown once');
  await page.reload();
  await page.waitForTimeout(1500);
  assert.equal(await page.$('#plan-ended'), null, 'also after a restart');
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* ---------------- buying ---------------- */

test('buying Pro in the Google Play version: store prices, clear terms, purchase, Pro straight away', async () => {
  const { page, errors, ctx } = await openStore();
  const uid = await page.evaluate(() => SESSION.user.id);
  assert.deepEqual(await page.evaluate(() => __rc.calls.slice(0, 2)), [['configure', uid, 'goog_test'], ['info']], 'the store knows the account, and was asked at start');
  await page.evaluate(() => { __rc.packages.forEach(p => { if (p.packageType === 'ANNUAL') Object.assign(p.product, { priceString: 'LBP 4,500,000', price: undefined, currencyCode: undefined }); if (p.packageType === 'MONTHLY') Object.assign(p.product, { priceString: 'LBP 560,000', price: undefined, currencyCode: undefined }); }); paywall(''); });
  await page.waitForTimeout(600);
  let pw = await page.textContent('.paywall');
  assert.match(pw, /LBP 4,500,000 \/ year/, 'prices come from the store');
  assert.doesNotMatch(pw, /\$|Save \d/, 'no price or saving of our own when the store did not give numbers');
  assert.doesNotMatch(pw, /69\.99/, 'a 6-month package is not shown as a plan');
  assert.match(pw, /Junctura Pro, yearly plan: LBP 4,500,000 per year\. Billed by Google Play to your Google Play account when you confirm\./);
  assert.match(pw, /It renews automatically at the same price until cancelled; cancel any time in your Google Play subscriptions/);
  assert.doesNotMatch(pw, /Apple|App Store|junctura\.app@gmail\.com/);
  assert.deepEqual(await page.$$eval('#pay-terms a', a => a.map(x => [x.textContent, x.getAttribute('href')])), [['Terms of Use', 'https://site.example/terms.html'], ['Privacy Policy', 'https://site.example/privacy.html']]);
  assert.ok(await page.$('.paywall [data-act=payRestore]'), 'Restore purchases is there');

  await page.click('[data-act=payPick][data-k=monthly]');
  assert.match(await page.textContent('#pay-terms'), /Junctura Pro, monthly plan: LBP 560,000 per month\./);
  await page.evaluate(() => { __rc.cancelNext = true; });
  await page.click('[data-act=payBuy]');
  await page.waitForTimeout(500);
  assert.ok(await page.$('.paywall'), 'cancelling leaves the paywall open');
  assert.doesNotMatch(await page.textContent('#toast'), /did not go through/);
  await page.click('[data-act=payRestore]');
  await page.waitForTimeout(400);
  assert.match(await page.textContent('#toast'), /No Junctura Pro purchase was found on this Google Play account/);

  await page.click('[data-act=payBuy]');
  await page.waitForTimeout(900);
  assert.equal(await page.$('.paywall'), null);
  assert.equal(await page.evaluate(() => isPro()), true);
  assert.deepEqual(await page.evaluate(() => __rc.calls.filter(c => c[0] === 'buy').map(c => c[1])), ['$rc_monthly', '$rc_monthly']);
  assert.ok(await page.evaluate(() => window.__invokes.includes('sync-plan')), 'the server is asked to check with the store');
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  const row = await page.textContent('.plan-row');
  assert.match(row, /Junctura Pro/);
  assert.ok(row.includes('Renews on ' + dateText(30 * DAY)), row);
  assert.match(row, /Google Play subscription/);
  assert.equal(await page.getAttribute('#plan-manage', 'href'), 'https://play.google.com/store/account/subscriptions?sku=junctura_pro&package=com.junctura.app');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the yearly saving is worked out from the store’s two prices; Continue waits for the prices; a failed load can be retried', async () => {
  const { page, errors, ctx } = await openStore();
  await page.evaluate(() => { __rc.failOfferings = 1; __rc.slow = 400; paywall(''); });
  assert.match(await page.textContent('.paywall'), /Loading the prices from Google Play/);
  assert.doesNotMatch(await page.textContent('.paywall'), /14\.99|119\.99/, 'never a price of our own in a copy that sells');
  assert.equal(await page.isDisabled('[data-act=payBuy]'), true, 'nothing to buy until the store answered');
  await page.waitForTimeout(800);
  assert.match(await page.textContent('#pay-err'), /The prices could not be loaded/);
  assert.equal(await page.isDisabled('[data-act=payBuy]'), true);
  await page.click('[data-act=payRetry]');
  await page.waitForTimeout(800);
  const pw = await page.textContent('.paywall');
  assert.match(pw, /Yearly\$119\.99 \/ yearSave 33%/);
  assert.match(pw, /Monthly\$14\.99 \/ month/);
  assert.equal(await page.isDisabled('[data-act=payBuy]'), false);
  // another country: the saving follows that country's prices, and disappears when it cannot be worked out
  assert.equal(await page.evaluate(() => { PAY.pkgs.annual.product.price = 99; PAY.pkgs.monthly.product.price = 9.99; return paySaving(); }), 'Save 17%');
  assert.equal(await page.evaluate(() => { PAY.pkgs.annual.product.currencyCode = 'EUR'; return paySaving(); }), '');
  assert.equal(await page.evaluate(() => { PAY.pkgs.annual.product.currencyCode = 'USD'; PAY.pkgs.annual.product.price = 119; return paySaving(); }), '', 'under 5% is not worth a badge');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a user who just paid never drops back to Free while the server has not heard (SUB-01)', async () => {
  const { page, errors, ctx } = await openStore();
  await setServer(page, { syncPlan: 'off' });            // the store's notice never arrives and the check function is not deployed
  await page.evaluate(() => paywall(''));
  await page.waitForTimeout(500);
  const before = await page.evaluate(() => window.__profileReads);
  await page.click('[data-act=payBuy]');
  await page.waitForTimeout(250);
  assert.match(await page.textContent('#toast'), /Welcome to Junctura Pro/);
  await page.waitForTimeout(2800);                        // past every retry (0.3 s, 0.6 s, 0.9 s here)
  assert.equal(await page.evaluate(() => window.__profileReads) - before, 3, 'the server was asked again three times');
  assert.equal((await fakeServer(page)).profiles[0].plan, 'trial', 'the server still does not know');
  assert.equal(await page.evaluate(() => isPro()), true, 'and the payer is still Pro');
  const p = await savedPlan(page);
  assert.equal(p.plan, 'trial', 'the saved copy keeps the server row as it is');
  assert.equal(p.st.on, true, 'beside the store’s own answer');
  assert.equal(p.uid, await page.evaluate(() => SESSION.user.id));

  // the plan is read again: the store's answer is not erased
  await readPlan(page);
  assert.equal(await page.evaluate(() => isPro()), true);
  // with every sync the app looks again, until the server agrees
  await page.evaluate(() => { planAt = Date.now() - 31000; });
  const n = await page.evaluate(() => window.__profileReads);
  await page.evaluate(() => cloudSync());
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.__profileReads), n + 1, 'a sync re-reads the plan while the server is behind');

  // after a restart, even with the plan unreadable, the store's answer still opens Pro
  await page.reload();
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => isPro()), true);
  assert.equal(await page.evaluate(() => serverPaid()), false);
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  assert.match(await page.textContent('.plan-row'), /Junctura Pro/);
  // free features of Pro really are open
  await addClients(page, 20);
  await page.evaluate(() => ACT.newClient());
  await page.waitForTimeout(400);
  await page.fill('#c-name', 'Client 21');
  await page.click('.modal button[type=submit]');
  await page.waitForTimeout(600);
  assert.equal(await page.$('.paywall'), null);
  assert.equal(await page.evaluate(() => S.clients.length), 21);

  // the server catches up at last: the two agree and the extra reads stop
  await setProfile(page, { plan: 'pro', pro_until: iso(365 * DAY), pro_source: 'store', store: 'play' });
  await page.evaluate(() => { planAt = Date.now() - 31000; return cloudSync(); });
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => serverPaid()), true);
  const m = await page.evaluate(() => window.__profileReads);
  await page.evaluate(() => { planAt = Date.now() - 31000; return cloudSync(); });
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => window.__profileReads), m, 'no more reads once they agree');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('after a purchase the server is asked to check with the store, and its answer is kept (sync-plan)', async () => {
  const { page, errors, ctx } = await openStore();
  const uid = await page.evaluate(() => SESSION.user.id);
  const until = iso(365 * DAY);
  await setServer(page, { rc: { [uid]: { until, store: 'play' } } });      // what the store's records will say
  await page.evaluate(() => paywall(''));
  await page.waitForTimeout(500);
  await page.click('[data-act=payBuy]');
  await page.waitForTimeout(900);
  assert.deepEqual(await page.evaluate(() => window.__invokes), ['sync-plan']);
  assert.deepEqual(await page.evaluate(() => [PROFILE.plan, PROFILE.pro_until, PROFILE.pro_source, PROFILE.store, PROFILE.name]), ['pro', until, 'store', 'play', 'Karim Haddad']);
  assert.equal(await page.evaluate(() => serverPaid()), true);

  // a purchase whose answer carries no entitlement yet (a pending payment): thanked, not left wondering, and the server is asked
  const b = await openStore();
  const uid2 = await b.page.evaluate(() => SESSION.user.id);
  await b.page.evaluate(() => { __rc.silentBuy = true; const g = Capacitor.Plugins.Purchases.getCustomerInfo; Capacitor.Plugins.Purchases.getCustomerInfo = async () => ({ customerInfo: { entitlements: { active: {} } } }); paywall(''); });
  await b.page.waitForTimeout(500);
  await setServer(b.page, { rc: { [uid2]: { until, store: 'play' } } });
  await b.page.click('[data-act=payBuy]');
  await b.page.waitForTimeout(900);
  assert.match(await b.page.textContent('#toast'), /Junctura Pro opens as soon as the store confirms the payment/);
  assert.equal(await b.page.evaluate(() => isPro()), true, 'the server found the purchase in the store’s records');
  assert.deepEqual(b.errors, []);
  await b.ctx.close();
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('at start the store itself is asked: a notice the server never got cannot lock a payer out, and a refund reaches the server', async () => {
  const { page, errors, ctx } = await openStore();
  const uid = await page.evaluate(() => SESSION.user.id);
  assert.equal(await page.evaluate(() => isPro()), false);
  // bought on another phone; the notice to the server was lost
  const until = iso(200 * DAY);
  await setStore(page, { until, renew: false });
  await setServer(page, { rc: { [uid]: { until, store: 'play' } } });
  await page.reload();
  await page.waitForTimeout(1800);
  assert.equal(await page.evaluate(() => isPro()), true, 'Pro from the store’s answer');
  assert.deepEqual(await page.evaluate(() => window.__invokes), ['sync-plan'], 'and the server was told to look, once');
  assert.equal(await page.evaluate(() => serverPaid()), true);
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  assert.ok((await page.textContent('.plan-row')).includes('Ends on ' + dateText(200 * DAY) + '. It will not renew.'));

  // refunded: the store says the entitlement is gone, the server still says Pro until the end date
  await setStore(page, null);
  await setServer(page, { rc: { [uid]: { until: iso(-60000), store: 'play' } } });
  await page.reload();
  await page.waitForTimeout(1800);
  assert.deepEqual(await page.evaluate(() => window.__invokes), ['sync-plan']);
  assert.equal(await page.evaluate(() => isPro()), false, 'the server looked at the store’s records and ended it');
  assert.equal((await fakeServer(page)).profiles[0].plan, 'free');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Google Play reports a renewal late: a payer whose paid date has just passed stays Pro for a day; a plan that really ended is Free at once (SUB-2)', async () => {
  const { page, errors, ctx } = await openStore();
  const uid = await page.evaluate(() => SESSION.user.id);
  const shown = () => page.evaluate(() => ({ label: planLabel(), pro: isPro(), real: planPro(), ended: document.querySelectorAll('#plan-ended').length }));
  const restart = async () => { await page.reload(); await page.waitForTimeout(1800); };
  // a subscriber: the server's row and the store agree
  await setProfile(page, { plan: 'pro', pro_until: iso(30 * DAY), pro_source: 'store', store: 'play' });
  await setStore(page, { until: iso(30 * DAY) });
  await restart();
  assert.deepEqual(await shown(), { label: 'Junctura Pro', pro: true, real: true, ended: 0 });

  // The paid date passed 20 minutes ago. Google has charged or is charging the card, and has not reported it: the store
  // lists no active entitlement (it is still set to renew), and the server leaves its row as it is.
  let past = iso(-20 * 60000);
  await setProfile(page, { pro_until: past });
  await setStore(page, { until: past });
  await setServer(page, { rc: { [uid]: { until: past, store: 'play', pending: true } } });
  await restart();
  assert.deepEqual(await shown(), { label: 'Junctura Pro', pro: true, real: true, ended: 0 }, 'nobody who pays is told that the plan has ended');
  assert.deepEqual(await page.evaluate(() => [PLAN.st.on, PLAN.st.renew, PLAN.st.until < Date.now()]), [true, true, true]);
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  assert.match(await page.textContent('.plan-row'), /Junctura ProThe paid period ended on .* Checking for the renewal\./);
  assert.equal(await page.evaluate(() => canAddClient()), true);
  // the same without any answer from the store (the direct APK, bought on another phone): the server's row alone is enough
  assert.equal(await page.evaluate(() => { const st = PLAN.st; PLAN.st = null; const r = [planPro(), planLabel()]; PLAN.st = st; return r.join(); }), 'true,Junctura Pro');
  // the renewal arrives
  await setProfile(page, { pro_until: iso(30 * DAY) });
  await setStore(page, { until: iso(30 * DAY) });
  await restart();
  assert.deepEqual(await shown(), { label: 'Junctura Pro', pro: true, real: true, ended: 0 });

  // 25 hours after the paid date and still nothing: it has ended, also when the server's row was never corrected
  past = iso(-25 * 36e5);
  await setProfile(page, { pro_until: past });
  await setStore(page, { until: past });
  await setServer(page, { rc: {}, syncPlan: 'off' });
  await restart();
  assert.deepEqual(await shown(), { label: 'Free plan', pro: false, real: false, ended: 1 });
  assert.match(await page.textContent('#plan-ended'), /Your Junctura Pro plan has ended/);
  assert.equal(await page.evaluate(() => PLAN.st.on), false);
  await closeAll(page);

  // cancelled: the paid date passed 20 minutes ago, the store says it will not renew and the server has written Free
  await setProfile(page, { plan: 'pro', pro_until: iso(30 * DAY), pro_source: 'store' });
  await setStore(page, { until: iso(30 * DAY), renew: false });
  await setServer(page, { syncPlan: '' });
  await restart();
  assert.deepEqual(await shown(), { label: 'Junctura Pro', pro: true, real: true, ended: 0 });
  past = iso(-20 * 60000);
  await setProfile(page, { plan: 'free', pro_until: past, pro_source: null });
  await setStore(page, { until: past, renew: false });
  await restart();
  assert.deepEqual(await shown(), { label: 'Free plan', pro: false, real: false, ended: 1 }, 'a cancelled plan is not kept open');

  // the store's answer by itself: one that said Pro after the date counts for a day from when it was given
  assert.deepEqual(await page.evaluate(() => {
    const out = [], h = 36e5, set = (endedAgo, askedAgo) => { PLAN.st = { on: true, until: Date.now() - endedAgo, at: Date.now() - askedAgo, renew: true, src: 'play', mg: '' }; out.push(storePro()); };
    set(h, 0); set(20 * h, 19 * h); set(30 * h, 25 * h); set(2 * 24 * h, 3 * 24 * h); set(4 * 24 * h, 5 * 24 * h); set(80 * h, 0); return out;
  }), [true, true, false, true, false, false]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a phone whose clock runs a day ahead, in the last hours of a paid period: the store says Pro, and so does the app (SUB-6)', async () => {
  const { page, errors, ctx } = await openStore();
  // The store goes by its own clock (RevenueCat trusts the server's time while the phone is within 3 days of it): 6 hours
  // are left and it lists Pro as active. This phone's clock is one day ahead, so by its own date the period has ended.
  await setStore(page, { until: iso(6 * 36e5), active: true });
  await page.evaluate(() => { const real = Date.now; Date.now = () => real() + 864e5; });
  await page.evaluate(() => storeCheck(true));
  assert.deepEqual(await page.evaluate(() => [PLAN.st.on, PLAN.st.until < Date.now(), storePro(), isPro(), planLabel()]), [true, true, true, true, 'Junctura Pro']);
  await page.evaluate(() => { PLAN.st = null; paywall('docs'); });
  await page.waitForTimeout(500);
  await page.click('[data-act=payRestore]');
  await page.waitForTimeout(900);
  const toastText = await page.textContent('#toast');
  assert.doesNotMatch(toastText, /No Junctura Pro purchase was found/);
  assert.match(toastText, /Welcome to Junctura Pro/);
  assert.equal(await page.evaluate(() => isPro()), true);
  // such an answer (given after its own date, by this phone's clock) counts for a day from when it was given, no longer
  assert.equal(await page.evaluate(() => { PLAN.st.until = Date.now() - 26 * 36e5; PLAN.st.at = Date.now() - 25 * 36e5; return storePro(); }), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Restore purchases brings Pro back; a second account on the same phone gets its own store identity and no Pro', async () => {
  const { page, errors, ctx } = await openStore();
  const a = await page.evaluate(() => SESSION.user.id);
  await setStore(page, { until: iso(100 * DAY) });        // bought earlier, e.g. before the app was reinstalled
  assert.equal(await page.evaluate(() => isPro()), false);
  await page.evaluate(() => paywall('docs'));
  await page.waitForTimeout(500);
  await page.click('[data-act=payRestore]');
  await page.waitForTimeout(900);
  assert.equal(await page.$('.paywall'), null);
  assert.match(await page.textContent('#toast'), /Welcome to Junctura Pro/);
  assert.equal(await page.evaluate(() => isPro()), true);
  assert.ok(await page.evaluate(() => window.__invokes.includes('sync-plan')));

  // the session ends (no sign-out) and a colleague signs in on this phone
  await page.evaluate(() => localStorage.removeItem('fakeSession'));
  await page.reload();
  await page.waitForTimeout(800);
  await signUp(page, 'Maya Khoury', 'maya@example.com');
  await page.click('[data-act=onbStart]:not([data-demo])', { timeout: 1500 }).catch(() => {});
  const b = await page.evaluate(() => SESSION.user.id);
  assert.notEqual(a, b);
  assert.deepEqual(await page.evaluate(() => __rc.calls[0]), ['configure', b, 'goog_test'], 'the store is asked about the new account');
  assert.equal(await page.evaluate(() => storePro()), false, 'the first account’s purchase is not hers');
  assert.deepEqual(await page.evaluate(() => [PLAN.uid, PLAN.st && PLAN.st.on, PROFILE.plan]), [b, false, 'trial']);
  await endTrial(page);
  assert.equal(await page.evaluate(() => isPro()), false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* ---------------- iPhone, and the copies that cannot sell ---------------- */

test('iPhone: the App Store key, no Google wording anywhere, Apple’s subscription terms, and the App Store manage link', async () => {
  const { page, errors, ctx } = await openStore({ platform: 'ios' });
  const uid = await page.evaluate(() => SESSION.user.id);
  assert.deepEqual(await page.evaluate(() => __rc.calls[0]), ['configure', uid, 'appl_test'], 'the App Store key, not the Google one');
  await page.evaluate(() => paywall('clients'));
  await page.waitForTimeout(600);
  const pw = await page.textContent('.paywall');
  assert.doesNotMatch(pw, /Google|Play|Android|gmail/i);
  assert.match(pw, /Yearly\$119\.99 \/ yearSave 33%/);
  assert.match(pw, /Junctura Pro, yearly plan: \$119\.99 per year\. Billed by the App Store to your App Store account when you confirm\./);
  assert.match(pw, /It renews automatically at the same price until cancelled; cancel any time in your App Store subscriptions, at least 24 hours before the period ends\./);
  assert.match(pw, /Terms of Use · Privacy Policy/);
  assert.match(pw, /Restore purchases/);
  await page.click('[data-act=payBuy]');
  await page.waitForTimeout(900);
  assert.equal(await page.evaluate(() => isPro()), true);
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  const row = await page.textContent('.plan-row');
  assert.ok(row.includes('Renews on ' + dateText(365 * DAY) + ' · App Store subscription'), row);
  assert.equal(await page.getAttribute('#plan-manage', 'href'), 'itms-apps://apps.apple.com/account/subscriptions');
  assert.doesNotMatch(await page.$eval('.plan-row', e => e.closest('section').textContent), /Google|Android/);

  // deleting the account: the subscription must be cancelled in the App Store
  await page.evaluate(() => ACT.deleteAccount());
  await page.waitForTimeout(400);
  const w = await page.textContent('#da-sub');
  assert.match(w, /Deleting your account does not cancel it: the App Store keeps charging you until you cancel it in your App Store subscriptions/);
  assert.equal(await page.getAttribute('#da-sub a', 'href'), 'itms-apps://apps.apple.com/account/subscriptions');
  await closeAll(page);

  // a subscription bought on an Android phone: said in words, with no link and no other store's name
  await setStore(page, null);
  await setProfile(page, { plan: 'pro', pro_until: iso(40 * DAY), pro_source: 'store', store: 'play' });
  await page.reload();
  await page.waitForTimeout(1800);
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  const other = await page.textContent('.plan-row');
  assert.ok(other.includes('Paid until ' + dateText(40 * DAY) + ' · bought on another device: manage it there'), other);
  assert.equal(await page.$('#plan-manage'), null);
  assert.doesNotMatch(await page.$eval('.plan-row', e => e.closest('section').textContent), /Google|Play/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the direct APK (with the SMS part) cannot sell: the store is never set up, and the paywall says where Pro is sold', async () => {
  const { page, errors, ctx } = await openStore({ sms: true });
  assert.equal(await page.evaluate(() => storeBuild()), false);
  assert.deepEqual(await page.evaluate(() => __rc.calls), [], 'RevenueCat is not touched');
  assert.equal(await page.evaluate(() => isPro()), false, 'the limits apply once Google Play sells');
  await page.evaluate(() => paywall(''));
  await page.waitForTimeout(500);
  const pw = await page.textContent('.paywall');
  assert.match(pw, /Pro is sold in the Google Play version/);
  assert.doesNotMatch(pw, /Apple|App Store/, 'no Apple wording on Android');
  assert.equal(await page.$('.paywall [data-act=payBuy]'), null);
  assert.deepEqual(await page.evaluate(() => __rc.calls), []);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* ---------------- the plan card, and deleting the account ---------------- */

test('plan card: Pro given by Junctura has no Manage button; a store subscription links to its store; an older database still reads', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await setProfile(page, { plan: 'pro', pro_until: null, pro_source: 'manual' });
  await page.evaluate(() => { loadProfile().then(() => go('setup')); });
  await page.waitForTimeout(500);
  assert.match(await page.textContent('.plan-row'), /Junctura ProGiven by Junctura · no end date/);
  assert.equal(await page.$('#plan-manage'), null);
  assert.equal(await page.$('.plan-row [data-act=openPaywall]'), null);
  await page.evaluate(() => ACT.deleteAccount());
  await page.waitForTimeout(400);
  assert.equal(await page.$('#da-sub'), null, 'nothing to cancel for Pro given by Junctura');
  await closeAll(page);
  await setProfile(page, { pro_until: iso(90 * DAY) });
  await readPlan(page);
  assert.ok((await page.textContent('.plan-row')).includes('Given by Junctura · until ' + dateText(90 * DAY)));

  // a Google Play subscription, seen in the web copy
  await setProfile(page, { plan: 'pro', pro_until: iso(20 * DAY), pro_source: 'store', store: 'play' });
  await readPlan(page);
  const row = await page.textContent('.plan-row');
  assert.ok(row.includes('Paid until ' + dateText(20 * DAY) + ' · Google Play subscription'), row);
  assert.equal(await page.getAttribute('#plan-manage', 'href'), 'https://play.google.com/store/account/subscriptions');
  await page.evaluate(() => ACT.deleteAccount());
  await page.waitForTimeout(400);
  assert.match(await page.textContent('#da-sub'), /Cancel your subscription first[\s\S]*Google Play keeps charging you until you cancel it in your Google Play subscriptions/);
  assert.equal(await page.getAttribute('#da-sub a', 'href'), 'https://play.google.com/store/account/subscriptions');
  await closeAll(page);
  await setProfile(page, { store: 'app_store' });
  await readPlan(page);
  assert.equal(await page.getAttribute('#plan-manage', 'href'), 'https://apps.apple.com/account/subscriptions');

  // the owner has not run the new SQL yet: profiles has no pro_source / store columns
  await setServer(page, { oldSchema: true });
  await readPlan(page);
  assert.deepEqual(await page.evaluate(() => [PROFILE.plan, 'pro_source' in PROFILE, 'store' in PROFILE]), ['pro', false, false]);
  assert.equal(await page.evaluate(() => isPro()), true);
  assert.ok((await page.textContent('.plan-row')).includes('Paid until ' + dateText(20 * DAY)));
  assert.equal(await page.$('#plan-manage'), null, 'no link when the store is not known and this copy sells nothing');
  await page.evaluate(() => ACT.deleteAccount());
  await page.waitForTimeout(400);
  assert.match(await page.textContent('#da-sub'), /the store keeps charging you/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* ---------------- the saved plan: whose it is, and when it is read again ---------------- */

test('the saved plan belongs to one account: gone at sign-out, and never used for the next account (SUB-04)', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await setProfile(page, { plan: 'pro', pro_until: null, pro_source: 'manual' });
  await readPlan(page);
  const uid = await page.evaluate(() => SESSION.user.id);
  assert.equal((await savedPlan(page)).uid, uid);
  assert.equal((await savedPlan(page)).plan, 'pro');

  // the session ends without a sign-out, and somebody else signs in while their plan cannot be read
  await page.evaluate(() => localStorage.removeItem('fakeSession'));
  await page.reload();
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => PROFILE.plan), 'pro', 'the saved copy is still there for its owner');
  await page.evaluate(() => { window.__failProfiles = 99; });
  await signUp(page, 'Maya Khoury', 'maya@example.com');
  assert.equal(await page.evaluate(() => PROFILE), null, 'the previous account’s plan is not used');
  assert.equal((await savedPlan(page)).plan, undefined);
  assert.equal((await savedPlan(page)).uid, await page.evaluate(() => SESSION.user.id));
  await page.evaluate(() => { window.__failProfiles = 0; });
  await readPlan(page);
  assert.equal(await page.evaluate(() => PROFILE.plan), 'trial');

  // signing out removes it
  await page.click('[data-act=onbStart]:not([data-demo])', { timeout: 1500 }).catch(() => {});
  await page.evaluate(() => ACT.signOut());
  await page.waitForTimeout(600);
  await page.click('.modal [data-act=askBtn]');
  await page.waitForTimeout(800);
  assert.equal(await savedPlan(page), null);
  assert.equal(await page.evaluate(() => PROFILE), null);

  // a copy saved by the previous version of the app (only the server's row) still reads
  await page.evaluate(() => localStorage.setItem('physiodesk.plan', JSON.stringify({ name: 'Karim', plan: 'pro', trial_ends: '2026-01-01T00:00:00Z', pro_until: null })));
  await page.reload();
  await page.waitForTimeout(600);
  assert.deepEqual(await page.evaluate(() => [PROFILE.plan, PROFILE.pro_until, PLAN.uid, planPro()]), ['pro', null, '', true]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a renewal reaches an app left open; the plan is re-read after syncs, at most every 10 minutes (SUB-04)', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  const uid = await page.evaluate(() => SESSION.user.id);
  await setProfile(page, { plan: 'pro', pro_until: iso(1500), pro_source: 'store', store: 'play', trial_ends: iso(-DAY) });
  await readPlan(page);
  assert.equal(await page.evaluate(() => isPro()), true);
  // re-reads are spaced out
  const n = await page.evaluate(() => window.__profileReads);
  for (let i = 0; i < 3; i++) await page.evaluate(() => cloudSync());
  assert.equal(await page.evaluate(() => window.__profileReads), n, 'three syncs in a row do not read the plan again');
  await page.evaluate(() => { planAt = Date.now() - 11 * 60000; return cloudSync(); });
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.__profileReads), n + 1, 'after 10 minutes they do');

  // the paid period runs out while the app is open, with no connection to ask: nobody is locked out for that
  await page.waitForTimeout(1600);
  assert.equal(await page.evaluate(() => proUntil() < Date.now()), true);
  assert.equal(await page.evaluate(() => isPro()), true, 'a short grace until the plan has been read again');
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  assert.match(await page.textContent('.plan-row'), /Junctura ProThe paid period ended on .* Checking for the renewal\./);
  // the store renewed it and the server knows: the next sync shows the new date, without waiting 10 minutes
  await setProfile(page, { pro_until: iso(30 * DAY) });
  await page.evaluate(() => { planAt = Date.now() - 31000; return cloudSync(); });
  await page.waitForTimeout(500);
  assert.ok((await page.textContent('.plan-row')).includes('Paid until ' + dateText(30 * DAY)), 'the new end date is on screen');

  // the period runs out again; this time the store's notice of the renewal has not reached the server yet:
  // before believing the old date, the server is asked to look at the store's records
  await setProfile(page, { pro_until: iso(-60000) });
  await setServer(page, { rc: { [uid]: { until: iso(365 * DAY), store: 'play' } } });
  await readPlan(page);
  assert.deepEqual(await page.evaluate(() => window.__invokes), ['sync-plan']);
  assert.equal(await page.evaluate(() => serverPaid()), true);
  assert.ok((await page.textContent('.plan-row')).includes('Paid until ' + dateText(365 * DAY)));

  // really ended (cancelled): the server writes the Free plan, and that counts the moment it is read
  await setServer(page, { rc: {} });
  await setProfile(page, { plan: 'free', pro_until: iso(-60000), pro_source: null });
  await readPlan(page);
  assert.equal(await page.evaluate(() => isPro()), false);
  assert.match(await page.textContent('.plan-row'), /Free plan/);
  // the grace itself: 3 days while the plan has not been read since the end date; once it has been read, one day, and only
  // for a plan paid through a store (its renewal can be reported late), never for Pro given by hand or a row without a source
  assert.deepEqual(await page.evaluate(() => {
    const out = [], day = 864e5, set = (endedAgo, readAgo, source) => { PROFILE = { ...PROFILE, plan: 'pro', pro_source: source, pro_until: new Date(Date.now() - endedAgo).toISOString() }; PLAN.at = Date.now() - readAgo; out.push(planPro()); };
    set(day, 2 * day, 'store'); set(day, 0, 'store'); set(4 * day, 5 * day, 'store');
    set(20 * 60000, 0, 'store'); set(23 * 36e5, 0, 'store'); set(25 * 36e5, 0, 'store'); set(20 * 60000, 0, 'manual'); set(20 * 60000, 0, undefined); set(20 * 60000, 0, null);
    return out;
  }), [true, false, false, true, true, false, false, false, false]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a plan that cannot be read opens everything for a week at most (SUB-2)', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await page.evaluate(() => { window.__failProfiles = 99; });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  assert.equal(await page.evaluate(() => PROFILE), null);
  assert.equal(await page.evaluate(() => isPro()), true, 'nobody is blocked because the plan could not be read');
  assert.ok((await savedPlan(page)).unk > Date.now() - 60000, 'the phone remembers since when');
  await page.evaluate(() => { PLAN.unk = Date.now() - 8 * 864e5; });
  assert.equal(await page.evaluate(() => isPro()), false, 'but not for ever');
  await page.evaluate(() => { window.__failProfiles = 0; planAt = 0; return cloudSync(); });
  await page.waitForTimeout(400);
  assert.deepEqual(await page.evaluate(() => [PROFILE.plan, PLAN.unk, isPro()]), ['trial', 0, true]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* ---------------- before launch ---------------- */

test('before launch (no store key): nobody is limited, no prices and no Upgrade button; automatic reminders stay hidden', async () => {
  const { page, errors, ctx } = await openStore({ config: NOT_LIVE });
  assert.equal(await page.evaluate(() => planPro()), false, 'the trial is over');
  assert.equal(await page.evaluate(() => isPro()), true, 'and still nothing is limited: there is no way to pay yet');
  assert.deepEqual(await page.evaluate(() => __rc.calls), [], 'the store is not set up without a key');
  await addClients(page, 20);
  await page.evaluate(() => ACT.newClient());
  await page.waitForTimeout(400);
  await page.fill('#c-name', 'Client 21');
  await page.click('.modal button[type=submit]');
  await page.waitForTimeout(600);
  assert.equal(await page.$('.paywall'), null);
  assert.equal(await page.evaluate(() => S.clients.length), 21);
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  const row = await page.textContent('.plan-row');
  assert.match(row, /Everything is openSubscriptions are not open yet\. Until they are, every feature is open at no charge\./);
  assert.equal(await page.$('.plan-row button'), null, 'no Upgrade button');
  assert.equal(await page.$('#set-autoRemind'), null, 'no automatic reminders switch yet');
  await page.evaluate(() => { go('today'); planShown(); });
  await page.waitForTimeout(400);
  assert.equal(await page.$('#plan-ended'), null, 'no "your trial has ended" sheet either');
  assert.equal(await page.$('#trial-banner'), null);
  await page.evaluate(() => paywall(''));
  await page.waitForTimeout(400);
  const pw = await page.textContent('.paywall');
  assert.match(pw, /Subscriptions are not open yet/);
  assert.match(pw, /every feature of the app is open to you at no charge/);
  assert.doesNotMatch(pw, /\$|14\.99|119\.99|Save|Continue|gmail/, 'no prices and nothing to buy');
  assert.doesNotMatch(pw, /Coming soon|Automatic WhatsApp reminders/, 'a feature that cannot be used yet is not advertised');
  assert.deepEqual(errors, []);
  await ctx.close();

  // the iPhone copy without its key behaves the same, even when the Google Play key is in
  const b = await openStore({ platform: 'ios', config: cfg("revenuecatKey:'goog_test',revenuecatKeyIos:'',autoRemindLive:true") });
  assert.equal(await b.page.evaluate(() => isPro()), true);
  assert.deepEqual(await b.page.evaluate(() => __rc.calls), [], 'the Google key is never given to the iPhone app');
  // automatic reminders are sent by the server, which goes by the real plan: the switch says so instead of pretending
  await b.page.evaluate(() => go('setup'));
  await b.page.waitForTimeout(300);
  await b.page.click('#set-autoRemind');
  await b.page.waitForTimeout(500);
  assert.equal(await b.page.isChecked('#set-autoRemind'), false);
  const note = await b.page.textContent('.paywall');
  assert.match(note, /Automatic WhatsApp reminders are the exception: Junctura’s server sends them during the free trial and with Junctura Pro/);
  assert.doesNotMatch(note, /Google|\$/);
  assert.deepEqual(b.errors, []);
  await b.ctx.close();
});
