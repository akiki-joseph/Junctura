// Shared set-up for the end-to-end tests: opens the app (www/index.html) in Chromium,
// either on its own (no cloud) or with the fake Supabase in tests/fake-supabase.js.
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const APP = 'file://' + path.join(ROOT, 'www', 'index.html');
const SITE = path.join(ROOT, 'site');
const FAKE = path.join(__dirname, 'fake-supabase.js');
// A cloud copy where subscriptions are on sale (a store key is set), so the Free plan's limits apply once a trial is over.
// Without a key nobody is limited; tests/plans.test.js covers that state with its own config.
const CLOUD_CONFIG = "window.PD_CONFIG={supabaseUrl:'https://x.supabase.co',supabaseKey:'k',siteUrl:'https://site.example/',revenuecatKey:'goog_test',autoRemindLive:true}";

let browser;
async function getBrowser() { return browser || (browser = await chromium.launch()); }
async function closeBrowser() { if (browser) await browser.close(); browser = null; }

// opts.cloud: use the fake Supabase. opts.confirm: new accounts must confirm their email first.
// opts.init: a function (or list of functions) run in the page before the app starts, e.g. FAKE_FILES below.
// An entry of opts.init may also be { run, arg }: the function is then called with that argument.
// opts.tz and opts.locale: the phone's time zone and language. A new install takes its country from the time zone, so the
// default is a phone in Lebanon set to British English; pass both to try another country.
async function openApp(opts = {}) {
  const b = await getBrowser();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: opts.tz || 'Asia/Beirut', locale: opts.locale || 'en-GB' });
  await ctx.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: opts.config || (opts.cloud ? CLOUD_CONFIG : 'window.PD_CONFIG={}') }));
  await ctx.route('**/vendor/supabase.js', r => r.fulfill({ contentType: 'text/javascript', path: FAKE }));
  if (opts.confirm) await ctx.addInitScript(() => localStorage.setItem('fakeConfirm', '1'));
  for (const f of [].concat(opts.init || [])) await (typeof f === 'function' ? ctx.addInitScript(f) : ctx.addInitScript(f.run, f.arg));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP);
  await page.waitForTimeout(500);
  return { ctx, page, errors };
}

// Creates an account in the fake cloud and lands in the app.
async function signUp(page, name = 'Karim Haddad', email = 'karim@example.com', pass = 'secret123') {
  await page.click('[data-act=authMode][data-v=up]');
  await page.fill('#au-name', name);
  await page.fill('#au-email', email);
  await page.fill('#au-pass', pass);
  await page.check('#au-agree');
  await page.click('#au-go');
  await page.waitForTimeout(1200);
}

// Starts the app on its own with the sample practice.
async function startDemo(page, name = 'Karim Haddad') {
  await page.fill('#o-name', name);
  await page.click('[data-act=onbStart][data-demo]');
  await page.waitForTimeout(600);
}

// The installed app with a stand-in for Capacitor's Filesystem plugin; the "files" live in localStorage under fakeFS.
const FAKE_FILES = () => {
  const files = () => JSON.parse(localStorage.getItem('fakeFS') || '{}'), put = f => localStorage.setItem('fakeFS', JSON.stringify(f));
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { Filesystem: {
    async writeFile(o) { const f = files(); f[o.directory + '/' + o.path] = o.data; put(f); return { uri: 'file:///' + o.path }; },
    async readFile(o) { const f = files(), k = o.directory + '/' + o.path; if (!(k in f)) throw new Error('File does not exist'); return { data: f[k] }; },
    async deleteFile(o) { const f = files(), k = o.directory + '/' + o.path; if (!(k in f)) throw new Error('File does not exist'); delete f[k]; put(f); },
  } } };
};
// Adds a stand-in for Capacitor's Share plugin to FAKE_FILES (pass both, in this order): what was handed to the share
// menu is kept in localStorage under fakeShare. Set localStorage fakeShareCancel to '1' to play a cancelled share.
const FAKE_SHARE = () => {
  window.Capacitor.Plugins.Share = { async share(o) {
    const L = JSON.parse(localStorage.getItem('fakeShare') || '[]'); L.push({ title: o.title, files: o.files }); localStorage.setItem('fakeShare', JSON.stringify(L));
    if (localStorage.getItem('fakeShareCancel')) throw new Error('Share canceled');
    return {};
  } };
};
const fakeFiles = page => page.evaluate(() => JSON.parse(localStorage.getItem('fakeFS') || '{}'));

const fakeServer = page => page.evaluate(() => JSON.parse(localStorage.getItem('fakeServer') || '{}'));

module.exports = { ROOT, APP, SITE, FAKE, CLOUD_CONFIG, getBrowser, closeBrowser, openApp, signUp, startDemo, fakeServer, FAKE_FILES, FAKE_SHARE, fakeFiles };
