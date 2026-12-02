import { requireAdmin } from '@/lib/admin';
import Link from 'next/link';
import { getT } from '@/lib/lang';
import { fmtDateTimeL } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

export default async function Requests() {
  const { db } = await requireAdmin('/admin/request');
  const { lang, t } = getT();
  const { data } = await db.from('widget_requests').select('*').order('created_at', { ascending: false }).limit(300);
  return (
    <>
      <div className="page-head"><div><h1>{t('a.req.title')}</h1><p>{t('a.req.lead')}</p></div></div>
      <div className="card" style={{ overflowX: 'auto' }}>
        <table className="table">
          <thead><tr><th>{t('a.colTime')}</th><th>{t('a.colName')}</th><th>{t('a.colCompany')}</th><th>{t('a.colEmail')}</th><th>{t('a.colWidget')}</th></tr></thead>
          <tbody>
            {(data || []).map(r => (
              <tr key={r.id}>
                <td className="small">{fmtDateTimeL(lang, r.created_at)}</td>
                <td>{r.name}</td><td>{r.company}</td>
                <td><a href={`mailto:${r.email}`}>{r.email}</a></td>
                <td><Link href={`/widgets/${r.widget_slug}`}>{r.widget_slug}</Link></td>
              </tr>
            ))}
            {!data?.length && <tr><td colSpan={5} className="muted">{t('a.req.none')}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
