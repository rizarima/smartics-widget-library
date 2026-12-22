// The website's own pages (app/**) shown inside SmartICS: every page is an async function that returns JSX,
// so it is awaited here in the browser and the result is rendered. smartics/build.mjs swaps the server-only
// modules (data, session, navigation) for the ones in src/shims.
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/app/globals.css';
import './smartics.css';
import { addTexts } from '@/lib/i18n';
import { LangProvider } from '@/components/LangProvider';
import Header from '@/components/Header';
import Icon from '@/components/Icon';
import { SITE_NAME } from '@/lib/site';
import { isAdminRole } from '@/lib/roles';
import * as Home from '@/app/page';
import * as Widgets from '@/app/widgets/page';
import * as WidgetDetail from '@/app/widgets/[slug]/page';
import * as ContentList from '@/app/[type]/page';
import * as ContentDetail from '@/app/[type]/[id]/page';
import AdminLayout from '@/app/admin/layout';
import AdminHome from '@/app/admin/page';
import AdminAnalytics from '@/app/admin/analytics/page';
import AdminAudit from '@/app/admin/audit/page';
import AdminContent from '@/app/admin/konten/[type]/page';
import AdminRequests from '@/app/admin/request/page';
import AdminWidgets from '@/app/admin/widget/page';
import Link from './shims/next-link';
import { NotFound, Redirect } from './shims/next-navigation';
import { explain, getT } from './shims/lang';
import { getWidget } from './shims/data';
import { logDownload } from './shims/api';
import { WEBSITE } from './config';
import { SX_TEXTS } from './texts';
import { flushOutbox, listRows, outboxSize } from './db';
import { getAccount, getMe, loadMe, signOut } from './session';
import { setExpiredHandler } from './sx';
import { navigate, pathOf, refresh, replace, searchOf, useRoute } from './router';
import { startThumbs } from './thumbs';
import Login from './pages/Login';
import Users from './pages/Users';
import Profile from './pages/Profile';
import ConnectionPage from './pages/Connection';
import Create, { createData } from './pages/Create';

addTexts(SX_TEXTS);
(window as any).SWL_HOST = true;   // tells the builder iframe that it runs inside the library

const Card = ({ icon, title, children }: { icon: string; title: string; children: ReactNode }) => (
  <div className="auth"><div className="card"><div className="auth-icon"><Icon name={icon} size={26} /></div><h1>{title}</h1>{children}</div></div>
);
function WebOnly({ path }: { path: string }) {
  const { t } = getT();
  return <Card icon="lock" title={t('sx.webOnlyTitle')}><p className="muted">{t('sx.webOnly')}</p><a className="btn btn-filled" href={WEBSITE + path} target="_blank" rel="noopener">{t('sx.openWeb')}</a></Card>;
}

// ---------- routes ----------
type Page = { node: ReactNode; title?: string };
const title = async (m: any, p: any) => (m.generateMetadata ? (await m.generateMetadata(p)).title : '');
async function site(m: any, p: any): Promise<Page> { return { node: await m.default(p), title: await title(m, p) }; }

async function admin(path: string, searchParams: any): Promise<Page> {
  const { t } = getT(), me = getMe()!;
  let node: ReactNode = null;
  if (isAdminRole(me.role)) {
    const c = /^\/admin\/konten\/(\w+)$/.exec(path);
    if (c) node = await AdminContent({ params: { type: c[1] }, searchParams });
    else switch (path) {
      case '/admin': node = await AdminHome(); break;
      case '/admin/analytics': node = await AdminAnalytics({ searchParams }); break;
      case '/admin/audit': node = await AdminAudit({ searchParams }); break;
      case '/admin/request': node = await AdminRequests(); break;
      case '/admin/widget': node = await AdminWidgets(); break;
      case '/admin/koneksi': node = <ConnectionPage allowed={!!getAccount()?.admin} />; break;
      case '/admin/partner': node = <Users me={me} rows={(await listRows('profiles')).slice().sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)))} />; break;
      case '/admin/build': case '/admin/trace': node = <WebOnly path={path} />; break;
      default: throw new NotFound();
    }
  }
  return { node: await AdminLayout({ children: node }), title: t('a.title') };
}

