// Many people at once against the mock ioServer: is anything lost, and how long does a page take?
//   PGURL=postgres://swl_app:...@host/testdb node smartics/test/load.mjs [people=60] [seconds=40] [share of broken requests=0.02]
// Every "person" runs the real data code of the app (db.ts, api.ts, the pages) with an own cookie, cache and storage.
// Use an EMPTY TEST DATABASE: rows are only added, never cleaned up.
import vm from 'node:vm';
import { randomBytes, webcrypto } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { PER, defines, readWidgets, swap } from '../plugin.mjs';
import { startMock } from './mock.mjs';

const N = Number(process.argv[2] || 60), SECONDS = Number(process.argv[3] || 40), BROKEN = Number(process.argv[4] ?? 0.02);
const ADMINS = 10, here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..'), widgets = readWidgets();
const js = (await build({ entryPoints: [join(here, 'user-entry.ts')], bundle: true, write: false, format: 'iife', target: 'es2022', jsx: 'automatic', tsconfig: join(root, 'tsconfig.json'), define: defines(widgets, PER), plugins: [swap] })).outputFiles[0].text;
const script = new vm.Script(js);

const mock = await startMock({ port: 0, poolSize: 10, delay: 25 });
const base = 'http://localhost:' + mock.port, run = randomBytes(3).toString('hex');
let breaking = false; const broke = { drop: 0, late: 0, 500: 0 };
mock.fail = () => { if (!breaking || Math.random() >= BROKEN) return; const k = ['drop', 'late', 500][Math.floor(Math.random() * 3)]; broke[k]++; return k; };

const times = {};
const time = async (name, fn) => { const t = performance.now(); const r = await fn(); (times[name] ||= []).push(performance.now() - t); return r; };
const pause = ms => new Promise(r => setTimeout(r, ms));
const pick = a => a[Math.floor(Math.random() * a.length)];
const storage = () => { const o = {}; Object.defineProperties(o, { getItem: { value: k => (Object.hasOwn(o, k) ? o[k] : null) }, setItem: { value: (k, v) => { o[k] = String(v); } }, removeItem: { value: k => { delete o[k]; } } }); return o; };

