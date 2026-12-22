// esbuild settings shared by the build and the tests: which modules of the website are swapped for src/shims
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '..'), shims = join(here, 'src/shims');

/** widgets per data file */
export const PER = { svg: 5, thumb: 10 };
const byNewest = (a, b) => (b.created_at > a.created_at ? 1 : b.created_at < a.created_at ? -1 : a.name.localeCompare(b.name));
/** in list order, so one page of widgets needs few files */
export const readWidgets = () => JSON.parse(readFileSync(join(root, 'data/widgets.json'), 'utf8')).sort(byNewest);
export const defines = (widgets, per) => ({
  'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_SMARTICS': '"1"', 'process.env.NEXT_PUBLIC_SUPABASE_URL': '""',
  __INDEX__: JSON.stringify(widgets.map(({ properties, ...w }) => w)), __SVG_PER_SHARD__: String(per.svg), __THUMB_PER_SHARD__: String(per.thumb),
});

const alias = {
  'next/link': 'next-link.tsx', 'next/navigation': 'next-navigation.ts', 'server-only': 'empty.ts',
  '@/lib/data': 'data.ts', '@/lib/lang': 'lang.ts', '@/lib/api': 'api.ts', '@/lib/supabase-server': 'supabase-server.ts', '@/lib/supabase-browser': 'supabase-browser.ts', '@/lib/widget-runtime': 'widget-runtime.ts',
};
export const swap = {
  name: 'smartics-shims',
  setup(b) {
    b.onResolve({ filter: /^react$/ }, a => (a.importer.includes('node_modules') || a.importer.endsWith(join('shims', 'react.ts')) ? undefined : { path: join(shims, 'react.ts') }));
    b.onResolve({ filter: /^react-original$/ }, () => b.resolve('react', { resolveDir: join(root, 'node_modules'), kind: 'import-statement', importer: join(root, 'node_modules/x') }));
    b.onResolve({ filter: /^(next\/|server-only|@\/|\.)/ }, a => {
      if (alias[a.path]) return { path: join(shims, alias[a.path]) };
      // the same modules reached through a relative path inside lib/
      if (a.path.startsWith('.') && a.importer.startsWith(join(root, 'lib'))) { const k = '@/lib/' + a.path.replace(/^\.\//, ''); if (alias[k]) return { path: join(shims, alias[k]) }; }
    });
  },
};
