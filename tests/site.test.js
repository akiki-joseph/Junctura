// The website: home page, client page and the legal pages Google Play and the App Store ask for.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { ROOT, SITE, getBrowser, closeBrowser } = require('./helpers');

let site;
before(() => {
  site = fs.mkdtempSync(path.join(os.tmpdir(), 'junctura-site-'));
  fs.cpSync(SITE, site, { recursive: true });
  for (const f of ['anim.js', 'exercises.js', 'config.js']) fs.copyFileSync(path.join(ROOT, 'www', f), path.join(site, f));
  fs.cpSync(path.join(ROOT, 'www', 'fonts'), path.join(site, 'fonts'), { recursive: true });
});
after(async () => { await closeBrowser(); fs.rmSync(site, { recursive: true, force: true }); });

test('legal pages load, link to each other, and every local link and file exists', async () => {
  const page = await (await getBrowser()).newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const failed = []; page.on('requestfailed', r => failed.push(r.url()));
  for (const f of ['index.html', 'privacy.html', 'terms.html', 'delete-account.html']) {
    await page.goto(`file://${site}/${f}`);
    const links = await page.$$eval('a[href]', a => a.map(x => x.getAttribute('href')).filter(h => !/^(https?:|mailto:)/.test(h)));
    for (const h of links) {
      const target = path.join(site, h === './' ? 'index.html' : h.split('#')[0]);
      assert.ok(fs.existsSync(target), `${f} links to ${h}, which is missing`);
    }
    const text = await page.textContent('body');
    if (f !== 'index.html') for (const other of ['Privacy policy', 'Terms of use', 'Delete your account']) assert.ok(text.includes(other), `${f} links to ${other}`);
  }
  for (const f of ['privacy.html', 'terms.html', 'delete-account.html']) {
    const html = fs.readFileSync(path.join(site, f), 'utf8');
    assert.doesNotMatch(html, /\{\{[A-Z_]+\}\}/, `${f} still has a placeholder`);
    assert.match(html, /mailto:junctura\.app@gmail\.com/, `${f} shows the contact email`);
  }
  await page.goto(`file://${site}/privacy.html`);
  assert.match(await page.textContent('main'), /no advertising and no analytics/);
  await page.goto(`file://${site}/delete-account.html`);
  assert.match(await page.textContent('main'), /Settings → Account/);
  assert.deepEqual(failed, []);
  assert.deepEqual(errors, []);
});

const mainText = async (page, f) => { await page.goto(`file://${site}/${f}`); return (await page.textContent('main')).replace(/\s+/g, ' '); };

