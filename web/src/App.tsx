import { TYPES } from '@/lib/content-types';
import { SITE_NAME } from '@/lib/site';
import Header from './components/Header';
import { LangProvider, useLang } from './components/LangProvider';
import { NotFound } from './components/Page';
import { Login, Pending, Profile, Register } from './pages/Account';
import Home from './pages/Home';
import { PostDetail, PostList } from './pages/Posts';
import WidgetDetail from './pages/WidgetDetail';
import Widgets from './pages/Widgets';
import Admin from './pages/admin/Admin';
import { Link, usePath } from './router';
import { SessionProvider } from './session';

function decode(s: string) {
  try { return decodeURIComponent(s); } catch { return s; }
}

function Screen() {
  const path = usePath().replace(/(.)\/+$/, '$1');
  const [first, second, ...more] = path.slice(1).split('/').map(decode);
  if (first === 'admin') return <Admin path={path} />;
  if (more.length) return <NotFound />;
  if (first === 'widgets') return second ? <WidgetDetail slug={second} /> : <Widgets />;
  if (Object.hasOwn(TYPES, first)) return second ? <PostDetail key={path} type={first} id={second} /> : <PostList key={path} type={first} />;
  switch (path) {
    case '/': return <Home />;
    case '/login': return <Login />;
    case '/daftar-partner': return <Register />;
    case '/menunggu': return <Pending />;
    case '/profil': return <Profile />;
    default: return <NotFound />;
  }
}

function Footer() {
  const { t } = useLang();
  return (
    <footer className="footer">
      <div className="container">
        <span>© {new Date().getFullYear()} {SITE_NAME} · {t('site.tagline')}</span>
        <span><Link href="/widgets">{t('nav.widgets')}</Link> · <Link href="/berita">{t('nav.news')}</Link> · <Link href="/package">{t('nav.packages')}</Link> · <Link href="/update">{t('nav.updates')}</Link></span>
      </div>
    </footer>
  );
}

export default function App() {
  return (
    <LangProvider>
      <SessionProvider>
        <Header />
        <main><div className="container"><Screen /></div></main>
        <Footer />
      </SessionProvider>
    </LangProvider>
  );
}
