// npm run build:smartics  ->  smartics/dist/public/widget-library  and  smartics/dist/private/widget-library
// Copy those two folders into the ioServer "hosting" folder. See smartics/README.md.
import { build } from 'esbuild';
import { PER, defines, readWidgets, swap } from './plugin.mjs';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '..');
const pub = join(here, 'dist/public/widget-library'), priv = join(here, 'dist/private/widget-library/data');
rmSync(join(here, 'dist'), { recursive: true, force: true });
mkdirSync(join(pub, 'config'), { recursive: true }); mkdirSync(join(pub, 'builder'), { recursive: true }); mkdirSync(priv, { recursive: true });

// ---------- widget files: a light index goes into app.js, drawings and property texts into parts that load on demand ----------
const json = f => JSON.parse(readFileSync(join(root, f), 'utf8'));
const widgets = readWidgets();
const svgs = Object.assign({}, ...readdirSync(join(root, 'data/svg-shards')).map(f => json('data/svg-shards/' + f)));
const write = (name, slugs, make, per) => { for (let i = 0; i < slugs.length; i += per) writeFileSync(join(priv, `${name}-${String(i / per).padStart(2, '0')}.json`), JSON.stringify(Object.fromEntries(slugs.slice(i, i + per).map(w => [w.slug, make(w)])))); };
const lost = widgets.filter(w => !svgs[w.slug] || !existsSync(join(root, 'public/previews', w.slug + '.svg')));
if (lost.length) throw new Error('No SVG or preview for: ' + lost.map(w => w.slug).join(', '));
write('svg', widgets, w => ({ svg: svgs[w.slug], properties: w.properties }), PER.svg);
write('thumb', widgets, w => readFileSync(join(root, 'public/previews', w.slug + '.svg'), 'utf8'), PER.thumb);
// own widget templates for the builder; not in git (smartics/templates is ignored)
const tpl = join(here, 'templates/templates.json');
writeFileSync(join(priv, 'templates.json'), existsSync(tpl) ? readFileSync(tpl) : '[]');

// ---------- app ----------
const out = await build({
  entryPoints: [join(here, 'src/main.tsx')], bundle: true, minify: true, write: false, outdir: pub, entryNames: 'app', assetNames: 'fonts/[name]',
  format: 'iife', target: 'es2020', jsx: 'automatic', tsconfig: join(root, 'tsconfig.json'), loader: { '.woff2': 'file', '.sql': 'text' }, charset: 'utf8', legalComments: 'none',
  define: defines(widgets, PER),
  plugins: [swap],
});
for (const f of out.outputFiles) { mkdirSync(dirname(f.path), { recursive: true }); writeFileSync(f.path, f.contents); }

// one version for everything: a changed file always gets a new address, so no browser keeps an old copy
const hash = createHash('sha256');
for (const f of out.outputFiles) hash.update(f.contents);
for (const f of readdirSync(priv).sort()) hash.update(readFileSync(join(priv, f)));
hash.update(readFileSync(join(here, 'builder/index.html')));
const v = `${json('package.json').version}-${hash.digest('hex').slice(0, 8)}`;
writeFileSync(join(pub, 'index.html'), readFileSync(join(here, 'index.html'), 'utf8').replaceAll('__V__', v));
cpSync(join(here, 'app.config.js'), join(pub, 'config/app.config.js'));
cpSync(join(here, 'builder/index.html'), join(pub, 'builder/index.html'));
cpSync(join(root, 'node_modules/vue/dist/vue.global.prod.js'), join(pub, 'builder/vue.global.prod.js'));
const kb = f => Math.round(readFileSync(join(pub, f)).length / 1024);
console.log(`smartics build ${v}: app.js ${kb('app.js')} KB, app.css ${kb('app.css')} KB, ${readdirSync(priv).length} data files, ${widgets.length} widgets`);
