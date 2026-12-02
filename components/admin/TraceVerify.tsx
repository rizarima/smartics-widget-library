'use client';
import { useRef, useState } from 'react';
import Icon from '../Icon';
import { traceWatermark } from '@/lib/build-actions';
import { useLang } from '../LangProvider';
import { fmtDateTimeL } from '@/lib/i18n';

export default function TraceVerify() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [err, setErr] = useState('');
  const inputRef = useRef(null);
  const { lang, t } = useLang();
  const fmtDate = d => fmtDateTimeL(lang, d);

  async function scan(file) {
    setErr(''); setResult(null);
    if (!file) return;
    if (!/\.svg$/i.test(file.name)) { setErr(t('a.trace.onlySvg')); return; }
    setBusy(true);
    try {
      const text = await file.text();
      const r = await traceWatermark(text);
      if (!r.ok) setErr(r.error); else setResult(r);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <>
      <div className="page-head"><div><h1>{t('a.trace.title')}</h1><p>{t('a.trace.lead')}</p></div></div>
      {err && <div className="notice err" style={{ marginBottom: 14 }}>{err}</div>}

      <div className="card" style={{ marginBottom: 20 }}>
        <div
          onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); scan(e.dataTransfer.files?.[0]); }}
          onClick={() => inputRef.current?.click()}
          className="card-flat"
          style={{ border: '2px dashed var(--outline)', textAlign: 'center', padding: 36, cursor: 'pointer' }}
        >
          <Icon name="upload" size={28} />
          <p style={{ margin: '8px 0 0' }}>{busy ? t('a.trace.scanning') : t('a.trace.drop')}</p>
          <input ref={inputRef} type="file" accept=".svg,image/svg+xml" hidden onChange={e => scan(e.target.files?.[0])} />
        </div>
      </div>

      {result && (
        <div className="card">
          {!result.found && <div className="notice warn"><Icon name="warning" size={18} />{t('a.trace.notFound')}</div>}
          {result.found && !result.valid && <div className="notice err"><Icon name="warning" size={18} />{t('a.trace.invalid')}</div>}
          {result.found && result.valid && !result.matched && <div className="notice warn"><Icon name="warning" size={18} />{t('a.trace.unmatched', { id: result.watermarkId })}</div>}
          {result.found && result.valid && result.matched && (
            <>
              <div className="notice err" style={{ marginBottom: 16 }}><Icon name="warning" size={18} />{t('a.trace.identified')}</div>
              <table className="table">
                <tbody>
                  <tr><th>{t('a.build.colPartner')}</th><td>{result.build.partner_name} ({result.build.partner_unique_id})</td></tr>
                  <tr><th>{t('a.colPackage')}</th><td>{result.build.package_name || '-'}</td></tr>
                  <tr><th>{t('a.trace.count')}</th><td>{result.build.widget_count}</td></tr>
                  <tr><th>{t('a.trace.date')}</th><td>{fmtDate(result.build.built_at)}</td></tr>
                  <tr><th>{t('a.trace.by')}</th><td>{result.build.built_by_name}</td></tr>
                  <tr><th>Watermark ID</th><td><code>{result.watermarkId}</code></td></tr>
                </tbody>
              </table>
              <p className="muted small" style={{ marginTop: 14 }}>{t('a.trace.advice')}</p>
            </>
          )}
        </div>
      )}
    </>
  );
}
