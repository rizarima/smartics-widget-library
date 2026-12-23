import { TYPES, itemTitle } from '@/lib/content-types';
import { fmtDateL } from '@/lib/i18n';
import { localizePost, localizeWidget, templateName } from '@/lib/i18n-data';
import { OWNER_NAME } from '@/lib/site';
import Icon from '../components/Icon';
import { useLang } from '../components/LangProvider';
import { Load, useTitle } from '../components/Page';
import PostCard from '../components/PostCard';
import RichText from '../components/RichText';
import WidgetCard from '../components/WidgetCard';
import { Link } from '../router';
import { useSession } from '../session';

// news, packages and updates share these two pages; type is berita, package or update
export function PostList({ type }: { type: string }) {
  const { t } = useLang();
  useTitle(t(`type.${type}.label`));
  return <Load url={`/api/v1/content?type=${type}`}>{d => <List type={type} rows={d.items} />}</Load>;
}

function List({ type, rows }) {
  const t = TYPES[type];
  const { lang, t: tr } = useLang();
  const items = rows.map(x => localizePost(x, lang));
  return (
    <>
      <div className="page-head">
        <div><h1 style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="tone tone-blue"><Icon name={t.icon} size={24} /></span>{tr(`type.${type}.title`)}</h1><p>{tr(`type.${type}.desc`)}</p></div>
      </div>
      {items.length ? <div className="posts">{items.map(x => <PostCard key={x.id} type={type} item={x} lang={lang} />)}</div> : <div className="card muted">{tr(`type.${type}.none`)}</div>}
    </>
  );
}

export function PostDetail({ type, id }: { type: string; id: string }) {
  return <Load url={`/api/v1/content-item?type=${type}&id=${encodeURIComponent(id)}`}>{d => <Detail type={type} raw={d.item} widgets={d.widgets} />}</Load>;
}

function Detail({ type, raw, widgets }) {
  const t = TYPES[type];
  const { lang, t: tr } = useLang();
  const { isAdmin } = useSession();
  const x = localizePost(raw, lang);
  useTitle(itemTitle(x));
  return (
    <>
      <article className="article">
        <Link href={`/${type}`} className="back"><Icon name="back" size={18} />{tr(`type.${type}.all`)}</Link>
        <div className="card" style={{ padding: 28 }}>
          <div className="chips" style={{ marginBottom: 10 }}>
            <span className="chip primary"><Icon name={t.icon} size={14} />{tr(`type.${type}.label`)}</span>
            <span className="chip"><Icon name="calendar" size={14} />{fmtDateL(lang, x.date)}</span>
            {x.version && <span className="chip">{tr('post.version', { v: x.version })}</span>}
            {x.template && <span className="chip t2">{templateName(lang, x.template)}</span>}
            {isAdmin && <span className="chip"><Icon name="person" size={13} />{x.created_by_name || OWNER_NAME}</span>}
          </div>
          <h1>{itemTitle(x)}</h1>
          {x.description && <p className="muted" style={{ fontSize: 17, marginTop: 0 }}>{x.description}</p>}
          {x.image_url && <img className="cover" src={x.image_url} alt="" />}
          <RichText text={x.body} />
        </div>
      </article>
      {widgets.length > 0 && (
        <section style={{ marginTop: 28 }}>
          <div className="section-head"><h2><Icon name="widgets" />{tr('post.inPackage', { n: widgets.length })}</h2></div>
          <div className="wgrid">{widgets.map(w => <WidgetCard key={w.slug} w={localizeWidget(w, lang)} lang={lang} />)}</div>
        </section>
      )}
    </>
  );
}
