// Checklist cổng + form ký lite + delta wizard — @vcs/web
// (M6 §9.8, P6.3.8 Q2–Q3=A): dùng chung F2/F3. Ký lite hiển thị
// statement + content hash + cảnh báo không phải PKI pháp lý.
import { useCallback, useEffect, useState } from 'react';
import {
  createFatDelta,
  fetchFatGate,
  signFatSession,
  type FatGateDto,
  type FatSessionDetailDto,
} from '../api/fat.js';
import { t, type Lang } from '../i18n/index.js';
import { fatInputCls as inputCls, snapshotSteps } from './fat-shared.js';
import { Alert } from '../ui/Alert.js';
import { Button } from '../ui/Button.js';

interface Props {
  lang: Lang;
  detail: FatSessionDetailDto;
  role: string | null;
  projectId: string | null;
  navigate: (path: string) => void;
  onChanged: () => Promise<void>;
}

function GateChecklist({ lang, gate, title }: { lang: Lang; gate: FatGateDto | null; title: string }) {
  if (gate === null) return null;
  return (
    <div data-testid={`fat-gate-${gate.target}`}>
      <h4 className="font-medium">
        {title}: {gate.ok ? `✔ ${t(lang, 'fat.gate.ok')}` : `✘ ${t(lang, 'fat.gate.notOk')}`}
      </h4>
      <ul>
        {gate.items.map((item) => (
          <li key={item.id}>
            {item.ok ? '✔' : '✘'} {item.id}
            {item.diagnostics.map((d, i) => (
              <span key={i} className="block text-muted">{d.code}: {d.message}</span>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function FatGateSign({ lang, detail, role, projectId, navigate, onChanged }: Props) {
  const [gateComplete, setGateComplete] = useState<FatGateDto | null>(null);
  const [gateSign, setGateSign] = useState<FatGateDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [signName, setSignName] = useState('');
  const [signCompany, setSignCompany] = useState('');
  const [deltaBaseline, setDeltaBaseline] = useState('');
  const [impact, setImpact] = useState<Set<string>>(new Set());
  const steps = snapshotSteps(detail);
  const canSign = role === 'engineer' || role === 'witness';
  const canDelta = role === 'engineer';

  const reloadGate = useCallback(async () => {
    try {
      const [complete, sign] = await Promise.all([
        fetchFatGate(detail.id, 'complete'),
        fetchFatGate(detail.id, 'sign'),
      ]);
      setGateComplete(complete);
      setGateSign(sign);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [detail.id, detail.state, detail.results.length, detail.witnessConfirmations.length, detail.signatures.length]);

  useEffect(() => {
    void reloadGate();
  }, [reloadGate]);

  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    try {
      await action();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3 lg:grid-cols-2" data-testid="fat-gate-sign-panel">
      <div className="rounded border border-line p-3">
        <h3 className="font-semibold">{t(lang, 'fat.gate.title')}</h3>
        {notice !== null && <p data-testid="fat-sign-notice">{notice}</p>}
        {error !== null && <Alert level="error" lang={lang}>{error}</Alert>}
        <GateChecklist lang={lang} gate={gateComplete} title={t(lang, 'fat.gate.complete')} />
        <GateChecklist lang={lang} gate={gateSign} title={t(lang, 'fat.gate.sign')} />
        {gateSign?.contentHash !== undefined && (
          <p className="break-all text-muted">
            {t(lang, 'fat.sign.contentHash')}: {gateSign.contentHash}
          </p>
        )}
      </div>

      <div className="rounded border border-line p-3">
        <h3 className="font-semibold">{t(lang, 'fat.sign.title')}</h3>
        <p className="text-muted">{t(lang, 'fat.sign.liteNote')}</p>
        {gateSign?.statement !== undefined && (
          <p className="text-muted">
            {t(lang, 'fat.sign.statement')} v{gateSign.statementVersion ?? '?'}: {gateSign.statement}
          </p>
        )}
        <ul>
          {detail.signatures.map((s) => (
            <li key={s.id} className="text-muted">
              {s.role}: {s.name}{s.company !== undefined ? ` (${s.company})` : ''} · {s.at}
              {s.current ? ' · current' : ''}
              {s.contentHash !== undefined ? ` · ${s.contentHash.slice(0, 12)}…` : ''}
            </li>
          ))}
        </ul>
        {detail.state === 'signed' || detail.state === 'closed' ? (
          <p data-testid="fat-signed">{t(lang, 'fat.sign.signed')}</p>
        ) : canSign && detail.state === 'completed' ? (
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1">
              {t(lang, 'fat.sign.name')} ({role})
              <input data-testid="fat-sign-name" className={inputCls} value={signName}
                onChange={(e) => { setSignName(e.target.value); }} />
            </label>
            <label className="flex flex-col gap-1">
              {t(lang, 'fat.sign.company')}
              <input data-testid="fat-sign-company" className={inputCls} value={signCompany}
                onChange={(e) => { setSignCompany(e.target.value); }} />
            </label>
            <Button data-testid="fat-sign-submit" 
              disabled={busy || signName.trim() === ''}
              onClick={() => {
                void run(async () => {
                  const signed = await signFatSession(detail.id, {
                    name: signName,
                    ...(signCompany.trim() !== '' ? { company: signCompany } : {}),
                    ...(gateSign?.statementVersion !== undefined
                      ? { statementVersion: gateSign.statementVersion }
                      : {}),
                  });
                  setNotice(signed.signed ? t(lang, 'fat.sign.signed') : t(lang, 'fat.sign.waiting'));
                  await onChanged();
                  await reloadGate();
                });
              }}>
              {t(lang, 'fat.sign.submit')}
            </Button>
          </div>
        ) : null}
      </div>

      {canDelta && ['completed', 'signed', 'closed'].includes(detail.state) && (
        <div className="rounded border border-line p-3 lg:col-span-2" data-testid="fat-delta-wizard">
          <h3 className="font-semibold">{t(lang, 'fat.delta.title')}</h3>
          <label className="flex flex-col gap-1">
            {t(lang, 'fat.delta.baseline')}
            <input data-testid="fat-delta-baseline" className={inputCls} value={deltaBaseline}
              onChange={(e) => { setDeltaBaseline(e.target.value); }} />
          </label>
          <fieldset className="mt-2">
            <legend>{t(lang, 'fat.delta.impact')}</legend>
            <div className="flex flex-wrap gap-3">
              {steps.map((s) => (
                <label key={s.id} className="flex min-h-11 items-center gap-1">
                  <input type="checkbox" data-testid={`fat-delta-impact-${s.id}`}
                    checked={impact.has(s.id)}
                    onChange={(e) => {
                      setImpact((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(s.id);
                        else next.delete(s.id);
                        return next;
                      });
                    }} />
                  {s.id} {s.title}
                </label>
              ))}
            </div>
          </fieldset>
          <Button data-testid="fat-delta-create"  disabled={busy}
            onClick={() => {
              void run(async () => {
                const delta = await createFatDelta(detail.id, {
                  ...(deltaBaseline.trim() !== '' ? { baselineId: deltaBaseline } : {}),
                  ...(impact.size > 0 ? { impactStepIds: [...impact] } : {}),
                });
                setNotice(
                  `delta ${delta.session.id}: ${delta.selectedStepIds.join(', ')}`,
                );
                await onChanged();
                if (projectId !== null) {
                  navigate(`/p/${projectId}/fat/sessions/${delta.session.id}`);
                }
              });
            }}>
            {t(lang, 'fat.delta.create')}
          </Button>
        </div>
      )}
    </div>
  );
}