async function open(route: string): Promise<Page> {
  const path = pathOf(route).replace(/(.)\/$/, '$1'), searchParams = searchOf(route), { t } = getT(), me = getMe()!;
  const seg = path.split('/').slice(1).map(decodeURIComponent);
  if (path === '/') return site(Home, {});
  if (path === '/widgets') return site(Widgets, { searchParams });
  if (seg[0] === 'widgets' && seg.length === 2) return site(WidgetDetail, { params: { slug: seg[1] } });
  if (path === '/buat') return { node: <Create widgets={await createData()} template={searchParams.widget} open={searchParams.draft} />, title: t('nav.create') };
  if (path === '/profil') return { node: <Profile user={me} />, title: t('prof.title') };
  if (path === '/login' || path === '/menunggu') throw new Redirect(searchParams.next?.startsWith('/') && !searchParams.next.startsWith('/login') ? searchParams.next : '/');
  if (path === '/daftar-partner') return { node: <WebOnly path={path} />, title: t('nav.register') };
  if (seg[0] === 'admin') return admin(path, searchParams);
  if (seg.length === 1) return site(ContentList, { params: { type: seg[0] } });
  if (seg.length === 2) return site(ContentDetail, { params: { type: seg[0], id: seg[1] } });
  throw new NotFound();
}

function Problem({ error }: { error: any }) {
  const { t } = getT(), m = String(error?.message || error);
  const [setup, setSetup] = useState(false);
  const database = m === 'NO_ALIAS' || m === 'API_USER' || m.startsWith('DB_NOT_READY');
  // the SmartICS administrator can set the connection up right here, also while nothing else works
  if (setup) return <div className="sx-setup"><ConnectionPage allowed /></div>;
  return (
    <Card icon="warning" title={t('sx.errTitle')}>
      <p className="muted">{explain(error)}</p>
      <div className="actions" style={{ margin: 0 }}>
        <button className="btn btn-filled" onClick={() => (getMe() ? refresh() : location.reload())}>{t('sx.retry')}</button>
        {database && getAccount()?.admin && <button className="btn btn-tonal" onClick={() => setSetup(true)}>{t('cn.open')}</button>}
      </div>
    </Card>
  );
}
class Guard extends Component<{ children: ReactNode }, { error: any }> {
  state = { error: null as any };
  static getDerivedStateFromError(error: any) { return { error }; }
  render() { return this.state.error ? <Problem error={this.state.error} /> : this.props.children; }
}

