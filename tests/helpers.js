// Shared set-up for the end-to-end tests: opens the app (www/index.html) in Chromium,
// either on its own (no cloud) or with the fake Supabase in tests/fake-supabase.js.
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const APP = 'file://' + path.join(ROOT, 'www', 'index.html');
const SITE = path.join(ROOT, 'site');
const FAKE = path.join(__dirname, 'fake-supabase.js');
const CLOUD_CONFIG = "window.PD_CONFIG={supabaseUrl:'https://x.supabase.co',supabaseKey:'k',siteUrl:'https://site.example/',autoRemindLive:true}";

let browser;
async function getBrowser() { return browser || (browser = await chromium.launch()); }
async function closeBrowser() { if (browser) await browser.close(); browser = null; }

// opts.cloud: use the fake Supabase. opts.confirm: new accounts must confirm their email first.
// opts.init: a function (or list of functions) run in the page before the app starts, e.g. FAKE_FILES below.
async function openApp(opts = {}) {
  const b = await getBrowser();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: opts.tz || 'Asia/Beirut' });
  await ctx.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: opts.config || (opts.cloud ? CLOUD_CONFIG : 'window.PD_CONFIG={}') }));
  await ctx.route('**/vendor/supabase.js', r => r.fulfill({ contentType: 'text/javascript', path: FAKE }));
  if (opts.confirm) await ctx.addInitScript(() => localStorage.setItem('fakeConfirm', '1'));
  for (const f of [].concat(opts.init || [])) await ctx.addInitScript(f);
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
const fakeFiles = page => page.evaluate(() => JSON.parse(localStorage.getItem('fakeFS') || '{}'));

const fakeServer = page => page.evaluate(() => JSON.parse(localStorage.getItem('fakeServer') || '{}'));

module.exports = { ROOT, APP, SITE, getBrowser, closeBrowser, openApp, signUp, startDemo, fakeServer, FAKE_FILES, fakeFiles };
