// Fills in widget thumbnails when they come into view. Previews of uploaded widgets are asked in one query per screen.
import { bundledThumb } from './shims/data';
import { select } from './sx';

const urls = new Map<string, Promise<string | null>>();
const blob = (svg: string) => URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));

let batch: { slug: string; ok: (s: string | null) => void }[] = [];
function uploadedThumb(slug: string): Promise<string | null> {
  return new Promise(ok => {
    if (!batch.length) setTimeout(run, 30);
    batch.push({ slug, ok });
  });
}
async function run() {
  const all = batch; batch = [];
  for (let i = 0; i < all.length; i += 20) {
    const part = all.slice(i, i + 20);
    const rows = await select('swl_widgets', ['slug', 'preview_text'], { OR: part.map(p => ({ field: 'slug', operator: '=' as const, value: p.slug })) }, 20).catch(() => []);
    for (const p of part) p.ok(rows.find(r => r.slug === p.slug)?.preview_text || null);
  }
}

function urlFor(key: string): Promise<string | null> {
  if (!urls.has(key)) {
    const [kind, slug] = key.split(':').map(decodeURIComponent);
    const p = (async () => { const svg = (kind === 'u' && await uploadedThumb(slug)) || await bundledThumb(slug); return svg ? blob(svg) : null; })();
    p.then(u => { if (!u) urls.delete(key); }, () => urls.delete(key));
    urls.set(key, p);
  }
  return urls.get(key)!;
}

const keyOf = (img: HTMLImageElement) => /^data:image\/svg\+xml,[^#]*#([bu]:.+)$/.exec(img.getAttribute('src') || '')?.[1];
const io = new IntersectionObserver(list => {
  for (const e of list) if (e.isIntersecting) {
    const img = e.target as HTMLImageElement, key = keyOf(img);
    io.unobserve(img);
    if (key) urlFor(key).then(u => { if (u && keyOf(img) === key) img.src = u; }, () => {});
  }
}, { rootMargin: '300px' });

export function startThumbs() {
  const scan = (n: Node) => { if (n instanceof HTMLImageElement) { if (keyOf(n)) io.observe(n); } else if (n instanceof Element) n.querySelectorAll('img').forEach(scan); };
  new MutationObserver(ms => { for (const m of ms) { if (m.type === 'attributes') scan(m.target); else m.addedNodes.forEach(scan); } })
    .observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });
}
