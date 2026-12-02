import Link from 'next/link';
import Icon from '@/components/Icon';
import AuditRow from '@/components/admin/AuditRow';
import { requireAdmin } from '@/lib/admin';
import { ENTITIES, entityLabel } from '@/lib/audit-labels';
import { roleLabel } from '@/lib/i18n';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';
const PER = 50;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export default async function AuditTrail({ searchParams }) {
  const { db } = await requireAdmin('/admin/audit');
  const { lang, t } = getT();
  const entity = searchParams.entity || '', actor = searchParams.actor || '', q = (searchParams.q || '').trim();
  const page = Math.max(1, parseInt(searchParams.page || '1', 10) || 1);

  let query = db.from('audit_log').select('*', { count: 'exact' }).order('created_at', { ascending: false }).range((page - 1) * PER, page * PER - 1);
  if (entity) query = query.eq('entity', entity);
  if (actor) query = query.eq('actor_id', actor);
  if (q) { const s = q.replace(/[%,()]/g, ' '); query = query.or(`summary.ilike.%${s}%,actor_name.ilike.%${s}%,entity_id.ilike.%${s}%`); }
  const [{ data, count, error }, { data: people }] = await Promise.all([
    query,
    db.from('profiles').select('id, full_name, email, role').neq('role', 'partner').order('full_name'),
  ]);
  const pages = Math.max(1, Math.ceil((count || 0) / PER));
  const link = p => '/admin/audit?' + new URLSearchParams({ ...(entity && { entity }), ...(actor && { actor }), ...(q && { q }), page: String(p) });

  return (
    <>
      <div className="page-head"><div><h1>{t('a.nav.audit')}</h1><p>{t('a.audit.lead')}</p></div></div>
      {error && <div className="notice err" style={{ marginBottom: 12 }}><span dangerouslySetInnerHTML={{ __html: t('a.audit.error', { msg: esc(error.message) }) }} /></div>}
      <div className="card">
        <form className="audit-filters" method="get">
          <select name="entity" defaultValue={entity} aria-label={t('a.audit.recordType')}><option value="">{t('a.audit.allRecords')}</option>{ENTITIES.map(k => <option key={k} value={k}>{entityLabel(t, k)}</option>)}</select>
          <select name="actor" defaultValue={actor} aria-label={t('a.audit.actor')}><option value="">{t('a.audit.allPeople')}</option>{(people || []).map(p => <option key={p.id} value={p.id}>{p.full_name || p.email} · {roleLabel(t, p.role)}</option>)}</select>
          <input name="q" defaultValue={q} placeholder={t('a.audit.searchPh')} style={{ flex: 1, minWidth: 160 }} />
          <button className="btn btn-sm btn-filled"><Icon name="search" size={16} />{t('a.apply')}</button>
          {(entity || actor || q) && <Link className="btn btn-sm btn-text" href="/admin/audit">{t('a.reset')}</Link>}
        </form>
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead><tr><th>{t('a.audit.colTime')}</th><th>{t('a.audit.colWho')}</th><th>{t('a.colAction')}</th><th>{t('a.audit.colRecord')}</th></tr></thead>
            <tbody>
              {(data || []).map(e => <AuditRow key={e.id} e={e} lang={lang} t={t} />)}
              {!data?.length && <tr><td colSpan={4} className="muted">{t('a.audit.none')}</td></tr>}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <div className="actions" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 0 }}>
            <span className="muted small">{t('a.audit.pager', { n: count, p: page, pages })}</span>
            <span className="row-actions">
              {page > 1 && <Link className="btn btn-sm" href={link(page - 1)}>{t('list.prev')}</Link>}
              {page < pages && <Link className="btn btn-sm" href={link(page + 1)}>{t('list.next')}</Link>}
            </span>
          </div>
        )}
      </div>
    </>
  );
}
