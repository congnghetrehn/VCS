// Trang danh sách faceplate — @vcs/web (P6.4.5 HM-04): mọi thiết bị có
// template lõi + pid/group, trạng thái chỉ-đọc/lệnh được, mở popup.
import { useEffect, useState } from 'react';
import type { ResolvedFaceplate } from '@vcs/hmi';
import type { Diagnostic } from '@vcs/schemas';
import { fetchFaceplates } from '../api/faceplates.js';
import { FaceplatePopup } from '../components/FaceplatePopup.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { Alert } from '../ui/Alert.js';
import { buttonClassName } from '../ui/Button.js';
import { inputClassName } from '../ui/Field.js';

export default function HmiFaceplatesView(props: RouteViewProps) {
  const lang = props.lang;
  const projectId = props.projectId ?? '';
  const [faceplates, setFaceplates] = useState<ResolvedFaceplate[] | null>(null);
  const [errors, setErrors] = useState<Diagnostic[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchFaceplates()
      .then((r) => {
        if (!alive) return;
        setFaceplates(r.faceplates);
        setErrors(r.errors);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      });
    return () => { alive = false; };
  }, []);

  const shown = (faceplates ?? []).filter((f) => {
    const q = filter.trim().toLowerCase();
    return q === '' || f.equipmentId.toLowerCase().includes(q)
      || f.model.toLowerCase().includes(q) || f.kind.includes(q);
  });

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="hmi-faceplates-view">
      <h1 data-route-focus className="text-xl font-bold">{t(lang, 'hmi.faceplate.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t(lang, 'hmi.faceplate.subtitle')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={buttonClassName()} onClick={() => { props.navigate(`/p/${projectId}/hmi/screens`); }}>
          {t(lang, 'hmi.ws.title')}
        </button>
        <button type="button" className={buttonClassName()} onClick={() => { props.navigate(`/p/${projectId}/hmi/trends`); }}>
          {t(lang, 'hmi.trend.title')}
        </button>
        <button type="button" className={buttonClassName()} onClick={() => { props.navigate(`/p/${projectId}/hmi/operator-log`); }}>
          {t(lang, 'hmi.ws.operatorLog')}
        </button>
      </div>
      <label className="mt-4 flex max-w-sm flex-col gap-1 text-sm">
        {t(lang, 'hmi.faceplate.search')}
        <input
          className={inputClassName}
          data-testid="faceplate-search"
          value={filter}
          onChange={(e) => { setFilter(e.target.value); }}
        />
      </label>
      {error !== null && <div className="mt-3"><Alert level="error" lang={lang} code="HMI-E009">{error}</Alert></div>}
      {errors.length > 0 && (
        <div className="mt-3" data-testid="faceplate-errors">
          <Alert level="warning" lang={lang}>
            {errors.map((e) => `${e.code}: ${e.message}`).join(' · ')}
          </Alert>
        </div>
      )}
      {faceplates === null && error === null && <p className="mt-4">{t(lang, 'hmi.faceplate.loading')}</p>}
      {faceplates !== null && shown.length === 0 && (
        <p className="mt-4" data-testid="faceplate-empty">{t(lang, 'hmi.faceplate.empty')}</p>
      )}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((f) => (
          <article key={f.equipmentId} className="rounded border border-line bg-surface p-3" data-testid={`faceplate-card-${f.equipmentId}`}>
            <h2 className="font-bold">{f.title}</h2>
            <p className="text-sm text-muted">{f.equipmentId} · {f.model} · {f.templateTitle[lang]}</p>
            <p className="mt-1 text-sm" data-testid={`faceplate-card-state-${f.equipmentId}`}>
              {f.readOnly ? t(lang, 'hmi.faceplate.readOnlyShort') : t(lang, 'hmi.faceplate.operable')}
            </p>
            <button
              type="button"
              className={`${buttonClassName()} mt-2`}
              data-testid={`faceplate-open-${f.equipmentId}`}
              onClick={() => { setOpenId(f.equipmentId); }}
            >
              {t(lang, 'hmi.faceplate.open')}
            </button>
          </article>
        ))}
      </div>
      {openId !== null && (
        <FaceplatePopup
          equipmentId={openId}
          lang={lang}
          projectId={projectId}
          navigate={props.navigate}
          onClose={() => { setOpenId(null); }}
        />
      )}
    </section>
  );
}
