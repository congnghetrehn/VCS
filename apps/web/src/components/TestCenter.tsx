// Test Center — @vcs/web (P3.8, M3 §11.2).
// Chạy suite qua API, theo dõi tiến độ live (WS `test.progress` qua store),
// xem kết quả + biểu đồ bằng chứng từng kỳ vọng, build báo cáo FAT.
// Chế độ chạy: `max` (B65 — timeScale khác chưa làm được ở M3).

import { useEffect, useRef, useState } from 'react';
import {
  chartUrl,
  createTestClient,
  reportUrl,
  TestApiError,
  type RunResultWire,
  type TestJobWire,
  type TestResultWire,
  type TestStatus,
} from '../api/test.js';
import { useSimSnapshot } from '../store.js';
import { t, type Lang } from '../i18n/index.js';
import { YamlEditor } from './YamlEditor.js';
import {
  filterTests,
  findTest,
  firstFailedTest,
  progressPercent,
  statusTone,
} from '../test-center.js';
import { Button } from '../ui/Button.js';
import {
  inputClassName,
  labelClassName,
  pageTitleClassName,
  sectionTitleClassName,
  selectClassName,
  textareaClassName,
  toolbarClassName,
} from '../ui/Field.js';
import { DensityToggle, densityCellClass, type TableDensity } from '../ui/DensityToggle.js';
import {
  legacyRowClass,
  legacyTableClass,
  legacyTableWrapClass,
  legacyThClass,
} from '../ui/InfoChip.js';

/** Suite demo mặc định (M3 §12.2: 26 C&E + 7 file motor + 1 manual). */
const DEMO_FILES = [
  'tests/generated/ce.test.yaml',
  'tests/generated/motor/FN01.test.yaml',
  'tests/generated/motor/OP01.test.yaml',
  'tests/generated/motor/BC03.test.yaml',
  'tests/generated/motor/BC02.test.yaml',
  'tests/generated/motor/BC01.test.yaml',
  'tests/generated/motor/CR01.test.yaml',
  'tests/generated/motor/AF01.test.yaml',
  'tests/demo-manual.test.yaml',
].join('\n');

