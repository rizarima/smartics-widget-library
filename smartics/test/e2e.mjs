// Clicks through the SmartICS version in a real browser against the mock ioServer (Playwright must be installed).
//   npm run build:smartics && PGURL=... node smartics/test/e2e.mjs
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { startMock } from './mock.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const mock = await startMock({ port: 0, delay: 40 }), run = randomBytes(3).toString('hex');
const B = `http://localhost:${mock.port}/public/widget-library/index.html`;
const browser = await chromium.launch();
const sql = async (q, a) => (await mock.pool.query(q, a)).rows;
const noise = [];   // errors the person did not cause
async function person(name, { language = 'id-ID', login = true } = {}) {
  const c = await browser.newContext({ viewport: { width: 1380, height: 900 }, locale: language, acceptDownloads: true }), p = await c.newPage();
  p.setDefaultTimeout(6000);
  p.quiet = false; p.dialogs = [];
  p.on('console', x => { if (['error', 'warning'].includes(x.type()) && !/status of 401/.test(x.text()) && !p.quiet && !/config\.js/.test(x.location().url)) noise.push(`${name}: ${x.text().slice(0, 200)}`); });
  p.on('pageerror', e => noise.push(`${name}: ${e.message}`));
  p.on('dialog', d => { p.dialogs.push(d.message()); d.accept(); });
  p.to = async (route, sel) => { if (p.url() === B + '#' + route) { await p.goto(B + '#/'); await p.waitForSelector('.hero'); } await p.goto(B + '#' + route); await p.waitForSelector(sel || 'main h1'); await p.waitForFunction(() => !document.querySelector('.sx-bar')); };
  p.signIn = async (pw = 'test') => { await p.fill('input[autocomplete=username]', name); await p.fill('input[type=password]', pw); await p.click('button.btn-filled'); };
  await p.goto(B);
  if (login) { await p.signIn(); await p.waitForSelector('.hero'); }
  return p;
}
const results = [];
const test = async (name, fn) => { const t = Date.now(); try { await fn(); results.push(['ok', name]); } catch (e) { results.push(['GAGAL', name, String(e.message).slice(0, 700)]); } console.log(results.at(-1).join(' | '), Date.now() - t + ' ms'); };
const rows = title => sql('select * from swl_posts where title_text=$1', [title]);
const fillNews = async (p, title, body) => { await p.fill('.modal input[required]', title); await p.fill('.modal textarea', body); };
const SAVE = '.modal form button.btn-filled';

const admin = await person('admin'), member = await person('user150');

await Promise.all([
  test('password salah ditolak dengan pesan', async () => {
    const p = await person('user149', { login: false });
    await p.signIn('salah'); await p.waitForSelector('text=password is incorrect');
    await p.signIn(); await p.waitForSelector('.hero'); await p.context().close();
  }),
  test('member tidak melihat menu admin dan ditolak di halaman admin', async () => {
    const p = await person('user148');
    assert.equal(await p.locator('.nav a[href="#/admin"]').count(), 0);
    await p.to('/admin/widget', '.auth h1');
    assert.equal(await p.locator('table').count(), 0); await p.context().close();
  }),
  test('bahasa EN dan VI', async () => {
    const p = await person('user147');
    for (const [l, text] of [['EN', 'Create widget'], ['VI', 'Tạo widget'], ['ID', 'Buat Widget']]) { await p.getByRole('button', { name: l, exact: true }).click(); await p.waitForSelector(`.nav >> text=${text}`, { timeout: 5000 }); }
    await p.context().close();
  }),
  test('cari, buka detail, simulasi, dobel klik unduh = satu file dan satu catatan', async () => {
    await member.to('/widgets');
    await member.fill('main input[name=q]', 'pump'); await member.keyboard.press('Enter');
    await member.waitForFunction(() => location.hash.includes('q=pump')); await member.waitForTimeout(400);
    await member.locator('a.wcard').first().click();
    await member.waitForSelector('a[href^="/api/v1/download"]');
    let files = 0, d; member.on('download', x => { files++; d = x; });
    const before = (await sql("select count(*)::int c from swl_downloads where user_id='user150'"))[0].c;
    await member.locator('a[href^="/api/v1/download"]').first().dblclick(); await member.waitForTimeout(1200);
    assert.equal(files, 1); assert.match(readFileSync(await d.path(), 'utf8'), /<server/);
    assert.equal((await sql("select count(*)::int c from swl_downloads where user_id='user150'"))[0].c, before + 1);
  }),
]);

