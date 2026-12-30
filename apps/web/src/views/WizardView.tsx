// Wizard tạo dự án 5 bước `/projects/new` — @vcs/web (M6 §6.1, P6.0.5):
// (1) tên/id/ngôn ngữ/seed/step (2) trống/I/O list/mẫu examples
// (3) controller chỉ demo-loopback|none + ghi chú (mẫu giữ controller
// mẫu) (4) pack chưa bật trong wizard, bật sau ở Thư viện (OQ-693)
// (5) xem lại → tạo + mở.

import { useRef, useState } from 'react';
import { createProject, openProject } from '../api/workspace.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { Wizard } from '../ui/Wizard.js';
import {
  WIZARD_DEFAULT,
  isSampleTemplate,
  validateWizardBasics,
  wizardNextRoute,
  wizardToCreateBody,
  type WizardState,
} from './wizard-core.js';
import { Alert } from '../ui/Alert.js';
import { inputClassName } from '../ui/Field.js';
import { useDirtyGuard } from '../router/router-react.js';

const SAMPLES = ['hello-tags', 'motor-interlock', 'crusher-sequence'] as const;

export default function WizardView({ lang, navigate }: RouteViewProps) {
  const [state, setState] = useState<WizardState>(WIZARD_DEFAULT);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Dirty guard (OQ-712): wizard đã sửa khác mặc định mà chưa tạo
  // xong → rời màn phải hỏi; tạo xong tự điều hướng không bị chặn.
  const finishedRef = useRef(false);
  useDirtyGuard(
    'project-wizard',
    () => !finishedRef.current && JSON.stringify(state) !== JSON.stringify(WIZARD_DEFAULT),
  );
  const basicsErrors = validateWizardBasics(state);
  const set = (partial: Partial<WizardState>): void => {
    setState((s) => ({ ...s, ...partial }));
  };

  const finish = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const body = wizardToCreateBody(state);
      await createProject(body);
      await openProject(body.id);
      finishedRef.current = true;
      navigate(wizardNextRoute(state));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const inputCls = `${inputClassName} mt-1 w-full`;
  const radioCls = 'flex min-h-11 items-center gap-2';

  return (
    <section className="mx-auto max-w-3xl px-4 py-6" data-testid="project-wizard">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, 'wizard.title')}
      </h1>
      {error !== null && (
        <Alert level="error" lang={lang} testId="wizard-error">
          {error}
        </Alert>
      )}
      <div className="mt-4">
        <Wizard
          lang={lang}
          onCancel={() => {
            navigate('/');
          }}
          onFinish={() => {
            if (!busy) void finish();
          }}
          steps={[
            {
              id: 'basics',
              title: t(lang, 'wizard.step.basics'),
              validate: () => basicsErrors.length === 0,
              content: (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label>
                    {t(lang, 'wizard.id')}
                    <input
                      data-testid="wizard-id"
                      className={inputCls}
                      value={state.id}
                      onChange={(e) => {
                        set({ id: e.target.value });
                      }}
                    />
                  </label>
                  <label>
                    {t(lang, 'wizard.name')}
                    <input
                      data-testid="wizard-name"
                      className={inputCls}
                      value={state.name}
                      onChange={(e) => {
                        set({ name: e.target.value });
                      }}
                    />
                  </label>
                  <label>
                    {t(lang, 'wizard.language')}
                    <select
                      data-testid="wizard-language"
                      className={inputCls}
                      value={state.language}
                      onChange={(e) => {
                        set({ language: e.target.value === 'en' ? 'en' : 'vi' });
                      }}
                    >
                      <option value="vi">Tiếng Việt</option>
                      <option value="en">English</option>
                    </select>
                  </label>
                  <label>
                    {t(lang, 'wizard.seed')}
                    <input
                      data-testid="wizard-seed"
                      type="number"
                      className={inputCls}
                      value={state.seed}
                      onChange={(e) => {
                        set({ seed: Number(e.target.value) });
                      }}
                    />
                  </label>
                  <label>
                    {t(lang, 'wizard.stepMs')}
                    <input
                      data-testid="wizard-step-ms"
                      type="number"
                      min={1}
                      className={inputCls}
                      value={state.stepMs}
                      onChange={(e) => {
                        set({ stepMs: Number(e.target.value) });
                      }}
                    />
                  </label>
                  <label>
                    {t(lang, 'wizard.plcScanMs')}
                    <input
                      data-testid="wizard-plc-scan-ms"
                      type="number"
                      min={1}
                      className={inputCls}
                      value={state.plcScanMs}
                      onChange={(e) => {
                        set({ plcScanMs: Number(e.target.value) });
                      }}
                    />
                  </label>
                  {basicsErrors.length > 0 && (state.id !== '' || state.name !== '') && (
                    <ul className="font-semibold text-notice-error-fg sm:col-span-2" data-testid="wizard-basics-errors">
                      {basicsErrors.map((key) => (
                        <li key={key}>{t(lang, key)}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ),
            },
            {
              id: 'template',
              title: t(lang, 'wizard.step.template'),
              content: (
                <fieldset>
                  <legend className="sr-only">{t(lang, 'wizard.step.template')}</legend>
                  <label className={radioCls}>
                    <input
                      type="radio"
                      name="wizard-template"
                      data-testid="wizard-template-empty"
                      checked={state.template === 'empty'}
                      onChange={() => {
                        set({ template: 'empty' });
                      }}
                    />
                    {t(lang, 'wizard.template.empty')}
                  </label>
                  <label className={radioCls}>
                    <input
                      type="radio"
                      name="wizard-template"
                      data-testid="wizard-template-io-list"
                      checked={state.template === 'io-list'}
                      onChange={() => {
                        set({ template: 'io-list' });
                      }}
                    />
                    {t(lang, 'wizard.template.io')}
                  </label>
                  <p className="mt-2 font-semibold">{t(lang, 'wizard.template.sample')}</p>
                  {SAMPLES.map((sample) => (
                    <label key={sample} className={radioCls}>
                      <input
                        type="radio"
                        name="wizard-template"
                        data-testid={`wizard-template-${sample}`}
                        checked={state.template === sample}
                        onChange={() => {
                          set({ template: sample });
                        }}
                      />
                      {sample}
                    </label>
                  ))}
                </fieldset>
              ),
            },
            {
              id: 'controller',
              title: t(lang, 'wizard.step.controller'),
              content: (
                <fieldset>
                  <legend className="sr-only">{t(lang, 'wizard.step.controller')}</legend>
                  <p className="text-muted">{t(lang, 'wizard.controller.note')}</p>
                  <label className={radioCls}>
                    <input
                      type="radio"
                      name="wizard-controller"
                      data-testid="wizard-controller-demo"
                      disabled={isSampleTemplate(state.template)}
                      checked={state.controller === 'demo-loopback'}
                      onChange={() => {
                        set({ controller: 'demo-loopback' });
                      }}
                    />
                    {t(lang, 'wizard.controller.demo')}
                  </label>
                  <label className={radioCls}>
                    <input
                      type="radio"
                      name="wizard-controller"
                      data-testid="wizard-controller-none"
                      disabled={isSampleTemplate(state.template)}
                      checked={state.controller === 'none'}
                      onChange={() => {
                        set({ controller: 'none' });
                      }}
                    />
                    {t(lang, 'wizard.controller.none')}
                  </label>
                </fieldset>
              ),
            },
            {
              id: 'packs',
              title: t(lang, 'wizard.step.packs'),
              content: (
                <div>
                  <p className="text-muted">{t(lang, 'wizard.packs.note')}</p>
                  <label className={`${radioCls} opacity-50`}>
                    <input type="checkbox" disabled data-testid="wizard-pack-disabled" />
                    {t(lang, 'wizard.packs.coreScenarios')}
                  </label>
                </div>
              ),
            },
            {
              id: 'review',
              title: t(lang, 'wizard.step.review'),
              validate: () => basicsErrors.length === 0,
              content: (
                <div data-testid="wizard-review">
                  <p>{t(lang, 'wizard.review.note')}</p>
                  <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                    <dt className="font-semibold">{t(lang, 'wizard.id')}</dt>
                    <dd>{state.id}</dd>
                    <dt className="font-semibold">{t(lang, 'wizard.name')}</dt>
                    <dd>{state.name}</dd>
                    <dt className="font-semibold">{t(lang, 'wizard.step.template')}</dt>
                    <dd>{state.template}</dd>
                    <dt className="font-semibold">{t(lang, 'wizard.step.controller')}</dt>
                    <dd>{isSampleTemplate(state.template) ? state.template : state.controller}</dd>
                    <dt className="font-semibold">stepMs/plcScanMs/seed</dt>
                    <dd>
                      {String(state.stepMs)}/{String(state.plcScanMs)}/{String(state.seed)}
                    </dd>
                  </dl>
                  {busy && (
                    <p role="status" className="mt-2">
                      {t(lang, 'ui.state.loading')}
                    </p>
                  )}
                </div>
              ),
            },
          ]}
        />
      </div>
    </section>
  );
}
