import Link from 'next/link';
import Icon from '@/components/Icon';
import { requireAdmin } from '@/lib/admin';
import { allWidgets } from '@/lib/data';
import { actionLabel } from '@/lib/audit-labels';
import { getT } from '@/lib/lang';
import { fmtDateTimeL } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

export default async function AdminHome() {
  const { db } = await requireAdmin();
  const { lang, t } = getT();
  const count = async (t: string, f?: (q: any) => any) => { let q = db.from(t).select('*', { count: 'exact', head: true }); if (f) q = f(q); return (await q).count || 0; };
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const [pending, partners, requests, downloads, widgets, recent, activity] = await Promise.all([
    count('profiles', q => q.eq('role', 'partner').eq('status', 'pending')),
    count('profiles', q => q.eq('role', 'partner').eq('status', 'approved')),
    count('widget_requests', q => q.gte('created_at', since)),
    count('downloads', q => q.gte('created_at', since)),
    allWidgets(),
    db.from('downloads').select('widget_slug, created_at').order('created_at', { ascending: false }).limit(8),
    db.from('audit_log').select('id, created_at, actor_name, action, summary').order('created_at', { ascending: false }).limit(8),
  ]);
  const cards = [
    ['/admin/partner', 'hourglass', 'tone-amber', pending, t('a.home.pending')],
    ['/admin/partner', 'person', 'tone-teal', partners, t('a.home.partners')],
    ['/admin/request', 'chat', 'tone-purple', requests, t('a.home.requests')],
    ['/admin/widget', 'download', 'tone-blue', downloads, t('a.home.downloads')],
    ['/admin/widget', 'widgets', 'tone-slate', widgets.length, t('a.home.widgets')],
  ];
  return (
    <>
      <div className="page-head"><div><h1>{t('a.home.title')}</h1><p>{t('a.home.lead')}</p></div></div>
      <div className="stats">{cards.map(([h, i, t, n, l]) => <Link key={l} href={h} className="stat"><span className={'tone ' + t}><Icon name={i} size={24} /></span><span><b>{n}</b><span>{l}</span></span></Link>)}</div>
      <div className="grid cols-2">
        <div className="card">
          <div className="section-head"><h2><Icon name="add" />{t('a.home.quick')}</h2></div>
          <div className="actions" style={{ margin: 0 }}>
            <Link className="btn btn-tonal" href="/admin/konten/berita?new=1"><Icon name="news" size={18} />{t('a.home.newNews')}</Link>
            <Link className="btn btn-tonal" href="/admin/konten/package?new=1"><Icon name="package" size={18} />{t('a.home.newPackage')}</Link>
            <Link className="btn btn-tonal" href="/admin/konten/update?new=1"><Icon name="update" size={18} />{t('a.home.newUpdate')}</Link>
            <Link className="btn btn-tonal" href="/admin/widget"><Icon name="upload" size={18} />{t('a.home.upload')}</Link>
          </div>
        </div>
        <div className="card">
          <div className="section-head"><h2><Icon name="download" />{t('a.home.recentDl')}</h2></div>
          {recent.data?.length ? <ul className="feed">{recent.data.map((d, i) => <li key={i}><Link href={`/widgets/${d.widget_slug}`}><span><b>{d.widget_slug}</b><span className="meta">{fmtDateTimeL(lang, d.created_at)}</span></span></Link></li>)}</ul> : <p className="muted">{t('a.home.noDl')}</p>}
        </div>
      </div>
      <div className="card" style={{ marginTop: 18 }}>
        <div className="section-head"><h2><Icon name="audit" />{t('a.home.activity')}</h2><Link className="link-more" href="/admin/audit">{t('a.home.seeAudit')}<Icon name="arrow" size={16} /></Link></div>
        {activity.data?.length ? <ul className="feed">{activity.data.map(a => <li key={a.id}><Link href="/admin/audit"><span><b>{a.actor_name || t('a.system')}</b> · {actionLabel(t, a.action)}{a.summary ? `: ${a.summary}` : ''}<span className="meta">{fmtDateTimeL(lang, a.created_at, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' })}</span></span></Link></li>)}</ul> : <p className="muted">{t('a.home.noActivity')}</p>}
      </div>
    </>
  );
}
