// The website's small renderer covers the library widgets. Widgets made with other templates also use v-for and
// friends; those are drawn by Vue itself, which is loaded only when such a widget is opened.
import { formatParam, mountWidget as small, parseProperties, propDefault } from '../../../lib/widget-runtime';
import { VERSION } from '../config';
export { parseProperties, propDefault, colorResolver, formatParam } from '../../../lib/widget-runtime';

let loading: Promise<any> | null = null;
const loadVue = () => (loading ||= new Promise((ok, bad) => {
  const s = document.createElement('script');
  s.src = `builder/vue.global.prod.js?v=${VERSION}`;
  s.onload = () => ok((window as any).Vue);
  s.onerror = () => { loading = null; bad(new Error('vue')); };
  document.head.append(s);
}));

function full(d: any): any {
  const o = d.options || {};
  if (/\[\]$/.test(d.type || '')) return o.defaultValue || o.defaultValues || [];
  if (d.type !== 'object' || o.valueResolver === 'colorConditionResolver') return propDefault(d);
  if (o.valueResolver === 'textConditionResolver') return { inherit: true, getText: (p: any) => formatParam(p) };
  return { ...Object.fromEntries((d.properties || []).map((c: any) => [c.name, full(c)])), ...(typeof o.defaultValue === 'object' ? o.defaultValue : {}) };
}

export function mountWidget(host: HTMLElement, text: string, opts: { onClick?: () => void } = {}) {
  if (!/\sv-(for|else|else-if)(=|[\s/>])|\sv-bind="/.test(text)) return small(host, text, opts as any);
  let app: any = null, state: any = null, vars: Record<string, any> = {}, gone = false;
  host.innerHTML = '';
  const extra = Object.fromEntries(parseProperties(text).filter((d: any) => /\[\]$/.test(d.type || '') || d.type === 'object').map((d: any) => [d.name, full(d)]));
  // the simulator only knows simple properties; nested ones keep their own defaults here
  const mix = (v: Record<string, any>) => { const o = { ...v }; for (const k of Object.keys(extra)) if (o[k] === '' || o[k] == null) o[k] = extra[k]; return o; };
  loadVue().then(Vue => {
    if (gone) return;
    const xml = new DOMParser().parseFromString(text, 'image/svg+xml'), root = xml.documentElement;
    [...root.querySelectorAll('*')].forEach(n => { if (['server', 'metadata', 'script', 'style'].includes(n.localName)) n.remove(); });
    root.setAttribute('width', '100%'); root.setAttribute('height', '100%');
    const render = Vue.compile(new XMLSerializer().serializeToString(root), { isCustomElement: () => true });
    state = Vue.shallowReactive(mix(vars));
    app = Vue.createApp({ setup: () => state, render });
    app.config.errorHandler = (e: any) => console.info('widget:', e.message);
    app.config.warnHandler = () => {};
    app.config.globalProperties.$_theme = new Proxy({}, { get: () => '#37474F' });
    app.mount(host);
  }).catch(() => { host.textContent = 'Simulasi widget ini tidak bisa ditampilkan.'; });
  const click = () => opts.onClick?.();
  host.addEventListener('click', click);
  return {
    update(v: Record<string, any>) { vars = v; if (state) Object.assign(state, mix(v)); },
    destroy() { gone = true; host.removeEventListener('click', click); app?.unmount(); },
  };
}
