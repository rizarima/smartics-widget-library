// Checks the widget builder in a real browser:
// 1. every template exports a file SmartICS accepts (XML, JSON, Vue compiler, no <style>/@keyframes, tag not connected yet)
// 2. every library widget opens in the builder and is drawn without an error
//   PGURL=... node smartics/test/builder.mjs [--make-templates <folder with own widget SVGs>]
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '@vue/compiler-dom';
import { startMock } from './mock.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..');
const mock = await startMock({ port: 0 });
const browser = await chromium.launch();
const page = await browser.newPage();
const problems = [];
page.on('pageerror', e => problems.push('page error: ' + e.message));
page.on('dialog', d => d.accept());
await page.goto(`http://localhost:${mock.port}/public/widget-library/builder/index.html`);

/** the same checks as the widget skill: XML is checked in the browser, the rest here */
function check(label, text) {
  const say = m => problems.push(label + ': ' + m);
  if (/<style|@keyframes|<script|\bon(click|load)=/i.test(text)) say('has <style>, <script> or on* attributes');
  const props = JSON.parse(/<properties>([\s\S]*?)<\/properties>/.exec(text)[1]);
  const names = props.map(p => p.name);
  if (new Set(names).size !== names.length) say('double property');
  if (names.includes('state')) say('property called state');
  for (const p of props.filter(x => x.type === 'parameter')) {
    if (!p.options.type.every(t => ['Boolean', 'Float', 'Integer'].includes(t))) say(`${p.name}: type ${p.options.type}`);
    if (!['R', 'W', 'R/W'].includes(p.options.access)) say(`${p.name}: access ${p.options.access}`);
  }
  const body = text.replace(/<\?xml[^>]*\?>/, '').replace(/<server[\s\S]*?<\/server>/, '').replace(/<metadata[\s\S]*?<\/metadata>/, '');
  try { compile(body.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'), { isCustomElement: () => true, onError: e => say('Vue: ' + e.message) }); } catch (e) { say('Vue: ' + e.message); }
  if (/\n/.test((/v-(?:bind|on|if)[^=]*="[^"]*\n[^"]*"/.exec(body) || [''])[0])) say('line break inside an expression');
  return props;
}

// ---------- 1. templates, with every effect type added on top ----------
const n = await page.evaluate(() => TEMPLATES.length);
for (let i = 0; i < n; i++) {
  for (const all of [false, true]) {
    const r = await page.evaluate(([i, all]) => {
      useTemplate(i);
      if (all) {
        const shapes = S.layers.filter(l => !['text', 'g'].includes(l.tag)).slice(0, 10), num = pickOrCreate(['Float', 'Integer'], 'Nilai uji'), on = pickOrCreate(['Boolean'], 'Status uji');
        ['blink', 'spin', 'level', 'flow', 'move', 'visible', 'pulse', 'click', 'color'].forEach((t, k) => {
          const el = shapes[k % shapes.length].id, e = newEffect(t, el, {});
          if (e.cfg.trig) { e.cfg.trig.param = k % 2 ? on : num; e.cfg.trig.kind = ['on', 'off', 'alarm', 'cmp'][k % 4]; }
          if ('param' in e.cfg) e.cfg.param = num;
          if (t === 'spin') e.cfg.speedParam = num;
          if (t === 'click') e.cfg.action = 'toggle';
          if (t === 'flow' && shapes[k % shapes.length].tag === 'line') e.cfg.mode = 'stroke';
          if (t === 'color') Object.assign(e.cfg, { mode: 'threshold' });
          if ('expose' in e.cfg) e.cfg.expose = true;
          S.effects.push(e);
        });
      }
      go(4);
      const res = SWB.result(), rt = S.pvRT;
      // with values, with alarm, and with no tag connected at all
      const errors = [];
      for (const v of [0, 1, 55, 100]) { S.params.forEach(p => { S.sim[p.name].value = p.types[0] === 'Boolean' ? !!v : v; S.sim[p.name].alarm = v === 100; }); rt.update(); }
      return { name: TEMPLATES[i].name, text: res.text, bad: res.errors, preview: res.preview.length, missed: S.lastBuild.ctx.warn, err: rt.error, errors, smil: rt.svg.querySelectorAll('animate,animateTransform').length };
    }, [i, all]);
    const label = r.name + (all ? ' + semua efek' : '');
    check(label, r.text);
    if (r.bad.length) problems.push(label + ': ' + r.bad.join(', '));
    if (r.missed.length) problems.push(label + ': ' + r.missed.join(', '));
    if (r.err) problems.push(label + ': ' + r.err);
    if (r.preview < 100) problems.push(label + ': empty preview');
    // a tag that is not connected is null in SmartICS
    const nul = await page.evaluate(text => {
      const seen = [], real = window.simParam, warn = console.warn; window.simParam = () => null; console.warn = (...a) => seen.push(a.join(' '));
      const d = document.createElement('div'); document.body.append(d);
      const rt = mountRuntime(d, text, {}); const e = rt ? rt.error : d.textContent; if (rt) rt.destroy(); d.remove(); window.simParam = real; console.warn = warn; return e;
    }, r.text);
    if (nul) problems.push(label + ' (tag kosong): ' + nul);
    // open the exported file again: all effects must come back
    const again = await page.evaluate(t => { const before = S.effects.length; SWB.load(t, 'x'); return [before, S.effects.length]; }, r.text);
    if (again[0] !== again[1]) problems.push(`${label}: ${again[0]} effects, ${again[1]} after opening again`);
  }
}
console.log(`${n} templates x 2 exported and checked`);

// ---------- 2. animations really run: compare the picture at two moments ----------
const moving = await page.evaluate(async () => {
  const out = {};
  for (const [id, param] of [['fan', 'speed'], ['pump', 'run'], ['pipe', 'aliran'], ['lamp', 'alarm']]) {
    useTemplate(TEMPLATES.findIndex(t => t.id === id));
    S.params.forEach(p => { S.sim[p.name].value = p.types[0] === 'Boolean' ? true : 100; });
    go(4);
    const el = S.pvRT.svg.querySelector('animate, animateTransform'), target = el.parentNode;
    await new Promise(r => setTimeout(r, 60));
    const look = () => { const m = target.getCTM(), c = getComputedStyle(target); return [m.a, m.b, m.e, m.f].map(x => x.toFixed(3)).join() + c.opacity + c.strokeDashoffset; };
    const seen = new Set();
    for (let k = 0; k < 12; k++) { seen.add(look()); await new Promise(r => setTimeout(r, 90)); }
    out[id] = seen.size;
    S.params.forEach(p => { S.sim[p.name].value = p.types[0] === 'Boolean' ? false : 0; }); S.pvRT.update();
    await new Promise(r => setTimeout(r, 150));
    const a = look(); await new Promise(r => setTimeout(r, 200));
    if (a !== look()) out[id + ' does not stop'] = 0;
  }
  return out;
});
for (const [k, v] of Object.entries(moving)) if (v < 2) problems.push('animation ' + k + ': ' + v);
console.log('animation steps seen:', JSON.stringify(moving));

// ---------- 3. own templates (not in git): make smartics/templates/templates.json ----------
const at = process.argv.indexOf('--make-templates');
if (at > 0) {
  const dir = process.argv[at + 1], meta = JSON.parse(readFileSync(join(dir, 'list.json'), 'utf8')), out = [];
  for (const m of meta) {
    const svg = readFileSync(join(dir, m.file), 'utf8');
    const r = await page.evaluate(([svg, name]) => { const ok = SWB.load(svg, name); if (!ok) return { err: 'not loaded' }; go(4); const res = SWB.result(); return { err: S.pvRT ? S.pvRT.error : 'no preview', preview: res.preview, text: res.text, bad: res.errors }; }, [svg, m.name]);
    if (r.err || (r.bad || []).length) { problems.push(`template ${m.id}: ${r.err} ${r.bad}`); }
    if (r.text) check('template ' + m.id, r.text);
    out.push({ id: m.id, name: m.name, desc: m.desc, svg, thumb: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(r.preview || '') });
  }
  mkdirSync(join(here, '../templates'), { recursive: true });
  writeFileSync(join(here, '../templates/templates.json'), JSON.stringify(out));
  console.log(`${out.length} own templates written to smartics/templates/templates.json`);
}

// ---------- 4. every library widget opens in the builder ----------
const shards = readdirSync(join(root, 'data/svg-shards')).map(f => JSON.parse(readFileSync(join(root, 'data/svg-shards', f), 'utf8')));
let opened = 0;
for (const s of shards) {
  const bad = await page.evaluate(list => {
    const out = [];
    for (const [slug, svg] of list) {
      try {
        if (!SWB.load(svg, slug)) { out.push(slug + ': not loaded'); continue; }
        const d = document.createElement('div'); document.body.append(d);
        const rt = mountRuntime(d, build('export').text, {});
        if (!rt || rt.error) out.push(slug + ': ' + (rt ? rt.error : d.textContent));
        if (rt) rt.destroy();
        d.remove();
      } catch (e) { out.push(slug + ': ' + e.message); }
    }
    return out;
  }, Object.entries(s));
  opened += Object.keys(s).length;
  problems.push(...bad);
}
console.log(`${opened} library widgets opened`);

await browser.close();
await mock.close();
if (problems.length) { console.log('\nPROBLEMS (' + problems.length + ')\n' + problems.slice(0, 40).join('\n')); process.exit(1); }
console.log('builder: all checks passed');
