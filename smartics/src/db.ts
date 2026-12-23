// Data layer for the SmartICS version. Rules that keep data safe with many people working at once:
// - every row gets its unique id in the browser, so a repeated insert can never create a second row
// - rows that can be edited carry "rev"; an update only applies when rev is still the one the person saw
// - after each write the row is read back, so a lost answer is not mistaken for a lost (or a done) save
// - log rows go through an outbox in localStorage and stay there until the server has them
import { select, insertOnce, updateOnce, deleteOnce, SxError, backoff, MAX_ROWS, type Cond, type Row } from './sx';

export const now = () => new Date().toISOString();
export const uid = () => {
  const b = crypto.getRandomValues(new Uint8Array(9));
  return Date.now().toString(36) + '-' + Array.from(b, x => x.toString(36).padStart(2, '0')).join('').slice(0, 14);
};
/** PostgreSQL refuses NUL, and control characters or half emoji break the JSON the API returns */
export const clean = (v: unknown, max = 5000): string | null => {
  if (v == null) return null;
  const s = String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').slice(0, max);
  return s === '' ? null : s;
};
const parse = (s: unknown, d: any) => { if (s == null || s === '') return d; if (typeof s !== 'string') return s; try { return JSON.parse(s); } catch { return d; } };

// ---------- short cache with one shared request ----------
const TTL = 20000;
const mem = new Map<string, { at: number; p: Promise<any> }>();
export function cached<T>(key: string, fn: () => Promise<T>, ttl = TTL): Promise<T> {
  const c = mem.get(key);
  if (c && Date.now() - c.at < ttl) return c.p;
  const p = fn();
  mem.set(key, { at: Date.now(), p });
  p.catch(() => { if (mem.get(key)?.p === p) mem.delete(key); });
  return p;
}
export const forget = (...keys: string[]) => { for (const k of [...mem.keys()]) if (keys.some(x => k === x || k.startsWith(x + ':'))) mem.delete(k); };

// ---------- safe writes ----------
export class Conflict extends Error {}
const isRetry = (e: unknown) => e instanceof SxError && e.retry;
const ATTEMPTS = 6;

/** pk: column name of the unique id. Rows with a rev must match it, otherwise somebody else made this id. */
export async function insertRow(table: string, pk: string, row: Row): Promise<void> {
  const hasRev = 'rev' in row;
  for (let n = 0; ; n++) {
    try { await insertOnce(table, row); return; } catch (e) {
      const [r] = await select(table, hasRev ? [pk, 'rev'] : [pk], [{ field: pk, operator: '=', value: row[pk] }], 1);
      if (r) { if (!hasRev || r.rev === row.rev) return; throw new Conflict('exists'); }
      if (!isRetry(e) || n >= ATTEMPTS) throw e;
      await backoff(n);
    }
  }
}

/** returns the new rev; throws Conflict when the row changed since `rev` was read, or is gone */
export async function updateRow(table: string, pk: string, id: string, rev: string, set: Row): Promise<string> {
  const next = uid();
  for (let n = 0; ; n++) {
    let err: unknown = null;
    try { await updateOnce(table, { ...set, rev: next }, [{ field: pk, operator: '=', value: id }, { field: 'rev', operator: '=', value: rev }]); } catch (e) { err = e; }
    const [r] = await select(table, [pk, 'rev'], [{ field: pk, operator: '=', value: id }], 1);
    if (r?.rev === next) return next;
    if (!r) throw new Conflict('gone');
    if (r.rev !== rev) throw new Conflict('changed');
    if ((err && !isRetry(err)) || n >= ATTEMPTS) throw err || new SxError('Data belum tersimpan. Coba lagi.');
    await backoff(n);
  }
}

export async function deleteRow(table: string, pk: string, id: string, rev: string): Promise<void> {
  for (let n = 0; ; n++) {
    let err: unknown = null;
    try { await deleteOnce(table, [{ field: pk, operator: '=', value: id }, { field: 'rev', operator: '=', value: rev }]); } catch (e) { err = e; }
    const [r] = await select(table, [pk, 'rev'], [{ field: pk, operator: '=', value: id }], 1);
    if (!r) return;
    if (r.rev !== rev) throw new Conflict('changed');
    if ((err && !isRetry(err)) || n >= ATTEMPTS) throw err || new SxError('Data belum terhapus. Coba lagi.');
    await backoff(n);
  }
}