await test('halaman dibuka ulang (sudah login): catatan unduhan tetap langsung terkirim', async () => {
  const p = await person('engineer');
  await p.reload(); await p.waitForSelector('.hero');
  await p.to('/widgets/abstractmachinery', 'a[href^="/api/v1/download"]');
  const count = async () => +(await sql("select count(*) n from swl_downloads where widget_slug='abstractmachinery'"))[0].n, before = await count();
  await Promise.all([p.waitForEvent('download'), p.click('a[href^="/api/v1/download"]')]);
  await p.waitForTimeout(1500);
  assert.equal(await count(), before + 1);
  await p.context().close();
});
await test('admin: berita baru dengan dobel klik = satu baris, tampil untuk member', async () => {
  const title = `Uji dobel ${run}`;
  await admin.to('/admin/konten/berita?new=1', '.modal');
  await fillNews(admin, title, 'isi');
  await admin.locator(SAVE).dblclick();
  await admin.waitForSelector('.modal', { state: 'detached' });
  assert.equal((await rows(title)).length, 1);
  const p = await person('user146'); await p.to('/berita'); await p.waitForSelector(`text=${title}`); await p.context().close();
});

await test('jawaban server hilang di jalan: tetap satu baris, tersimpan', async () => {
  const title = `Uji hilang ${run}`; let n = 0;
  await admin.to('/admin/konten/berita?new=1', '.modal'); await fillNews(admin, title, 'isi');
  mock.fail = b => (b.operation === 'insert' && b.table === 'swl_posts' && n++ < 2 ? 'late' : undefined);
  admin.quiet = true;
  await admin.locator(SAVE).click(); await admin.waitForSelector('.modal', { state: 'detached' });
  mock.fail = null; admin.quiet = false;
  assert.ok(n >= 1); assert.equal((await rows(title)).length, 1);
});

const engineer = await person('engineer');

await test('superadmin memberi peran admin ke engineer', async () => {
  await admin.reload(); await admin.waitForSelector('main h1');   // lists are kept for 20 seconds
  await admin.to('/admin/partner', 'table');
  await admin.locator('tr', { hasText: 'engineer' }).locator('select').first().selectOption('admin');
  await admin.waitForTimeout(800);
  assert.equal((await sql("select role_code from swl_users where user_key='engineer'"))[0].role_code, 'admin');
  await engineer.reload(); await engineer.waitForSelector('.nav a[href="#/admin"]');
});

await test('dua admin mengubah berita yang sama: yang kedua diberi tahu, isiannya tetap ada', async () => {
  const title = `Uji dobel ${run}`, row = p => p.locator('tr', { hasText: title }).getByRole('button', { name: 'Ubah', exact: true });
  for (const p of [admin, engineer]) { await p.to('/admin/konten/berita', 'table'); await row(p).click(); await p.waitForSelector('.modal textarea'); }
  await admin.fill('.modal textarea', 'dari admin'); await admin.locator(SAVE).click(); await admin.waitForSelector('.modal', { state: 'detached' });
  await engineer.fill('.modal textarea', 'dari engineer'); await engineer.locator(SAVE).click();
  await engineer.waitForSelector('.modal .notice.err');
  assert.match(await engineer.locator('.modal .notice.err').innerText(), /diubah orang lain/);
  assert.equal(await engineer.inputValue('.modal textarea'), 'dari engineer');
  assert.equal((await rows(title))[0].body_text, 'dari admin');
});

await test('sesi habis saat menyimpan: login lagi di atas halaman, isian tersimpan', async () => {
  const title = `Uji sesi ${run}`;
  await admin.to('/admin/konten/berita', 'table'); await admin.to('/admin/konten/berita?new=1', '.modal'); await fillNews(admin, title, 'panjang sekali');
  for (const [k, v] of mock.sessions) if (v === 'admin') mock.sessions.delete(k);
  await admin.locator(SAVE).click();
  await admin.waitForSelector('.auth input[type=password]');
  await admin.fill('.auth input[type=password]', 'test'); await admin.click('.auth button.btn-filled');
  await admin.waitForSelector('.modal', { state: 'detached' });
  assert.equal((await rows(title))[0].body_text, 'panjang sekali');
});

