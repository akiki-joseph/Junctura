// The files the store builds are made from (.github/workflows/build-apk.yml and build-ios.yml).
// The builds themselves run on GitHub; these checks catch a broken ingredient before a 20-minute build does.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const pkg = JSON.parse(read('package.json'));
const py = (args, opts = {}) => spawnSync('python3', args, { encoding: 'utf8', ...opts });

// width, height and colour type of a PNG, from its first chunk (2 = RGB, 6 = RGB with transparency)
function png(file) {
  const b = fs.readFileSync(path.join(ROOT, file));
  assert.equal(b.subarray(1, 4).toString(), 'PNG', file + ' is a PNG');
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), colour: b[25] };
}

test('one version for both stores, and every Capacitor package on the same major version', () => {
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/, 'Apple only accepts three numbers such as 1.0.0');
  const major = v => (String(v).match(/\d+/) || [])[0];
  const core = major(pkg.dependencies['@capacitor/core']);
  for (const name of ['@capacitor/android', '@capacitor/ios']) {
    assert.ok(pkg.dependencies[name], name + ' is a dependency');
    assert.equal(major(pkg.dependencies[name]), core, name + ' has the major version of @capacitor/core');
  }
  assert.equal(major(pkg.devDependencies['@capacitor/cli']), core);
  // "latest" of @capacitor/ios is a newer major that needs a newer core: never install it unpinned
  assert.match(pkg.dependencies['@capacitor/ios'], /^[\^~]?\d/);
  const apk = read('.github/workflows/build-apk.yml'), ios = read('.github/workflows/build-ios.yml');
  for (const [name, wf] of [['build-apk.yml', apk], ['build-ios.yml', ios]]) {
    assert.match(wf, /require\('\.\/package\.json'\)\.version/, name + ' takes the version from package.json');
    assert.match(wf, /window\.PD_BUILD=\{version:"%s",build:%s\}/, name + ' writes www/build.js for the app');
  }
  assert.doesNotMatch(apk, /versionName "build /, 'the old "build N" version name is gone');
  assert.match(apk, /versionCode \$\{\{ github\.run_number \}\}/, 'the build number is still the run number');
});

test('store icons: the right sizes, and no transparency for Apple', () => {
  assert.deepEqual(png('icons/app-store-1024.png'), { w: 1024, h: 1024, colour: 2 });
  const play = png('icons/play-store-512.png');
  assert.deepEqual([play.w, play.h], [512, 512]);
  const splash = png('native/ios/splash.png');
  assert.deepEqual([splash.w, splash.h, splash.colour], [2732, 2732, 2]);
  // the plain launcher pictures for Android 7 are still there
  for (const [d, size] of [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]) {
    assert.equal(png(`icons/${d}.png`).w, size);
  }
});

