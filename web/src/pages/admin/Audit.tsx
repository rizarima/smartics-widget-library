import { ENTITIES, entityLabel } from '@/lib/audit-labels';
import { roleLabel } from '@/lib/i18n';
import Icon from '../../components/Icon';
import { useLang } from '../../components/LangProvider';
import { Load } from '../../components/Page';
import AuditRow from '../../components/admin/AuditRow';
import { Link, SearchForm, useQuery } from '../../router';

export default function Audit() {
  const query = useQuery();
  const f = { entity: query.entity || '', actor: query.actor || '', q: (query.q || '').trim(), page: Math.max(1, parseInt(query.page, 10) || 1) };
  return <Load url={'/api/v1/admin/audit?' + new URLSearchParams({ ...f, page: String(f.page) })}>{d => <Trail {...f} {...d} />}</Load>;
}

function Trail({ entity, actor, q, page, rows, count, pages, people }) {
  const { lang, t } = useLang();
  const link = p => '/admin/audit?' + new URLSearchParams({ ...(entity && { entity }), ...(actor && { actor }), ...(q && { q }), page: String(p) });

  return (
    <>
      <div className="page-head"><div><h1>{t('a.nav.audit')}</h1><p>{t('a.audit.lead')}</p></div></div>
      <div className="card">
        <SearchForm key={[entity, actor, q].join('|')} className="audit-filters" action="/admin/audit">
          <select name="entity" defaultValue={entity} aria-label={t('a.audit.recordType')}><option value="">{t('a.audit.allRecords')}</option>{ENTITIES.map(k => <option key={k} value={k}>{entityLabel(t, k)}</option>)}</select>
          <select name="actor" defaultValue={actor} aria-label={t('a.audit.actor')}><option value="">{t('a.audit.allPeople')}</option>{people.map(p => <option key={p.id} value={p.id}>{p.full_name || p.email} · {roleLabel(t, p.role)}</option>)}</select>
          <input name="q" defaultValue={q} placeholder={t('a.audit.searchPh')} style={{ flex: 1, minWidth: 160 }} />
          <button className="btn btn-sm btn-filled"><Icon name="search" size={16} />{t('a.apply')}</button>
          {(entity || actor || q) && <Link className="btn btn-sm btn-text" href="/admin/audit">{t('a.reset')}</Link>}
        </SearchForm>
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead><tr><th>{t('a.audit.colTime')}</th><th>{t('a.audit.colWho')}</th><th>{t('a.colAction')}</th><th>{t('a.audit.colRecord')}</th></tr></thead>
            <tbody>
              {rows.map(e => <AuditRow key={e.id} e={e} lang={lang} t={t} />)}
              {!rows.length && <tr><td colSpan={4} className="muted">{t('a.audit.none')}</td></tr>}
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
