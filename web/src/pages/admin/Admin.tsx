import { useEffect } from 'react';
import { TYPES } from '@/lib/content-types';
import { fmtDateTimeL } from '@/lib/i18n';
import Icon from '../../components/Icon';
import { useLang } from '../../components/LangProvider';
import { Failed, Load, NotFound, useTitle } from '../../components/Page';
import AdminNav from '../../components/admin/AdminNav';
import BuildManager from '../../components/admin/BuildManager';
import ContentAdmin from '../../components/admin/ContentAdmin';
import PartnerTable from '../../components/admin/PartnerTable';
import TraceVerify from '../../components/admin/TraceVerify';
import WidgetAdmin from '../../components/admin/WidgetAdmin';
import { useData } from '../../data';
import { Link, navigate, useQuery } from '../../router';
import { useSession } from '../../session';
import Analytics from './Analytics';
import Audit from './Audit';
import AdminHome from './Home';

// everything under /admin; the server checks the role again for each request
export default function Admin({ path }: { path: string }) {
  const { t } = useLang();
  const { ready, hasDb, user, isAdmin, error } = useSession();
  useTitle(t('a.title'));
  const mustLogin = ready && !error && hasDb && !user;
  useEffect(() => { if (mustLogin) navigate('/login?next=' + encodeURIComponent(path), { replace: true }); }, [mustLogin, path]);
  if (error) return <Failed msg={error} />;
  if (!ready || mustLogin) return null;
  if (!isAdmin) {
    return (
      <div className="auth"><div className="card">
        <div className="auth-icon"><Icon name="admin" size={26} /></div>
        <h1>{t('a.gateTitle')}</h1>
        <p className="muted">{t(hasDb ? 'a.gateNoRole' : 'a.gateNoDb')}</p>
      </div></div>
    );
  }
  return (
    <div className="admin">
      <Nav />
      <div><Screen key={path} path={path} /></div>
    </div>
  );
}

function Nav() {
  const { data } = useData('/api/v1/admin/pending');
  return <AdminNav pending={data?.pending || 0} />;
}

function Screen({ path }) {
  const { user } = useSession();
  const [, , section = '', type = ''] = path.split('/');
  switch (section) {
    case '': return <AdminHome />;
    case 'analytics': return <Analytics />;
    case 'audit': return <Audit />;
    case 'partner': return <Load url="/api/v1/admin/users">{d => <Users {...d} />}</Load>;
    case 'request': return <Load url="/api/v1/admin/requests">{d => <Requests rows={d.rows} />}</Load>;
    case 'widget': return <Load url="/api/v1/admin/widgets">{d => <WidgetAdmin widgets={d.widgets} me={user.id} />}</Load>;
    case 'build': return <Load url="/api/v1/admin/build">{d => <BuildManager {...d} />}</Load>;
    case 'trace': return <TraceVerify />;
    case 'konten': return TYPES[type] ? <Content type={type} /> : <NotFound />;
    default: return <NotFound />;
  }
}

const CONTENT_LABEL = { berita: 'a.nav.news', package: 'a.nav.packages', update: 'a.nav.updates' };

function Content({ type }) {
  const { t } = useLang();
  const openNew = !!useQuery().new;
  return <Load url={`/api/v1/admin/content?type=${type}`}>{d => <ContentAdmin type={type} label={t(CONTENT_LABEL[type])} items={d.items} widgets={d.widgets} openNew={openNew} />}</Load>;
}

const ORDER = { superadmin: 0, admin: 1, member: 2, partner: 3 };

function Users({ rows, gateway, canManage }) {
  const { t } = useLang();
  const { user } = useSession();
  // pending partners first, then by role
  const sorted = [...rows].sort((a, b) => (Number(b.status === 'pending' && b.role === 'partner') - Number(a.status === 'pending' && a.role === 'partner')) || (ORDER[a.role] ?? 9) - (ORDER[b.role] ?? 9));
  return (
    <>
      <div className="page-head"><div><h1>{t('a.nav.users')}</h1><p dangerouslySetInnerHTML={{ __html: t('a.users.lead') + (user.role !== 'superadmin' ? t('a.users.onlySuper') : '') }} /></div></div>
      <PartnerTable rows={sorted} gateway={gateway} canManage={canManage} me={{ id: user.id, role: user.role }} />
    </>
  );
}

function Requests({ rows }) {
  const { lang, t } = useLang();
  return (
    <>
      <div className="page-head"><div><h1>{t('a.req.title')}</h1><p>{t('a.req.lead')}</p></div></div>
      <div className="card" style={{ overflowX: 'auto' }}>
        <table className="table">
          <thead><tr><th>{t('a.colTime')}</th><th>{t('a.colName')}</th><th>{t('a.colCompany')}</th><th>{t('a.colEmail')}</th><th>{t('a.colWidget')}</th></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id}>
                <td className="small">{fmtDateTimeL(lang, r.created_at)}</td>
                <td>{r.name}</td><td>{r.company}</td>
                <td><a href={`mailto:${r.email}`}>{r.email}</a></td>
                <td><Link href={`/widgets/${r.widget_slug}`}>{r.widget_slug}</Link></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={5} className="muted">{t('a.req.none')}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
