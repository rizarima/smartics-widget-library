// lib/api.ts for SmartICS: the calls of the Go backend (backend/swl/admin.go), done in the browser against swl_* tables.
// Everyone here is signed in to SmartICS; the role checks repeat what the admin pages already show or hide.
import contentJson from '@/data/content.json';
import { OWNER_NAME } from '@/lib/site';
import { isAdminRole } from '@/lib/roles';
import type { AnyResult } from '@/lib/types';
import { DEFS, Conflict, clean, deleteRow, forget, insertRow, listRows, log, now, oneRow, toDb, uid, updateRow } from '../db';
import type { Row } from '../sx';
import { SxError } from '../sx';
import { getMe, loadMe, type Me } from '../session';
import { bundledProps, bundledWidget, getBundledSvg } from './data';
import { noteRev, seenRev } from '../seen';
import { explain } from './lang';

const W = DEFS.widgets, U = DEFS.profiles, D = DEFS.drafts;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const short = (v: unknown) => (typeof v === 'string' && v.length > 300 ? v.slice(0, 300) + '…' : v ?? null);
const diff = (before: Row, after: Row, skip: string[] = []) => Object.fromEntries(Object.keys(after).filter(k => !skip.includes(k) && !same(before[k], after[k])).map(k => [k, [short(before[k]), short(after[k])]]));

function audit(u: Me, action: string, entity: string, id: string | null, summary?: string, details?: Row | null) {
  log('swl_audit_log', { actor_id: u.id, actor_name: u.name, actor_role: u.role, action_code: action, entity_type: entity, entity_id: id, summary_text: clean(summary, 300), details_json: details && Object.keys(details).length ? clean(JSON.stringify(details), 20000) : null });
}

const CHANGED = 'Data ini baru saja diubah orang lain, jadi simpan Anda dibatalkan supaya perubahannya tidak hilang. Isian Anda masih ada di sini: salin bila perlu, lalu muat ulang halaman dan simpan lagi.';
function say(e: unknown): string {
  if (e instanceof Conflict) return e.message === 'gone' ? 'Data ini sudah dihapus orang lain.' : e.message === 'exists' ? 'Nama ini baru saja dipakai orang lain. Muat ulang halaman, lalu coba lagi.' : CHANGED;
  if (e instanceof SxError) return e.retry ? `${explain(e)} Data belum tersimpan, isian Anda masih ada. Coba simpan lagi.` : explain(e);
  return (e as Error)?.message || String(e);
}
type Fn = (me: Me, ...a: any[]) => Promise<Row | void>;
const call = (admin: boolean, fn: Fn) => async (...a: any[]): Promise<AnyResult> => {
  const me = getMe();
  if (!me) return { ok: false, error: 'Silakan login dulu.' };
  if (admin && !isAdminRole(me.role)) return { ok: false, error: 'Hanya admin yang bisa melakukan ini.' };
  try { return { ok: true, ...(await fn(me, ...a)) }; } catch (e) { return { ok: false, error: say(e) }; }
};

// ---------- users: accounts and passwords live in SmartICS, only the role in the library is set here ----------
const label = { superadmin: 'Superadmin', admin: 'Admin (engineer)', member: 'Member (sales)' };
const editUser = async (me: Me, id: string, set: Row) => {
  const t = await oneRow('profiles', id);
  if (!t) throw new Error('Akun tidak ditemukan.');
  if (me.id === id) throw new Error('Tidak bisa mengubah akun sendiri.');
  if (isAdminRole(t.role) && me.role !== 'superadmin') throw new Error('Hanya superadmin yang bisa mengatur akun admin.');
  if (t.role === 'superadmin') throw new Error('Superadmin mengikuti role Admin di SmartICS.');
  await updateRow(U.table, U.pk, id, t.rev, toDb(U, set));
  forget('list:profiles');
  return t;
};
export const setRole = call(true, async (me, id: string, role: string) => {
  if (!['member', 'admin'].includes(role) || (role === 'admin' && me.role !== 'superadmin')) throw new Error('Anda tidak bisa memberi peran ini.');
  const t = await editUser(me, id, { role });
  audit(me, 'user.role', 'user', id, `${t.full_name}: ${label[t.role]} → ${label[role]}`, { role: [t.role, role] });
});
export const setActive = call(true, async (me, id: string, on: boolean) => {
  const status = on ? 'approved' : 'rejected';
  const t = await editUser(me, id, { status });
  audit(me, on ? 'partner.approve' : 'partner.revoke', 'user', id, t.full_name, { status: [t.status, status] });
});

