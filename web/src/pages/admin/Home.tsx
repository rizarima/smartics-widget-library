import { actionLabel } from '@/lib/audit-labels';
import { fmtDateTimeL } from '@/lib/i18n';
import Icon from '../../components/Icon';
import { useLang } from '../../components/LangProvider';
import { Load } from '../../components/Page';
import { Link } from '../../router';

export default function AdminHome() {
  return <Load url="/api/v1/admin/home">{d => <Summary {...d} />}</Load>;
}

function Summary({ pending, partners, requests, downloads, widgets, recent, activity }) {
  const { lang, t } = useLang();
  const cards = [
    ['/admin/partner', 'hourglass', 'tone-amber', pending, t('a.home.pending')],
    ['/admin/partner', 'person', 'tone-teal', partners, t('a.home.partners')],
    ['/admin/request', 'chat', 'tone-purple', requests, t('a.home.requests')],
    ['/admin/widget', 'download', 'tone-blue', downloads, t('a.home.downloads')],
    ['/admin/widget', 'widgets', 'tone-slate', widgets, t('a.home.widgets')],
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
          {recent.length ? <ul className="feed">{recent.map((d, i) => <li key={i}><Link href={`/widgets/${d.widget_slug}`}><span><b>{d.widget_slug}</b><span className="meta">{fmtDateTimeL(lang, d.created_at)}</span></span></Link></li>)}</ul> : <p className="muted">{t('a.home.noDl')}</p>}
        </div>
      </div>
      <div className="card" style={{ marginTop: 18 }}>
        <div className="section-head"><h2><Icon name="audit" />{t('a.home.activity')}</h2><Link className="link-more" href="/admin/audit">{t('a.home.seeAudit')}<Icon name="arrow" size={16} /></Link></div>
        {activity.length ? <ul className="feed">{activity.map(a => <li key={a.id}><Link href="/admin/audit"><span><b>{a.actor_name || t('a.system')}</b> · {actionLabel(t, a.action)}{a.summary ? `: ${a.summary}` : ''}<span className="meta">{fmtDateTimeL(lang, a.created_at, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' })}</span></span></Link></li>)}</ul> : <p className="muted">{t('a.home.noActivity')}</p>}
      </div>
    </>
  );
}
