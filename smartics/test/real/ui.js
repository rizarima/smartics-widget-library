// Runs inside a signed-in SmartICS page (admin). Drives the real Widget Library in iframes against the real database.
// Everything it creates has "UJI" in its name. Results: window.__ui
(async () => {
  const run = 'UJI' + Date.now().toString(36).slice(-5), res = window.__ui = { run, done: false, results: [], errors: [] };
  const APP = '/public/widget-library/index.html';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, what, ms = 15000) => { const end = Date.now() + ms; for (;;) { try { const v = fn(); if (v) return v; } catch { /* not there yet */ } if (Date.now() > end) throw new Error('tidak muncul: ' + what); await sleep(60); } };
  const must = (ok, what) => { if (!ok) throw new Error(what); };
  document.cookie = 'lang=id; path=/';
  async function open() {
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;left:0;top:0;width:1300px;height:900px;opacity:.02;z-index:9999';
    document.body.append(f); f.src = APP + '?t=' + Date.now() + '#/'; await new Promise(r => (f.onload = r));
    const w = f.contentWindow, p = { f, w, d: () => w.document };
    const real = w.fetch.bind(w);
    w.fetch = async (u, o) => { const t = performance.now(); try { const r = await real(u, o); if (/database/.test(String(u))) r.clone().json().then(j => { if (j.success === false) res.errors.push('db: ' + String(o.body).slice(0, 80) + ' -> ' + j.error.message.slice(0, 150)); }, () => {}); if (/"insert"/.test(o?.body || '')) res.inserts.push([Math.round(t), JSON.parse(o.body).table, r.status]); return r; } finally { const ms = Math.round(performance.now() - t); res.net.n++; res.net.ms += ms; if (ms > 1000) res.slow.push([String(u).slice(0, 80), String(o?.body || '').slice(0, 90), ms]); } };
    new w.PerformanceObserver(l => { for (const e of l.getEntries()) if (e.duration > 200) res.long.push([res.now, w.location.hash.slice(0, 30), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] });
    w.confirm = () => true; w.alert = m => res.errors.push('alert: ' + m); w.open = () => null;
    w.addEventListener('error', e => res.errors.push(String(e.message)));
    w.addEventListener('unhandledrejection', e => res.errors.push(String(e.reason?.message || e.reason)));
    const err = w.console.error; w.console.error = (...a) => { res.errors.push(a.join(' ').slice(0, 200)); err.apply(w.console, a); };
    p.saved = []; const click = w.HTMLAnchorElement.prototype.click;
    w.HTMLAnchorElement.prototype.click = function () { if (this.download && this.href.startsWith('blob:')) { const name = this.download; p.saved.push(w.fetch(this.href).then(r => r.text()).then(text => ({ name, text }))); } else click.call(this); };
    p.q = s => p.d().querySelector(s); p.all = s => [...p.d().querySelectorAll(s)];
    p.text = () => p.d().body.innerText;
    p.see = t => until(() => p.text().includes(t), '"' + t + '"');
    p.wait = s => until(() => p.q(s), s);
    p.gone = s => until(() => !p.q(s), 'tertutup ' + s);
    p.idle = async () => { await sleep(150); await until(() => !p.q('.sx-bar') && p.q('main'), 'halaman selesai'); };
    p.to = async route => { if (w.location.hash === '#' + route) { w.location.hash = '/'; await p.idle(); } w.location.hash = route; await p.idle(); };
    p.button = (t, root) => until(() => [...(root || p.d()).querySelectorAll('button,label.btn,a.btn')].find(b => b.innerText.trim() === t && !b.disabled), 'tombol ' + t);
    p.press = async (t, root) => (await p.button(t, root)).click();
    p.type = (el, v) => { const proto = el.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement : el.tagName === 'SELECT' ? w.HTMLSelectElement : w.HTMLInputElement; Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, v); el.dispatchEvent(new w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };
    p.file = (el, name, content, type) => { const dt = new w.DataTransfer(); dt.items.add(new w.File([content], name, { type })); el.files = dt.files; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
    p.row = t => until(() => p.all('tbody tr').find(r => r.innerText.includes(t)), 'baris ' + t);
    setInterval(() => { try { const b = f.contentDocument.querySelector(".mk iframe"); if (b) b.contentWindow.confirm = () => true; } catch { /* closed */ } }, 50);
    await p.idle(); await p.see('SmartICS');
    return p;
  }
  // direct read of the database, to check what really got stored
  const cfg = JSON.parse(/SWL_PRIVATE\s*=\s*(\{[\s\S]*?\});/.exec(await (await fetch('/private/widget-library/config.js?t=' + Date.now())).text())[1]);
  const rows = async (table, field, value, fields) => {
    const r = await (await fetch('/api/v1/database/query', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dbAlias: cfg.dbAlias, table, operation: 'select', fields, where: { AND: [{ field, operator: '=', value }] }, limit: 100 }) })).json();
    must(r.success !== false, r.error?.message); return r.records || r.data || [];
  };
  res.long = []; res.inserts = []; res.logDelay = []; res.slow = []; res.net = { n: 0, ms: 0 };
  const waitRows = async (table, field, value, n) => { const t = Date.now(); let c; do { c = (await rows(table, field, value, ['log_id'])).length; if (c >= n) break; await sleep(300); } while (Date.now() - t < 40000); res.logDelay.push([table, Date.now() - t]); await sleep(1500); c = (await rows(table, field, value, ['log_id'])).length; must(c === n, table + ': ' + c + ' catatan, seharusnya ' + n); };
  const test = async (name, fn) => { if (window.__only && !window.__only.test(name)) return; localStorage.setItem('uji-progress', name); res.now = name; const t = Date.now(), before = res.errors.length; try { await fn(); res.results.push({ name, ok: true, ms: Date.now() - t }); } catch (e) { res.results.push({ name, ok: false, ms: Date.now() - t, why: String(e.message).slice(0, 300) }); } if (res.errors.length > before) res.results.at(-1).errors = res.errors.slice(before, before + 3); };
  const SAVE = '.modal form button.btn-filled';
  const svg = (alias) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><server Alias="${alias}" Width="40" Height="40" MinWidth="10" MinHeight="10" TooltipOn="true"><properties>[{"name":"parameter","type":"parameter","options":{"type":["Float"],"access":"R"}}]</properties></server><rect width="40" height="40" fill="#09c"/></svg>`;

  const a = await open();
  await test('semua halaman terbuka', async () => {
    for (const r of ['/', '/widgets', '/berita', '/package', '/update', '/buat', '/profil', '/admin', '/admin/analytics', '/admin/audit', '/admin/partner', '/admin/widget', '/admin/konten/berita', '/admin/konten/package', '/admin/konten/update', '/admin/request', '/admin/build', '/admin/trace', '/admin/koneksi', '/tidak-ada']) {
      await a.to(r); must(!a.text().includes('Halaman belum bisa dibuka'), r + ': halaman error'); must(a.q('main').innerText.trim().length > 20, r + ': kosong');
    }
  });
  await test('cari, filter, paging, detail, simulasi', async () => {
    await a.to('/widgets?q=pump'); must(a.all('a.wcard').length > 0, 'cari pump kosong'); await until(() => a.all('.wcard img').some(i => i.src.startsWith('blob:')), 'thumbnail');
    await a.to('/widgets?page=3'); must(a.all('a.wcard').length > 0, 'halaman 3 kosong');
    await a.to('/widgets?cat=WTP'); must(a.all('a.wcard').length > 0, 'filter WTP kosong');
    a.q('a.wcard').click(); await a.wait('a[href^="/api/v1/download"]'); await a.wait('main svg');
  });
  await test('unduh widget (dobel klik = satu file, tercatat)', async () => {
    const slug = decodeURIComponent(a.w.location.hash.split('/')[2]), before = (await rows('swl_downloads', 'widget_slug', slug, ['log_id'])).length;
    a.saved.length = 0; const link = a.q('a[href^="/api/v1/download"]'); link.click(); link.click(); await sleep(1500);
    must(a.saved.length === 1, a.saved.length + ' file'); must((await a.saved[0]).text.includes('<server'), 'isi file salah');
    await waitRows('swl_downloads', 'widget_slug', slug, before + 1);
  });
  await test('bahasa EN, VI, ID', async () => {
    await a.to('/');
    for (const [l, t] of [['EN', 'Create widget'], ['VI', 'Tạo widget'], ['ID', 'Buat Widget']]) { await a.press(l); await a.see(t); await a.idle(); }
  });
  for (const [type, route] of [['news', 'berita'], ['packages', 'package'], ['updates', 'update']]) {
    await test(`admin ${route}: buat (dobel klik), tampil, ubah, hapus`, async () => {
      const title = `${run} ${route}`;
      await a.to(`/admin/konten/${route}?new=1`); await a.wait('.modal');
      a.type(a.q('.modal input[required]'), title); a.type(a.q('.modal textarea'), 'isi uji');
      if (route === 'package') a.q('.modal .pick input')?.click();
      a.file(a.q('.modal input[type=file]'), 'uji.png', await png(), 'image/png');
      const s = a.q(SAVE); s.click(); s.click(); await a.gone('.modal');
      let r = await rows('swl_posts', 'title_text', title, ['post_id', 'image_id', 'body_text']); must(r.length === 1, r.length + ' baris'); must(r[0].image_id, 'gambar sampul tidak tersimpan');
      await a.to('/' + route); await a.see(title);
      await a.to('/' + route + '/' + r[0].post_id); await a.see('isi uji');
      await a.to(`/admin/konten/${route}`); (await a.row(title)).querySelector('.row-actions button').click(); await a.wait('.modal');
      a.type(a.q('.modal textarea'), 'isi diubah'); a.q(SAVE).click(); await a.gone('.modal');
      must((await rows('swl_posts', 'title_text', title, ['body_text']))[0].body_text === 'isi diubah', 'perubahan tidak tersimpan');
      await a.to(`/admin/konten/${route}`); (await a.row(title)).querySelector('button.btn-danger').click();
      await until(() => !a.all('tbody tr').some(x => x.innerText.includes(title)), 'baris hilang');
      must((await rows('swl_posts', 'title_text', title, ['post_id'])).length === 0, 'masih ada');
    });
  }
  function png() { const c = document.createElement('canvas'); c.width = 64; c.height = 32; c.getContext('2d').fillRect(0, 0, 40, 20); return new Promise(r => c.toBlob(r, 'image/png')); }

  const slug = (run + '-widget').toLowerCase();
  await test('admin widget: unggah, cari, ubah, sembunyikan, tampilkan, hapus', async () => {
    const name = `${run} widget`; const mark = []; let t0 = Date.now(); const step = x => { mark.push(x + ' ' + (Date.now() - t0)); t0 = Date.now(); res.steps = mark; };
    step('vis ' + document.visibilityState); await a.to('/admin/widget'); step('halaman ' + document.visibilityState); const inp = await a.wait('.dropzone input[type=file]'); step('input'); await sleep(window.__pause || 0); a.file(inp, name + '.svg', svg(name), 'image/svg+xml');
    step('1');
    try { await a.wait('.upl-list'); } catch (e) { throw new Error(e.message + ' | input masih ada: ' + inp.isConnected + ', sama: ' + (inp === a.q('.dropzone input[type=file]')) + ', file: ' + inp.files.length + ', hash: ' + a.w.location.hash + ', kartu: ' + a.all('.upl-card,.notice').map(x => x.innerText.slice(0, 80)).join(';')); } (await until(() => a.all('.card .actions button.btn-filled')[0], 'tombol simpan')).click();
    step('2');
    await until(() => !a.q('.upl-list'), 'unggah selesai');
    step('3');
    let r = await rows('swl_widgets', 'widget_name', name, ['slug', 'is_hidden']); must(r.length === 1, r.length + ' baris');
    step('4');
    const s = r[0].slug;
    step('5');
    a.type(a.q('.card .search input'), name); let tr = await a.row(name); await a.press('Ubah', tr); await a.wait('.modal textarea'); await a.wait('.modal table, .modal details, .modal .props');
    step('6');
    a.type(a.q('.modal textarea'), 'deskripsi ' + run); a.q(SAVE).click(); await a.gone('.modal');
    step('7');
    must((await rows('swl_widgets', 'slug', s, ['descr_text']))[0].descr_text === 'deskripsi ' + run, 'deskripsi');
    step('8');
    tr = await a.row(name); await a.press('Sembunyikan', tr); await a.button('Tampilkan', await a.row(name));
    step('9');
    await a.to('/widgets?q=' + encodeURIComponent(name)); must(!a.all('a.wcard').length, 'widget tersembunyi masih tampil');
    step('10');
    await a.to('/admin/widget'); a.type(a.q('.card .search input'), name); await a.press('Tampilkan', await a.row(name)); await a.button('Sembunyikan', await a.row(name));
    step('11');
    await a.to('/widgets?q=' + encodeURIComponent(name)); (await a.wait('a.wcard')).click(); await a.wait('a[href^="/api/v1/download"]');
    step('12');
    a.saved.length = 0; a.q('a[href^="/api/v1/download"]').click(); await until(() => a.saved.length, 'unduhan'); must((await a.saved[0]).text.includes(name), 'isi unduhan beda');
    step('13');
    await a.to('/admin/widget'); a.type(a.q('.card .search input'), name); (await a.row(name)).querySelector('button.btn-danger').click();
    step('14');
    await until(() => !a.all('tbody tr').some(x => x.innerText.includes(name)), 'baris hilang');
    step('15');
    must(!(await rows('swl_widgets', 'slug', s, ['slug'])).length, 'masih ada'); must((await rows('swl_widget_versions', 'slug', s, ['version_id'])).length >= 1, 'salinan lama tidak disimpan');
    step('16');
  });
  await test('Buat Widget: semua template membuat file tanpa error', async () => {
    await a.to('/buat'); const b = await until(() => a.q('.mk iframe')?.contentWindow?.SWB && a.q('.mk iframe').contentWindow, 'builder');
    await until(() => b.document.querySelectorAll('.tpl').length > 9, 'template tambahan'); const n = b.document.querySelectorAll('.tpl').length, bad = [];
    for (let i = 0; i < n; i++) { b.document.querySelectorAll('.tpl')[i].click(); await sleep(120); const r = b.SWB.result(); if (!r || r.errors.length || !/<server/.test(r.text)) bad.push(i + ':' + (r?.errors || 'kosong')); b.SWB.markSaved(); }
    must(!bad.length, bad.join(' ')); res.templates = n;
  });
  await test('Buat Widget: draft (dobel klik), buka lagi, kirim ke library, hapus', async () => {
    const name = `${run} buat`;
    await a.to('/buat'); let b = await until(() => a.q('.mk iframe')?.contentWindow?.SWB && a.q('.mk iframe').contentWindow, 'builder');
    await a.button('Simpan draft'); b.document.querySelectorAll('.tpl')[2].click(); await sleep(200); b.eval(`S.widget.alias=${JSON.stringify(name)};go(4)`);
    const s = await a.button('Simpan draft'); s.click(); s.click(); await a.see('Draft tersimpan');
    must((await rows('swl_drafts', 'draft_name', name, ['draft_id'])).length === 1, 'draft bukan satu');
    await a.to('/'); await a.to('/buat'); await until(() => a.q('.mk iframe')?.contentWindow?.SWB, 'builder'); await sleep(500);
    await a.press('Draft saya'); (await until(() => a.all('.modal .mk-pick').find(x => x.innerText.includes(name)), 'draft di daftar')).click(); await a.gone('.modal'); await sleep(300);
    b = a.q('.mk iframe').contentWindow; must(b.eval('S.widget.alias') === name, 'draft tidak terbuka');
    await a.press('Masukkan ke library'); await a.wait('.modal'); await a.press('Tayangkan'); await a.gone('.modal');
    const [w] = await rows('swl_widgets', 'widget_name', name, ['slug', 'is_hidden']); must(w && !Number(w.is_hidden), 'tidak tayang');
    await a.press('Draft saya'); const card = await until(() => a.all('.modal .wcard').find(x => x.innerText.includes(name)), 'draft'); card.querySelector('.btn-danger').click();
    await until(() => !a.all('.modal .wcard').some(x => x.innerText.includes(name)), 'draft terhapus');
    await a.to('/admin/widget'); a.type(a.q('.card .search input'), name); (await a.row(name)).querySelector('button.btn-danger').click();
    await until(() => !a.all('tbody tr').some(x => x.innerText.includes(name)), 'widget terhapus');
  });
  await test('profil: simpan data dan foto, hapus foto', async () => {
    await a.to('/profil'); const inputs = a.all('form.card input'), old = inputs.map(i => i.value);
    a.type(inputs[1], run); (await a.wait('form.card button.btn-filled')).click(); await a.see('Profil tersimpan');
    must((await rows('swl_users', 'user_key', 'admin', ['company_name']))[0].company_name === run, 'perusahaan tidak tersimpan');
    a.file(a.q('.profile input[type=file]'), 'f.png', await png(), 'image/png'); await a.wait('.avatar.lg img'); a.q('.photo-row .btn-danger').click(); await until(() => !a.q('.avatar.lg img'), 'foto terhapus');
    a.type(a.all('form.card input')[1], /UJI/.test(old[1]) ? '' : old[1]); a.q('form.card button.btn-filled').click(); await sleep(1200);
  });
  await test('permintaan widget tercatat', async () => {
    await a.to('/widgets'); a.q('a.wcard').click(); await a.wait('.btn-wa'); a.q('.btn-wa').click(); const i = await until(() => a.all('.modal input').length === 3 && a.all('.modal input'), 'form');
    a.type(i[0], run); a.type(i[1], 'uji@example.com'); a.type(i[2], 'UJI'); a.q('.modal button.btn-wa').click(); res.clickedAt = Math.round(a.w.performance.now()); await a.gone('.modal'); await waitRows('swl_requests', 'sender_name', run, 1);
  });
  await test('jawaban server hilang di jalan: tetap tersimpan satu kali', async () => {
    const title = run + ' hilang', real = a.w.fetch.bind(a.w); let n = 0;
    await a.to('/admin/konten/update?new=1'); await a.wait('.modal'); a.type(a.q('.modal input[required]'), title);
    a.w.fetch = async (u, o) => { const r = await real(u, o); if (n < 2 && String(o?.body || '').includes('"insert"') && o.body.includes('swl_posts')) { n++; throw new TypeError('putus'); } return r; };
    a.q(SAVE).click(); await a.gone('.modal'); a.w.fetch = real;
    must(n > 0, 'gangguan tidak terjadi'); must((await rows('swl_posts', 'title_text', title, ['post_id'])).length === 1, 'bukan satu baris');
  });
  await test('server tidak terjangkau: pesan jelas, isian tetap ada, simpan ulang berhasil', async () => {
    const title = run + ' putus', real = a.w.fetch.bind(a.w);
    await a.to('/admin/konten/update?new=1'); await a.wait('.modal'); a.type(a.q('.modal input[required]'), title);
    a.w.fetch = () => Promise.reject(new TypeError('offline')); a.q(SAVE).click(); await until(() => a.q('.modal .notice.err'), 'pesan error', 60000);
    must(a.q('.modal input[required]').value === title, 'isian hilang'); a.w.fetch = real;
    a.q(SAVE).click(); await a.gone('.modal'); must((await rows('swl_posts', 'title_text', title, ['post_id'])).length === 1, 'bukan satu baris');
  });
  await test('dua layar mengubah berita yang sama: yang kedua ditolak dengan pesan', async () => {
    const title = run + ' bersama';
    await a.to('/admin/konten/berita?new=1'); await a.wait('.modal'); a.type(a.q('.modal input[required]'), title); a.q(SAVE).click(); await a.gone('.modal');
    const b = await open();
    for (const p of [a, b]) { await p.to('/admin/konten/berita'); (await p.row(title)).querySelector('.row-actions button').click(); await p.wait('.modal textarea'); }
    a.type(a.q('.modal textarea'), 'dari A'); a.q(SAVE).click(); await a.gone('.modal');
    b.type(b.q('.modal textarea'), 'dari B'); b.q(SAVE).click(); await b.wait('.modal .notice.err');
    must(b.q('.modal textarea').value === 'dari B', 'isian B hilang'); must((await rows('swl_posts', 'title_text', title, ['body_text']))[0].body_text === 'dari A', 'data A tertimpa'); b.f.remove();
  });
  await test('audit dan analytics mencatat kegiatan', async () => {
    await a.to('/admin/audit'); await a.see(run); await a.to('/admin/analytics'); must(a.all('table').length > 0, 'tabel analytics');
  });
  a.f.remove(); res.done = true;
})().catch(e => { window.__ui.fatal = String(e.stack || e); window.__ui.done = true; });
