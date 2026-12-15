// Email confirmation, the link from the email, forgot password, change password.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openApp, signUp, fakeServer, closeBrowser } = require('./helpers');

after(closeBrowser);

test('confirm-your-email screen, then the link in the email opens the app', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true, confirm: true });
  await signUp(page);
  assert.match(await page.textContent('.auth h1'), /Confirm your email/);
  assert.equal(await page.evaluate(() => window.__redirect), 'junctura://auth/callback');
  await page.click('[data-act=pendCheck]');
  await page.waitForTimeout(400);
  assert.match(await page.textContent('#au-msg'), /not confirmed|confirm/i);
  await page.evaluate(() => { handleAuthUrl(fakeAuth.link('karim@example.com', 'signup')); });
  await page.waitForTimeout(400);
  assert.match(await page.textContent('.auth h1'), /Email confirmed/);
  await page.waitForTimeout(3800);
  assert.equal(await page.evaluate(() => document.getElementById('auth-root').hidden), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('change password asks for the current one', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page, 'Lara Saab', 'lara@example.com');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(400);
  await page.evaluate(() => go('setup'));
  await page.waitForTimeout(300);
  await page.click('[data-act=changePass]');
  await page.waitForTimeout(300);
  await page.fill('#np-0', 'wrong');
  await page.fill('#np-1', 'newpass123');
  await page.fill('#np-2', 'newpass123');
  await page.click('.modal button[type=submit]');
  await page.waitForTimeout(400);
  assert.match(await page.textContent('#toast'), /current password is not right/);
  await page.fill('#np-0', 'secret123');
  await page.click('.modal button[type=submit]');
  await page.waitForTimeout(500);
  assert.match(await page.textContent('#toast'), /Password changed/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('forgot password: the emailed link signs in', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await page.evaluate(async () => { await sb().auth.signUp({ email: 'karim@example.com', password: 'secret123', options: { data: { name: 'Karim' } } }); await sb().auth.signOut(); });
  await page.waitForTimeout(500);
  await page.evaluate(() => { AUTH_MODE = 'in'; authScreen(); });
  await page.click('[data-act=authMode][data-v=code]');
  await page.fill('#au-email', 'karim@example.com');
  await page.click('#au-go');
  await page.waitForTimeout(500);
  assert.match(await page.textContent('#au-msg'), /tap the link/);
  await page.evaluate(() => handleAuthUrl(fakeAuth.link('karim@example.com', 'magiclink')));
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => !!SESSION && document.getElementById('auth-root').hidden), true);
  // signed in without knowing the password: the app asks for a new one straight away
  assert.match(await page.textContent('form[data-form=newpass] h2'), /Set a new password/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('sign-up links to the terms and the privacy policy on the website', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await page.click('[data-act=authMode][data-v=up]');
  const links = await page.$$eval('label.chk a', a => a.map(x => x.href));
  assert.deepEqual(links, ['https://site.example/terms.html', 'https://site.example/privacy.html']);
  assert.deepEqual(errors, []);
  await ctx.close();
});

// A junctura:// link can be fired by any web page or chat message, so it is only obeyed when this phone asked for it.
const addUser = (page, email, name = 'Mallory') => page.evaluate(([email, name]) => {
  const s = JSON.parse(localStorage.getItem('fakeServer') || '{"users":[],"records":[],"profiles":[],"t":0}');
  s.users.push({ id: 'u-' + s.users.length, email, password: 'attacker-pass', confirmed: true, name });
  localStorage.setItem('fakeServer', JSON.stringify(s));
}, [email, name]);

test('a sign-in link for another account changes nothing while someone is signed in', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.evaluate(() => { S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914', notes: 'Asthma' }); save(); });
  await page.waitForTimeout(3200);
  await addUser(page, 'mallory@example.com');
  await page.evaluate(() => handleAuthUrl(fakeAuth.link('mallory@example.com', 'magiclink')));
  await page.waitForTimeout(3500);
  assert.equal(await page.evaluate(() => SESSION.user.email), 'karim@example.com');
  assert.equal(await page.evaluate(() => window.__setSessions || 0), 0, 'the link never became a session');
  const srv = await fakeServer(page);
  assert.equal(srv.records.filter(r => r.user_id === 'u-1').length, 0, 'nothing was uploaded to the other account');
  assert.equal(await page.evaluate(() => S.clients.length), 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('signed out: a link is refused unless this phone asked for that email less than an hour ago', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await page.evaluate(async () => { await sb().auth.signUp({ email: 'karim@example.com', password: 'secret123', options: { data: { name: 'Karim' } } }); await sb().auth.signOut(); });
  await page.waitForTimeout(500);
  await addUser(page, 'mallory@example.com');
  const refused = async (what) => {
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => !!SESSION), false, what + ': nobody is signed in');
    assert.equal(await page.evaluate(() => window.__setSessions || 0), 0, what + ': the link never became a session');
    assert.equal(await page.evaluate(() => document.getElementById('auth-root').hidden), false, what + ': still on the sign-in screen');
  };
  // 1. nothing was asked for on this phone
  await page.evaluate(() => handleAuthUrl(fakeAuth.link('mallory@example.com', 'magiclink')));
  await refused('no sign-in pending');
  assert.match(await page.textContent('#au-msg'), /Sign in with your password/);
  // 2. Karim asked for a code; a link for another account arrives instead
  await page.click('[data-act=authMode][data-v=code]');
  await page.fill('#au-email', 'karim@example.com');
  await page.click('#au-go');
  await page.waitForTimeout(400);
  await page.evaluate(() => handleAuthUrl(fakeAuth.link('mallory@example.com', 'magiclink')));
  await refused('other email');
  // 3. a made-up token that claims Karim's email: unsigned, or expired so that only its refresh token (the attacker's) would count
  await page.evaluate(() => handleAuthUrl(fakeAuth.link('mallory@example.com', 'magiclink', { email: 'karim@example.com' })));
  await refused('forged email');
  await page.evaluate(() => handleAuthUrl(fakeAuth.link('mallory@example.com', 'magiclink', { email: 'karim@example.com', exp: -60 })));
  await refused('expired token with a foreign refresh token');
  await page.evaluate(() => handleAuthUrl(fakeAuth.link('karim@example.com', 'magiclink', { sig: 'forged' })));
  await refused('bad signature');
  // 4. the right link, but the request is more than an hour old
  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('physiodesk.pending')); p.at = Date.now() - 2 * 3600e3; localStorage.setItem('physiodesk.pending', JSON.stringify(p)); });
  await page.evaluate(() => handleAuthUrl(fakeAuth.link('karim@example.com', 'magiclink')));
  await refused('stale request');
  // 5. asked again just now: the genuine link works, also after the app was closed in between
  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('physiodesk.pending')); p.at = Date.now(); localStorage.setItem('physiodesk.pending', JSON.stringify(p)); });
  await page.reload();
  await page.waitForTimeout(600);
  assert.match(await page.textContent('.auth h1'), /Sign in with a code/, 'the code screen comes back after a restart');
  await page.evaluate(() => handleAuthUrl(fakeAuth.link('karim@example.com', 'magiclink')));
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => SESSION && SESSION.user.email), 'karim@example.com');
  assert.equal(await page.evaluate(() => localStorage.getItem('physiodesk.pending')), null);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('an error link never puts its own words on the sign-in screen', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true, confirm: true });
  const made = 'junctura://auth/callback#error=access_denied&error_description=Your+account+was+suspended.+Send+your+password+to+help%40junctura-support.example+to+restore+it';
  // without a pending request: the sign-in screen with the app's own sentence
  await page.evaluate(() => { AUTH_MODE = 'in'; authScreen(); });
  await page.evaluate(u => handleAuthUrl(u), made);
  await page.waitForTimeout(300);
  let msg = await page.textContent('#au-msg');
  assert.doesNotMatch(msg, /suspended|password to|junctura-support/);
  assert.match(msg, /That link did not work\. Send the email again, or sign in with your password\./);
  assert.equal(await page.evaluate(() => !!SESSION), false);
  // with a pending request: the check-your-email screen, same sentence
  await signUp(page);
  await page.waitForTimeout(300);
  await page.evaluate(u => handleAuthUrl(u), made);
  await page.waitForTimeout(300);
  msg = await page.textContent('#au-msg');
  assert.doesNotMatch(msg, /suspended|junctura-support/);
  assert.match(msg, /That link did not work/);
  // an expired link still says so
  await page.evaluate(() => handleAuthUrl('junctura://auth/callback#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'));
  await page.waitForTimeout(300);
  assert.match(await page.textContent('#au-msg'), /That link has expired/);
  assert.deepEqual(errors, []);
  await ctx.close();
});