await test('koneksi putus: pesan jelas, isian tetap ada, simpan lagi berhasil', async () => {
  const title = `Uji putus ${run}`;
  await admin.to('/admin/konten/update', 'table'); await admin.to('/admin/konten/update?new=1', '.modal'); await fillNews(admin, title, 'x');
  admin.quiet = true; await admin.context().setOffline(true);
  await admin.waitForSelector('.sx-off');
  await admin.locator(SAVE).click(); await admin.waitForSelector('.modal .notice.err', { timeout: 60000 });
  assert.equal((await rows(title)).length, 0); assert.equal(await admin.inputValue('.modal input[required]'), title);
  await admin.context().setOffline(false); admin.quiet = false;
  await admin.locator(SAVE).click(); await admin.waitForSelector('.modal', { state: 'detached' });
  assert.equal((await rows(title)).length, 1);
});

await test('unduhan saat koneksi putus tetap tercatat setelah tersambung', async () => {
  await member.to('/widgets/' + JSON.parse(readFileSync(new URL('../../data/widgets.json', import.meta.url)))[5].slug, 'a[href^="/api/v1/download"]');
  const c = async () => (await sql("select count(*)::int c from swl_downloads where user_id='user150'"))[0].c, before = await c();
  member.quiet = true; await member.context().setOffline(true);
  await member.locator('a[href^="/api/v1/download"]').first().click(); await member.waitForTimeout(500);
  await member.context().setOffline(false); 
  for (let i = 0; i < 40 && await c() === before; i++) await member.waitForTimeout(500);
  member.quiet = false;
  assert.equal(await c(), before + 1);
});

const wname = `Kipas ${run}`;
const builder = async (p, i, name) => {
  await p.to('/buat', '.mk iframe'); const f = p.frameLocator('.mk iframe');
  await f.locator('.tpl').nth(i).click(); await p.waitForTimeout(200);
  await p.frames()[1].evaluate(n => { S.widget.alias = n; SWB_touch?.(); go(4); }, name).catch(() => p.frames()[1].evaluate(n => { S.widget.alias = n; go(4); }, name));
};
await test('Buat Widget: draft, muat ulang, buka lagi, kirim ke admin', async () => {
  await builder(member, 2, wname);
  await member.getByRole('button', { name: 'Simpan draft' }).dblclick(); await member.waitForSelector('text=Draft tersimpan');
  assert.equal((await sql('select 1 from swl_drafts where draft_name=$1', [wname])).length, 1);
  await member.to('/buat', '.mk iframe'); await member.reload(); await member.waitForSelector('.mk iframe'); await member.waitForTimeout(800);
  await member.getByRole('button', { name: 'Draft saya' }).click(); await member.locator('.modal .mk-pick', { hasText: wname }).first().click();
  await member.waitForSelector('.modal', { state: 'detached' }); await member.waitForTimeout(300);
  assert.equal(await member.frames()[1].evaluate(() => S.widget.alias), wname);
  await member.getByRole('button', { name: 'Masukkan ke library' }).click(); await member.getByRole('button', { name: 'Kirim ke admin' }).click();
  await member.waitForSelector('text=menunggu ditampilkan');
  const [w] = await sql('select is_hidden from swl_widgets where widget_name=$1', [wname]); assert.equal(w.is_hidden, 1);
});
await test('Buat Widget: pekerjaan yang belum disimpan bisa dilanjutkan setelah browser tertutup', async () => {
  await builder(member, 4, `Lampu ${run}`);
  await member.frames()[1].evaluate(() => { S.params[0].label = 'diubah'; document.querySelector('input')?.dispatchEvent(new Event('input', { bubbles: true })); });
  await member.waitForTimeout(9000); await member.reload();
  await member.waitForSelector('text=belum disimpan dari'); await member.getByRole('button', { name: 'Lanjutkan' }).click(); await member.waitForTimeout(400);
  assert.equal(await member.frames()[1].evaluate(() => S.widget.alias), `Lampu ${run}`);
});
await test('admin menampilkan widget kiriman, member lain melihat dan menyimulasikan', async () => {
  await engineer.to('/', '.hero'); await engineer.reload(); await engineer.to('/admin/widget', 'table');
  await engineer.fill('main .card input[placeholder]', wname);
  await engineer.locator('tr', { hasText: wname }).getByRole('button', { name: 'Tampilkan' }).click(); await engineer.waitForTimeout(700);
  const p = await person('user145'); await p.to('/widgets?q=' + encodeURIComponent(wname)); await p.locator('a.wcard', { hasText: wname }).first().click();
  await p.waitForSelector('a[href^="/api/v1/download"]'); await p.waitForSelector('main svg animateTransform', { state: 'attached' }); await p.context().close();
});
await test('admin mengubah widget bawaan lalu mengembalikannya', async () => {
  await engineer.to('/admin/widget', 'table'); await engineer.fill('main .card input[placeholder]', 'a');
  const tr = engineer.locator('tbody tr', { hasText: 'bawaan' }).first(), name = await tr.locator('b').first().innerText();
  await tr.getByRole('button', { name: 'Ubah', exact: true }).click(); await engineer.waitForSelector('.modal textarea');
  await engineer.waitForSelector('.modal .props, .modal details, .modal table');
  await engineer.locator('.modal textarea').first().fill('Deskripsi ' + run); await engineer.locator(SAVE).click(); await engineer.waitForSelector('.modal', { state: 'detached' });
  const [r] = await sql('select slug, svg_text from swl_widgets where descr_text=$1', ['Deskripsi ' + run]); assert.ok(r.svg_text.length > 100);
  await engineer.fill('main .card input[placeholder]', name);
  await engineer.locator('tbody tr', { has: engineer.locator('.btn-danger') }).first().locator('.btn-danger').click(); await engineer.waitForTimeout(800);
  assert.equal((await sql('select 1 from swl_widgets where slug=$1', [r.slug])).length, 0);
  assert.equal((await sql("select 1 from swl_widget_versions where slug=$1 and row_json like $2", [r.slug, `%Deskripsi ${run}%`])).length, 1);
});
await test('semua halaman admin dan profil terbuka', async () => {
  for (const r of ['/admin', '/admin/analytics', '/admin/audit', '/admin/request', '/admin/widget', '/admin/partner', '/admin/build', '/admin/konten/package', '/profil', '/package', '/update']) await admin.to(r);
});
await test('alias database belum ada: pesan jelas', async () => {
  mock.alias = 'LAIN'; const p = await person('user144', { login: false }); p.quiet = true; await p.signIn(); await p.waitForSelector('text=SWL_DB'); mock.alias = 'SWL_DB'; await p.context().close();
});

