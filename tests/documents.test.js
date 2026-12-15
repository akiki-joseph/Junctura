// Documents (CLIN-07, WW-11, WW-12, WW-13): every document is a PDF of whole pages on the practice's paper, with the
// business details at the top and "Page x of y" at the foot; names in any writing are drawn legibly; and an invoice is a
// kept record with a number that is never used twice and never used up by looking.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { openApp, signUp, startDemo, fakeServer, closeBrowser, FAKE_FILES, FAKE_SHARE, fakeFiles } = require('./helpers');

after(closeBrowser);

const begin = async (page, more) => {
  await page.fill('#o-name', 'Karim Haddad');
  await page.click('[data-act=onbStart]:not([data-demo])');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    S.clients.push({ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' }, { id: 'c2', name: 'Omar Saad', phone: '70 111 222' });
    const done = (id, cid, n, paid) => S.appts.push({ id, clientId: cid, serviceId: 's1', placeId: 'own', kind: 'private', date: addDays(today(), n), time: '10:00', duration: 45, price: 30, cut: 0, cutPct: 0, cost: 0, status: 'done', paid: !!paid, method: 'Cash', notes: '' });
    done('a1', 'c1', -3); done('a2', 'c1', -2); done('a3', 'c1', -1, true); done('b1', 'c2', -1);
    save(); go('client-c1');
  });
  if (more) await page.evaluate(more);
  await page.waitForTimeout(400);
};
// reads the PDF the way a reader does: header, cross-reference table, page objects, pictures
function readPdf(b64) {
  const buf = Buffer.from(b64, 'base64'), s = buf.toString('latin1');
  assert.equal(s.slice(0, 8), '%PDF-1.4', 'starts as a PDF');
  assert.match(s.slice(-40), /startxref\n\d+\n%%EOF\n$/);
  const xref = +/startxref\n(\d+)\n%%EOF/.exec(s)[1];
  assert.equal(s.slice(xref, xref + 5), 'xref\n', 'the table is where the file says it is');
  const size = +/^xref\n0 (\d+)\n/.exec(s.slice(xref))[1], rows = s.slice(xref).split('\n').slice(2, 2 + size);
  rows.slice(1).forEach((r, i) => { const off = +r.slice(0, 10); assert.equal(s.slice(off, off + String(i + 1).length + 7), `${i + 1} 0 obj\n`, `object ${i + 1} is where the table says`); });
  const pages = [...s.matchAll(/\/Type \/Page \/Parent 2 0 R \/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map(m => [+m[1], +m[2]]);
  assert.equal(+/\/Type \/Pages \/Count (\d+)/.exec(s)[1], pages.length);
  const pics = [...s.matchAll(/\/Subtype \/Image \/Width (\d+) \/Height (\d+) \/ColorSpace \/DeviceRGB \/BitsPerComponent 8 \/Filter \/DCTDecode \/Length (\d+) >>\nstream\n/g)];
  assert.equal(pics.length, pages.length, 'one picture per page');
  for (const m of pics) { const at = m.index + m[0].length; assert.deepEqual([buf[at], buf[at + 1]], [0xff, 0xd8], 'a JPEG'); assert.equal(s.slice(at + +m[3], at + +m[3] + 10), '\nendstream'); }
  return { pages, pics: pics.map(m => [+m[1], +m[2]]), title: /\/Title <FEFF([0-9A-F]+)>/.exec(s)[1].match(/.{4}/g).map(h => String.fromCharCode(parseInt(h, 16))).join('') };
}
// every piece of text a document draws, with the font, direction and place it was drawn with
const drawn = (page, make) => page.evaluate(async make => {
  const seen = [], real = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (t, x, y) { seen.push({ t: String(t), font: this.font, dir: this.direction, al: this.textAlign, x: Math.round(x), y: Math.round(y), w: Math.round(this.measureText(String(t)).width), p: window.__pg || 0 }); return real.apply(this, arguments); };
  try { const doc = await (0, eval)('(' + make + ')')(); for (let i = 1; i < doc.count; i++) { window.__pg = i; doc.page(i); } window.__pg = 0; return { seen, count: doc.count, paper: doc.paper }; }
  finally { CanvasRenderingContext2D.prototype.fillText = real; }
}, make.toString());

test('a letter is a PDF on A4: shown first, then handed to the share menu as a .pdf file', async () => {
  const { page, errors, ctx } = await openApp({ init: [FAKE_FILES, FAKE_SHARE] });
  await startDemo(page);
  await page.evaluate(() => { S.settings.lastBackup = today(); save(); go('client-demo-c0'); });
  await page.waitForTimeout(500);
  await page.click('[data-act=letter]');
  await page.waitForTimeout(300);
  await page.fill('#lt-body', 'Good progress. Continue the home program.');
  await page.click('.modal button[type=submit]');
  await page.waitForSelector('.modal #doc-sheet img', { timeout: 8000 });
  // the preview: the pages as pictures, nothing shared yet
  const name = await page.textContent('#doc-sheet h2');
  assert.match(name, /^Progress report .+\.pdf$/);
  assert.match(await page.textContent('#doc-sheet .card-head'), /\d page[s]? · A4/);
  assert.ok(await page.$eval('.modal img', i => i.src.startsWith('data:image/png') && i.naturalWidth === 1240 && i.naturalHeight === 1754), 'a whole A4 page');
  assert.equal(await page.evaluate(() => localStorage.getItem('fakeShare')), null);
  await page.click('[data-act=docSend]');
  await page.waitForFunction(() => localStorage.getItem('fakeShare'));
  const shared = JSON.parse(await page.evaluate(() => localStorage.getItem('fakeShare')));
  assert.deepEqual(shared, [{ title: name, files: ['file:///' + name] }]);
  const pdf = readPdf((await fakeFiles(page))['CACHE/' + name]);
  assert.ok(pdf.pages.length >= 1 && pdf.pages.every(p => p[0] === 595.28 && p[1] === 841.89), 'A4 pages');
  assert.ok(pdf.pics.every(p => p[0] === 1240 && p[1] === 1754));
  assert.equal(pdf.title, name.replace(/\.pdf$/, ''));
  assert.equal(await page.$eval('#doc-sheet h2', h => h.textContent), name, 'the sheet stays open to share again');
  // the file in the app's temporary folder does not stay: it is removed at the first start a day or more later
  const tmp = () => page.evaluate(() => JSON.parse(localStorage.getItem('physiodesk.tmp') || '[]').map(x => x.n));
  assert.deepEqual(await tmp(), [name]);
  await page.reload();
  await page.waitForTimeout(600);
  assert.ok((await fakeFiles(page))['CACHE/' + name], 'still there the same day (another app may still be reading it)');
  await page.evaluate(() => { const L = JSON.parse(localStorage.getItem('physiodesk.tmp')); L[0].at -= 25 * 3600e3; L.push({ n: 'fresh.pdf', at: Date.now() }); localStorage.setItem('physiodesk.tmp', JSON.stringify(L)); });
  await page.reload();
  await page.waitForTimeout(600);
  assert.equal((await fakeFiles(page))['CACHE/' + name], undefined);
  assert.deepEqual(await tmp(), ['fresh.pdf']);
  assert.ok((await fakeFiles(page))['DATA/junctura-data.json'], 'the app’s own copy of the data is not touched');
  // a name with characters a file cannot have still gives a file
  assert.equal(await page.evaluate(() => safeName('Invoice INV-0001 A/B: "C"?.pdf')), 'Invoice INV-0001 A B C.pdf');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a long document breaks into pages: header on the first, "Page x of y" on each, nothing cut in half', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  const r = await drawn(page, async () => {
    S.settings.docName = 'Karim Haddad PT'; S.settings.docTitle = 'Physiotherapist'; S.settings.docReg = '4411'; S.settings.docRegLabel = 'Order no.'; S.settings.docTaxLabel = 'VAT'; S.settings.docTaxId = 'LB123';
    S.settings.docAddress = 'Hamra Street 12'; S.settings.docFooter = 'VAT not applicable, art. 293 B'; S.settings.docPhone = '03 123 456';
    const rows = []; for (let i = 0; i < 70; i++) rows.push(['1 Jan 2026', 'Treatment session number ' + (i + 1), money(30)]);
    return renderDoc({ title: 'INVOICE', number: 'INV-0042', left: [['BILLED TO', 'Maya Khoury']], right: [['DATE', '1 Jan 2026']], blocks: [{ table: { cols: ['DATE', 'DESCRIPTION', 'AMOUNT'], rows, totals: [['Total', money(2100), 1]] } }, { h: 'Notes' }, { p: 'Line one of a paragraph. '.repeat(40) }], sign: true });
  });
  assert.equal(r.paper, 'a4');
  const n = r.count;
  assert.ok(n >= 3, 'several pages');
  const on = p => r.seen.filter(s => s.p === p), has = (p, re) => on(p).some(s => re.test(s.t));
  // the header with the business details is on the first page only
  assert.ok(has(0, /^Karim Haddad PT$/) && has(0, /^Physiotherapist · Order no\. 4411 · VAT LB123$/) && has(0, /^03 123 456$/) && has(0, /^INVOICE$/));
  for (let p = 1; p < n; p++) assert.ok(!on(p).some(s => s.t === 'INVOICE' || /Order no\. 4411/.test(s.t)));
  // every page says which page it is and whose document
  for (let p = 0; p < n; p++) { assert.ok(has(p, new RegExp(`^Page ${p + 1} of ${n}$`))); assert.ok(has(p, /^Karim Haddad PT · Invoice INV-0042$/)); }
  // rows continue in order across the break and all 70 are there once
  const rowsSeen = r.seen.filter(s => /^Treatment session number \d+$/.test(s.t));
  assert.deepEqual(rowsSeen.map(s => +s.t.match(/\d+$/)[0]), Array.from({ length: 70 }, (_, i) => i + 1));
  assert.ok(rowsSeen.some(s => s.p === 1), 'the table runs onto page 2');
  // nothing is drawn in the foot margin except the footer, and nothing above the top margin on later pages
  for (const s of r.seen) if (!/^Page \d of \d$|· Invoice INV-0042$/.test(s.t)) assert.ok(s.y <= 1754 - 110 && (s.p === 0 || s.y >= 100), `"${s.t}" at ${s.y} on page ${s.p + 1}`);
  // the total stays with the table's last rows; the closing lines come last: address, the practice's own line, thanks
  const tail = on(n - 1).map(s => s.t).join('\n');
  assert.match(tail, /Hamra Street 12\nVAT not applicable, art\. 293 B\nThank you/);
  assert.ok(r.seen.find(s => s.t === 'Total') && r.seen.find(s => s.t === '$2,100'));
  // amounts are written by money(): with a currency code, the country's way
  const eur = await page.evaluate(() => { S.settings.currencyCode = 'EUR'; S.settings.country = 'DE'; const d = invDoc(invDraft(getClient('c1'), S.appts.filter(a => a.id === 'a1'))); S.settings.currencyCode = ''; S.settings.country = 'LB'; return d.blocks[0].table; });
  assert.match(eur.rows[0][2], /^30\s€$/);
  assert.deepEqual(eur.totals.map(t => t[0]), ['Total (EUR)']);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('paper: US Letter where that is the paper in use, A4 elsewhere and for data from before, and the user can choose', async () => {
  const us = await openApp({ tz: 'America/New_York', locale: 'en-US' });
  await us.page.fill('#o-name', 'Alex Martin');
  await us.page.click('[data-act=onbStart]:not([data-demo])');
  await us.page.waitForTimeout(300);
  assert.equal(await us.page.evaluate(() => [S.settings.country, paperKey(), S.settings.paper].join()), 'US,letter,');
  const b64 = await us.page.evaluate(async () => bytesB64(pdfBytes(await renderDoc({ title: 'INVOICE', number: 'INV-1', blocks: [{ p: 'x' }] }), 'x')));
  assert.deepEqual(readPdf(b64), { pages: [[612, 792]], pics: [[1240, 1605]], title: 'x' });
  // the choice in Settings wins over the country
  await us.page.evaluate(() => go('setup'));
  await us.page.waitForTimeout(400);
  assert.equal(await us.page.$eval('#set-paper', s => s.value), 'letter');
  await us.page.selectOption('#set-paper', 'a4');
  await us.page.waitForTimeout(300);
  assert.equal(await us.page.evaluate(() => [S.settings.paper, paperKey()].join()), 'a4,a4');
  await us.ctx.close();
  // Canada and Mexico too; Lebanon, Germany and data saved before the country was asked are A4
  const lb = await openApp();
  assert.deepEqual(await lb.page.evaluate(() => ['CA', 'MX', 'LB', 'DE', 'GB', ''].map(c => { S.settings.country = c; return paperKey(); })), ['letter', 'letter', 'a4', 'a4', 'a4', 'a4']);
  // a setting that is no paper is not kept
  assert.equal(await lb.page.evaluate(() => 'paper' in tidySettings({ ...S.settings, paper: 'legal' })), false);
  assert.deepEqual([...us.errors, ...lb.errors], []);
  await lb.ctx.close();
});

test('names and text in any writing: one font per line, right-to-left lines set from the right, text without spaces is broken', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  const AR = 'ألم أسفل الظهر منذ ثلاثة أشهر مع تنميل في الساق', JA = '既往歴高血圧と糖尿病があります薬を毎日服用しています'.repeat(4);
  const r = await drawn(page, async () => { S.settings.docName = 'Łukasz Şule'; S.settings.docTitle = 'Физиотерапевт';
    return renderDoc({ title: 'PROGRESS', number: 'Report', left: [['RE', 'Nguyễn Thị Hoa'], ['TO', 'Maya Khoury']], blocks: [{ h: 'Patient' }, { kv: [['Diagnosis', 'ألم أسفل الظهر منذ ثلاثة أشهر مع تنميل في الساق'], ['Name', 'José Müller']] }, { p: 'ألم أسفل الظهر منذ ثلاثة أشهر مع تنميل في الساق' }, { p: 'Plain English text.' }, { list: ['تمرين الجسر', 'Bridge'] }, { p: '既往歴高血圧と糖尿病があります薬を毎日服用しています'.repeat(4) }] }); });
  const of = t => r.seen.find(s => s.t === t), bundled = s => /Unbounded|Manrope/.test(s.font);
  // letters the bundled fonts do not have: the whole line goes to the phone's font, never half and half
  assert.ok(!bundled(of('Łukasz Şule')) && !bundled(of('Физиотерапевт')) && !bundled(of('Nguyễn Thị Hoa')) && !bundled(of(AR)));
  assert.match(of('Łukasz Şule').font, /^(700|bold) \d+px system-ui/);
  // Western European names keep the document's own fonts
  assert.match(of('José Müller').font, /Manrope/);
  assert.match(of('PROGRESS').font, /Unbounded/);
  assert.match(of('Plain English text.').font, /Manrope/);
  // Arabic: written right to left, against the right edge of its column (the page is 1240 wide with 84 margins)
  const ar = r.seen.filter(s => s.t === AR);
  assert.deepEqual(ar.map(s => [s.dir, s.al, s.x]), [['rtl', 'right', 1156], ['rtl', 'right', 1156]]);
  assert.deepEqual([of('تمرين الجسر').dir, of('تمرين الجسر').al, of('تمرين الجسر').x], ['rtl', 'right', 1122]);
  assert.deepEqual([of('Bridge').dir, of('Bridge').al, of('Bridge').x], ['ltr', 'left', 118]);
  assert.deepEqual([of('Plain English text.').dir, of('Plain English text.').al], ['ltr', 'left']);
  // text without spaces is broken at the line end instead of running off the page, and nothing is lost
  const ja = r.seen.filter(s => /既|往|歴|薬/.test(s.t));
  assert.ok(ja.length >= 2, 'more than one line');
  assert.ok(ja.every(s => s.x + s.w <= 1156 + 1), 'inside the right margin');
  assert.equal(ja.map(s => s.t).join(''), JA);
  // ordinary wrapping is as it was
  assert.deepEqual(await page.evaluate(() => { const x = document.createElement('canvas').getContext('2d'); x.font = '24px sans-serif'; return [wrapText(x, 'one two three', 1e4), wrapText(x, 'a\n\nb', 1e4), wrapText(x, 'aaaa bbbb cccc', x.measureText('aaaa bbbb').width + 1)]; }), [['one two three'], ['a', '', 'b'], ['aaaa bbbb', 'cccc']]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('an invoice is a record: looking uses up no number, saving keeps number and amounts, the same sessions give the same invoice', async () => {
  const { page, errors, ctx } = await openApp({ init: [FAKE_FILES, FAKE_SHARE] });
  await begin(page);
  const inv = () => page.evaluate(() => JSON.parse(JSON.stringify(S.invoices)));
  const pick = async k => { await page.click('[data-act=invoiceClient]'); await page.waitForTimeout(350); await page.click(`[data-act=invPick][data-k=${k}]`); await page.waitForSelector('.modal #doc-sheet img'); };
  // 1. look and close, twice: nothing kept, the counter does not move
  for (let i = 0; i < 2; i++) {
    await pick('unpaid');
    assert.match(await page.textContent('#doc-sheet h2'), /^Invoice INV-0001 Maya Khoury\.pdf$/);
    assert.match(await page.textContent('#doc-sheet'), /gets the number INV-0001 and is kept under Invoices when you share it\. Closing this sheet uses up no number\./);
    await page.click('.modal .card-head [data-act=close]');
    await page.waitForTimeout(450);
  }
  assert.deepEqual([await inv(), await page.evaluate(() => S.settings.invNext)], [[], undefined]);
  assert.equal(await page.$('#invoices'), null);
  // 2. save and share: now it is a record with what was on it
  await pick('unpaid');
  await page.click('[data-act=docSend]');
  await page.waitForFunction(() => localStorage.getItem('fakeShare'));
  let L = await inv();
  assert.equal(L.length, 1);
  const { id, at, ...rest } = L[0];
  assert.deepEqual(rest, { no: 'INV-0001', date: await page.evaluate(() => today()), clientId: 'c1', name: 'Maya Khoury', phone: '71 230 914', address: '', apptIds: ['a1', 'a2'],
    lines: [{ a: 'a1', date: await page.evaluate(() => addDays(today(), -3)), text: 'Treatment session', amount: 30 }, { a: 'a2', date: await page.evaluate(() => addDays(today(), -2)), text: 'Treatment session', amount: 30 }],
    total: 60, rate: 0, taxName: '', cur: 'USD', paid: false, paidAmt: 0, methods: [], by: 'Karim Haddad' });
  assert.ok(Date.parse(at) > 0);
  assert.equal(await page.evaluate(() => S.settings.invNext), 2);
  assert.ok((await fakeFiles(page))['CACHE/Invoice INV-0001 Maya Khoury.pdf'].startsWith('JVBERi0xLjQK'), 'the PDF was written');
  // the sheet is now the kept invoice's; sharing again makes no second record
  assert.match(await page.textContent('#doc-sheet'), /Unpaid Made on .* by Karim Haddad · \$60/);
  await page.click('[data-act=docSend]');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('fakeShare')).length === 2);
  assert.equal((await inv()).length, 1);
  await page.click('.modal .card-head [data-act=close]');
  await page.waitForTimeout(450);
  // 3. it is listed on the client's file and on Money
  assert.match(await page.textContent('#invoices'), /INV-00012 sessions · \$60Unpaid/);
  await page.evaluate(() => go('money'));
  await page.waitForTimeout(300);
  assert.match(await page.textContent('#invoices'), /Made in .* · \$60, \$60 not paid[\s\S]*INV-0001 · Maya Khoury2 sessions · \$60Unpaid/);
  // 4. the same sessions again: the appointment opens that invoice, and the picker no longer offers them
  await page.evaluate(() => openModal(apptDetail(S.appts.find(a => a.id === 'a1'))));
  await page.waitForTimeout(300);
  await page.click('.modal [data-act=invoiceAppt]');
  await page.waitForSelector('.modal #doc-sheet img');
  assert.match(await page.textContent('#doc-sheet h2'), /^Invoice INV-0001 Maya Khoury\.pdf$/);
  await page.click('.modal .card-head [data-act=close]');
  await page.waitForTimeout(450);
  assert.equal(await page.evaluate(async () => { await makeInvoice(getClient('c1'), S.appts.filter(a => a.id === 'a2' || a.id === 'a1')); return DOC.name; }), 'Invoice INV-0001 Maya Khoury.pdf');
  await page.evaluate(() => closeModal());
  await page.waitForTimeout(450);
  await page.evaluate(() => go('client-c1'));
  await page.waitForTimeout(400);
  await page.click('[data-act=invoiceClient]');
  await page.waitForTimeout(350);
  assert.match(await page.textContent('.modal [data-k=unpaid]'), /0 sessions/);
  assert.match(await page.textContent('.modal [data-k=last]'), /1 session · \$30/, 'the paid session of yesterday is on no invoice yet');
  assert.match(await page.textContent('.modal .hint'), /already on one of this client’s 1 invoice are left out/);
  // 5. a second invoice takes the next number, and as its session is paid it is a receipt
  await page.click('[data-act=invPick][data-k=last]');
  await page.waitForSelector('.modal #doc-sheet img');
  assert.match(await page.textContent('#doc-sheet h2'), /^Receipt INV-0002 Maya Khoury\.pdf$/);
  await page.click('[data-act=docSend]');
  await page.waitForFunction(() => S.invoices.length === 2);
  L = await inv();
  assert.deepEqual([L[1].no, L[1].paid, L[1].paidAmt, L[1].methods, L[1].paidAt], ['INV-0002', true, 30, ['Cash'], await page.evaluate(() => today())]);
  await page.evaluate(() => closeModal());
  await page.waitForTimeout(450);
  // 6. changing a session's price afterwards leaves the invoice as it was made, and says so
  await page.evaluate(() => { S.appts.find(a => a.id === 'a1').price = 45; save(); });
  assert.deepEqual(await page.evaluate(() => [S.invoices[0].total, S.invoices[0].lines[0].amount, invDoc(S.invoices[0]).blocks[0].table.totals]), [60, 30, [['Total (USD)', '$60', 1]]]);
  await page.click('#invoices [data-act=openInvoice] >> nth=1');
  await page.waitForSelector('.modal #doc-sheet img');
  assert.match(await page.textContent('#doc-sheet'), /This invoice keeps the amounts it was made with\s*Its sessions now add up to \$75\. To bill something else, mark this invoice void and make a new one\./);
  // 7. void: it stays, and its sessions can go on a new invoice with a new number
  await page.click('[data-act=invVoid]');
  await page.waitForTimeout(350);
  await page.fill('#iv-reason', 'wrong price');
  await page.click('.modal form[data-form=invVoid] button[type=submit]');
  await page.waitForTimeout(900);
  L = await inv();
  assert.deepEqual([L.length, L[0].no, L[0].void.reason, L[0].void.by, L[0].total], [2, 'INV-0001', 'wrong price', 'Karim Haddad', 60]);
  assert.match(await page.textContent('#doc-sheet'), /Void Made on/);
  assert.equal(await page.$('#doc-sheet [data-act=invVoid]'), null);
  assert.deepEqual(await page.evaluate(() => invDoc(S.invoices[0]).blocks.filter(b => b.stamp).map(b => b.stamp.t)), ['VOID']);
  await page.evaluate(() => closeModal());
  await page.waitForTimeout(450);
  await pick('unpaid');
  assert.match(await page.textContent('#doc-sheet h2'), /^Invoice INV-0003 Maya Khoury\.pdf$/, 'the void invoice keeps its number');
  await page.click('[data-act=docSend]');
  await page.waitForFunction(() => S.invoices.length === 3);
  assert.deepEqual(await page.evaluate(() => [S.invoices[2].no, S.invoices[2].total, S.settings.invNext]), ['INV-0003', 75, 4]);
  await page.evaluate(() => closeModal());
  await page.waitForTimeout(450);
  // 8. when its sessions are paid the invoice is paid, and prints as a receipt with the same number
  await page.evaluate(() => { for (const a of S.appts) if (a.id === 'a1' || a.id === 'a2') { a.paid = true; a.method = a.id === 'a1' ? 'Card' : 'Cash'; } save(); });
  assert.deepEqual(await page.evaluate(() => { const v = S.invoices[2], d = invDoc(v); return [v.paid, v.paidAmt, v.methods, d.title, d.number, invFile(v), S.invoices[0].paid]; }), [true, 75, ['Card', 'Cash'], 'RECEIPT', 'INV-0003', 'Receipt INV-0003 Maya Khoury.pdf', false]);
  await page.evaluate(() => { S.appts.find(a => a.id === 'a2').paid = false; save(); });
  assert.deepEqual(await page.evaluate(() => { const v = S.invoices[2], d = invDoc(v); return [v.paid, v.paidAmt, 'paidAt' in v, d.title, d.blocks[0].table.totals]; }), [false, 45, false, 'INVOICE', [['Total (USD)', '$75', 1], ['Paid', '$45'], ['Balance due', '$30', 1]]]);
  // 9. a number set in Settings that an invoice already has is skipped; a share that is cancelled still keeps the invoice
  await page.evaluate(() => { S.settings.invNext = 2; localStorage.setItem('fakeShareCancel', '1'); go('client-c2'); });
  await page.waitForTimeout(400);
  await pick('unpaid');
  assert.match(await page.textContent('#doc-sheet h2'), /^Invoice INV-0004 Omar Saad\.pdf$/);
  await page.click('[data-act=docSend]');
  await page.waitForFunction(() => S.invoices.length === 4);
  assert.equal(await page.evaluate(() => S.invoices[3].no), 'INV-0004');
  // 10. deleting a client keeps their invoices (and says so); the name can be taken off afterwards
  await page.evaluate(() => { closeModal(); });
  await page.waitForTimeout(450);
  await page.click('[data-act=deleteClient]');
  await page.waitForTimeout(300);
  assert.match(await page.textContent('.modal'), /Their 1 invoice stays under Money → Invoices with the name on it/);
  await page.click('.modal [data-act=askBtn]');
  await page.waitForTimeout(600);
  assert.deepEqual(await page.evaluate(() => [S.clients.length, S.invoices.length, S.invoices[3].name]), [1, 4, 'Omar Saad']);
  await page.evaluate(() => { go('money'); });
  await page.waitForTimeout(300);
  await page.click('#invoices [data-act=openInvoice] >> nth=0');
  await page.waitForSelector('.modal #doc-sheet img');
  await page.click('[data-act=invAnon]');
  await page.waitForTimeout(300);
  await page.click('.modal [data-act=askBtn]');
  await page.waitForTimeout(900);
  assert.deepEqual(await page.evaluate(() => { const v = S.invoices[3]; return [v.name, v.phone, v.no, v.total]; }), ['Deleted client', '', 'INV-0004', 30]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('an invoice tried on a sample client uses up no real number: the practice\'s first real invoice is INV-0001', async () => {
  const { page, errors, ctx } = await openApp({ init: [FAKE_FILES, FAKE_SHARE] });
  await startDemo(page);
  await page.evaluate(() => { S.settings.lastBackup = today(); S.clients.push({ id: 'r1', name: 'Maya Khoury', phone: '71 230 914' });
    S.appts.push({ id: 'ra1', clientId: 'r1', serviceId: S.services[0].id, placeId: 'own', kind: 'private', date: addDays(today(), -1), time: '10:00', duration: 45, price: 30, cut: 0, cutPct: 0, cost: 0, status: 'done', paid: false, method: 'Cash', notes: '' });
    save(); });
  const share = async (cid, n) => {
    await page.evaluate(async cid => { await makeInvoice(getClient(cid), S.appts.filter(a => a.clientId === cid && billable(a)).slice(0, 1)); }, cid);
    await page.waitForSelector('.modal #doc-sheet img');
    await page.click('[data-act=docSend]');
    await page.waitForFunction(n => S.invoices.length === n, n);
    await page.evaluate(() => closeModal());
    await page.waitForTimeout(450);
  };
  // the sample one is marked as a sample and leaves the series alone
  await share(await page.evaluate(() => S.clients.find(c => c.demo && S.appts.some(a => a.clientId === c.id && billable(a))).id), 1);
  assert.deepEqual(await page.evaluate(() => [S.invoices[0].no, S.invoices[0].demo, S.settings.invNext]), ['SAMPLE-0001', true, undefined]);
  // a real one made while the sample one is there takes number 1
  await share('r1', 2);
  assert.deepEqual(await page.evaluate(() => [S.invoices[1].no, S.settings.invNext]), ['INV-0001', 2]);
  // removing the sample data leaves the real series unbroken
  await page.evaluate(() => { clearDemo(); save(); });
  assert.deepEqual(await page.evaluate(() => [S.invoices.map(v => v.no), invLabel(nextInvNo())]), [['INV-0001'], 'INV-0002']);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('invoices sync with the account, old data and backups without them load, and two phones that used one number are told', async () => {
  const { page, errors, ctx } = await openApp({ cloud: true });
  await signUp(page);
  await begin(page);
  await page.evaluate(async () => { await makeInvoice(getClient('c1'), S.appts.filter(a => a.id === 'a1')); });
  await page.waitForSelector('.modal #doc-sheet img');
  // in a browser the PDF is downloaded
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=docSend]')]);
  assert.equal(dl.suggestedFilename(), 'Invoice INV-0001 Maya Khoury.pdf');
  await page.evaluate(() => { closeModal(); return cloudSync(); });
  await page.waitForTimeout(600);
  let srv = (await fakeServer(page)).records.filter(r => r.kind === 'invoices' && !r.deleted);
  assert.deepEqual(srv.map(r => [r.data.no, r.data.total, r.data.apptIds]), [['INV-0001', 30, ['a1']]]);
  // another phone made an invoice with the same number before it had synced
  await page.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem('fakeServer')), mine = s.records.find(r => r.kind === 'invoices');
    s.records.push({ ...mine, id: 'other1', data: { ...mine.data, id: 'other1', apptIds: ['a2'], lines: [{ a: 'a2', date: mine.data.date, text: 'Treatment session', amount: 30 }] }, updated_at: new Date(Date.now() + 5000).toISOString() });
    localStorage.setItem('fakeServer', JSON.stringify(s)); await cloudSync();
  });
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => S.invoices.length), 2);
  await page.evaluate(() => go('client-c1'));
  await page.waitForTimeout(300);
  assert.equal((await page.textContent('#invoices')).match(/number used twice/g).length, 2);
  await page.click('#invoices [data-act=openInvoice] >> nth=0');
  await page.waitForSelector('.modal #doc-sheet img');
  assert.match(await page.textContent('#doc-sheet'), /Another invoice also has the number INV-0001/);
  await page.click('[data-act=invRenumber]');
  await page.waitForTimeout(300);
  await page.click('.modal [data-act=askBtn]');
  await page.waitForTimeout(900);
  assert.deepEqual(await page.evaluate(() => [S.invoices.map(v => v.no).sort(), S.invoices.filter(v => v.was).map(v => v.was), S.settings.invNext]), [['INV-0001', 'INV-0002'], ['INV-0001'], 3]);
  assert.doesNotMatch(await page.textContent('#doc-sheet'), /Another invoice/);
  await page.evaluate(() => closeModal());
  // what comes from outside is checked like every other record
  assert.deepEqual(await page.evaluate(() => { const v = tidy('invoices', { id: 'x', no: 7, name: null, date: 'soon', total: '12', apptIds: 'a1', lines: [3, { a: 'a1', text: {}, amount: 'x' }], void: 'yes', paid: 1 }); return [v.no, v.name, v.date, v.total, v.apptIds, v.lines, 'void' in v, v.paid]; }),
    ['7', '', '', 12, [], [{ a: 'a1', text: '', amount: 0 }], false, true]);
  assert.equal(await page.evaluate(() => tidy('invoices', { no: 'INV-1' })), null, 'no id, no record');
  // data and backups from before invoices existed have none, and load
  assert.deepEqual(await page.evaluate(() => { const d = migrate({ settings: { therapist: 'K' }, clients: [{ id: 'c9', name: 'A' }], appts: [] }); return [d.invoices, d.clients.length]; }), [[], 1]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

// where each piece of text sits on its line: nothing may be printed over anything else, or outside the margins
const boxes = seen => seen.map(s => ({ ...s, x0: s.al === 'right' ? s.x - s.w : s.al === 'center' ? s.x - s.w / 2 : s.x, x1: s.al === 'right' ? s.x : s.al === 'center' ? s.x + s.w / 2 : s.x + s.w }));
const clean = (seen, name) => {
  const B = boxes(seen), M = 84, W = 1240;
  for (const b of B) assert.ok(b.x0 >= M - 2 && b.x1 <= W - M + 2, `${name}: "${b.t}" runs from ${Math.round(b.x0)} to ${Math.round(b.x1)}, outside the margins`);
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const a = B[i], b = B[j];
    if (a.p === b.p && Math.abs(a.y - b.y) < 20) assert.ok(a.x1 <= b.x0 + 1 || b.x1 <= a.x0 + 1, `${name}: "${a.t}" and "${b.t}" are printed over each other`); }
};

test('long amounts and long names: the total never prints over its label, and a long name or "To" line wraps instead of running over the date', async () => {
  const { page, errors, ctx } = await openApp();
  await begin(page);
  // an invoice with a balance due, in currencies whose ordinary amounts are long
  const invoice = (code, country, sign, price) => drawn(page, `async () => {
    S.settings.currencyCode = ${JSON.stringify(code)}; S.settings.country = ${JSON.stringify(country)}; if (${JSON.stringify(sign)}) S.settings.currency = ${JSON.stringify(sign)};
    S.appts = S.appts.filter(a => a.clientId !== 'c1');
    for (let i = 0; i < 5; i++) S.appts.push({ id: 'x' + i, clientId: 'c1', serviceId: 's1', placeId: 'own', kind: 'private', date: addDays(today(), -i - 1), time: '10:00', duration: 45, price: ${price}, cut: 0, cutPct: 0, cost: 0, status: 'done', paid: i < 2, method: 'Cash', notes: '' });
    return renderDoc(invDoc(invDraft(getClient('c1'), S.appts.filter(a => a.clientId === 'c1'))));
  }`);
  for (const [code, country, sign, price, label] of [['IDR', 'ID', '', 350000, 'Total (IDR)'], ['LBP', 'LB', '', 2700000, 'Total (LBP)'], ['KRW', 'KR', '', 80000, 'Total (KRW)'], ['', 'LB', 'L.L.', 2700000, 'Total']]) {
    const r = await invoice(code, country, sign, price);
    const total = r.seen.find(s => s.t === label), due = r.seen.find(s => s.t === 'Balance due'), paid = r.seen.find(s => s.t === 'Paid');
    assert.ok(total && due && paid, label);
    assert.ok(total.x === due.x && due.x === paid.x, 'the labels stay in one column');
    assert.ok(total.x <= 1240 - 84 - 330, 'never further right than they always were');
    clean(r.seen, code || sign);
  }
  // amounts of ordinary length: the labels are where they always were
  let r = await invoice('', 'LB', '$', 30);
  assert.deepEqual(['Total', 'Paid', 'Balance due'].map(t => r.seen.find(s => s.t === t).x), [826, 826, 826]);
  assert.deepEqual(['BILLED TO', 'Maya Khoury', 'PHONE'].map(t => { const s = r.seen.find(s => s.t === t); return [s.x, s.y]; }), [[84, 270], [294, 270], [84, 310]], 'and the lines under the header band too');
  clean(r.seen, 'USD');
  const pages = r.count;

  // a letter addressed to a department of a hospital
  const to = 'Dr. Rossi, orthopaedic surgery department, Hôtel-Dieu de France University Hospital, Beirut';
  const letter = (to, re) => drawn(page, `async () => renderDoc({ title: 'PROGRESS', number: 'Report', left: [['TO', ${JSON.stringify(to)}], ['RE', ${JSON.stringify(re)}]], right: [['DATE', '14 Dec 2026']], blocks: [{ h: 'Patient' }, { kv: [['Name', 'Maya Khoury']] }], sign: true })`);
  r = await letter(to, 'Maya Khoury');
  clean(r.seen, 'letter');
  const lines = r.seen.filter(s => s.x === 294 && s.y >= 270 && s.y < 420), re = r.seen.find(s => s.t === 'RE'), patient = r.seen.find(s => s.t === 'PATIENT');
  assert.ok(lines.length >= 3, 'the "To" line continues on the next line');
  assert.equal(lines.filter(s => s.t !== 'Maya Khoury').map(s => s.t).join(' '), to, 'every word of it is there');
  assert.ok(re.y > Math.max(...lines.filter(s => s.t !== 'Maya Khoury').map(s => s.y)), 'and "RE" comes after it');
  assert.ok(patient.y > re.y + 40, 'the rest of the letter moves down');
  // a very long name, and one long word without spaces
  r = await letter('To whom it may concern', 'Maria del Carmen Fernández de la Vega Sanz y Rodríguez de Mendoza-Albuquerque');
  clean(r.seen, 'long name');
  r = await letter('X'.repeat(90), 'Maya Khoury');
  clean(r.seen, 'one long word');
  // a short one is drawn exactly as before: one line each, 40 apart
  r = await letter('Dr. Rossi', 'Maya Khoury');
  assert.deepEqual(['TO', 'Dr. Rossi', 'RE', 'Maya Khoury', 'DATE', '14 Dec 2026', 'PATIENT'].map(t => { const s = r.seen.find(s => s.t === t); return [s.x, s.y]; }), [[84, 270], [294, 270], [84, 310], [294, 310], [826, 270], [1156, 270], [84, 400]]);
  assert.ok(pages >= 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('an invoice or receipt is written in the language the practice writes to its clients in, and keeps that language for good', async () => {
  // a new install in Germany: messages to clients are German, and so is what the client is handed
  const { page, errors, ctx } = await openApp({ tz: 'Europe/Berlin', locale: 'de-DE' });
  await begin(page, () => { S.appts.find(a => a.id === 'a2').status = 'noshow'; S.appts.find(a => a.id === 'a2').paid = true; S.appts.find(a => a.id === 'a1').paid = true; S.appts.find(a => a.id === 'a1').method = 'Card'; S.appts.find(a => a.id === 'a3').pkg = 'p1'; save(); });
  assert.deepEqual(await page.evaluate(() => [S.settings.ww, S.settings.msgLang, S.settings.currencyCode]), [1, 'de', 'EUR']);
  const words = d => [d.title, ...d.left.map(r => r[0]), ...d.right.map(r => r[0]), ...d.blocks[0].table.cols, ...d.blocks[0].table.totals.map(r => r[0]), ...d.blocks.filter(b => b.stamp).map(b => b.stamp.t), ...d.blocks.filter(b => b.p).map(b => b.p), d.thanks, d.pageTpl];
  const svc = await page.evaluate(() => getSvc('s1').name);
  let r = await page.evaluate(() => { const v = invDraft(getClient('c1'), S.appts.filter(a => a.clientId === 'c1')); v.id = 'v-de'; v.at = new Date().toISOString(); S.invoices.push(v); save(); return { v, d: invDoc(v), file: invFile(v), day: msgDate(v.date, { day: 'numeric', month: 'short', year: 'numeric' }, 'de') }; });
  assert.equal(r.v.lang, 'de', 'the language is kept on the invoice');
  assert.deepEqual(words(r.d), ['QUITTUNG', 'RECHNUNG AN', 'TELEFON', 'DATUM', 'BEHANDLUNGEN', 'DATUM', 'LEISTUNG', 'BETRAG', 'Gesamtbetrag (EUR)', 'BEZAHLT', 'Zahlungsart: Karte, bar.', 'Vielen Dank', 'Seite {n} von {m}']);
  assert.deepEqual(r.v.lines.map(l => l.text), [svc, `Versäumter Termin (${svc})`, `${svc} (Behandlungspaket)`]);
  assert.deepEqual(r.d.right.map(x => x[1]), [r.day, '2'], 'the date is written the German way, and the missed appointment is not a session');
  assert.match(r.day, /Dez/);
  assert.equal(r.file, 'Quittung INV-0001 Maya Khoury.pdf');
  assert.doesNotMatch(JSON.stringify(r.d), /BILLED TO|RECEIPT|Paid by|Thank you|"Total|PHONE/);
  // it really draws: the German words are on the page, and "Seite 1 von 1" at its foot
  let seen = (await drawn(page, `async () => renderDoc(invDoc(S.invoices[0]))`)).seen.map(s => s.t);
  for (const t of ['QUITTUNG', 'RECHNUNG AN', 'LEISTUNG', 'Gesamtbetrag (EUR)', 'BEZAHLT', 'Zahlungsart: Karte, bar.', 'Seite 1 von 1']) assert.ok(seen.includes(t), t);
  assert.ok(seen.some(t => /Vielen Dank/.test(t)) && !seen.some(t => /Thank you|Page 1 of 1/.test(t)));
  // unpaid, with a tax rate and no label of the practice's own; then cancelled
  r = await page.evaluate(() => { S.settings.taxRate = 19; const v = invDraft(getClient('c2'), S.appts.filter(a => a.clientId === 'c2')); const d = invDoc(v); v.void = { at: new Date().toISOString() }; const dv = invDoc(v); delete v.void.at; S.settings.taxRate = 0; return { v, d, dv, dv2: invDoc(v), file: invFile(v) }; });
  assert.equal(r.v.taxName, 'Steuer');
  assert.deepEqual(words(r.d).slice(0, 1).concat(r.d.blocks[0].table.totals.map(x => x[0]), r.d.blocks.filter(b => b.p).map(b => b.p)), ['RECHNUNG', 'Betrag ohne Steuer', 'Steuer 19%', 'Gesamtbetrag (EUR)', 'Bitte begleichen Sie den offenen Betrag bei Ihrem nächsten Termin oder per Überweisung. Vielen Dank.']);
  assert.deepEqual(r.dv.blocks[1].stamp, { t: 'STORNIERT', col: '#c0392b' });
  assert.match(r.dv.blocks[2].p, /^Diese Rechnung wurde am \d.* storniert und ist nicht zu bezahlen\.$/);
  assert.equal(r.dv2.blocks[2].p, 'Diese Rechnung wurde storniert und ist nicht zu bezahlen.');
  assert.match(r.file, /^Rechnung INV-/);

  // the practice changes its message language: the invoice already issued stays German, a new one is French
  r = await page.evaluate(() => { S.settings.msgLang = 'fr'; save(); const w = invDraft(getClient('c2'), S.appts.filter(a => a.clientId === 'c2')); return { kept: invDoc(S.invoices[0]), fresh: invDoc(w), lang: w.lang }; });
  assert.equal(r.kept.title, 'QUITTUNG');
  assert.equal(r.kept.blocks[2].p, 'Zahlungsart: Karte, bar.');
  assert.deepEqual([r.lang, r.fresh.title, r.fresh.left[0][0], r.fresh.blocks[1].p], ['fr', 'FACTURE', 'FACTURÉ À', 'Merci de régler le solde lors de votre prochaine séance ou par virement.']);
  // the language survives a backup and the cloud; one this version does not know reads as English, and is not thrown away
  assert.deepEqual(await page.evaluate(() => { const v = tidy('invoices', JSON.parse(JSON.stringify(S.invoices[0]))), x = tidy('invoices', { ...JSON.parse(JSON.stringify(S.invoices[0])), lang: 'ja' }), y = tidy('invoices', { ...JSON.parse(JSON.stringify(S.invoices[0])), lang: 7 }); return [v.lang, x.lang, invDoc(x).title, typeof y.lang, invDoc(y).title]; }), ['de', 'ja', 'RECEIPT', 'string', 'RECEIPT']);
  // every language has every word, with the same blanks to fill
  const gaps = await page.evaluate(() => { const en = MSG.en.doc, holes = s => (String(s).match(/\{\w+\}/g) || []).sort().join(), bad = [];
    for (const l of MSG_LANGS) { const d = MSG[l].doc || {}; for (const k in en) if (typeof d[k] !== 'string' || !d[k].trim() || holes(d[k]) !== holes(en[k])) bad.push(l + '.' + k); for (const k in d) if (!(k in en)) bad.push(l + '.' + k + ' (extra)');
      for (const m of [...METHODS, 'Package', 'Clinic']) if (l !== 'en' && !MSG[l].methods[m]) bad.push(l + ' method ' + m); }
    return bad; });
  assert.deepEqual(gaps, []);
  // English messages: no language is stored, and the invoice is the one it always was
  r = await page.evaluate(() => { S.settings.msgLang = 'en'; const w = invDraft(getClient('c2'), S.appts.filter(a => a.clientId === 'c2')); return ['lang' in w, invDoc(w).title, 'thanks' in invDoc(w)]; });
  assert.deepEqual(r, [false, 'INVOICE', false]);
  assert.deepEqual(errors, []);
  await ctx.close();

  // Arabic: the words are Arabic, each drawn right to left in a font that has the letters
  const sa = await openApp({ tz: 'Asia/Riyadh', locale: 'ar-SA' });
  await begin(sa.page, () => { for (const a of S.appts) a.paid = true; save(); });
  assert.equal(await sa.page.evaluate(() => S.settings.msgLang), 'ar');
  const ar = await drawn(sa.page, `async () => renderDoc(invDoc(invDraft(getClient('c1'), S.appts.filter(a => a.clientId === 'c1'))))`);
  for (const t of ['إيصال', 'الاسم', 'الهاتف', 'التاريخ', 'الجلسات', 'البيان', 'المبلغ', 'مدفوعة', 'طريقة الدفع: نقدًا.', 'صفحة 1 من 1']) { const s = ar.seen.find(s => s.t === t || (t === 'إيصال' && s.t === t)); assert.ok(s, t); if (t !== 'مدفوعة') assert.equal(s.dir, 'rtl', t); assert.doesNotMatch(s.font, /Manrope|Unbounded/, t); }
  assert.ok(!ar.seen.some(s => /BILLED TO|RECEIPT|Thank you|Paid by/.test(s.t)));
  // the sentence under the stamp starts from the right, so the stamp stands on the left, clear of it
  assert.deepEqual(await sa.page.evaluate(() => invDoc(invDraft(getClient('c1'), S.appts.filter(a => a.clientId === 'c1'))).blocks[1].stamp), { t: 'مدفوعة', col: '#11845a', left: true });
  assert.deepEqual(sa.errors, []);
  await sa.ctx.close();

  // data from before the country was asked: English as always, whatever the message language, and nothing new on the record
  const oldData = { v: 1, settings: { therapist: 'Karim Haddad', currency: '$', cc: '961', onboarded: true, countryAsked: true, msgLang: 'de' }, places: [{ id: 'own', name: 'Private (no clinic)', cut: 0, fee: 0, own: true }],
    services: [{ id: 's1', name: 'Physiotherapy session', price: 30, duration: 45, color: '#5b4bff' }], clients: [{ id: 'c1', name: 'Maya Khoury', phone: '71 230 914' }],
    appts: [{ id: 'a1', clientId: 'c1', serviceId: 's1', placeId: 'own', kind: 'private', date: '2026-01-10', time: '10:00', duration: 45, price: 30, cut: 0, cutPct: 0, cost: 0, status: 'done', paid: true, method: 'Cash', notes: '' }],
    expenses: [], notes: [], measures: [], waitlist: [],
    invoices: [{ id: 'v0', no: 'INV-0001', date: '2026-01-10', clientId: 'c1', name: 'Maya Khoury', phone: '71 230 914', address: '', apptIds: ['a1'], lines: [{ a: 'a1', date: '2026-01-10', text: 'Physiotherapy session', amount: 30 }], total: 30, rate: 0, taxName: '', cur: '$', paid: true, paidAmt: 30, methods: ['Cash'], paidAt: '2026-01-10' }] };
  const was = await openApp({ store: { 'physiodesk.v1': JSON.stringify(oldData) } });
  r = await was.page.evaluate(() => { const kept = invDoc(S.invoices[0]), w = invDraft(getClient('c1'), S.appts), d = invDoc(w); return { keptRec: S.invoices[0], kept, fresh: d, lang: 'lang' in w, file: invFile(w), ww: S.settings.ww }; });
  assert.equal(r.ww, undefined);
  assert.equal(JSON.stringify(r.keptRec), JSON.stringify(oldData.invoices[0]), 'the kept invoice is untouched');
  for (const d of [r.kept, r.fresh]) {
    assert.deepEqual([d.title, d.left.map(x => x[0]), d.right.map(x => x[0]), d.blocks[0].table.cols, d.blocks[0].table.totals, d.blocks[1].stamp.t, d.blocks[2].p, 'thanks' in d, 'pageTpl' in d],
      ['RECEIPT', ['BILLED TO', 'PHONE'], ['DATE', 'SESSIONS'], ['DATE', 'DESCRIPTION', 'AMOUNT'], [['Total', '$30', 1]], 'PAID', 'Paid by Cash.', false, false]);
  }
  assert.deepEqual([r.lang, r.file], [false, 'Receipt INV-0002 Maya Khoury.pdf']);
  seen = (await drawn(was.page, `async () => renderDoc(invDoc(S.invoices[0]))`)).seen.map(s => s.t);
  assert.ok(seen.includes('Page 1 of 1') && seen.some(t => /Thank you/.test(t)));
  assert.deepEqual(was.errors, []);
  await was.ctx.close();
});

test('the invoice words of every language fit the page: nothing outside the margins, nothing printed over something else', async () => {
  const { page, errors, ctx } = await openApp({ tz: 'Europe/Berlin', locale: 'de-DE' });
  await begin(page, () => { S.settings.taxRate = 19; S.settings.docTaxId = 'DE123456789'; getClient('c1').address = 'Musterstraße 12, 10115 Berlin'; S.appts.find(a => a.id === 'a2').status = 'noshow'; S.appts.find(a => a.id === 'a2').paid = true; S.appts.find(a => a.id === 'a1').pkg = 'p1'; save(); });
  for (const l of ['en', 'ar', 'fr', 'es', 'de', 'pt']) {
    // partly paid (totals with "paid" and "balance"), fully paid (stamp), and cancelled
    for (const state of ['part', 'paid', 'void']) {
      const r = await drawn(page, `async () => { S.settings.msgLang = ${JSON.stringify(l)}; const A = S.appts.filter(a => a.clientId === 'c1'); A.forEach(a => { a.paid = ${state === 'paid'} || a.id !== 'a3'; });
        const v = invDraft(getClient('c1'), A); if (${state === 'void'}) v.void = { at: new Date().toISOString() }; return renderDoc(invDoc(v)); }`);
      assert.equal(r.count, 1, l);
      // the stamp is drawn turned, around its own middle (x 0): it must fit its frame of 260
      const stamp = r.seen.filter(s => s.x === 0 && s.al === 'center');
      assert.equal(stamp.length, state === 'part' ? 0 : 1, l + ' ' + state);
      for (const s of stamp) assert.ok(s.w <= 240, `${l}: the stamp "${s.t}" is ${s.w} wide`);
      clean(r.seen.filter(s => !stamp.includes(s)), l + ' ' + state);
    }
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});