// ---------- outbox for log rows ----------
const OB = 'swl-outbox:';
let flushing: Promise<void> | null = null;
export function log(table: string, row: Row) {
  const full = { log_id: uid(), created_on: now(), ...row };
  try { localStorage.setItem(OB + full.log_id, JSON.stringify({ table, row: full })); } catch { insertRow(table, 'log_id', full).catch(() => {}); return; }
  flushOutbox();
}
export const outboxSize = () => { try { return Object.keys(localStorage).filter(k => k.startsWith(OB)).length; } catch { return 0; } };
export function flushOutbox(): Promise<void> {
  // "flushing" is cleared in .finally, which always runs after it was set. Cleared inside the function, a run with
  // an empty outbox (finishes at once) would leave the finished promise there and nothing would ever be sent again.
  return (flushing ||= (async () => {
    const refused = new Set<string>();   // one row the server will not take must not hold up the others
    try {
      for (let keys; (keys = Object.keys(localStorage).filter(k => k.startsWith(OB) && !refused.has(k)).sort()).length;) {
        for (const k of keys) {
          const item = parse(localStorage.getItem(k), null);
          if (!item) { localStorage.removeItem(k); continue; }
          try { await insertRow(item.table, 'log_id', item.row); } catch (e) {
            if (isRetry(e)) throw e;
            refused.add(k);
            continue;
          }
          localStorage.removeItem(k);
          forget('log:' + item.table);
        }
      }
    } catch { /* still in the outbox; sent again later */ }
  })().finally(() => { flushing = null; }));
}

// ---------- rows as the pages know them (same names as the website database) ----------
type Map_ = Record<string, string>;
interface Def { table: string; pk: string; cols: Map_; json?: string[]; bool?: string[]; log?: boolean; fixed?: Row; skip?: string[] }
const POST: Map_ = { id: 'post_id', date: 'post_date', title: 'title_text', name: 'title_text', version: 'version_text', template: 'template_name', category: 'category_name', description: 'descr_text', body: 'body_text', widget_slugs: 'widget_slugs_json', image_path: 'image_id', created_at: 'created_on', created_by: 'created_by', created_by_name: 'created_by_name', rev: 'rev' };
const post = (t: string): Def => { const { [t === 'packages' ? 'title' : 'name']: _, ...cols } = POST; return { table: 'swl_posts', pk: 'post_id', cols, json: ['widget_slugs'], fixed: { post_type: t } }; };
export const DEFS: Record<string, Def> = {
  widgets: { table: 'swl_widgets', pk: 'slug', json: ['categories', 'properties'], bool: ['hidden'], skip: ['svg', 'preview_svg', 'properties'], cols: { slug: 'slug', name: 'widget_name', kind: 'kind_text', categories: 'categories_json', template: 'template_name', description: 'descr_text', properties: 'props_json', file_name: 'file_name', svg: 'svg_text', preview_svg: 'preview_text', hidden: 'is_hidden', created_at: 'created_on', updated_at: 'updated_on', uploaded_by: 'uploaded_by', uploaded_by_name: 'uploaded_by_name', updated_by: 'updated_by', updated_by_name: 'updated_by_name', rev: 'rev' } },
  news: post('news'), packages: post('packages'), updates: post('updates'),
  profiles: { table: 'swl_users', pk: 'user_key', cols: { id: 'user_key', login_name: 'login_name', full_name: 'full_name', company: 'company_name', phone: 'phone_text', email: 'email_text', avatar_path: 'avatar_id', role: 'role_code', status: 'status_code', created_at: 'created_on', rev: 'rev' } },
  drafts: { table: 'swl_drafts', pk: 'draft_id', skip: ['svg'], cols: { id: 'draft_id', owner: 'owner_key', name: 'draft_name', svg: 'svg_text', preview: 'preview_text', created_at: 'created_on', updated_at: 'updated_on', rev: 'rev' } },
  audit_log: { table: 'swl_audit_log', pk: 'log_id', log: true, json: ['details'], cols: { id: 'log_id', created_at: 'created_on', actor_id: 'actor_id', actor_name: 'actor_name', actor_role: 'actor_role', action: 'action_code', entity: 'entity_type', entity_id: 'entity_id', summary: 'summary_text', details: 'details_json' } },
  login_log: { table: 'swl_login_log', pk: 'log_id', log: true, cols: { id: 'log_id', created_at: 'created_on', user_id: 'user_id', user_name: 'user_name', role: 'role_code' } },
  downloads: { table: 'swl_downloads', pk: 'log_id', log: true, cols: { id: 'log_id', created_at: 'created_on', widget_slug: 'widget_slug', user_id: 'user_id' } },
  widget_requests: { table: 'swl_requests', pk: 'log_id', log: true, cols: { id: 'log_id', created_at: 'created_on', widget_slug: 'widget_slug', name: 'sender_name', email: 'email_text', company: 'company_name' } },
};
export function toApp(d: Def, r: Row): Row {
  const o: Row = {};
  for (const [a, c] of Object.entries(d.cols)) {
    if (!(c in r)) continue;
    o[a] = d.json?.includes(a) ? parse(r[c], a === 'details' ? null : []) : d.bool?.includes(a) ? !!Number(r[c]) || r[c] === true : r[c];
  }
  if (d.fixed?.post_type === 'packages') o.count = (o.widget_slugs || []).length;
  return o;
}
export function toDb(d: Def, o: Row): Row {
  const r: Row = {};
  for (const [a, v] of Object.entries(o)) {
    const c = d.cols[a];
    if (c) r[c] = d.json?.includes(a) ? (v == null ? null : JSON.stringify(v)) : d.bool?.includes(a) ? (v ? 1 : 0) : v;
  }
  return r;
}