// ---------- news / packages / updates ----------
const FIELDS = { news: ['date', 'title', 'body'], updates: ['date', 'title', 'body'], packages: ['date', 'name', 'version', 'template', 'category', 'description', 'body', 'widget_slugs'] };
const TABLE = { berita: 'news', package: 'packages', update: 'updates' };
const tableOf = (type: string) => { if (!TABLE[type]) throw new Error('Jenis konten tidak dikenal.'); return TABLE[type]; };
const keep = (reason: string, slug: string, row: Row, me: Me) => insertRow('swl_widget_versions', 'version_id', { version_id: uid(), slug, saved_on: now(), saved_by_name: me.name, reason_text: reason, row_json: JSON.stringify(row) });

export const saveContent = call(true, async (me, type: string, item: Row) => {
  const table = tableOf(type), def = DEFS[table], row: Row = {};
  for (const f of FIELDS[table]) if (f in item) row[f] = f === 'widget_slugs' ? (Array.isArray(item[f]) ? item[f] : []) : clean(item[f], f === 'body' ? 50000 : f === 'description' ? 2000 : 300);
  if (!row.date) row.date = now().slice(0, 10);
  if (!row.title && !row.name) throw new Error('Judul wajib diisi.');
  if (item.image_path) row.image_path = item.image_path; else if (item.removeImage) row.image_path = null;
  const title = row.title || row.name;
  if (item.id) {
    const old = await oneRow(table, item.id);
    if (!old) throw new Error('Data tidak ditemukan (mungkin sudah dihapus).');
    if (item.rev && item.rev !== old.rev) throw new Conflict('changed');
    await updateRow(def.table, def.pk, item.id, old.rev, toDb(def, row));
    audit(me, 'content.update', table, item.id, title, diff(old, row));
  } else {
    const id = uid();
    await insertRow(def.table, def.pk, { ...def.fixed, ...toDb(def, { ...row, id, created_at: now(), created_by: me.id, created_by_name: me.name, rev: uid() }) });
    audit(me, 'content.create', table, id, title);
  }
  forget('list:' + table);
});
export const deleteContent = call(true, async (me, type: string, id: string) => {
  const table = tableOf(type), def = DEFS[table], old = await oneRow(table, id);
  if (old) {
    await keep('post dihapus', 'post:' + id, old, me);
    await deleteRow(def.table, def.pk, id, old.rev);
    audit(me, 'content.delete', table, id, old.title || old.name);
  }
  forget('list:' + table);
});
export const importSampleContent = call(true, async (me, type: string) => {
  const table = tableOf(type), def = DEFS[table], rows = contentJson[table] as Row[];
  for (const r of rows) {
    const o = Object.fromEntries(FIELDS[table].filter(f => f in r).map(f => [f, r[f]]));
    // a fixed id: two admins importing together still end up with one copy
    try { await insertRow(def.table, def.pk, { ...def.fixed, ...toDb(def, { ...o, id: `contoh-${table}-${r.id}`, created_at: now(), created_by_name: OWNER_NAME, rev: uid() }) }); } catch (e) { if (!(e instanceof Conflict)) throw e; }
  }
  forget('list:' + table);
  audit(me, 'content.import', table, null, `${rows.length} contoh bawaan`);
});

