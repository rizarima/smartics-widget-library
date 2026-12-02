import Icon from '@/components/Icon';
import AdminNav from '@/components/admin/AdminNav';
import { requireAdmin } from '@/lib/admin';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';
export function generateMetadata() {
  const { t } = getT();
  return { title: t('a.title') };
}

export default async function AdminLayout({ children }) {
  const { db, reason } = await requireAdmin();
  const { t } = getT();
  if (!db) {
    return (
      <div className="auth"><div className="card">
        <div className="auth-icon"><Icon name="admin" size={26} /></div>
        <h1>{t('a.gateTitle')}</h1>
        <p className="muted">{t(reason === 'nodb' ? 'a.gateNoDb' : 'a.gateNoRole')}</p>
      </div></div>
    );
  }
  const { count } = await db.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'pending').eq('role', 'partner');
  return (
    <div className="admin">
      <AdminNav pending={count || 0} />
      <div>{children}</div>
    </div>
  );
}
