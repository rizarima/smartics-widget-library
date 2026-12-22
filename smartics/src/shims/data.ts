// lib/data.ts for SmartICS: same functions, but the bundled widgets come from static files and uploads from swl_widgets
import contentJson from '@/data/content.json';
import { PER_PAGE } from '@/lib/site';
import { DATA_BASE, VERSION } from '../config';
import { listRows, oneRow, cached, withImages } from '../db';
import { setSeen } from '../seen';

declare const __INDEX__: any;   // filled in by smartics/build.mjs
const bundled: any[] = __INDEX__;
const bySlug = new Map<string, any>(bundled.map((w, i) => [w.slug, { ...w, i }]));
const byNewest = (a, b) => (b.created_at > a.created_at ? 1 : b.created_at < a.created_at ? -1 : a.name.localeCompare(b.name));

// thumbnails are filled in when they scroll into view (thumbs.ts); the part after "#" says which one
const EMPTY = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'/%3E";
const thumb = (kind: string, ...id: string[]) => `${EMPTY}#${kind}:${id.map(encodeURIComponent).join(':')}`;

export async function allWidgets(includeHidden = false) {
  const map = new Map<any, any>(bundled.map(w => [w.slug, { ...w, source: 'bawaan', thumb: thumb('b', w.slug) }]));
  const rows = await listRows('widgets');
  setSeen('widget', rows.map(r => [r.slug, r.rev]));
  for (const w of rows) map.set(w.slug, { ...w, source: map.has(w.slug) ? 'diubah' : 'upload', thumb: thumb('u', w.slug, w.rev) });
  return [...map.values()].filter(w => includeHidden || !w.hidden).sort(byNewest);
}

export async function listWidgets({ page = 1, cat = '', q = '' } = {}) {
  const ql = q.toLowerCase();
  const all = (await allWidgets()).filter(w => (!cat || w.categories.includes(cat)) && (!ql || w.name.toLowerCase().includes(ql) || (w.kind || '').toLowerCase().includes(ql)));
  const from = (page - 1) * PER_PAGE;
  return { items: all.slice(from, from + PER_PAGE), total: all.length };
}

export async function shard(file: string): Promise<Record<string, any>> {
  return cached('file:' + file, async () => {
    for (let n = 0; ; n++) {
      const res = await fetch(`${DATA_BASE}${file}?v=${VERSION}`, { credentials: 'same-origin' }).catch(() => null);
      if (res?.ok) return res.json();
      if (n >= 3 || (res && res.status < 500)) throw new Error(`File widget tidak bisa dibuka (${res ? res.status : 'tidak ada koneksi'}): ${file}`);
      await new Promise(r => setTimeout(r, 500 * 2 ** n));
    }
  }, Infinity);
}
const pad = (n: number) => String(n).padStart(2, '0');
declare const __SVG_PER_SHARD__: number;
declare const __THUMB_PER_SHARD__: number;
const bundledFull = async (slug: string) => { const w = bySlug.get(slug); return w ? (await shard(`svg-${pad(Math.floor(w.i / __SVG_PER_SHARD__))}.json`))[slug] : null; };
export const bundledThumb = async (slug: string): Promise<string | null> => { const w = bySlug.get(slug); return w ? (await shard(`thumb-${pad(Math.floor(w.i / __THUMB_PER_SHARD__))}.json`))[slug] : null; };
export const getBundledSvg = async (slug: string) => (await bundledFull(slug))?.svg || null;
export const bundledWidget = (slug: string) => bySlug.get(slug) || null;
export const bundledProps = async (slug: string) => (await bundledFull(slug))?.properties || null;

export async function getWidget(slug: string) {
  const meta = (await allWidgets(true)).find(w => w.slug === slug);
  if (!meta || meta.hidden) return null;
  if (meta.source === 'bawaan') { const f = await bundledFull(slug); return { ...meta, properties: f.properties, svg: f.svg }; }
  return cached(`widget:${slug}:${meta.rev}`, () => oneRow('widgets', slug), 6e5);
}

export async function getStats() {
  const rows = await allWidgets();
  const perCat: Record<string, any> = {};
  rows.forEach(w => w.categories.forEach(c => (perCat[c] = (perCat[c] || 0) + 1)));
  return { total: rows.length, perCat };
}
export const latestWidgets = async (n = 8) => (await allWidgets()).slice(0, n);
export const relatedWidgets = async (w, n = 6) => (await allWidgets()).filter(x => x.slug !== w.slug && x.categories.includes(w.categories[0])).slice(0, n);
export async function widgetsBySlugs(slugs) {
  const all = await allWidgets();
  return (slugs || []).map(s => all.find(w => w.slug === s)).filter(Boolean);
}

const newest = (a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : String(a.created_at) < String(b.created_at) ? 1 : -1);
export async function getContent(table: string, n = 100): Promise<any[]> {
  const rows = [...await listRows(table)].sort(newest).slice(0, n);
  if (!rows.length) return contentJson[table].slice(0, n);
  return n >= 100 ? withImages(rows) : rows;   // the short lists on the dashboard show no covers
}
export async function getContentItem(table: string, id: string) {
  const rows = await listRows(table);
  if (rows.length) { const x = rows.find(r => r.id === id); return x ? (await withImages([x]))[0] : null; }
  return contentJson[table].find(x => String(x.id) === String(id)) || null;
}