class Person {
  constructor(name) {
    this.name = name; this.cookie = ''; this.acked = { drafts: new Map(), downloads: 0, widgets: [], posts: [], refused: 0, failed: [] };
    const g = {
      console, setTimeout, clearTimeout, setInterval, clearInterval, AbortController, URL, URLSearchParams, Blob, TextEncoder, TextDecoder, crypto: webcrypto, performance, queueMicrotask,
      navigator: { language: 'id', onLine: true }, location: { hash: '#/' }, history: { replaceState() {} }, document: { cookie: 'lang=id' }, addEventListener() {}, removeEventListener() {},
      localStorage: storage(), sessionStorage: storage(),
      fetch: async (path, o = {}) => {
        const r = await fetch(new URL(path, base), { ...o, headers: { ...o.headers, Cookie: this.cookie } });
        const c = r.headers.get('set-cookie'); if (c) this.cookie = c.split(';')[0];
        return r;
      },
    };
    g.window = g.self = g; g.globalThis = g;
    vm.createContext(g); script.runInContext(g);
    this.app = g.USER;
  }
  async firstOpen() {
    const get = p => this.appFetch(p);
    await time('buka pertama (login + dashboard)', async () => {
      await Promise.all(['index.html', 'app.js', 'app.css'].map(f => get('/public/widget-library/' + f)));
      await this.app.sx.sxLogin(this.name, 'test');
      this.me = await this.app.session.loadMe();
      await this.app.pages.home();
    });
  }
  async appFetch(p) { const r = await fetch(base + p, { headers: { Cookie: this.cookie } }); if (!r.ok) throw new Error(p + ' ' + r.status); return r.arrayBuffer(); }
  svg(alias, mark) { return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><server Alias="${alias}" Width="10" Height="10"><properties>[]</properties></server><!--${mark}--><rect width="10" height="10"/></svg>`; }

  async draft() {
    const a = this.acked, mark = `${this.name}-${run}-${a.drafts.size}-${randomBytes(4).toString('hex')}`;
    // half of the time an existing draft is saved again
    const old = a.drafts.size && Math.random() < 0.5 ? pick([...a.drafts.values()]) : null;
    const r = await time('simpan draft', () => this.app.api.saveDraft({ id: old?.id, rev: old?.rev, name: `Draft ${mark}`, svg: this.svg(mark, mark + 'x'.repeat(20000)) }));
    if (r.ok) a.drafts.set(r.id, { id: r.id, rev: r.rev, mark }); else { a.failed.push('draft: ' + r.error); if (old) a.drafts.get(old.id).unsure = mark; }
  }
  async publish() {
    const slug = `uji-${run}-${this.name}-${this.acked.widgets.length}`;
    await this.app.data.allWidgets(true);
    const r = await time('kirim widget', () => this.app.api.publishWidget({ slug, name: slug, svg: this.svg(slug, slug), preview_svg: this.svg(slug, slug), properties: [], categories: ['WTP'], file_name: slug + '.svg' }));
    if (r.ok) this.acked.widgets.push(slug); else this.acked.failed.push('widget: ' + r.error);
  }
  async news() {
    const title = `Berita ${run} ${this.name} ${this.acked.posts.length}`;
    const r = await time('simpan berita', () => this.app.api.saveContent('berita', { title, body: 'isi '.repeat(300) }));
    if (r.ok) this.acked.posts.push(title); else this.acked.failed.push('berita: ' + r.error);
  }
  download() { this.app.api.logDownload(pick(widgets).slug); this.acked.downloads++; }

  async work(until) {
    const { pages } = this.app, admin = this.me.role !== 'member';
    while (Date.now() < until) {
      const r = Math.random();
      try {
        if (r < 0.2) await time('dashboard', () => pages.home());
        else if (r < 0.45) await time('daftar widget', () => pages.list(1 + Math.floor(Math.random() * 12)));
        else if (r < 0.7) { await time('detail widget', () => pages.detail(pick(widgets).slug)); if (Math.random() < 0.5) this.download(); }
        else if (r < 0.78) await time('berita/package/update', () => pages.content(pick(['berita', 'package', 'update'])));
        else if (r < 0.9) await this.draft();
        else if (!admin) await this.publish();
        else await pick([() => this.news(), () => this.publish(), () => time('admin: ringkasan', () => pages.admin()), () => time('admin: analytics', () => pages.analytics()), () => time('admin: widget', () => pages.adminWidgets())])();
      } catch (e) { this.acked.failed.push('buka halaman: ' + e.message); }
      await pause(300 + Math.random() * 1700);
    }
  }
}

// ---------- 1. everybody signs in at the same moment ----------
const boss = new Person('admin'); await boss.firstOpen(); times['buka pertama (login + dashboard)'] = [];
const people = Array.from({ length: N }, (_, i) => new Person('user' + (i + 1)));
await Promise.all(people.map(p => p.firstOpen()));
for (const p of people.slice(0, ADMINS)) {
  const r = await boss.app.api.setRole(p.name, 'admin');
  if (!r.ok && p.me.role !== 'admin') throw new Error(r.error);
}
await Promise.all(people.slice(0, ADMINS).map(async p => { p.me = await p.app.session.loadMe(); }));

// ---------- 2. mixed work, with broken requests ----------
breaking = true;
const t0 = Date.now(), q0 = mock.stat.queries;
await Promise.all(people.map(p => p.work(t0 + SECONDS * 1000)));
const rate = (mock.stat.queries - q0) / ((Date.now() - t0) / 1000);

// ---------- 3. everybody saves at the same moment ----------
await Promise.all(people.map(p => p.draft()));

// ---------- 4. ten admins change the same news item again and again, everybody from what they see ----------
breaking = false;
const first = await boss.app.api.saveContent('berita', { title: `Bersama ${run}`, body: '' }); if (!first.ok) throw new Error(first.error);
breaking = true;
const { rows: [{ post_id }] } = await mock.pool.query('select post_id from swl_posts where title_text=$1', [`Bersama ${run}`]);
let landed = 0, refused = 0; const lines = [];
await Promise.all(people.slice(0, ADMINS).map(async p => {
  for (let k = 0; k < 5; k++) {
    for (;;) {
      const old = await p.app.db.oneRow('news', post_id), line = `[${p.name}#${k}]`;
      if ((old.body || '').includes(line)) { landed++; lines.push(line); break; }   // an earlier try was saved although it was reported as refused
      const r = await time('ubah berita yang sama', () => p.app.api.saveContent('berita', { ...old, body: (old.body || '') + line }));
      if (r.ok) { landed++; lines.push(line); break; }
      refused++;
      await pause(Math.random() * 300);
    }
  }
}));

