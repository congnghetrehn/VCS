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
      <h2 className="text-lg font-bold">{t(lang, 'test.title')}</h2>
      <label className="flex flex-col gap-1">
        <span>{t(lang, 'test.files')}</span>
        <textarea
          data-testid="test-files"
          value={filesText}
          onChange={(e) => { setFilesText(e.target.value); }}
          rows={5}
          className="border border-gray-300 p-1 font-mono text-sm dark:border-gray-700 dark:bg-gray-800"
        />
        <span className="text-sm text-gray-500">{t(lang, 'test.filesHint')}</span>
      </label>
      <div className="flex flex-wrap gap-3">
        <label>
          {t(lang, 'test.grep')}:{' '}
          <input
            data-testid="test-grep"
            value={grep}
            onChange={(e) => { setGrep(e.target.value); }}
            className="border border-gray-300 p-1 dark:border-gray-700 dark:bg-gray-800"
          />
        </label>
        <label>
          {t(lang, 'test.tag')}:{' '}
          <input
            data-testid="test-tag"
            value={tag}
            onChange={(e) => { setTag(e.target.value); }}
            className="border border-gray-300 p-1 dark:border-gray-700 dark:bg-gray-800"
          />
        </label>
        <label>
          {t(lang, 'test.seed')}:{' '}
          <input
            data-testid="test-seed"
            value={seed}
            onChange={(e) => { setSeed(e.target.value); }}
            className="w-20 border border-gray-300 p-1 dark:border-gray-700 dark:bg-gray-800"
          />
        </label>
        <label>
          <input
            data-testid="test-failfast"
            type="checkbox"
            checked={failFast}
            onChange={(e) => { setFailFast(e.target.checked); }}
          />{' '}
          {t(lang, 'test.failFast')}
        </label>
        <button
          data-testid="test-run"
          type="button"
          onClick={() => void run()}
          disabled={running}
          className="border border-gray-400 px-3 py-1 disabled:opacity-50"
        >
          {running ? t(lang, 'test.running') : t(lang, 'test.run')}
        </button>
      </div>
      {error !== null && (
        <p data-testid="test-error" className="text-red-700 dark:text-red-400">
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
          <div className="h-2 w-full bg-gray-200 dark:bg-gray-700">
            <div
              className="h-2 bg-blue-600"
              style={{ width: `${String(progress === null ? 0 : progressPercent(progress.done, progress.total))}%` }}
            />
          </div>
        </div>
      )}
      {results !== null && (
        <>
          <p data-testid="test-summary">
            {t(lang, 'test.summary')}: {String(results.summary.total)} test — PASS{' '}
            {String(results.summary.pass)} · FAIL {String(results.summary.fail)} · ERROR{' '}
            {String(results.summary.error)} · SKIP {String(results.summary.skip)} · UNBOUND{' '}
            {String(results.summary.unbound)} · NOT_RUN {String(results.summary.notRun)}
          </p>
          <div className="flex flex-wrap gap-3">
            <select
              data-testid="test-status-filter"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value as TestStatus | 'all'); }}
              className="border border-gray-300 p-1 dark:border-gray-700 dark:bg-gray-800"
            >
              <option value="all">{t(lang, 'test.status.all')}</option>
              {(['PASS', 'FAIL', 'ERROR', 'SKIP', 'UNBOUND', 'NOT_RUN'] as const).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <input
              data-testid="test-filter"
              value={query}
              onChange={(e) => { setQuery(e.target.value); }}
              placeholder={t(lang, 'test.filter.placeholder')}
              className="border border-gray-300 p-1 dark:border-gray-700 dark:bg-gray-800"
            />
            <button
              data-testid="test-report"
              type="button"
              onClick={() => void buildReport()}
              className="border border-gray-400 px-3 py-1"
            >
              {t(lang, 'test.report')}
            </button>
            {reportHref !== null && (
              <a data-testid="test-report-link" href={reportHref} target="_blank" rel="noreferrer">
                {t(lang, 'test.reportOpen')}
              </a>
            )}
          </div>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className="border-b text-left">ID</th>
                <th className="border-b text-left">Title</th>
                <th className="border-b text-left">Status</th>
              </tr>
            </thead>
            <tbody>
              {visibleTests.map((test) => (
                <tr
                  key={test.id}
                  data-testid={`test-row-${test.id}`}
                  onClick={() => { setSelectedId(test.id); }}
                  className={`cursor-pointer ${selectedId === test.id ? 'bg-gray-100 dark:bg-gray-800' : ''}`}
                >
                  <td className="font-mono">{test.id}</td>
                  <td>{test.title}</td>
                  <td className={statusTone(test.status)}>{test.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {selected !== null && jobId !== null && (
            <TestDetail test={selected} jobId={jobId} lang={lang} />
          )}
        </>
      )}
      {results === null && !running && job === null && (
        <p className="text-gray-500">{t(lang, 'test.noResults')}</p>
      )}
      {!kiosk && (
        <div className="border-t pt-2">
          <button
            type="button"
            data-testid="test-yaml-toggle"
            onClick={() => {
              setShowYaml((v) => !v);
            }}
          >
            {t(lang, 'yaml.testEditor')}
          </button>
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
    <div data-testid="test-detail" className="border-t pt-2">
      <h3 className="font-bold">
        {t(lang, 'test.detail')}: {test.id} — {test.title}
      </h3>
      {test.error !== undefined && (
        <p className="text-red-700 dark:text-red-400">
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
