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
  assert.match(t, /technical log of sign-ins, which can contain the email address; that log is removed on the provider's schedule, within 30 days/);
  // what the app really does (the app's own notes on data handling)
  assert.match(t, /private file that only Junctura can read/);
  assert.match(t, /leave its data out of the phone's cloud backup/);
  // iPhone: only the second copy (a file under Library/NoCloud) is out of the phone's backup. The app's normal
  // storage is the web view's, which the phone backs up like any app's, and nothing in the iPhone build excludes
  // it. The page may promise more only when the build does more.
  assert.match(fs.readFileSync(path.join(ROOT, 'www', 'index.html'), 'utf8'), /const mirrorDir=\(\)=>[^;\n]*'ios'\?'LIBRARY_NO_CLOUD':'DATA'/, 'the second copy is written outside iCloud backup on iPhone');
  if (!/isExcludedFromBackup/.test(fs.readFileSync(path.join(ROOT, 'native', 'ios', 'prepare.rb'), 'utf8'))) {
    assert.match(t, /On iPhone this second file is kept out of iCloud backup, but the app's normal storage, which holds the same records, is part of the phone's own backup \(iCloud or a computer\) when you have that switched on/);
    assert.doesNotMatch(t, /on iPhone (the file|its data|the app's data) is kept out of iCloud backup[.;]/i);
  }
  // an exercise link made without a stored page carries the program inside itself (the app's progLink()), and no
  // deletion reaches it: the policy says what is inside such a link
  assert.match(fs.readFileSync(path.join(ROOT, 'www', 'index.html'), 'utf8'), /p\/#d=\$\{b64url\(progPayload\(c\)\)\}/);
  assert.match(t, /When the program cannot be stored with us \(you have no account, the phone has no connection, or your plan does not include client pages\), the link itself carries the program: the client's first name, your name, title and phone number/);
  assert.match(t, /Nothing of it is stored with us.*deleting the program, the client or your account cannot switch it off/);
  assert.match(t, /measurements, waitlist entry and exercise page are deleted/);
  assert.match(t, /Calendar \(Android only/);
  assert.match(t, /The iPhone app asks for no permission other than notifications/);
  assert.match(t, /ask RevenueCat when the app starts/);
  assert.match(t, /which store \(Google Play or the App Store\) bills it/);
  assert.match(t, /installed directly, outside Google Play, and the web copy never contact RevenueCat/);
  // the direct Android app comes from GitHub's release page: the pages say "from our website" only if the website offers it
  const offers = fs.readdirSync(site).filter(f => f.endsWith('.html')).some(f => /href="[^"]*(\.apk|\/releases)/i.test(fs.readFileSync(path.join(site, f), 'utf8')));
  const pageWords = f => fs.readFileSync(path.join(site, f), 'utf8').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  for (const f of ['privacy.html', 'terms.html']) if (!offers) assert.doesNotMatch(pageWords(f), /from (our|the) website/i, f);
  assert.match(pageWords('privacy.html'), /SMS \(only in the Android version installed directly, outside Google Play, not in the Google Play or iPhone versions/);
  assert.match(pageWords('terms.html'), /installed directly, outside Google Play, and the web copy do not sell subscriptions/);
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
  // deleting the account removes the sessions this phone wrote into its calendar (calOwnIds(): not imported events), not
  // those of other phones; signing out leaves the calendar as it is
  assert.match(fs.readFileSync(path.join(ROOT, 'www', 'index.html'), 'utf8'), /sb\(\)\.rpc\('delete_my_account'\)[^\n]*\n\s*calRemove\(calOwnIds\(\)\)/, 'deleting the account removes the calendar events this phone wrote');
  assert.match(t, /sessions written into your phone's calendar \(Android\): signing out does not remove them, and deleting your account removes the ones written by the phone you delete it on, not those written by your other phones/);
  assert.match(t, /removed from that calendar when the session or the client is deleted, when you erase everything, or when you delete your account on that phone/);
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
  // Why each kind is collected: to make the app work, and purchases also for the subscription service's totals
  // (RevenueCat asks every app that uses it to say so on both stores' forms). The privacy file, the two store
  // forms in the launch guide and the policy say the same.
  const xml = fs.readFileSync(path.join(ROOT, 'native', 'ios', 'PrivacyInfo.xcprivacy'), 'utf8');
  const purposes = Object.fromEntries([...xml.matchAll(/<string>NSPrivacyCollectedDataType(\w+)<\/string>[\s\S]*?<key>NSPrivacyCollectedDataTypePurposes<\/key>\s*<array>([\s\S]*?)<\/array>/g)]
    .map(m => [m[1], (m[2].match(/Purpose\w+/g) || []).map(x => x.replace('Purpose', '')).sort().join('+')]));
  assert.deepEqual(Object.keys(purposes).sort(), [...kinds].sort());
  for (const k of kinds) assert.equal(purposes[k], k === 'PurchaseHistory' ? 'Analytics+AppFunctionality' : 'AppFunctionality', `why ${k} is collected`);
  const launch = fs.readFileSync(path.join(ROOT, 'docs', 'LAUNCH.md'), 'utf8');
  const row = start => { const l = launch.split('\n').filter(x => x.startsWith(start)); assert.equal(l.length, 1, `one row starting "${start}" in the launch guide`); return l[0]; };
  assert.match(row('     | Purchases |'), /Purchase History \(App Functionality \*\*and Analytics\*\*\)/, 'App Privacy: purchase history');
  assert.match(launch, /answer: used for \*\*App Functionality\*\* only;[\s\S]{0,200}The one exception is \*\*Purchase History\*\*: tick \*\*App\s+Functionality\*\* and \*\*Analytics\*\*/);
  assert.match(row('| **Financial info** → Purchase history |'), /Collected · \*\*required\*\* · \*App functionality\* and \*Analytics\*/, 'Data safety: purchase history');
  assert.match(row('| **Location** → Approximate location |'), /Collected · \*\*required\*\* · \*App functionality\*.*never asks the phone for its location/, 'Data safety: approximate location');
  assert.doesNotMatch(launch.split('\n').find(x => /\| Not collected\./.test(x)), /Location/, 'Data safety: location is no longer under "Not collected"');
  assert.match(launch, /Do \*\*not\*\* tick \*\*Location\*\*/, 'App Privacy: location is not ticked on Apple\'s form');
  const rc = (await page.$$eval('table tr', a => a.map(r => r.textContent.replace(/\s+/g, ' ')))).find(r => r.includes('RevenueCat, Inc.'));
  assert.match(rc, /the internet \(IP\) address it comes from, from which RevenueCat works out your country/);
  assert.match(rc, /shows us totals of subscriptions .*not what you do in the app/);
  assert.match(t, /never asks your phone for its location/);
  assert.match(t, /no advertising and no analytics about how you use the app, no tracking tools/);
  assert.match(t, /One thing is counted: purchases\./);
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
  assert.match(del, /exercise pages stored with us, with the ticks and pain ratings on them; their links stop working\. A link that carries the program inside itself .{0,90} keeps opening, because nothing of it is stored with us/);
  // the provider's sign-in log can hold the email address: both pages say so, the database removes a deleted
  // account's entries from the copy inside the database, and the guide has the owner switch that copy off
  assert.match(del, /technical log of sign-ins, which can contain your email address.*removed on the provider's schedule, within 30 days/);
  assert.match(fs.readFileSync(path.join(ROOT, 'supabase', 'schema.sql'), 'utf8'), /delete from auth\.audit_log_entries\s+where payload ->> 'actor_id' = old\.id::text/);
  assert.match(fs.readFileSync(path.join(ROOT, 'docs', 'LAUNCH.md'), 'utf8').replace(/\s+/g, ' '), /switch \*\*Write audit logs to the database\*\* off → \*\*Save\*\*.{0,80}delete from auth\.audit_log_entries;/);
  assert.match(del, /treatment notes \(signed or not, with their earlier versions and addenda\)/);
  assert.match(del, /invoices, payments and expenses/);
  assert.match(del, /That client's invoices stay under Money → Invoices/);
  assert.match(del, /tap Remove the name: the number, date and amounts remain/);
  assert.match(del, /On Android, that phone also removes from its calendar the sessions Junctura wrote there, past ones included.*Events that were in the calendar before and that you imported into Junctura stay/);
  assert.match(del, /Sessions that another phone of yours wrote into its own calendar \(Android\) are not removed when you delete the account from a different phone or by email: to remove them, use Erase everything \(see below\) on that phone/);
  assert.doesNotMatch(del, /are not removed by deleting the account/);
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
  // Both stores read this page as the app's marketing page: it offers only what an account can have today. Automatic
  // WhatsApp reminders exist for nobody until the switch in www/config.js is on (docs/LAUNCH.md part 5).
  const live = /autoRemindLive:\s*true/.test(fs.readFileSync(path.join(ROOT, 'www', 'config.js'), 'utf8'));
  const pro = await page.$$eval('.ticks li', a => a.map(x => x.textContent).filter(x => /Automatic WhatsApp reminders/.test(x)));
  assert.equal(pro.length, 1);
  assert.equal(/coming soon/.test(pro[0]), !live, 'the Pro list says "coming soon" exactly while automatic reminders are off');
  if (!live) assert.doesNotMatch(t, /by themselves|Sent for you/, 'no automatic sending is promised while it is switched off');
  assert.match(t, /One tap sends each reminder on WhatsApp|Reminders go out on WhatsApp by themselves/);
  const guide5 = fs.readFileSync(path.join(ROOT, 'docs', 'LAUNCH.md'), 'utf8').replace(/\s+/g, ' ');
  assert.match(guide5.slice(guide5.indexOf('## 5. Automatic WhatsApp reminders'), guide5.indexOf('## 6. iPhone')), /the home page \(`site\/index\.html`\) says again that reminders go out by themselves/, 'the guide has the step that puts the sentences back');
  assert.deepEqual(await page.$$eval('.stores .store', a => a.map(x => x.textContent)), ['Coming soonGoogle Play', 'Coming soonApp Store']);
  // no store badge artwork: the only pictures are the logo and the three screenshots
  assert.deepEqual(await page.$$eval('img', a => a.map(x => x.getAttribute('src')).sort()), ['icon.svg', 'img/client.webp', 'img/page.webp', 'img/today.webp']);
  assert.equal(await page.$$eval('.stores a, .stores img, .stores svg', a => a.length), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a phone');
  await page.close();
});

// The guide and the README send the owner and the therapist to buttons by name. A label that was renamed in the app
// would send them looking for something that is not there.
test('launch guide and README: every app label they quote is in the app, and the steps that protect users are there', () => {
  const plain = s => s.replace(/[’‘]/g, "'");
  const app = plain(fs.readFileSync(path.join(ROOT, 'www', 'index.html'), 'utf8'));
  const guide = plain(fs.readFileSync(path.join(ROOT, 'docs', 'LAUNCH.md'), 'utf8')).replace(/\s+/g, ' ');
  const readme = plain(fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8')).replace(/\s+/g, ' ');
  const inGuide = ['Load sample data', 'Privacy & look', 'Set PIN', 'See Pro', 'Upgrade', 'Manage subscription', 'Delete my account', 'Restore purchases',
    'Junctura sends them on WhatsApp', 'The evening before', 'WhatsApp sent by Junctura', 'Back up now', 'Phone calendar', 'Import from phone calendar',
    "Junctura and your phone's calendar", 'Bring in your calendar', 'Import a calendar file (.ics)', 'Save and share PDF', 'Export record', 'PDF to read or print',
    'Save and sign', 'Entered in error', 'Mark void', 'Remove the name', 'Next invoice number', 'Owed to you', 'Teach in clinic first', 'Set with numbers',
    'Lower is better', 'Notes to write', 'Consent signed', 'Layout of a new note', 'Language of messages to clients', 'Consent text clients sign',
    'Invoices, letters and consent', 'Get a reminder before each session?', 'Allow notifications', 'Send receipt', 'Reach out', 'Exercise library',
    'Outcome measures', 'Home exercises', 'Is your practice in', 'Treatment notes', 'Add note', 'an appointment just opened', 'changed after signing',
    'Client reminders', 'Sign out', 'Automatic WhatsApp reminders are not available yet', 'This phone sends them', 'This phone reminds me',
    'No automatic reminders', 'Show done sessions without a note on Today'];
  for (const l of inGuide) { assert.ok(guide.includes(l), `the guide quotes "${l}"`); assert.ok(app.includes(l), `the app has "${l}", which the guide quotes`); }
  const inReadme = ['Import from phone calendar', 'Add my sessions to the calendar automatically', 'Send test SMS', 'Notify me to send it on WhatsApp', 'Exercise library',
    'Teach in clinic first', 'Save and sign', 'Entered in error', 'Export record', 'Mark void', 'Money only', 'With clinical columns', 'Import a calendar file (.ics)',
    'From a file (.ics)', 'Back up now', 'Restore a backup', 'Sync now', 'Change password', 'Sign out', 'Delete my account', 'Reminders to send', 'How did these go?'];
  for (const l of inReadme) { assert.ok(readme.includes(l), `the README quotes "${l}"`); assert.ok(app.includes(l), `the app has "${l}", which the README quotes`); }
  // names that are gone from the app are gone from both
  for (const old of ['McKenzie', 'Needs supervision', 'supervision or advanced-stage label', 'Import Google / Outlook calendar', '3 sets × 12 reps by default', 'as a clean image'])
    assert.ok(!readme.includes(old), `the README no longer says "${old}"`);
  for (const old of ['Settings → Privacy →', 'McKenzie']) assert.ok(!guide.includes(old), `the guide no longer says "${old}"`);
  // the steps that stand between this build and real users
  assert.match(guide, /Ask the physiotherapist to review the clinical content, before the stores open/);
  assert.match(guide, /Have each language read by a native speaker, before you advertise that language/);
  assert.match(guide, /your friend's phone must run the new version/);
  // before the therapist updates: every device on the account the same day, and a look at the reminder switch that was shown too early
  const update = guide.slice(guide.indexOf("**e. Update your friend's phone together with him.**"), guide.indexOf('**f. '));
  assert.match(update, /Every phone and tablet signed in to his account is updated the same day/);
  assert.match(update, /can change a note he has signed, it sends reminders with no text .{0,80}, and it rewrites the practice's time zone/);
  assert.match(update, /\*\*Settings\*\* → \*\*Client reminders\*\*: is \*\*Junctura sends them on WhatsApp\*\* ticked\?/);
  assert.ok(update.indexOf('Every phone and tablet') < update.indexOf('After the update, look at his app with him'), 'the other devices come before the update, not after');
  assert.ok(!guide.includes('His SMS reminders are not affected'), 'not true for a phone on which the WhatsApp switch was ticked');
  assert.match(guide, /rewrites that time zone from the phone at every sync/);
  assert.match(guide, /The Free plan's limits start with the app version that carries the key/);
  assert.match(guide, /The \*\*directly installed Android app\*\* \(your friend's\) cannot sell/);
  assert.match(guide, /identifier exactly `pro`/);
  assert.match(guide, /package \*\*Monthly\*\*: the two monthly products; package \*\*Annual\*\*: the two yearly products/);
  // after the update the app asks what to do with reminders when the WhatsApp switch was left on: the guide sends the
  // owner to that notice before the next reminder is due, and the old advice to set them by hand is gone
  assert.match(update, /If it was ticked, the new version asks him what to do \(point 2 after the update\)/);
  assert.match(update, /2\. Only if \*\*Junctura sends them on WhatsApp\*\* was ticked before the update: \*\*Today\*\*.{0,80}shows \*\*Automatic WhatsApp reminders are not available yet\*\*/);
  assert.match(app, /const autoRemindHeld=\(\)=>cloudOn\(\)&&!!S\.settings\.autoRemind&&!autoRemindLive\(\)/, 'the notice shows while the switch is on and the server cannot send');
  // "Notes to write" stays off on data from before the card existed (no ww mark), so the guide says it is off for him
  assert.match(app, /const noteAskOn=\(\)=>S\.settings\.noteAsk==null\?S\.settings\.ww===1:/);
  assert.match(update, /the new card \*\*Notes to write\*\* is off for him after the update/);
  assert.match(readme, /Notes to write\*\*: .{0,200}off on an app updated from an earlier version until .{0,40}Show done sessions without a note on Today/);
  // the month calendar's days show bare numbers (monthAmt()), which the guide tells him about
  assert.match(app, /function monthAmt\(n\)/);
  assert.match(update, /A day in the month view now shows a short bare number \(116, 1\.3k\) without the `\$`/);
  // the numbers the physiotherapist is asked to review are the ones in the app
  const high = app.match(/PAIN_HIGH=(\d+),PAIN_DAYS=(\d+)/);
  assert.ok(guide.includes(`rates their pain ${high[1]} out of 10 or more`) && guide.includes(`for ${high[2]} days`), 'the pain alarm in the guide is the app\'s');
  const mdc = k => +app.match(new RegExp("\\{k:'" + k + "',[^}]*?mdc:([\\d.]+)"))[1];
  for (const [k, said] of [['pain', 'pain 2 points'], ['rom', 'range of motion 5°'], ['tug', 'Timed Up and Go 3 s'], ['sts5', 'five times sit to stand 2.3 s'], ['6mwt', '6-minute walk 30 m'], ['grip', 'grip 5 kg'], ['odi', 'Oswestry 10 points'], ['ndi', 'Neck Disability Index 5 points'], ['qdash', 'QuickDASH 8 points'], ['koos', 'KOOS 8 points']]) {
    assert.ok(guide.includes(said), `the guide lists "${said}"`);
    assert.equal(mdc(k), +said.match(/([\d.]+)\D*$/)[1], `the threshold for ${k} in the guide is the app's`);
  }
  // Roland-Morris: a share of the first score, with a floor and a ceiling, and a fixed worsening
  const rm = app.match(/\{k:'rmdq',[^}]*?mdc:(\d+),mdcPct:(\d+),mdcMin:(\d+)/);
  assert.ok(rm, 'the app has the Roland-Morris thresholds');
  assert.ok(guide.includes(`Roland-Morris: an improvement from ${rm[2]}% of the first score, at least ${rm[3]} and at most ${rm[1]} points, a worsening from ${rm[1]} points`), 'the Roland-Morris threshold in the guide is the app\'s');
  // the usual doses the guide asks him to confirm are the ones a new item starts with (column 7 of www/exercises.js)
  const ex = fs.readFileSync(path.join(ROOT, 'www', 'exercises.js'), 'utf8');
  const doseOf = n => { const m = ex.match(new RegExp('^\\[' + n + ', \\d+, "[^"]*", "[^"]*", "[^"]*", "[^"]*"(?:, "([^"]*)")?\\]', 'm')); assert.ok(m, `exercise ${n} is in the catalogue`); return m[1] || ''; };
  const said = { '3 × 30 s': '3x30s', '3 min': '3min', '10 × 5 s hold': '10x5s hold', '3 × 12': '' };
  for (const [n, d] of [[732, '3 × 30 s'], [721, '3 min'], [470, '3 min'], [479, '3 min'], [480, '3 min'], [740, '10 × 5 s hold'], [472, '10 × 5 s hold'], [79, '3 × 30 s'], [635, '3 × 30 s']]) {
    assert.ok(new RegExp(n + ' [a-z ]+ ' + d.replace(/[×]/g, '×')).test(guide), `the guide lists exercise ${n} at ${d}`);
    assert.equal(doseOf(n), said[d], `exercise ${n} starts at ${d} in the app`);
  }
  for (const n of [443, 445, 446, 447]) { assert.ok(guide.includes(`${n} `), `the guide lists hop ${n}`); assert.equal(doseOf(n), '', `hop ${n} starts at 3 × 12`); }
  // the policy's "90 days" for exercise page ticks and pain ratings holds only with the nightly job the
  // database file sets up: the guide has the owner check that it is there
  const schema = fs.readFileSync(path.join(ROOT, 'supabase', 'schema.sql'), 'utf8');
  assert.match(schema, /cron\.schedule\('junctura-program-cleanup', '[\d* ]+', 'select public\.prune_shared_programs\(\)'\)/);
  assert.match(guide, /select jobname, schedule from cron\.job;.{0,80}must list `junctura-program-cleanup`/);
  assert.match(guide, /\*\*Database\*\* → \*\*Extensions\*\* → search \*\*pg_cron\*\*/);
  // Both Android versions are the one app (one id in capacitor.config.json) signed with different keys, so Android
  // refuses one over the other, and removing an app erases what is only on the phone (no cloud backup of it, by
  // design). The guide warns before the first install from Google Play, and keeps the therapist on the direct app.
  assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, 'capacitor.config.json'), 'utf8')).appId, 'com.junctura.app');
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'build-apk.yml'), 'utf8'), /applicationIdSuffix|applicationId\s*[="']/, 'neither version changes the app id');
  const part3 = guide.slice(guide.indexOf('## 3. Google Play'), guide.indexOf('## 4. Subscriptions'));
  assert.match(part3, /the Google Play version and the directly installed version cannot be on the same phone/);
  assert.match(part3, /\*\*Sync now\*\*.{0,200}\*\*Back up now\*\*, and keep the file.{0,120}Only then remove the app, install Junctura from Google Play and sign in/);
  assert.match(part3, /Removing the app deletes everything on that phone that is not in an account or in a backup file/);
  const part46 = guide.slice(guide.indexOf('### 4.6'), guide.indexOf('### 4.7'));
  assert.match(part46, /on a phone that does not hold the directly installed app \(part 3 step 5/);
  // A subscription bought in a TestFlight build renews once a day (Apple, since December 2024); only Google's licence
  // testers get months of five minutes. A guide that says "a few minutes" for iPhone has the owner wait for nothing.
  for (const sentence of part46.split(/(?<=[.:])\s/)) assert.ok(!(/TestFlight|iPhone/.test(sentence) && /every few minutes/.test(sentence)), sentence);
  assert.match(part46, /purchases made in a TestFlight build are free test purchases and renew once a day/);
  assert.match(part46, /a few minutes on Android, up to a day on iPhone \(look again the next day\)/);
  // the lock on a signed note is kept by the app, not by the database: the owner is told what an older copy can still do
  assert.match(guide, /Until every phone on his account runs this version, an older copy can still change or delete a signed note/);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'supabase', 'schema.sql'), 'utf8'), /signedAt/, 'no rule in the database rewrites what a phone uploads; if one is added, the guide and CLAUDE.md change with it');
  assert.match(guide, /He stays on the directly installed app.{0,60}he never needs the Google Play version/);
  assert.ok(app.includes('Sync now') && app.includes("'Last synced '") && app.includes("'just now'"), 'the app has the sync button and line the guide quotes');
  // what the stores are told about the calendar is what the app does
  assert.match(guide, /Calendar events \| Collected · optional/);
});