// ---------- widgets ----------
function cleanProps(v: unknown) {
  if (!Array.isArray(v)) throw new Error('Properties tidak valid.');
  return v.map(p => ({ name: String(p?.name ?? ''), label: clean(p?.label, 300) ?? String(p?.name ?? ''), type: p?.type ?? null, default: p?.default ?? null, desc: (clean(p?.desc, 2000) || '').trim() }));
}
const MAX_SVG = 4 * 1024 * 1024;
async function putWidget(me: Me, w: Row, hidden = false) {
  const slug = clean(w.slug, 150), svg = clean(w.svg, MAX_SVG + 1);
  if (!slug || !svg || !/<server[\s>]/.test(svg)) throw new Error('File bukan widget SmartICS (tidak ada blok <server>).');
  if (svg.length > MAX_SVG) throw new Error('File widget terlalu besar (maksimal 4 MB).');
  const properties = cleanProps(w.properties), t = now(), prev = await oneRow('widgets', slug), seen = seenRev('widget', slug);
  if (prev && prev.rev !== seen) throw new Conflict('changed');
  if (hidden && (prev || bundledWidget(slug))) throw new Error('Nama ini sudah dipakai widget lain di library. Ganti nama widget Anda dulu.');
  const row: Row = {
    name: clean(w.name, 200) || slug, kind: clean(w.kind, 200), categories: Array.isArray(w.categories) ? w.categories : [], template: clean(w.template, 100), description: clean(w.description, 5000),
    properties, file_name: clean(w.file_name, 200), svg, preview_svg: clean(w.preview_svg, MAX_SVG), hidden, updated_at: t, updated_by: me.id, updated_by_name: me.name,
  };
  if (prev) {
    await keep('file diganti', slug, prev, me);
    noteRev('widget', slug, await updateRow(W.table, W.pk, slug, prev.rev, toDb(W, row)));
  } else {
    const rev = uid();
    await insertRow(W.table, W.pk, toDb(W, { ...row, slug, uploaded_by: me.id, uploaded_by_name: me.name, created_at: t.slice(0, 10), rev }));
    noteRev('widget', slug, rev);
  }
  forget('list:widgets');
  audit(me, prev || bundledWidget(slug) ? 'widget.replace' : 'widget.upload', 'widget', slug, `${row.name} (${row.file_name})`, { properties: properties.length, categories: row.categories });
}
export const saveWidget = call(true, (me, w: Row) => putWidget(me, w));

export const getWidgetProps = call(true, async (_me, slug: string) => ({ properties: (await oneRow('widgets', slug, ['properties']))?.properties || (await bundledProps(slug)) || [] }));

export const updateWidgetMeta = call(true, async (me, slug: string, patch: Row) => {
  const set: Row = {};
  for (const k of ['name', 'kind', 'template', 'description']) if (k in patch) set[k] = clean(patch[k], k === 'description' ? 5000 : 200);
  if ('categories' in patch) set.categories = patch.categories;
  if ('hidden' in patch) set.hidden = !!patch.hidden;
  if (patch.properties) set.properties = cleanProps(patch.properties);
  const stamp = { updated_at: now(), updated_by: me.id, updated_by_name: me.name };
  const row = await oneRow('widgets', slug), seen = seenRev('widget', slug);
  if ((row?.rev || '') !== (seen || '')) throw new Conflict(row ? 'changed' : 'gone');
  let before = row;
  if (row) noteRev('widget', slug, await updateRow(W.table, W.pk, slug, row.rev, toDb(W, { ...set, ...stamp })));
  else {
    const b = bundledWidget(slug);
    if (!b) throw new Error('Widget tidak ditemukan');
    // a built-in widget is copied into the database first
    before = { ...b, hidden: false, properties: await bundledProps(slug) };
    const { slug: s, name, kind, categories, template, description, file_name, created_at, properties } = before;
    const rev = uid();
    await insertRow(W.table, W.pk, toDb(W, { slug: s, name, kind, categories, template, description, file_name, created_at, properties, svg: await getBundledSvg(slug), hidden: false, ...set, ...stamp, rev }));
    noteRev('widget', slug, rev);
  }
  forget('list:widgets');
  const keys = Object.keys(set), only = keys.length === 1 ? keys[0] : '';
  const details = diff(before, set, ['properties']);
  if (set.properties) {
    const old = new Map<string, any>((before.properties || []).map(p => [p.name, p]));
    for (const p of set.properties) { const o = old.get(p.name); if (!o || (o.label || '') !== p.label || (o.desc || '') !== p.desc) details['properti ' + p.name] = [o ? `${o.label}: ${o.desc || '-'}` : null, `${p.label}: ${p.desc || '-'}`]; }
  }
  audit(me, only === 'hidden' ? (set.hidden ? 'widget.hide' : 'widget.show') : only === 'properties' ? 'widget.properties' : 'widget.update', 'widget', slug, set.name || before.name, details);
});
export const deleteWidget = call(true, async (me, slug: string) => {
  const old = await oneRow('widgets', slug);
  if (old) {
    if (old.rev !== seenRev('widget', slug)) throw new Conflict('changed');
    await keep('widget dihapus', slug, old, me);
    await deleteRow(W.table, W.pk, slug, old.rev);
    noteRev('widget', slug, null);
    audit(me, bundledWidget(slug) ? 'widget.reset' : 'widget.delete', 'widget', slug, old.name);
  }
  forget('list:widgets');
});