function App() {
  const { route, tick } = useRoute();
  const [auth, setAuth] = useState<'loading' | 'out' | 'in' | 'off'>('loading');
  const [authError, setAuthError] = useState<any>(null);
  const [page, setPage] = useState<Page & { route: string; header: ReactNode } | null>(null);
  const [busy, setBusy] = useState(true);
  const [expired, setExpired] = useState<{ name: string; done: () => void } | null>(null);
  const turn = useRef(0);
  const { lang, t } = getT();

  const signIn = useCallback(async () => {
    setAuthError(null);
    const me = await loadMe();
    setAuth(!me ? 'out' : me.status === 'approved' ? 'in' : 'off');
    if (me) { flushOutbox(); refresh(); }
  }, []);

  useEffect(() => {
    signIn().catch(e => { setAuthError(e); });
    // session ended while working: sign in over the page; the waiting request then goes on
    let waiting: Promise<void> | null = null;
    setExpiredHandler(() => {
      const me = getMe();
      if (!me) { setAuth('out'); return Promise.reject(new Error('Silakan login dulu.')); }
      return (waiting ||= new Promise<void>(done => setExpired({ name: me.loginName, done: () => { waiting = null; setExpired(null); done(); } })));
    });
  }, [signIn]);

  useEffect(() => {
    if (auth !== 'in') return;
    const me = ++turn.current;
    setBusy(true);
    (async () => {
      let p: Page;
      try { p = await open(route); } catch (e) {
        if (me !== turn.current) return;
        if (e instanceof Redirect) return replace(e.to);
        const { t } = getT();
        p = e instanceof NotFound
          ? { node: <Card icon="search" title={t('notfound.title')}><Link className="btn btn-filled" href="/widgets">{t('notfound.back')}</Link></Card> }
          : (console.warn(e), { node: <Problem error={e} /> });
      }
      const header = await Header();
      if (me !== turn.current) return;
      setPage(old => { if (old && old.route !== route) scrollTo(0, 0); return { ...p, route, header }; });
      document.title = p.title ? `${p.title} · ${SITE_NAME}` : SITE_NAME;
      setBusy(false);
    })();
  }, [route, tick, auth]);

  if (auth !== 'in' || !page) {
    return (
      <LangProvider lang={lang}>
        <main className="container" style={{ paddingTop: 40 }}>
          {authError ? <Problem error={authError} /> : auth === 'out' ? <Login onDone={() => signIn().catch(setAuthError)} /> : auth === 'off' ? <Card icon="lock" title={SITE_NAME}><p className="muted">{t('sx.blocked')}</p><button className="btn" onClick={() => signOut().then(() => setAuth('out'))}>{t('nav.logout')}</button></Card> : <div className="sx-load" role="status" aria-label="…" />}
        </main>
      </LangProvider>
    );
  }
  return (
    <LangProvider lang={lang}>
      {busy && <div className="sx-bar" />}
      {page.header}
      <Offline />
      <main><div className="container"><Guard key={page.route}>{page.node}</Guard></div></main>
      <footer className="footer"><div className="container">
        <span>© {new Date().getFullYear()} {SITE_NAME} · {t('site.tagline')}</span>
        <span><Link href="/widgets">{t('nav.widgets')}</Link> · <Link href="/berita">{t('nav.news')}</Link> · <Link href="/package">{t('nav.packages')}</Link> · <Link href="/update">{t('nav.updates')}</Link></span>
      </div></footer>
      {expired && <div className="backdrop" style={{ zIndex: 90 }}><Login over={expired.name} onDone={expired.done} /></div>}
    </LangProvider>
  );
}

function Offline() {
  const [off, setOff] = useState(!navigator.onLine);
  useEffect(() => {
    const f = () => { setOff(!navigator.onLine); if (navigator.onLine) flushOutbox(); };
    addEventListener('online', f); addEventListener('offline', f);
    return () => { removeEventListener('online', f); removeEventListener('offline', f); };
  }, []);
  return off ? <div className="notice warn sx-off" role="status">{getT().t('sx.offline')}</div> : null;
}

// ---------- links and forms written for a normal website ----------
async function download(slug: string) {
  const w = await getWidget(slug);
  if (!w?.svg) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([w.svg], { type: 'image/svg+xml' }));
  a.download = (w.file_name || slug + '.svg').replace(/["\\/:*?<>|]/g, '');
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  logDownload(slug);
}
let downloading = false;
document.addEventListener('click', e => {
  const a = (e.target as Element).closest?.('a[href]');
  if (!a || e.defaultPrevented) return;
  const href = a.getAttribute('href')!;
  if (href.startsWith('/api/v1/download?')) {
    e.preventDefault();
    if (downloading) return;   // a double click gives one file and one log row
    downloading = true;
    download(new URLSearchParams(href.split('?')[1]).get('slug') || '').catch(err => alert(err.message)).finally(() => { setTimeout(() => { downloading = false; }, 800); });
  } else if (href.startsWith('/') && !/^\/(public|private|api)\//.test(href)) { e.preventDefault(); navigate(href); }
});
document.addEventListener('submit', e => {
  const f = e.target as HTMLFormElement, action = f.getAttribute('action') || '';
  if (e.defaultPrevented) return;
  e.preventDefault();
  if (action === '/auth/signout') { signOut().then(() => location.reload()); return; }
  const q = new URLSearchParams([...new FormData(f)].filter(([, v]) => v !== '').map(([k, v]) => [k, String(v)])).toString();
  navigate((action.startsWith('/') ? action : pathOf(location.hash.slice(1) || '/')) + (q ? '?' + q : ''));
});
setInterval(() => { if (getMe() && outboxSize()) flushOutbox(); }, 30000);

startThumbs();
createRoot(document.getElementById('root')!).render(<App />);