// ---------- 5. is everything that was reported as saved really there, once? ----------
breaking = false;
const wait = Date.now() + 30000;
while (people.some(p => p.app.db.outboxSize()) && Date.now() < wait) { await Promise.all(people.map(p => p.app.db.flushOutbox())); await pause(200); }
const sql = async (q, a) => (await mock.pool.query(q, a)).rows;
const lost = [], twice = [];
const drafts = new Map((await sql('select draft_id, draft_name, svg_text, rev from swl_drafts where draft_name like $1', [`%-${run}-%`])).map(r => [r.draft_id, r]));
let nDrafts = 0;
for (const p of people) for (const d of p.acked.drafts.values()) { nDrafts++; const r = drafts.get(d.id); if (!r || (!r.svg_text.includes(d.mark) && !(d.unsure && r.svg_text.includes(d.unsure)))) lost.push(`draft ${d.mark}`); }
const failedDraft = people.flatMap(p => p.acked.failed).filter(x => x.startsWith('draft')).length;
if (drafts.size > nDrafts + failedDraft) twice.push(`${drafts.size - nDrafts} draft lebih`);
const count = (rows, k) => rows.reduce((m, r) => m.set(r[k], (m.get(r[k]) || 0) + 1), new Map());
const w = count(await sql('select slug from swl_widgets where slug like $1', [`uji-${run}-%`]), 'slug'), n = count(await sql('select title_text from swl_posts where title_text like $1', [`Berita ${run}%`]), 'title_text');
for (const p of people) { for (const s of p.acked.widgets) if (!w.has(s)) lost.push('widget ' + s); for (const s of p.acked.posts) { if (!n.has(s)) lost.push('berita ' + s); if (n.get(s) > 1) twice.push('berita ' + s); } }
const dl = people.reduce((s, p) => s + p.acked.downloads, 0), ids = people.map(p => p.name);
const since = new Date(t0).toISOString();
const [{ c: dlDb }] = await sql('select count(*)::int c from swl_downloads where created_on>=$1 and user_id = any($2)', [since, ids]);
if (dlDb !== dl) lost.push(`download log ${dlDb} dari ${dl}`);
const [{ body_text }] = await sql('select body_text from swl_posts where post_id=$1', [post_id]);
for (const l of lines) { const k = body_text.split(l).length - 1; if (k !== 1) (k ? twice : lost).push('baris ' + l); }
const saved = nDrafts + people.reduce((s, p) => s + p.acked.widgets.length + p.acked.posts.length, 0) + landed + dl;

const q = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
console.log(`\n${N} orang, ${SECONDS} detik kerja campuran, ${mock.stat.queries} query (${rate.toFixed(0)}/detik), permintaan yang sengaja dirusak: ${JSON.stringify(broke)}`);
console.table(Object.fromEntries(Object.entries(times).map(([k, a]) => [k, { jumlah: a.length, 'tengah ms': Math.round(q(a, 0.5)), 'p95 ms': Math.round(q(a, 0.95)), 'maks ms': Math.round(Math.max(...a)) }])));
const failed = people.flatMap(p => p.acked.failed);
console.log(`tersimpan ${saved}, hilang ${lost.length}, dobel ${twice.length}; simpan bersamaan pada berita yang sama: ${landed} masuk, ${refused} ditolak dengan pesan lalu diulang`);
console.log(`gagal dengan pesan ke pengguna: ${failed.length}`, [...count(failed.map(f => ({ f })), 'f')].slice(0, 6));
if (lost.length || twice.length) console.log({ lost: lost.slice(0, 10), twice: twice.slice(0, 10) });
const slow = Object.entries(times).filter(([, a]) => q(a, 0.95) > 3000).map(([k]) => k);
if (slow.length) console.log('p95 di atas 3 detik:', slow.join(', '));
await mock.close();
process.exit(lost.length || twice.length || slow.length ? 1 : 0);
