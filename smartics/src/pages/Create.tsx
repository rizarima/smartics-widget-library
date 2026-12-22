import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import { useLang } from '@/components/LangProvider';
import { UploadCard, parseWidget } from '@/components/admin/WidgetAdmin';
import { fmtDateTimeL } from '@/lib/i18n';
import { isAdminRole } from '@/lib/roles';
import { deleteDraft, listDrafts, openDraft, publishWidget, saveDraft } from '../shims/api';
import { allWidgets, getWidget, shard } from '../shims/data';
import { getMe } from '../session';
import { setLeaveGuard } from '../router';
import { VERSION } from '../config';

const AUTO = () => 'swl-builder:' + (getMe()?.id || '');
const svgUri = (s: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
type Draft = { id?: string; rev?: string };

export default function Create({ widgets, template, open }: { widgets: any[]; template?: string; open?: string }) {
  const { lang, t } = useLang();
  const frame = useRef<HTMLIFrameElement>(null);
  const swb = () => (frame.current?.contentWindow as any)?.SWB;
  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState<Draft>({});
  const [drafts, setDrafts] = useState<any[] | null>(null);
  const [panel, setPanel] = useState<'' | 'drafts' | 'library' | 'publish'>('');
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState<any>(null);
  const [auto, setAuto] = useState<any>(null);
  const [form, setForm] = useState<any>(null);
  const [busy, start] = useTransition();
  const admin = isAdminRole(getMe()?.role);

  const loadFrame = async () => {
    if (!swb()) return;
    shard('templates.json').then(list => swb().templates(list), () => {});   // extra templates are optional
    try { const a = JSON.parse(localStorage.getItem(AUTO()) || 'null'); if (a?.text) setAuto(a); } catch { /* none */ }
    if (template) await put(() => getWidget(template), {}, false);
    else if (open) await put(() => openDraft(open).then(d => d && { ...d, name: d.name }), null, true);
    setReady(true);
  };

  // keep a copy of unsaved work in this browser, every few seconds
  useEffect(() => {
    if (!ready) return;
    const keep = () => {
      const b = swb();
      if (!b || b.empty() || !b.dirty()) return;
      try { const r = b.result(); localStorage.setItem(AUTO(), JSON.stringify({ text: r.text, name: r.alias, at: new Date().toISOString(), ...draft })); } catch { /* storage full or widget half done */ }
    };
    const timer = setInterval(keep, 8000);
    const bye = (e: BeforeUnloadEvent) => { keep(); if (swb()?.dirty()) { e.preventDefault(); e.returnValue = ''; } };
    addEventListener('beforeunload', bye);
    setLeaveGuard(() => { keep(); return !swb()?.dirty() || confirm(t('mk.leave')); });
    return () => { clearInterval(timer); removeEventListener('beforeunload', bye); setLeaveGuard(null); };
  }, [ready, draft, lang]);

  const dropAuto = () => { try { localStorage.removeItem(AUTO()); } catch { /* ignore */ } setAuto(null); };
  async function put(get: () => Promise<any>, d: Draft | null, isDraft: boolean) {
    if (swb()?.dirty() && !confirm(t('mk.confirmOpen'))) return;
    try {
      const w = await get();
      if (!w?.svg) throw new Error(t('notfound.title'));
      swb().load(w.svg, w.name);
      setDraft(isDraft ? { id: w.id, rev: w.rev } : d || {});
      setPanel(''); setMsg(null);
    } catch (e: any) { setMsg({ err: e.message }); }
  }
  const result = () => {
    const r = swb()?.result();
    if (!r) { setMsg({ err: t('mk.empty') }); return null; }
    return r;
  };
  const showDrafts = () => { setPanel('drafts'); setDrafts(null); listDrafts().then(setDrafts, e => { setDrafts([]); setMsg({ err: e.message }); }); };
  const save = () => start(async () => {
    const r = result();
    if (!r) return;
    const s = await saveDraft({ ...draft, name: r.alias, svg: r.text, preview: r.preview });
    if (!s.ok) return setMsg({ err: s.error });
    setDraft({ id: s.id, rev: s.rev }); swb().markSaved(); dropAuto(); setMsg({ ok: t('mk.saved') });
  });
  const remove = (id: string) => { if (confirm(t('mk.confirmDelete'))) start(async () => { const r = await deleteDraft(id); if (!r.ok) setMsg({ err: r.error }); else if (draft.id === id) setDraft({}); showDrafts(); }); };
  const ask = () => {
    const r = result();
    if (!r) return;
    if (r.errors.length) return setMsg({ err: t('mk.fix') + r.errors.join(' · ') });
    try { const w = parseWidget({ name: r.alias + '.svg' }, r.text, t); setForm({ ...w, preview_svg: r.preview || w.preview_svg }); setPanel('publish'); setMsg(null); } catch (e: any) { setMsg({ err: e.message }); }
  };
  const publish = () => start(async () => {
    const r = await publishWidget(form);
    if (!r.ok) return setMsg({ err: r.error });
    swb().markSaved(); dropAuto(); setPanel('');
    setMsg({ ok: t(r.waiting ? 'mk.waiting' : 'mk.published', { name: form.name }), slug: r.waiting ? '' : form.slug });
  });
  const shown = useMemo(() => widgets.filter(w => !q || w.name.toLowerCase().includes(q.toLowerCase())).slice(0, 60), [widgets, q]);
  const known = useMemo(() => new Set(widgets.map(w => w.slug)), [widgets]);

  return (
    <div className="mk">
      <div className="page-head"><div><h1>{t('nav.create')}</h1><p>{t('mk.lead')}</p></div>
        <div className="actions" style={{ margin: 0 }}>
          <button className="btn btn-text" onClick={showDrafts}><Icon name="edit" size={18} />{t('mk.drafts')}</button>
          <button className="btn btn-text" onClick={() => setPanel('library')}><Icon name="widgets" size={18} />{t('mk.fromLib')}</button>
          <button className="btn btn-tonal" disabled={busy || !ready} onClick={save}><Icon name="check" size={18} />{busy ? t('a.saving') : t('mk.saveDraft')}</button>
          <button className="btn btn-filled" disabled={busy || !ready} onClick={ask}><Icon name="upload" size={18} />{t('mk.publish')}</button>
        </div>
      </div>
      {msg && !panel && <div className={'notice ' + (msg.err ? 'err' : 'ok')} role="status"><span style={{ flex: 1 }}>{msg.err || msg.ok}</span>{msg.slug && <Link className="btn btn-sm" href={`/widgets/${msg.slug}`}>{t('mk.view')}</Link>}<button className="btn btn-text btn-icon btn-sm" aria-label={t('cancel')} onClick={() => setMsg(null)}><Icon name="close" size={16} /></button></div>}
      {auto && <div className="notice warn"><span style={{ flex: 1 }}>{t('mk.restore', { d: fmtDateTimeL(lang, auto.at) })}</span><button className="btn btn-sm btn-filled" onClick={() => { swb().load(auto.text, auto.name); setDraft(auto.id ? { id: auto.id, rev: auto.rev } : {}); setAuto(null); }}>{t('mk.continue')}</button><button className="btn btn-sm" onClick={dropAuto}>{t('mk.drop')}</button></div>}
      <iframe ref={frame} title={t('nav.create')} src={`builder/index.html?v=${VERSION}`} onLoad={loadFrame} />

      {panel && (
        <div className="backdrop" onClick={e => e.target === e.currentTarget && setPanel('')}>
          <div className="modal wide" role="dialog" aria-modal="true">
            <h2>{t(panel === 'drafts' ? 'mk.drafts' : panel === 'library' ? 'mk.fromLib' : 'mk.publish')}</h2>
            {msg?.err && <div className="notice err" style={{ marginBottom: 12 }}>{msg.err}</div>}
            {panel === 'drafts' && (!drafts ? <p className="muted">…</p> : !drafts.length ? <p className="muted">{t('mk.noDrafts')}</p> : (
              <div className="wgrid">{drafts.map(d => (
                <div key={d.id} className="wcard">
                  <button className="mk-pick" onClick={() => put(() => openDraft(d.id), null, true)}><span className="wthumb">{d.preview && <img src={svgUri(d.preview)} alt="" />}</span><b>{d.name}</b><span className="muted small">{fmtDateTimeL(lang, d.updated_at)}</span></button>
                  <button className="btn btn-sm btn-text btn-danger" disabled={busy} onClick={() => remove(d.id)}><Icon name="delete" size={16} />{t('a.delete')}</button>
                </div>
              ))}</div>
            ))}
            {panel === 'library' && <>
              <div className="search" style={{ marginBottom: 12 }}><Icon name="search" size={18} /><input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={t('search.widgetPh')} aria-label={t('search.widget')} /></div>
              <div className="wgrid">{shown.map(w => <div key={w.slug} className="wcard"><button className="mk-pick" onClick={() => put(() => getWidget(w.slug), {}, false)}><span className="wthumb"><img src={w.thumb} alt="" /></span><b>{w.name}</b></button></div>)}</div>
            </>}
            {panel === 'publish' && form && <>
              {!admin && <div className="notice" style={{ marginBottom: 12 }}>{t('mk.reviewNote')}</div>}
              <UploadCard w={form} replaces={known.has(form.slug)} onChange={(p: any) => setForm({ ...form, ...p })} onRemove={() => setPanel('')} />
            </>}
            <div className="actions" style={{ marginBottom: 0 }}>
              {panel === 'publish' && <button className="btn btn-filled" disabled={busy} onClick={publish}><Icon name="check" size={18} />{busy ? t('a.saving') : t(admin ? 'mk.publishNow' : 'mk.sendReview')}</button>}
              <button className="btn btn-text" onClick={() => setPanel('')}>{t('cancel')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
export const createData = async () => (await allWidgets()).map(({ slug, name, thumb }) => ({ slug, name, thumb }));