const fixed = (d: Def): Cond[] => Object.entries(d.fixed || {}).map(([field, value]) => ({ field, operator: '=', value }));
/** all rows of a small table, without the big text columns */
export const listRows = (name: string, extra: Cond[] = []): Promise<Row[]> => {
  const d = DEFS[name];
  const fields = [...new Set(Object.entries(d.cols).filter(([a]) => !d.skip?.includes(a)).map(([, c]) => c))];
  return cached('list:' + name + (extra.length ? ':' + JSON.stringify(extra) : ''), async () => (await select(d.table, fields, [...fixed(d), ...extra])).map(r => toApp(d, r)));
};
export async function oneRow(name: string, id: string, fields?: string[]): Promise<Row | null> {
  const d = DEFS[name];
  const [r] = await select(d.table, fields ? fields.map(f => d.cols[f]) : [...new Set(Object.values(d.cols))], [...fixed(d), { field: d.pk, operator: '=', value: id }], 1);
  return r ? toApp(d, r) : null;
}

// Log tables only grow and the API ignores "order", so they are read by time range. A range that hits the
// 10,000 row limit is split until every part fits; that way no row is silently missing.
const START = '2026-01-01T00:00:00.000Z';
async function logRange(d: Def, from: string, to: string): Promise<Row[]> {
  const rows = await select(d.table, Object.values(d.cols), [{ field: 'created_on', operator: '>=', value: from }, { field: 'created_on', operator: '<', value: to }]);
  const a = Date.parse(from), b = Date.parse(to);
  if (rows.length < MAX_ROWS || b - a < 1000) return rows;
  const mid = new Date((a + b) / 2).toISOString();
  return [...await logRange(d, from, mid), ...await logRange(d, mid, to)];
}
const fullLog = new Map<string, Map<string, Row>>();
const FUTURE = () => new Date(Date.now() + 864e5).toISOString();
/** since: only rows from that time on. Without it the whole log; a second visit only asks for the last days again. */
function logRows(name: string, since?: string): Promise<Row[]> {
  const d = DEFS[name];
  const day = since?.slice(0, 13) || '';
  return cached(`log:${d.table}:${day}`, async () => {
    if (since) return (await logRange(d, since, FUTURE())).map(r => toApp(d, r));
    const had = fullLog.get(name);
    const all = had || new Map<string, Row>();
    // two days of overlap: rows from an outbox can arrive later than their own time
    for (const r of await logRange(d, had ? new Date(Date.now() - 2 * 864e5).toISOString() : START, FUTURE())) all.set(r.log_id, toApp(d, r));
    fullLog.set(name, all);
    return [...all.values()];
  });
}

