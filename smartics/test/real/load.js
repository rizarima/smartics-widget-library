// Runs inside a signed-in SmartICS page (admin). Each simulated person runs the app's own data code (harness.js, built from
// smartics/test/user-entry.ts) with its own cache and storage. Everything created carries "uji".
//   __load({ people: 30, seconds: 40, broken: 0 })  ->  window.__res
window.__load = async ({ people = 10, seconds = 30, broken = 0, news = true } = {}) => {
  const res = window.__res = { done: false };
  const run = 'uji' + Date.now().toString(36).slice(-6), code = window.__code || (window.__code = await (await fetch('/private/widget-library/_test/harness.js?t=' + Date.now())).text());
  const make = new Function('localStorage', 'sessionStorage', 'fetch', code + '\nreturn globalThis.USER;');
  const storage = () => { const o = {}; Object.defineProperties(o, { getItem: { value: k => (Object.hasOwn(o, k) ? o[k] : null) }, setItem: { value: (k, v) => { o[k] = String(v); } }, removeItem: { value: k => { delete o[k]; } } }); return o; };
  const sleep = ms => new Promise(r => setTimeout(r, ms)), pick = a => a[Math.floor(Math.random() * a.length)];
  const net = { n: 0, ms: [], status: {}, broke: 0 }; let breaking = false;
  // all people share one browser here (6 connections): the bundled files are fetched once, the database requests are all real
  const files = new Map();
  const netFetch = async (u, o) => {
    if (/\/data\/|previews|shards/.test(String(u))) { if (!files.has(String(u))) files.set(String(u), fetch(u, o)); return (await files.get(String(u))).clone(); }
    const q = String(u).includes('database/query'), kind = q && breaking && Math.random() < broken ? pick(['drop', 'late']) : '';
    if (kind === 'drop') { net.broke++; throw new TypeError('sengaja putus'); }
    const t = performance.now(), r = await fetch(u, o);
    if (q) { net.n++; net.ms.push(performance.now() - t); net.status[r.status] = (net.status[r.status] || 0) + 1; }
    if (kind === 'late') { net.broke++; throw new TypeError('jawaban hilang'); }
    return r;
  };
  const times = {}, time = async (k, fn) => { const t = performance.now(); const r = await fn(); (times[k] ||= []).push(performance.now() - t); return r; };
  const all = Array.from({ length: people }, (_, i) => ({ i, app: make(storage(), storage(), netFetch), ok: { drafts: new Map(), downloads: 0, widgets: [], posts: [] }, failed: [] }));
  const svg = (alias, pad = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><server Alias="${alias}" Width="10" Height="10"><properties>[]</properties></server><!--${alias}${pad}--><rect width="10" height="10"/></svg>`;
  const slugs = ['abstractmachinery'];
  const draft = async p => {
    const mark = `${run}-${p.i}-${p.ok.drafts.size}-${Math.random().toString(36).slice(2, 8)}`, old = p.ok.drafts.size && Math.random() < 0.5 ? pick([...p.ok.drafts.values()]) : null;
    const r = await time('simpan draft (20 KB)', () => p.app.api.saveDraft({ id: old?.id, rev: old?.rev, name: `Draft ${mark}`, svg: svg(mark, 'x'.repeat(20000)) }));
    if (r.ok) p.ok.drafts.set(r.id, { id: r.id, rev: r.rev, mark }); else { p.failed.push('draft: ' + r.error); if (old) p.ok.drafts.get(old.id).unsure = mark; }
  };
  const publish = async p => {
    const slug = `${run}-${p.i}-${p.ok.widgets.length}`;
    const r = await time('kirim widget', async () => { await p.app.data.allWidgets(true); return p.app.api.publishWidget({ slug, name: slug, svg: svg(slug), preview_svg: svg(slug), properties: [], categories: ['WTP'], file_name: slug + '.svg' }); });
    if (r.ok) p.ok.widgets.push(slug); else p.failed.push('widget: ' + r.error);
  };
  const post = async p => {
    const title = `${run} berita ${p.i} ${p.ok.posts.length}`, r = await time('simpan berita', () => p.app.api.saveContent('berita', { title, body: 'isi '.repeat(100) }));
    if (r.ok) p.ok.posts.push(title); else p.failed.push('berita: ' + r.error);
  };
  const work = async (p, until) => {
    const { pages } = p.app;
    while (Date.now() < until) {
      const r = Math.random();
      try {
        if (r < 0.2) await time('dashboard', () => pages.home());
        else if (r < 0.45) await time('daftar widget', () => pages.list(1 + Math.floor(Math.random() * 12)));
        else if (r < 0.7) { await time('detail widget', () => pages.detail(pick(slugs))); p.app.api.logDownload(run + '-dl'); p.ok.downloads++; }
        else if (r < 0.78) await time('berita/package/update', () => pages.content(pick(['berita', 'package', 'update'])));
        else if (r < 0.9) await draft(p);
        else if (r < 0.93) await publish(p);
        else if (r < 0.95 && news) await post(p);
        else if (r < 0.97) await time('admin: ringkasan', () => pages.admin());
        else await time('admin: analytics', () => pages.analytics());
      } catch (e) { p.failed.push('halaman: ' + String(e.message).slice(0, 150)); }
      await sleep(300 + Math.random() * 1700);
    }
  };
  try {
    await Promise.all(all.map(p => time('buka pertama', async () => { await p.app.session.loadMe(); await p.app.pages.home(); })));
    breaking = broken > 0;
    const t0 = Date.now(), n0 = net.n;
    await Promise.all(all.map(p => work(p, t0 + seconds * 1000)));
    res.rate = Math.round((net.n - n0) / ((Date.now() - t0) / 1000));
    await Promise.all(all.map(draft));   // everybody saves at the same moment
    // ten editors add their own line to the same news item, again and again
    const editors = all.slice(0, Math.min(10, people)), boss = editors[0].app;
    breaking = false; const first = await boss.api.saveContent('berita', { title: run + ' bersama', body: '' }); breaking = broken > 0;
    if (!first.ok) throw new Error(first.error);
    boss.db.forget('list:news'); const id = (await boss.db.listRows('news')).find(x => x.title === run + ' bersama').id;
    const lines = []; res.refused = 0;
    await Promise.all(editors.map(async p => {
      for (let k = 0; k < 5; k++) for (let n = 0; n < 200; n++) {
        const old = await p.app.db.oneRow('news', id), line = `[${p.i}#${k}]`;
        if ((old.body || '').includes(line)) { lines.push(line); break; }
        const r = await time('ubah berita yang sama', () => p.app.api.saveContent('berita', { ...old, body: (old.body || '') + line }));
        if (r.ok) { lines.push(line); break; }
        res.refused++; await sleep(Math.random() * 400);
      }
    }));
    breaking = false;
    for (let k = 0; k < 100 && all.some(p => p.app.db.outboxSize()); k++) { await Promise.all(all.map(p => p.app.db.flushOutbox())); await sleep(200); }
    res.outboxLeft = all.reduce((s, p) => s + p.app.db.outboxSize(), 0);
    // ---------- is everything that was reported as saved really there, once? ----------
    const { select } = boss.sx, range = f => [{ field: f, operator: '>=', value: run }, { field: f, operator: '<', value: run + '~' }];
    const lost = [], twice = [];
    const drafts = new Map((await select('swl_drafts', ['draft_id', 'svg_text'], [{ field: 'draft_name', operator: '>=', value: 'Draft ' + run }, { field: 'draft_name', operator: '<', value: 'Draft ' + run + '~' }])).map(r => [r.draft_id, r]));
    let nd = 0; for (const p of all) for (const d of p.ok.drafts.values()) { nd++; const r = drafts.get(d.id); if (!r || (!r.svg_text.includes(d.mark) && !(d.unsure && r.svg_text.includes(d.unsure)))) lost.push('draft ' + d.mark); }
    const failedDraft = all.flatMap(p => p.failed).filter(x => x.startsWith('draft')).length;
    if (drafts.size > nd + failedDraft) twice.push(drafts.size - nd + ' draft lebih');
    const w = new Set((await select('swl_widgets', ['slug'], range('slug'))).map(r => r.slug));
    const posts = (await select('swl_posts', ['title_text'], range('title_text'))).map(r => r.title_text);
    for (const p of all) { for (const s of p.ok.widgets) if (!w.has(s)) lost.push('widget ' + s); for (const s of p.ok.posts) { const c = posts.filter(x => x === s).length; if (c !== 1) (c ? twice : lost).push(s); } }
    const dl = all.reduce((s, p) => s + p.ok.downloads, 0), inDb = (await select('swl_downloads', ['log_id'], [{ field: 'widget_slug', operator: '=', value: run + '-dl' }])).length;
    if (inDb !== dl) (inDb < dl ? lost : twice).push(`catatan unduhan ${inDb} dari ${dl}`);
    const body = (await boss.db.oneRow('news', id)).body || '';
    for (const l of lines) { const c = body.split(l).length - 1; if (c !== 1) (c ? twice : lost).push('baris ' + l); }
    const q = (a, x) => { const s = a.slice().sort((m, n) => m - n); return Math.round(s[Math.min(s.length - 1, Math.floor(s.length * x))] || 0); };
    const failed = all.flatMap(p => p.failed);
    Object.assign(res, {
      run, people, seconds, saved: nd + dl + lines.length + all.reduce((s, p) => s + p.ok.widgets.length + p.ok.posts.length, 0), lost: lost.length, twice: twice.length, examples: [...lost, ...twice].slice(0, 5),
      failed: failed.length, failedWhy: [...new Set(failed)].slice(0, 5), queries: net.n, status: net.status, broke: net.broke, perQuery: { p50: q(net.ms, 0.5), p95: q(net.ms, 0.95), p99: q(net.ms, 0.99), max: q(net.ms, 1) },
      pages: Object.fromEntries(Object.entries(times).map(([k, a]) => [k, [a.length, q(a, 0.5), q(a, 0.95)]])),
    });
  } catch (e) { res.fatal = String(e.stack || e); }
  res.done = true;
};