// ---------- Buat Widget: drafts, and putting a finished widget in the library ----------
export const listDrafts = async (): Promise<Row[]> => (await listRows('drafts', [{ field: 'owner_key', operator: '=', value: getMe()!.id }])).slice().sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
export const openDraft = (id: string) => oneRow('drafts', id);
export const saveDraft = call(false, async (me, d: { id?: string; rev?: string; name: string; svg: string; preview?: string }) => {
  const row = { name: clean(d.name, 200) || 'Widget tanpa nama', svg: clean(d.svg, MAX_SVG), preview: clean(d.preview, 300000), updated_at: now() };
  let { id, rev } = d;
  if (id && rev) rev = await updateRow(D.table, D.pk, id, rev, toDb(D, row));
  else { id = uid(); rev = uid(); await insertRow(D.table, D.pk, toDb(D, { ...row, id, owner: me.id, created_at: row.updated_at, rev })); }
  forget('list:drafts');
  return { id, rev };
});
export const deleteDraft = call(false, async (me, id: string) => {
  const d = await oneRow('drafts', id, ['id', 'owner', 'rev']);
  if (d && d.owner !== me.id) throw new Error('Draft ini milik orang lain.');
  if (d) await deleteRow(D.table, D.pk, id, d.rev);
  forget('list:drafts');
});
// admins publish at once; a member's widget stays hidden until an admin shows it in Admin > Widget
export const publishWidget = call(false, async (me, w: Row) => { const wait = !isAdminRole(me.role); await putWidget(me, w, wait); return { waiting: wait }; });

// ---------- own profile ----------
export const updateProfile = call(false, async (me, p: Row) => {
  const full_name = clean(p.full_name, 200);
  if (!full_name) throw new Error('Nama wajib diisi.');
  const set = { full_name, company: clean(p.company, 200), phone: clean(p.phone, 40), email: clean(p.email, 200) };
  await updateRow(U.table, U.pk, me.id, me.rev, toDb(U, set));
  audit(me, 'profile.update', 'profile', me.id, full_name, diff({ full_name: me.name, company: me.company || null, phone: me.phone || null, email: me.email || null }, set));
  forget('list:profiles');
  await loadMe();
});
const avatar = async (me: Me, path: string | null) => {
  await updateRow(U.table, U.pk, me.id, me.rev, { avatar_id: path });
  audit(me, path ? 'profile.avatar' : 'profile.avatar_remove', 'profile', me.id, me.name);
  forget('list:profiles');
  await loadMe();
};
export const setAvatar = call(false, avatar);
export const removeAvatar = call(false, me => avatar(me, null));

export const logWidgetRequest = async (r: Row): Promise<AnyResult> => { log('swl_requests', { widget_slug: clean(r.slug, 200), sender_name: clean(r.name, 200), email_text: clean(r.email, 200), company_name: clean(r.company, 200) }); return { ok: true }; };
export const logDownload = (slug: string) => log('swl_downloads', { widget_slug: slug, user_id: getMe()?.id || null });