test('Android adaptive icon: both layers exist, brand colour behind, mark inside the safe zone', () => {
  const res = 'native/android-res/';
  for (const name of ['ic_launcher', 'ic_launcher_round']) {
    const xml = read(`${res}mipmap-anydpi-v26/${name}.xml`);
    assert.match(xml, /<background android:drawable="@color\/ic_launcher_background"/);
    for (const layer of ['foreground', 'monochrome']) {
      const m = xml.match(new RegExp(`<${layer} android:drawable="@drawable/([a-z_]+)"`));
      assert.ok(m, `${name}.xml has a ${layer} layer`);
      assert.ok(fs.existsSync(path.join(ROOT, res, 'drawable', m[1] + '.xml')), m[1] + '.xml exists');
    }
  }
  assert.match(read(res + 'values/ic_launcher_background.xml'), /<color name="ic_launcher_background">#5B4BFF<\/color>/i);
  // the same colour as the website's icon
  assert.match(read('site/icon.svg'), /fill="#5b4bff"/i);

  for (const file of ['junctura_icon_foreground', 'junctura_icon_monochrome']) {
    const xml = read(`${res}drawable/${file}.xml`);
    assert.match(xml, /android:viewportWidth="108"/);
    const num = k => Number(xml.match(new RegExp(`android:${k}="([\\d.]+)"`))[1]);
    const s = num('scaleX'), tx = num('translateX'), ty = num('translateY');
    assert.equal(num('scaleY'), s);
    // the outermost points of the mark (in the units of site/icon.svg): dot centres plus their radius,
    // and the bottom of the curve plus half the stroke. All must stay inside the 66dp circle (radius 33).
    const far = [[66, 18, 11], [18, 58, 11], [42, 58, 30.5]];
    for (const [x, y, r] of far) {
      const d = Math.hypot(tx + x * s - 54, ty + y * s - 54) + r * s;
      assert.ok(d <= 33, `${file}: a part of the mark reaches ${d.toFixed(1)}dp from the centre`);
    }
    if (file.endsWith('monochrome')) assert.doesNotMatch(xml, /#2EE6A6/i, 'the one-colour layer has one colour');
  }
  const wf = read('.github/workflows/build-apk.yml');
  assert.doesNotMatch(wf, /rm -rf [^\n]*mipmap-anydpi-v26/, 'the build no longer deletes the adaptive icon');
  assert.match(wf, /native\/android-res\/mipmap-anydpi-v26/);
});

test('iPhone privacy manifest: no tracking, and a reason for each "required reason" API', () => {
  const xml = read('native/ios/PrivacyInfo.xcprivacy');
  assert.match(xml, /<key>NSPrivacyTracking<\/key>\s*<false\/>/);
  assert.match(xml, /<key>NSPrivacyTrackingDomains<\/key>\s*<array\/>/);
  const reason = cat => (xml.match(new RegExp(
    `<string>NSPrivacyAccessedAPICategory${cat}</string>\\s*<key>NSPrivacyAccessedAPITypeReasons</key>\\s*<array>\\s*<string>([A-Z0-9.]+)</string>`)) || [])[1];
  assert.equal(reason('FileTimestamp'), 'C617.1', '@capacitor/filesystem reads file dates');
  assert.equal(reason('UserDefaults'), 'CA92.1', 'RevenueCat keeps settings in UserDefaults');
  // every kind of data is declared as linked to the account, for the app to work, and never for tracking
  const kinds = xml.match(/<string>NSPrivacyCollectedDataType[A-Za-z]+<\/string>/g).filter(s => !/Purpose/.test(s));
  assert.ok(kinds.length >= 8);
  for (const k of ['Name', 'EmailAddress', 'PhoneNumber', 'Health', 'PurchaseHistory', 'UserID']) {
    assert.ok(kinds.includes(`<string>NSPrivacyCollectedDataType${k}</string>`), k + ' is declared');
  }
  assert.equal((xml.match(/<key>NSPrivacyCollectedDataTypeTracking<\/key>\s*<false\/>/g) || []).length, kinds.length);
  assert.doesNotMatch(xml, /<key>NSPrivacyCollectedDataTypeTracking<\/key>\s*<true\/>/);
  // balanced, so Xcode can read it
  for (const tag of ['dict', 'array', 'plist']) {
    assert.equal((xml.match(new RegExp(`<${tag}[ >]`, 'g')) || []).length, (xml.match(new RegExp(`</${tag}>`, 'g')) || []).length, tag);
  }
});

test('iPhone project: sign-in links, encryption answer, iPhone only, no permission texts', () => {
  const rb = read('native/ios/prepare.rb');
  assert.match(rb, /'CFBundleURLSchemes' => \['junctura'\]/);
  assert.match(rb, /info\['ITSAppUsesNonExemptEncryption'\] = false/);
  assert.match(rb, /s\['TARGETED_DEVICE_FAMILY'\] = '1'/);
  assert.match(rb, /s\['MARKETING_VERSION'\] = version/);
  assert.match(rb, /s\['CURRENT_PROJECT_VERSION'\] = build/);
  assert.doesNotMatch(rb, /info\['NS\w+UsageDescription'\]/, 'no permission text without a feature that needs it');
  const check = read('.github/scripts/check-ios-app.sh');
  assert.match(check, /ALLOWED=""/, 'the build fails on a permission text nobody decided on');
  // the scheme is the one the Android app answers to and the app asks Supabase to redirect to
  assert.match(read('.github/workflows/build-apk.yml'), /android:scheme="junctura"/);
});

test('iPhone workflow: unsigned builds always, TestFlight only with the secrets, nothing secret printed', () => {
  const wf = read('.github/workflows/build-ios.yml');
  assert.match(wf, /runs-on: macos-26/);
  assert.match(wf, /-sdk iphonesimulator[^\n]*\n[^\n]*\n\s+CODE_SIGNING_ALLOWED=NO/);
  assert.match(wf, /xcodebuild archive[\s\S]{0,400}CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO/);
  assert.match(wf, /if: needs\.build\.outputs\.upload == 'yes'/);
  for (const s of ['APPLE_TEAM_ID', 'ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_KEY_P8']) assert.ok(wf.includes(`secrets.${s}`), s);
  assert.match(wf, /revenuecatKeyIos/, 'a TestFlight build must be able to sell');
  assert.doesNotMatch(wf, /echo[^\n]*\$\{?(ASC_KEY_P8|ASC_ISSUER_ID|APPLE_TEAM_ID)\b/, 'secrets are never echoed');
  assert.match(wf, /rm -rf "\$RUNNER_TEMP\/private_keys"/, 'the key is removed from the runner');
  // the Android workflow keeps its own guards
  const apk = read('.github/workflows/build-apk.yml');
  assert.match(apk, /45fd01b3856bbdab1a5ee75b9f862ed4bb29690d912f3c9fc08b99df8ff0e49a/, 'the direct APK is still checked against the old key');
  assert.match(apk, /check-16k\.py Junctura\.aab\n/, 'the Play bundle must pass the 16 KB check');
});

// One step of a workflow, run here as GitHub would run it: its `run:` text goes to bash with the given environment.
// The steps tried this way take everything they decide on from `env:` (never from ${{ }} inside the script).
function runStep(file, name, env, cwd) {
  const lines = read(file).split('\n'), at = lines.findIndex(l => l.trim() === '- name: ' + name);
  assert.ok(at >= 0, `${file} has the step "${name}"`);
  const r = lines.findIndex((l, i) => i > at && /^\s+run: \|$/.test(l)), pad = lines[r].match(/^\s*/)[0].length;
  assert.ok(!lines.slice(at + 1, r).some(l => /^\s+- /.test(l)), 'the run: belongs to this step');
  const body = [];
  for (let i = r + 1; i < lines.length && (!lines[i].trim() || lines[i].match(/^\s*/)[0].length > pad); i++) body.push(lines[i].slice(pad + 2));
  const script = body.join('\n');
  assert.doesNotMatch(script, /\$\{\{/, 'the step reads GitHub\'s values from env, so it can be tried here');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'step-'));
  const out = path.join(dir, 'out'), sum = path.join(dir, 'summary');
  fs.writeFileSync(out, ''); fs.writeFileSync(sum, '');
  const p = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', script], { encoding: 'utf8', cwd: cwd || ROOT, env: { PATH: process.env.PATH, HOME: dir, GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: sum, ...env } });
  const res = { code: p.status, log: p.stdout + p.stderr, out: fs.readFileSync(out, 'utf8'), summary: fs.readFileSync(sum, 'utf8') };
  fs.rmSync(dir, { recursive: true, force: true });
  return res;
}

// The owner merges on a phone and gets an email for every red run. A run is red only when something is wrong that he
// can act on, not because a later part of the guide has not been done yet.
test('a merge before the server token exists deploys nothing and stays green; started by hand it is an error', () => {
  const f = '.github/workflows/supabase-functions.yml', step = 'Check the access token is there';
  const push = runStep(f, step, { EVENT: 'push', SUPABASE_ACCESS_TOKEN: '' });
  assert.equal(push.code, 0, push.log);
  assert.match(push.log, /::notice::Server functions not deployed yet: add SUPABASE_ACCESS_TOKEN \(docs\/LAUNCH\.md part 4\.4 step 4\)/);
  assert.match(push.out, /^ready=no$/m);
  assert.match(push.summary, /Nothing was deployed/);
  const hand = runStep(f, step, { EVENT: 'workflow_dispatch', SUPABASE_ACCESS_TOKEN: '' });
  assert.equal(hand.code, 1);
  assert.match(hand.log, /::error::Add the SUPABASE_ACCESS_TOKEN secret first/);
  for (const EVENT of ['push', 'workflow_dispatch']) {
    const ok = runStep(f, step, { EVENT, SUPABASE_ACCESS_TOKEN: 'sbp_x' });
    assert.equal(ok.code, 0, ok.log);
    assert.match(ok.out, /^ready=yes$/m);
    assert.doesNotMatch(ok.log + ok.out + ok.summary, /sbp_x/, 'the token is never printed');
  }
  // nothing after the check runs without the token
  const wf = read(f), after = wf.slice(wf.indexOf('- name: ' + step));
  const steps = after.split(/\n      - /).slice(1);
  assert.equal(steps.length, 2);
  for (const s of steps) assert.match(s, /\n        if: steps\.token\.outputs\.ready == 'yes'\n/, s.split('\n')[0]);
  assert.match(read('docs/LAUNCH.md').replace(/\s+/g, ' '), /\*\*Deploy the server functions\*\* runs at this merge and ends green without doing anything/);
});

test('iPhone workflow: a merge without the App Store subscription key is built and checked, not failed; only a run started by hand stops', () => {
  const f = '.github/workflows/build-ios.yml', step = 'Are the Apple secrets and the iPhone subscription key there?';
  const secrets = { APPLE_TEAM_ID: 'ABCDE12345', ASC_KEY_ID: 'KEYID', ASC_ISSUER_ID: 'issuer-id', ASC_KEY_P8: 'p8-text' };
  const none = { APPLE_TEAM_ID: '', ASC_KEY_ID: '', ASC_ISSUER_ID: '', ASC_KEY_P8: '' };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ios-'));
  fs.mkdirSync(path.join(dir, 'www'));
  const go = (key, env) => {
    fs.writeFileSync(path.join(dir, 'www', 'config.js'), read('www/config.js').replace(/revenuecatKeyIos:\s*'[^']*'/, `revenuecatKeyIos: '${key}'`));
    return runStep(f, step, { WITHOUT_SUBSCRIPTIONS: '', ...env }, dir);
  };
  assert.match(read('www/config.js'), /revenuecatKeyIos:\s*'[^']*'/);
  const main = { EVENT: 'push', REF: 'refs/heads/main' }, hand = { EVENT: 'workflow_dispatch', REF: 'refs/heads/main' };
  // no secrets: every run only builds
  let r = go('', { ...none, ...main });
  assert.equal(r.code, 0, r.log); assert.match(r.out, /^upload=no$/m); assert.match(r.log, /::notice::No Apple secrets yet/);
  // secrets, no key, a merge to main: built and checked, a warning that says why, nothing red
  r = go('', { ...secrets, ...main });
  assert.equal(r.code, 0, r.log); assert.match(r.out, /^upload=no$/m);
  assert.match(r.log, /::warning::This build was checked but not sent to TestFlight: www\/config\.js has no App Store subscription key yet/);
  assert.doesNotMatch(r.log, /::error::/);
  // the Google Play key in the wrong place does not count
  r = go('goog_abc', { ...secrets, ...main });
  assert.equal(r.code, 0, r.log); assert.match(r.out, /^upload=no$/m);
  // secrets, no key, started by hand: stops with the reason, unless the box was ticked
  r = go('', { ...secrets, ...hand, WITHOUT_SUBSCRIPTIONS: 'false' });
  assert.equal(r.code, 1); assert.match(r.log, /::error::www\/config\.js has no App Store subscription key/); assert.doesNotMatch(r.out, /upload=yes/);
  r = go('', { ...secrets, ...hand, WITHOUT_SUBSCRIPTIONS: 'true' });
  assert.equal(r.code, 0, r.log); assert.match(r.out, /^upload=yes$/m); assert.match(r.log, /::warning::This TestFlight build cannot sell Pro/);
  // secrets and key: main and a run by hand upload, another branch is only checked
  for (const env of [main, hand]) { r = go('appl_abc', { ...secrets, ...env }); assert.equal(r.code, 0, r.log); assert.match(r.out, /^upload=yes$/m); }
  r = go('appl_abc', { ...secrets, EVENT: 'push', REF: 'refs/heads/claude/x' });
  assert.equal(r.code, 0, r.log); assert.match(r.out, /^upload=no$/m);
  // one secret missing: nothing is sent, and its name (never a value) is given
  r = go('appl_abc', { ...secrets, ASC_KEY_P8: '', ...main });
  assert.equal(r.code, 0, r.log); assert.match(r.out, /^upload=no$/m); assert.match(r.log, /Some Apple secrets are missing: ASC_KEY_P8\./);
  assert.doesNotMatch(r.log + r.out + r.summary, /ABCDE12345|KEYID|issuer-id|p8-text/, 'no secret value is printed');
  fs.rmSync(dir, { recursive: true, force: true });
  // Apple closes a version once it is approved: the upload error and the guide both say the version must be raised
  const wf = read(f);
  assert.match(wf, /ITMS-90186\|ITMS-90062\|closed for new build submissions\|previously approved version/);
  assert.match(wf, /already approved and closed\. Ask for the version to be raised \(package\.json and VERSION in www\/index\.html together/);
  const guide = read('docs/LAUNCH.md').replace(/\s+/g, ' ');
  assert.ok((guide.match(/After Apple approves a version, the next build must carry a higher version number/g) || []).length >= 2, 'said with the version paragraph and at the end of part 6');
  assert.match(guide, /stay green with a warning/);
});

test('the App Store Connect key is accepted however it was pasted, and nothing else is', () => {
  const script = path.join(ROOT, '.github/scripts/write-asc-key.py');
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asc-'));
  const forms = {
    'as downloaded': pem,
    'line breaks turned into spaces': pem.replace(/\n/g, ' '),
    'Windows line breaks': pem.replace(/\n/g, '\r\n'),
    'the whole file as base64': Buffer.from(pem).toString('base64'),
    'only the middle part': pem.split('\n').filter(l => l && !l.startsWith('-----')).join('\n'),
  };
  for (const [how, secret] of Object.entries(forms)) {
    const out = path.join(dir, 'k.p8');
    const r = py([script, out], { env: { ...process.env, ASC_KEY_P8: secret } });
    assert.equal(r.status, 0, how + ': ' + r.stdout + r.stderr);
    const back = crypto.createPrivateKey(fs.readFileSync(out, 'utf8'));
    assert.ok(back.equals(privateKey), how);
    assert.equal(fs.statSync(out).mode & 0o077, 0, 'only the runner can read the key file');
    assert.ok(!r.stdout.includes(secret.slice(40, 80)), 'the key is not printed');
    fs.rmSync(out);
  }
  for (const bad of ['', 'not a key', 'ABCDEFGH']) {
    const r = py([script, path.join(dir, 'bad.p8')], { env: { ...process.env, ASC_KEY_P8: bad } });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /::error::The ASC_KEY_P8 secret is not an App Store Connect key/);
    assert.ok(!fs.existsSync(path.join(dir, 'bad.p8')));
  }
  fs.rmSync(dir, { recursive: true });
});

test('16 KB check: passes aligned or absent libraries, fails 4 KB ones (64-bit only)', () => {
  const script = path.join(ROOT, '.github/scripts/check-16k.py');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elf-'));
  // tiny fake libraries: an ELF header and one loadable part with the given alignment
  const make = `
import struct, sys, zipfile
def elf64(align):
    h = b'\\x7fELF' + bytes([2, 1, 1]) + b'\\0' * 9 + struct.pack('<HHIQQQIHHHHHH', 3, 183, 1, 0, 64, 0, 0, 64, 56, 1, 64, 0, 0)
    return h + struct.pack('<IIQQQQQQ', 1, 5, 0, 0, 0, 120, 120, align)
def elf32(align):
    h = b'\\x7fELF' + bytes([1, 1, 1]) + b'\\0' * 9 + struct.pack('<HHIIIIIHHHHHH', 3, 40, 1, 0, 52, 0, 0, 52, 32, 1, 40, 0, 0)
    return h + struct.pack('<IIIIIIII', 1, 0, 0, 0, 84, 84, 5, align)
d = sys.argv[1]
def z(name, files, stored=False):
    with zipfile.ZipFile(d + '/' + name, 'w', zipfile.ZIP_STORED if stored else zipfile.ZIP_DEFLATED) as f:
        for n, data in files.items(): f.writestr(n, data)
z('good.aab', {'base/lib/arm64-v8a/liba.so': elf64(16384), 'base/lib/x86_64/liba.so': elf64(65536), 'base/lib/armeabi-v7a/liba.so': elf32(4096)})
z('bad.aab', {'base/lib/arm64-v8a/liba.so': elf64(4096), 'base/manifest/AndroidManifest.xml': b'x'})
z('none.aab', {'base/dex/classes.dex': b'x', 'base/assets/public/lib/x.so.txt': b'x'})
z('stored.apk', {'a.txt': b'x', 'lib/arm64-v8a/liba.so': elf64(16384)}, stored=True)
z('packed.apk', {'lib/arm64-v8a/liba.so': elf64(16384)})
`;
  assert.equal(py(['-c', make, dir]).status, 0);
  const run = (...a) => py([script, ...a.map((x, i) => i ? x : path.join(dir, x))]);
  let r = run('good.aab');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /3 native libraries[\s\S]*ready for 16 KB pages/);
  r = run('bad.aab');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /::error::Not ready for phones with 16 KB memory pages: base\/lib\/arm64-v8a\/liba\.so is built for 4 KB pages/);
  r = run('bad.aab', '--warn');
  assert.equal(r.status, 0, 'the direct APK only warns');
  assert.match(r.stdout, /::warning::/);
  r = run('none.aab');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /no native libraries/);
  r = run('stored.apk');
  assert.equal(r.status, 1, 'an uncompressed library must start on a 16 KB boundary inside an APK');
  assert.match(r.stdout, /does not start on a 16 KB boundary/);
  assert.equal(run('packed.apk').status, 0);
  fs.rmSync(dir, { recursive: true });
});

// Supabase's own sign-in gate in front of a function only understands the project's old kind of sign-in
// token. This project signs tokens the new way, so the gate would turn every signed-in user away before the
// function runs. Each function checks its caller itself: the user's token (sync-plan) or its own password.
test('server functions: every one is deployed without Supabase\'s old sign-in gate, and checks its caller itself', () => {
  const wf = read('.github/workflows/supabase-functions.yml');
  const deploys = wf.split('\n').filter(l => /supabase functions deploy/.test(l) && !/^\s*#/.test(l));
  assert.deepEqual(deploys.map(l => l.match(/deploy (\S+)/)[1]).sort(), fs.readdirSync(path.join(ROOT, 'supabase', 'functions')).filter(d => d !== '_shared').sort(), 'every function is deployed');
  for (const l of deploys) assert.match(l, /--no-verify-jwt/, l.trim());
  const shared = f => read('supabase/functions/_shared/' + f);
  assert.match(shared('revenuecat.js'), /\/auth\/v1\/user/, 'sync-plan asks the sign-in service who the token belongs to');
  assert.match(shared('revenuecat.js'), /sameSecret\(sent, secret\)/, 'the webhook compares its password');
  assert.match(shared('reminders.js'), /sameSecret\(cronSecret, secret\)/, 'send-reminders compares the timer\'s password');
  assert.doesNotMatch(read('supabase/functions/sync-plan/index.ts'), /Deployed WITH sign-in checking/);
  // the guide's checks would catch a function that cannot do its work: the test event, and sync-plan's own list of calls
  const guide = read('docs/LAUNCH.md').replace(/\s+/g, ' ');
  assert.match(guide, /\*\*Send test event\*\*: it should show a green "200", which means the password matches \*\*and\*\* the function reached the database/);
  assert.match(guide, /\*\*Edge Functions\*\* → \*\*sync-plan\*\* → \*\*Invocations\*\*: the newest lines.{0,40}show `200`/);
});

test('launch guide: names every secret the workflows and server functions read, and the pages the stores link to', () => {
  const guide = fs.readFileSync(path.join(ROOT, 'docs', 'LAUNCH.md'), 'utf8');
  const all = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? all(path.join(dir, e.name)) : [path.join(dir, e.name)]);
  const names = new Set();
  for (const f of all(path.join(ROOT, '.github', 'workflows'))) for (const m of fs.readFileSync(f, 'utf8').matchAll(/secrets\.([A-Z][A-Z0-9_]+)/g)) names.add(m[1]);
  for (const f of all(path.join(ROOT, 'supabase', 'functions'))) for (const m of fs.readFileSync(f, 'utf8').matchAll(/env\('([A-Z][A-Z0-9_]+)'\)/g)) names.add(m[1]);
  // Supabase gives these to every function by itself; the last three are optional overrides with working defaults
  for (const auto of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_ANON_KEY', 'WHATSAPP_TEMPLATE', 'WHATSAPP_API_VERSION', 'WHATSAPP_LANG', 'GITHUB_TOKEN']) names.delete(auto);
  assert.ok(names.size >= 14, 'found the secrets');
  for (const n of names) assert.ok(guide.includes('`' + n + '`'), `docs/LAUNCH.md does not mention the secret ${n}`);
  // the public switches in the app's settings file
  const cfg = fs.readFileSync(path.join(ROOT, 'www', 'config.js'), 'utf8');
  for (const k of ['revenuecatKey', 'revenuecatKeyIos', 'autoRemindLive', 'siteUrl']) { assert.match(cfg, new RegExp('\\b' + k + '\\s*:')); assert.ok(guide.includes('`' + k + '`'), `docs/LAUNCH.md does not mention ${k}`); }
  // the addresses the owner pastes into the stores exist on the website the app points at
  const siteUrl = cfg.match(/siteUrl:\s*'([^']+)'/)[1];
  for (const page of ['privacy.html', 'terms.html', 'delete-account.html']) {
    assert.ok(guide.includes(siteUrl + page), `the guide gives the address of ${page}`);
    assert.ok(fs.existsSync(path.join(ROOT, 'site', page)));
  }
  // the App Privacy answers in the guide are the kinds of data the iPhone app declares
  const declared = [...new Set((fs.readFileSync(path.join(ROOT, 'native', 'ios', 'PrivacyInfo.xcprivacy'), 'utf8').match(/NSPrivacyCollectedDataType(?!s<|Linked|Tracking|Purposes)[A-Z]\w+/g) || []).map(d => d.replace('NSPrivacyCollectedDataType', '')))].filter(k => !/^Purpose/.test(k));
  const label = { Name: 'Name', EmailAddress: 'Email Address', PhoneNumber: 'Phone Number', PhysicalAddress: 'Physical Address', Health: '| Health |', OtherFinancialInfo: 'Other Financial Info', OtherUserContent: 'Other User Content', UserID: 'User ID', PurchaseHistory: 'Purchase History' };
  assert.equal(declared.length, Object.keys(label).length, 'the guide\'s table and the privacy file list the same kinds: ' + declared.join(', '));
  for (const k of declared) assert.ok(label[k] && guide.includes(label[k]), `App Privacy answers in the guide cover ${k}`);
  // no step sends a secret through chat
  assert.doesNotMatch(guide, /send me[^.\n]*(sk_|\.p8|password|token)/i);
});