test('privacy policy: written for any country, names every company that helps, and says what the phone keeps', async () => {
  const page = await (await getBrowser()).newPage();
  const t = await mainText(page, 'privacy.html');
  // who answers for the data, without an invented company
  assert.match(t, /Junctura is run by its developer under the name Junctura/);
  assert.match(t, /not a registered company at this time/);
  assert.doesNotMatch(t, /independent developer|Law No\. 81/i);
  assert.doesNotMatch(await page.content(), /\[[^\]]*(name|address|company|TODO|TBD)[^\]]*\]|XXX|lorem/i, 'no placeholder');
  assert.match(t, /you are the "controller" and Junctura is your "processor"/);
  // every company, in one table
  const rows = await page.$$eval('table tbody tr', a => a.map(r => r.cells[0].textContent));
  for (const name of ['Supabase', 'email provider', 'GitHub Pages', 'WhatsApp Business Platform', 'Google Play', 'Apple App Store', 'RevenueCat']) assert.ok(rows.some(r => r.includes(name)), `the list of companies has ${name}`);
  assert.equal(rows.length, 7);
  // Europe and the UK
  assert.match(t, /European Union, the EEA, the United Kingdom or Switzerland/);
  assert.match(t, /legal bases/); assert.match(t, /our contract with you/); assert.match(t, /legitimate interest/);
  assert.match(t, /access your data, have it corrected or deleted, restrict or object to its use, and receive it in a portable form/);
  assert.match(t, /standard contractual clauses/);
  assert.match(t, /complain to the data protection authority of the country where you live or work/);
  // United States
  assert.match(t, /does not offer a Business Associate Agreement \(BAA\) at this time/);
  assert.match(t, /do not store protected health information in Junctura until a BAA is available/);
  assert.match(t, /do not sell personal information/);
  // children, retention
  assert.match(t, /Children.*aged 18 or over.*parent or guardian/);
  assert.match(t, /90 days/); assert.match(t, /12 months/); assert.match(t, /within 30 days/);
  // what the app really does (the app's own notes on data handling)
  assert.match(t, /private file that only Junctura can read/);
  assert.match(t, /leave its data out of the phone's cloud backup/);
  assert.match(t, /kept out of iCloud backup/);
  assert.match(t, /measurements, waitlist entry and exercise page are deleted/);
  assert.match(t, /Calendar \(Android only/);
  assert.match(t, /The iPhone app asks for no permission other than notifications/);
  assert.match(t, /ask RevenueCat when the app starts/);
  assert.match(t, /which store \(Google Play or the App Store\) bills it/);
  assert.match(t, /installed directly from our website and the web copy never contact RevenueCat/);
  // settings kept in the account, and what the phone is read for
  assert.match(t, /tax number, phone, email address, business address and signature/);
  assert.match(t, /your country, currency, time zone and date style; the language of messages to clients/);
  assert.match(t, /reads the phone's time zone and language, only to suggest/);
  // other people in a client's record: the referrer and a parent or guardian
  assert.match(t, /name and the phone number or email address of the person who referred the client/);
  assert.match(t, /consent signed by a parent or guardian holds that person's name and relationship/);
  // clinical records keep their history
  assert.match(t, /clinical alerts \(precautions, contraindications, allergies and relevant medical history\)/);
  assert.match(t, /its earlier wordings and, once you sign it, the time of signing and any addenda/);
  assert.match(t, /marked "entered in error" with your reason and stays in the client's file, struck through/);
  assert.match(t, /Every consent a client signs is kept/);
  assert.match(t, /the chart of the earlier day is kept with its date/);
  assert.match(t, /A single measurement can be corrected or deleted/);
  // the exercise page record
  assert.match(t, /sets, repetitions, holds, side, times a day and the short note you typed/);
  assert.match(t, /the language of the page/);
  assert.match(t, /points out to you a pain rating of 7 or more/);
  // invoices are kept records, also after the client is deleted
  assert.match(t, /A wrong invoice is marked void and stays in the list/);
  assert.match(t, /invoices of a client you delete are not deleted with the client/);
  assert.match(t, /Money → Invoices with the client's name, phone number and address on them/);
  assert.match(t, /tap Remove the name to take the name, phone number and address off it for good/);
  assert.match(t, /Invoices are deleted completely when you erase everything or delete your account/);
  // one client's whole record, and files made for sharing
  assert.match(t, /client's file → Details → Export record/);
  assert.match(t, /removes the file from there the next time it starts a day or more later, and at once when you sign out/);
  assert.match(t, /spreadsheet "With clinical columns" hold health information/);
  // what goes into the phone's calendar on Android
  assert.match(t, /Import reads the events of the last 12 months and the next 12 \(title, time, place and description\)/);
  assert.match(t, /with the client's name, the service, the place .*, the client's phone number and the session's notes/);
  assert.match(t, /may then copy those events to its own servers and to your other devices/);
  assert.match(t, /sessions written into your phone's calendar \(Android\), which signing out or deleting your account does not remove/);
  // the app says the same things where they happen: the labels and sentences the policy relies on are in the app
  const app = fs.readFileSync(path.join(ROOT, 'www', 'index.html'), 'utf8');
  for (const said of ['Export record', 'Remove the name', 'Money → Invoices', 'Entered in error', 'With clinical columns', 'Erase everything',
    'with the client’s name, the service, the place, the phone number and the session’s notes', 'title, time, place and description', 'PAIN_HIGH=7,PAIN_DAYS=3'])
    assert.ok(app.includes(said), `the app still says "${said}"`);
  // the kinds of data the iPhone app declares to Apple (native/ios/PrivacyInfo.xcprivacy) are all in the policy
  const declared = fs.readFileSync(path.join(ROOT, 'native', 'ios', 'PrivacyInfo.xcprivacy'), 'utf8').match(/NSPrivacyCollectedDataType[A-Z]\w+/g) || [];
  const words = { Name: /name/, EmailAddress: /email address/, PhoneNumber: /phone number/, PhysicalAddress: /home addresses/, Health: /health information/, OtherFinancialInfo: /payments and expenses/, OtherUserContent: /treatment notes/, UserID: /account number/, PurchaseHistory: /purchases of Junctura Pro/ };
  const kinds = [...new Set(declared.map(d => d.replace('NSPrivacyCollectedDataType', '')))].filter(k => !/^(s|Linked|Tracking|Purposes|Purpose\w+)$/.test(k));
  assert.ok(kinds.length >= 9, 'the privacy file lists the kinds of data');
  for (const k of kinds) { assert.ok(words[k], `the test knows the kind ${k}`); assert.match(t, words[k], `the policy covers ${k}`); }
  // the Android builds really turn the phone's cloud backup off for the app
  const apk = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'build-apk.yml'), 'utf8');
  assert.match(apk, /android:allowBackup="false"/);
  await page.close();
});

test('terms: both stores, automatic renewal, refunds, and a law clause that takes nothing from the user', async () => {
  const page = await (await getBrowser()).newPage();
  const t = await mainText(page, 'terms.html');
  assert.match(t, /Google Play charges your Google account/);
  assert.match(t, /Apple charges your Apple account/);
  assert.match(t, /renews automatically for the same period and at the same price until you cancel/);
  assert.match(t, /at least 24 hours before the current period ends/);
  assert.match(t, /Play Store → your profile picture → Payments and subscriptions → Subscriptions/);
  assert.match(t, /Settings → your name → Subscriptions/);
  assert.match(t, /Deleting your account or the app does not cancel a subscription/);
  assert.match(t, /Refunds are decided and paid by the store that billed you/);
  assert.match(t, /right to withdraw from a purchase or to a refund, nothing here limits it/);
  assert.match(t, /never turns into a paid subscription by itself/);
  assert.match(t, /can still open and export your data, including the invoices you already saved/);
  // clinical judgement stays with the professional, and record keeping is theirs
  assert.match(t, /mark "Teach in clinic first" and the thresholds the app shows .* are general starting points/);
  assert.match(t, /Nobody at Junctura watches these ratings, and the page is not a way to reach urgent care/);
  assert.match(t, /not a certified medical records system/);
  assert.match(t, /deleting a client erases their notes, signed or not, and deleting your account erases everything/);
  assert.match(t, /a referring doctor or a parent or guardian/);
  assert.match(t, /client's file → Details → Export record gives that client's whole record as a PDF or as a data file, on every plan/);
  assert.match(t, /once per email address/);
  // Apple's minimum terms for an app with its own terms of use
  assert.match(t, /between you and Junctura, not Apple/);
  assert.match(t, /Apple and its subsidiaries are third-party beneficiaries/);
  // the processing agreement EU and UK professionals need
  assert.match(t, /Only on your instructions/); assert.match(t, /without undue delay/); assert.match(t, /Deleting your account deletes your clients' records/);
  assert.equal(await page.$eval('a[href="privacy.html#where"]', a => a.textContent), 'privacy policy');
  // HIPAA said plainly here too
  assert.match(t, /does not offer a Business Associate Agreement at this time/);
  // the law clause
  assert.match(t, /does not take away any protection that the law of the country where you live gives you/);
  assert.match(t, /courts of your own country/);
  assert.doesNotMatch(t, /These terms are governed by the laws of Lebanon\.$/m);
  // anchors the pages use to point at each other exist
  for (const [f, id] of [['terms.html', 'processing'], ['privacy.html', 'where']]) { await page.goto(`file://${site}/${f}`); assert.ok(await page.$('#' + id), `${f}#${id}`); }
  const del = await mainText(page, 'delete-account.html');
  assert.match(del, /Deleting your account does not cancel it: Google Play or the App Store keeps charging you until you cancel it/);
  assert.match(del, /private backup file/);
  assert.match(del, /treatment notes \(signed or not, with their earlier versions and addenda\)/);
  assert.match(del, /invoices, payments and expenses/);
  assert.match(del, /That client's invoices stay under Money → Invoices/);
  assert.match(del, /tap Remove the name: the number, date and amounts remain/);
  assert.match(del, /are not removed by deleting the account: to remove them, use Erase everything/);
  assert.match(del, /Settings → Sample data → Erase everything/);
  await page.close();
});

test('home page: for professionals anywhere, "from" prices, both stores as plain "coming soon" text', async () => {
  const page = await (await getBrowser()).newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`file://${site}/index.html`);
  const t = (await page.textContent('body')).replace(/\s+/g, ' ');
  assert.match(t, /physiotherapists, physical therapists and rehabilitation professionals, wherever you practise/);
  assert.doesNotMatch(t, /Lebanon/);
  assert.match(t, /from \$14\.99 \/ month/);
  assert.match(t, /local pricing in some countries/);
  assert.deepEqual(await page.$$eval('.stores .store', a => a.map(x => x.textContent)), ['Coming soonGoogle Play', 'Coming soonApp Store']);
  // no store badge artwork: the only pictures are the logo and the three screenshots
  assert.deepEqual(await page.$$eval('img', a => a.map(x => x.getAttribute('src')).sort()), ['icon.svg', 'img/client.webp', 'img/page.webp', 'img/today.webp']);
  assert.equal(await page.$$eval('.stores a, .stores img, .stores svg', a => a.length), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a phone');
  await page.close();
});