// ---------- the part of the Supabase query builder that the admin pages use ----------
class Query implements PromiseLike<{ data: any; count: number | null; error: any }> {
  private f: ((r: Row) => boolean)[] = [];
  private sort: [string, boolean][] = [];
  private from_ = 0;
  private to_ = Infinity;
  private since?: string;
  private count = false;
  private head = false;
  private single = false;
  constructor(private name: string) {}
  select(_cols?: string, o: { count?: string; head?: boolean } = {}) { this.count = !!o.count; this.head = !!o.head; return this; }
  eq(c: string, v: any) { this.f.push(r => String(r[c]) === String(v)); return this; }
  neq(c: string, v: any) { this.f.push(r => String(r[c]) !== String(v)); return this; }
  gte(c: string, v: any) { this.f.push(r => r[c] >= v); if (c === 'created_at') this.since = v; return this; }
  or(s: string) {
    const parts = s.split(',').map(x => /^(\w+)\.ilike\.%([\s\S]*)%$/.exec(x)).filter(Boolean).map(m => [m[1], m[2].toLowerCase()]);
    this.f.push(r => parts.some(([c, q]) => String(r[c] ?? '').toLowerCase().includes(q)));
    return this;
  }
  order(c: string, o: { ascending?: boolean } = {}) { this.sort.push([c, o.ascending !== false]); return this; }
  limit(n: number) { this.to_ = this.from_ + n; return this; }
  range(a: number, b: number) { this.from_ = a; this.to_ = b + 1; return this; }
  maybeSingle() { this.single = true; return this; }
  private async rows(): Promise<Row[]> {
    const d = DEFS[this.name];
    if (!d) return [];
    if (!d.log) return listRows(this.name);
    if (this.since) return logRows(this.name, this.since);
    // "the last 8": the last 30 days are enough when they hold that many
    if (!this.count && this.to_ <= 100) {
      const recent = await logRows(this.name, new Date(Date.now() - 30 * 864e5).toISOString());
      if (recent.filter(r => this.f.every(f => f(r))).length >= this.to_) return recent;
    }
    return logRows(this.name);
  }
  private async run() {
    let rows = (await this.rows()).filter(r => this.f.every(f => f(r)));
    const n = rows.length;
    if (this.head) return { data: null, count: n, error: null };
    rows = [...rows].sort((a, b) => {
      for (const [c, asc] of this.sort) { const x = a[c] ?? '', y = b[c] ?? ''; if (x !== y) return (x < y ? -1 : 1) * (asc ? 1 : -1); }
      return 0;
    }).slice(this.from_, this.to_);
    return { data: this.single ? rows[0] || null : rows, count: this.count ? n : null, error: null };
  }
  then<A, B>(ok?: (v: any) => A | PromiseLike<A>, bad?: (e: any) => B | PromiseLike<B>) { return this.run().then(ok, bad); }
}

// ---------- images (cover pictures, profile photos): one row never changes once written ----------
const files = new Map<string, Promise<string | null>>();
export function fileUrl(id: string | null | undefined): Promise<string | null> {
  if (!id) return Promise.resolve(null);
  if (!files.has(id)) {
    const p = select('swl_files', ['data_text'], [{ field: 'file_id', operator: '=', value: id }], 1).then(([r]) => r?.data_text || null);
    p.catch(() => files.delete(id));
    files.set(id, p);
  }
  return files.get(id)!.catch(() => null);
}
export async function saveFile(id: string, file: Blob, by: string, maxPx = 1000) {
  await insertRow('swl_files', 'file_id', { file_id: id, data_text: await shrink(file, maxPx), created_on: now(), created_by: by });
}
const dataUrl = (b: Blob) => new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => bad(r.error); r.readAsDataURL(b); });
async function shrink(file: Blob, maxPx: number): Promise<string> {
  if (/svg/.test(file.type)) return dataUrl(file);
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error('Gambar ini tidak bisa dibaca browser. Pakai PNG atau JPG.');
  const k = Math.min(1, maxPx / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return dataUrl(await new Promise<Blob>((ok, bad) => c.toBlob(b => (b ? ok(b) : bad(new Error('Gambar gagal diproses.'))), 'image/webp', 0.82)));
}
export const withImages = (rows: Row[]) => Promise.all(rows.map(async r => ({ ...r, image_url: await fileUrl(r.image_path) })));

const POSTS = ['news', 'packages', 'updates'];
export const db = {
  from: (name: string) => {
    const q = new Query(name);
    if (!POSTS.includes(name)) return q as any;
    const then = q.then.bind(q);   // admin post lists also show the cover
    (q as any).then = (ok: any, bad: any) => then(async (r: any) => (Array.isArray(r.data) ? { ...r, data: await withImages(r.data) } : r)).then(ok, bad);
    return q as any;
  },
};