await test('Koneksi database: admin mengatur alias sendiri lewat halaman, seperti SmartEAM', async () => {
  const config = new URL('../dist/private/widget-library/config.js', import.meta.url);
  mock.alias = 'PABRIK_DB';
  try {
    const p = await person('admin', { login: false }); p.quiet = true; await p.signIn();
    
    await p.getByRole('button', { name: 'Atur koneksi database' }).click();
    const alias = p.getByLabel('Alias database'), testBtn = p.getByRole('button', { name: 'Tes koneksi' });
    await alias.fill('SALAH'); await testBtn.click(); await p.waitForSelector('text=belum ada di SmartICS ControlCenter');
    await alias.fill('PABRIK_DB'); await p.getByLabel('User API').fill('apiuser'); await p.getByLabel('Password API').fill('keliru'); await testBtn.click(); await p.waitForSelector('text=User API ditolak');
    await p.getByLabel('Password API').fill('apipass'); await testBtn.click(); await p.waitForSelector('text=tabel sudah ada');
    await p.getByRole('button', { name: 'Cek sistem' }).click(); await p.waitForSelector('text=tes tulis (tambah, ubah, baca, hapus) berhasil');
    assert.equal((await sql("select 1 from swl_drafts where owner_key='__ping__'")).length, 0);
    const dl = p.waitForEvent('download'); await p.getByRole('button', { name: 'Unduh config.js' }).click();
    const text = readFileSync(await (await dl).path(), 'utf8'); assert.ok(!text.includes('apipass'));
    writeFileSync(config, text);
    await p.reload(); await p.waitForSelector('.hero');   // the saved file is used by everybody
    await p.to('/admin/koneksi', 'main h1'); assert.equal(await p.getByLabel('Alias database').inputValue(), 'PABRIK_DB');
    await p.context().close();
    const m = await person('user143'); await m.context().close();
  } finally { mock.alias = 'SWL_DB'; rmSync(config, { force: true }); }
});
await test('Koneksi database: pengguna biasa tidak bisa mengaturnya', async () => {
  mock.alias = 'LAIN'; const p = await person('user142', { login: false }); p.quiet = true; await p.signIn(); await p.waitForSelector('text=SWL_DB');
  assert.equal(await p.getByRole('button', { name: 'Atur koneksi database' }).count(), 0); mock.alias = 'SWL_DB'; await p.context().close();
});

await browser.close(); await mock.close();
if (noise.length) console.log('\nError di console:', [...new Set(noise)].slice(0, 15));
const bad = results.filter(r => r[0] !== 'ok');
console.log(`\n${results.length - bad.length} dari ${results.length} uji berhasil, ${noise.length} error di console`);
process.exit(bad.length || noise.length ? 1 : 0);