export function TestCenter({
  lang,
  initialGrep,
  initialJobId,
  initialResults,
  onJobDone,
}: {
  lang: Lang;
  /** Grep khởi đầu — C&E view truyền id test khi bấm "Mở trong Test Center". */
  initialGrep?: string;
  /** Job + kết quả lần chạy gần nhất (App giữ — chuyển view không mất). */
  initialJobId?: string | null;
  initialResults?: RunResultWire | null;
  /** Gọi một lần khi job chạy xong (App nhớ jobId + kết quả cho C&E view). */
  onJobDone?: (jobId: string, results: RunResultWire) => void;
}) {
  const clientRef = useRef(createTestClient());
  const snap = useSimSnapshot();
  const testProgress = snap.testProgress;
  const kiosk = snap.kiosk;
  const [filesText, setFilesText] = useState(DEMO_FILES);
  const [density, setDensity] = useState<TableDensity>('comfortable');
  const cellPad = densityCellClass(density);
  const tdClass = `border-b border-line align-middle ${cellPad}`;
  const [grep, setGrep] = useState(initialGrep ?? '');
  const notifiedRef = useRef(false);
  const [tag, setTag] = useState('');
  const [seed, setSeed] = useState('1');
  const [failFast, setFailFast] = useState(false);
  const [jobId, setJobId] = useState<string | null>(initialJobId ?? null);
  const [job, setJob] = useState<TestJobWire | null>(null);
  const [results, setResults] = useState<RunResultWire | null>(initialResults ?? null);
  const [error, setError] = useState<string | null>(null);
  // Mở từ C&E view: chọn luôn test được grep tới (vd CE-008).
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    if (initialResults === undefined || initialResults === null || initialGrep === undefined) {
      return null;
    }
    return filterTests(initialResults.tests, 'all', initialGrep)[0]?.id ?? null;
  });
  const [statusFilter, setStatusFilter] = useState<TestStatus | 'all'>('all');
  const [query, setQuery] = useState(initialGrep ?? '');
  const [reportHref, setReportHref] = useState<string | null>(null);
  // P3.8 — YAML editor: kiểm tra YAML test qua server (không lưu file).
  const [yamlText, setYamlText] = useState('');
  const [showYaml, setShowYaml] = useState(false);
  const tagNames = snap.defs.map((d) => d.name);

  const running = job?.status === 'running';
  // Poll trạng thái job khi đang chạy (500 ms); thanh tiến độ lấy từ WS.
  useEffect(() => {
    if (jobId === null || !running) return;
    const timer = setInterval(() => {
      void (async () => {
        try {
          const j = await clientRef.current.getJob(jobId);
          setJob(j);
          if (j.status === 'done') {
            const r = await clientRef.current.getResults(jobId);
            setResults(r);
            // B66: chạy xong tự mở chi tiết test FAIL đầu (không thì test đầu).
            setSelectedId(firstFailedTest(r.tests)?.id ?? null);
            if (!notifiedRef.current) {
              notifiedRef.current = true;
              onJobDone?.(jobId, r);
            }
          } else if (j.status === 'error') {
            setError(j.error ?? t(lang, 'test.error'));
          }
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        }
      })();
    }, 500);
    return () => { clearInterval(timer); };
  }, [jobId, running, lang]);

  const run = async (): Promise<void> => {
    const files = filesText
      .split('\n')
      .map((f) => f.trim())
      .filter((f) => f !== '');
    if (files.length === 0) {
      setError(t(lang, 'test.filesEmpty'));
      return;
    }
    setError(null);
    setResults(null);
    setSelectedId(null);
    setReportHref(null);
    try {
      const seedNum = Number.parseInt(seed, 10);
      const started = await clientRef.current.runTests({
        files,
        ...(Number.isInteger(seedNum) ? { seed: seedNum } : {}),
        ...(grep.trim() !== '' ? { grep: grep.trim() } : {}),
        ...(tag.trim() !== '' ? { tag: tag.trim() } : {}),
        ...(failFast ? { failFast: true } : {}),
      });
      setJobId(started.jobId);
      notifiedRef.current = false;
      setJob({ jobId: started.jobId, status: 'running', startedAt: new Date().toISOString() });
    } catch (e) {
      if (e instanceof TestApiError && e.status === 409) setError(t(lang, 'test.busy'));
      else setError(e instanceof Error ? e.message : String(e));
    }
  };

  const buildReport = async (): Promise<void> => {
    if (jobId === null) return;
    try {
      await clientRef.current.buildReport(jobId);
      setReportHref(reportUrl(jobId));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const progress =
    jobId !== null && testProgress?.jobId === jobId ? testProgress : null;
  const visibleTests = results === null ? [] : filterTests(results.tests, statusFilter, query);
  const selected =
    results === null || selectedId === null
      ? null
      : (findTest(results.tests, selectedId) ?? null);

  return (
    <div className="flex flex-1 flex-col gap-3 overflow-auto p-4" data-testid="test-center">
      <h2 className={pageTitleClassName}>{t(lang, 'test.title')}</h2>
      <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 shadow-sm">
      <label className="flex flex-col gap-1 font-semibold" htmlFor="test-files">
        <span>{t(lang, 'test.files')}</span>
        <textarea
          id="test-files"
          data-testid="test-files"
          value={filesText}
          onChange={(e) => { setFilesText(e.target.value); }}
          rows={5}
          className={`${textareaClassName} font-mono text-sm`}
        />
        <span className="text-sm text-muted">{t(lang, 'test.filesHint')}</span>
      </label>
      <div className={toolbarClassName}>
        <label className={labelClassName} htmlFor="test-grep">
          {t(lang, 'test.grep')}:{' '}
          <input
            id="test-grep" data-testid="test-grep"
            value={grep}
            onChange={(e) => { setGrep(e.target.value); }}
            className={inputClassName}
          />
        </label>
        <label className={labelClassName} htmlFor="test-tag">
          {t(lang, 'test.tag')}:{' '}
          <input
            id="test-tag" data-testid="test-tag"
            value={tag}
            onChange={(e) => { setTag(e.target.value); }}
            className={inputClassName}
          />
        </label>
        <label className={labelClassName} htmlFor="test-seed">
          {t(lang, 'test.seed')}:{' '}
          <input
            id="test-seed" data-testid="test-seed"
            value={seed}
            onChange={(e) => { setSeed(e.target.value); }}
            className={`${inputClassName} w-20`}
          />
        </label>
        <label className={labelClassName}>
          <input className="h-5 w-5 shrink-0"
            data-testid="test-failfast"
            type="checkbox"
            checked={failFast}
            onChange={(e) => { setFailFast(e.target.checked); }}
          />{' '}
          {t(lang, 'test.failFast')}
        </label>
        <Button variant="primary"
          data-testid="test-run"
          onClick={() => void run()}
          disabled={running}

        >
          {running ? t(lang, 'test.running') : t(lang, 'test.run')}
        </Button>
      </div>
      </div>
      {error !== null && (
        <p data-testid="test-error" className="rounded-lg border border-notice-error-border bg-notice-error-bg p-3 font-semibold text-notice-error-fg" role="alert">
          {error}
        </p>
      )}
      {running && (
        <div data-testid="test-progress">
          <span>
            {t(lang, 'test.progress')}:{' '}
            {progress === null
              ? '…'
              : `${String(progress.done)}/${String(progress.total)} — ${progress.lastId} (${progress.lastStatus})`}
          </span>
          <div className="h-2 w-full bg-surface-3">
            <div
              className="h-2 bg-accent"
              style={{ width: `${String(progress === null ? 0 : progressPercent(progress.done, progress.total))}%` }}
            />
          </div>
        </div>
      )}
      {results !== null && (
        <>
          <p data-testid="test-summary" className="font-semibold" role="status">
            {t(lang, 'test.summary')}: {String(results.summary.total)} test — PASS{' '}
            {String(results.summary.pass)} · FAIL {String(results.summary.fail)} · ERROR{' '}
            {String(results.summary.error)} · SKIP {String(results.summary.skip)} · UNBOUND{' '}
            {String(results.summary.unbound)} · NOT_RUN {String(results.summary.notRun)}
          </p>
          <div className={toolbarClassName}>
            <label className={labelClassName} htmlFor="test-status-filter">
              {t(lang, 'test.status.all')}
            </label>
            <select
              id="test-status-filter"
              data-testid="test-status-filter"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value as TestStatus | 'all'); }}
              className={selectClassName}
            >
              <option value="all">{t(lang, 'test.status.all')}</option>
              {(['PASS', 'FAIL', 'ERROR', 'SKIP', 'UNBOUND', 'NOT_RUN'] as const).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <label className={labelClassName} htmlFor="test-filter">
              {t(lang, 'test.filter.placeholder')}
            </label>
            <input
              id="test-filter"
              data-testid="test-filter"
              value={query}
              onChange={(e) => { setQuery(e.target.value); }}
              placeholder={t(lang, 'test.filter.placeholder')}
              className={inputClassName}
            />
            <Button
              data-testid="test-report"
              onClick={() => void buildReport()}

            >
              {t(lang, 'test.report')}
            </Button>
            {reportHref !== null && (
              <a data-testid="test-report-link" href={reportHref} target="_blank" rel="noreferrer">
                {t(lang, 'test.reportOpen')}
              </a>
            )}
          </div>
          <div className="flex justify-end">
            <DensityToggle lang={lang} value={density} onChange={setDensity} testIdPrefix="test" />
          </div>
          <div className={legacyTableWrapClass} tabIndex={0} role="region" aria-label={t(lang, 'test.title')}>
          <table className={legacyTableClass}>
            <thead>
              <tr>
                <th className={legacyThClass}>ID</th>
                <th className={legacyThClass}>Title</th>
                <th className={legacyThClass}>Status</th>
              </tr>
            </thead>
            <tbody>
              {visibleTests.map((test) => (
                <tr
                  key={test.id}
                  data-testid={`test-row-${test.id}`}
                  onClick={() => { setSelectedId(test.id); }}
                  className={`${legacyRowClass} cursor-pointer ${selectedId === test.id ? 'bg-row-selected font-semibold' : ''}`}
                >
                  <td className={tdClass}>{test.id}</td>
                  <td className={tdClass}>{test.title}</td>
                  <td className={`${tdClass} ${statusTone(test.status)}`}>{test.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          {selected !== null && jobId !== null && (
            <TestDetail test={selected} jobId={jobId} lang={lang} />
          )}
        </>
      )}
      {results === null && !running && job === null && (
        <p className="text-muted">{t(lang, 'test.noResults')}</p>
      )}
      {!kiosk && (
        <div className="rounded-xl border border-line bg-surface p-4 shadow-sm">
          <Button variant="ghost"
            data-testid="test-yaml-toggle"
            onClick={() => {
              setShowYaml((v) => !v);
            }}
          >
            {t(lang, 'yaml.testEditor')}
          </Button>
          {showYaml && (
            <YamlEditor
              lang={lang}
              kind="test"
              value={yamlText}
              onChange={setYamlText}
              completionWords={tagNames}
            />
          )}
        </div>
      )}
    </div>
  );
}

/** Chi tiết một test: kỳ vọng + biểu đồ bằng chứng từng kỳ vọng. */
function TestDetail({ test, jobId, lang }: { test: TestResultWire; jobId: string; lang: Lang }) {
  return (
    <div data-testid="test-detail" className="rounded-xl border border-line bg-surface p-4 shadow-sm">
      <h3 className={sectionTitleClassName}>
        {t(lang, 'test.detail')}: {test.id} — {test.title}
      </h3>
      {test.error !== undefined && (
        <p className="text-err">
          {test.error.code}: {test.error.message}
        </p>
      )}
      <h4>{t(lang, 'test.expectations')}</h4>
      <ul>
        {test.expectations.map((exp) => (
          <li key={exp.id} className="mb-3">
            <p>
              {exp.id} ({exp.kind}): <code>{exp.expr}</code> — {exp.status}
              {exp.timeToMs !== undefined ? ` (${String(exp.timeToMs)} ms)` : ''}
            </p>
            {exp.observed.length > 0 && (
              <img
                src={chartUrl(jobId, test.id, exp.id)}
                alt={`${t(lang, 'test.chart')} — ${exp.id}`}
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
