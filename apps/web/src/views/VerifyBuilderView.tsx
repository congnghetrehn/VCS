// Màn V4 `/p/:p/verify/builder[/:id]` — @vcs/web (M6 §9.3, P6.3.4):
// danh sách test mọi nguồn (manual/recorded/generated/template),
// timeline 4 lane Hành động·Lỗi/Nguồn·Chờ·Kỳ vọng trên
// setup/steps/expect/teardown, palette kéo-thả + nút lên/xuống bàn
// phím, nhân bản/xóa, undo/redo, panel thuộc tính (ZodForm +
// EntityPicker + ExprInput giá trị sống), kiểm tra tức thời loader M3,
// lưu chỉ tests/manual/** (Q1), generated/recorded chỉ-đọc copy sang
// manual giữ provenance. Tab YAML/Chạy & xem/Tham số hóa ở
// builder-panels (commit sau). Server ép quyền §3.4.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  BuilderDocumentDto,
  BuilderTestResponse,
  BuilderTestSummary,
  Diagnostic,
} from '@vcs/schemas';
import {
  VerifyBuilderApiError,
  deleteBuilderTest,
  fetchBuilderTest,
  fetchBuilderTests,
  saveBuilderTest,
  validateBuilder,
} from '../api/verify-builder.js';
import { t, type Lang } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { compileWatchExpr } from '../run/expr-eval.js';
import { useShellStore } from '../shell/shell-store.js';
import { useSimSnapshot } from '../store.js';
import { EntityPicker } from '../ui/EntityPicker.js';
import { ZodForm, type ZodSchemaLike } from '../ui/ZodForm.js';
import {
  BUILDER_SECTIONS,
  EXPECT_KINDS,
  PALETTE_KINDS,
  addItem,
  builderTestOf,
  copyToManualDocument,
  defaultItem,
  duplicateItem,
  expectKindOf,
  expectSummaryOf,
  laneOf,
  moveItem,
  newBuilderDocument,
  removeItem,
  sectionItems,
  setTestField,
  stepKindOf,
  stepSummaryOf,
  updateItem,
  type BuilderSection,
  type RawRecord,
} from './builder-core.js';
import { BuilderPanels } from './builder-panels.js';

interface Selection {
  section: BuilderSection;
  index: number;
}

const LANE_CLASS: Record<string, string> = {
  action: 'border-l-4 border-l-blue-500',
  fault: 'border-l-4 border-l-red-500',
  wait: 'border-l-4 border-l-amber-500',
  expect: 'border-l-4 border-l-green-600',
};

function str(v: unknown): string {
  return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
    ? String(v)
    : '';
}

function isRecord(v: unknown): v is RawRecord {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function queryParam(name: string): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get(name);
}

/** Ô biểu thức có giá trị sống từ snapshot sim (ExprInput). */
function ExprInput(props: {
  lang: Lang;
  label: string;
  value: string;
  readOnly: boolean;
  onChange: (value: string) => void;
}) {
  const snapshot = useSimSnapshot();
  const live = useMemo(() => {
    if (props.value.trim() === '') return null;
    const defs = snapshot.defs.map((def) => ({
      name: def.name,
      type: def.type,
      area: def.area,
      address: def.address,
      controller: def.controller,
      owner: def.owner,
      writable: def.writable,
      ...(def.description !== undefined ? { description: def.description } : {}),
      ...(def.scaling !== undefined ? { scaling: def.scaling } : {}),
      ...(def.equipment !== undefined ? { equipment: def.equipment } : {}),
      ...(def.role !== undefined ? { role: def.role } : {}),
      ...(def.kind !== undefined ? { kind: def.kind } : {}),
    }));
    const compiled = compileWatchExpr(props.value, defs);
    if (!compiled.ok) return { error: compiled.error };
    const valuesByTag = new Map<string, boolean | number | string>();
    snapshot.defs.forEach((def, i) => {
      const v = snapshot.values.get(i);
      if (v !== undefined) valuesByTag.set(def.name, v);
    });
    try {
      return { value: compiled.evaluate(valuesByTag, snapshot.sim?.simTimeMs ?? 0) };
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
  }, [props.value, snapshot]);
  return (
    <label className="mt-3 block">
      {props.label}
      <input
        data-testid="builder-expr-input"
        type="text"
        className="mt-1 min-h-11 w-full rounded border border-line bg-surface px-2 font-mono"
        value={props.value}
        readOnly={props.readOnly}
        onChange={(e) => {
          props.onChange(e.target.value);
        }}
      />
      <span className="text-sm text-muted" data-testid="builder-expr-live">
        {live === null
          ? ''
          : 'error' in live
            ? `${t(props.lang, 'verify.builder.exprInvalid')}: ${live.error}`
            : `${t(props.lang, 'verify.builder.exprLive')}: ${String(live.value)}`}
      </span>
    </label>
  );
}

const headerSchema: ZodSchemaLike<{ id: string; title: string; isolation: string; only: boolean }> = {
  safeParse(data) {
    const rec = isRecord(data) ? data : {};
    const issues: { path: PropertyKey[]; message: string }[] = [];
    if (typeof rec['id'] !== 'string' || !/^[A-Za-z0-9_.-]+$/.test(rec['id'])) {
      issues.push({ path: ['id'], message: 'id chỉ gồm chữ/số/_/./-' });
    }
    if (issues.length > 0) return { success: false, error: { issues } };
    return {
      success: true,
      data: {
        id: rec['id'] as string,
        title: typeof rec['title'] === 'string' ? rec['title'] : '',
        isolation: typeof rec['isolation'] === 'string' ? rec['isolation'] : 'baseline',
        only: rec['only'] === true,
      },
    };
  },
};

export default function VerifyBuilderView(props: RouteViewProps) {
  const { lang, projectId, navigate, params } = props;
  const role = useShellStore((s) => s.role);
  const canEdit = role === 'engineer';
  const canDraft = role === 'engineer' || role === 'instructor';
  const [tests, setTests] = useState<BuilderTestSummary[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [createPath, setCreatePath] = useState('tests/manual/new-test.test.yaml');
  const [createId, setCreateId] = useState('NEW-TEST');
  const [opened, setOpened] = useState<BuilderTestResponse | null>(null);
  const [doc, setDoc] = useState<BuilderDocumentDto | null>(null);
  const [etag, setEtag] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveOk, setSaveOk] = useState<string | null>(null);
  const [diffConfirm, setDiffConfirm] = useState<{ diff: { kind: string; text: string }[] } | null>(null);
  const [copyPath, setCopyPath] = useState('');
  const [copyId, setCopyId] = useState('');
  const [tab, setTab] = useState<'timeline' | 'yaml' | 'draft' | 'parameterize'>('timeline');
  const undoStack = useRef<BuilderDocumentDto[]>([]);
  const redoStack = useRef<BuilderDocumentDto[]>([]);
  const [, setHistoryTick] = useState(0);

  const openPath = queryParam('path');
  const openId = params['id'] !== undefined ? decodeURIComponent(params['id']) : null;

  const reloadList = useCallback(async () => {
    try {
      const fresh = await fetchBuilderTests();
      setTests(fresh.tests);
      setListError(null);
    } catch (err) {
      setListError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reloadList();
  }, [reloadList, projectId]);

  useEffect(() => {
    if (openPath === null || openId === null) return;
    let cancelled = false;
    void fetchBuilderTest(openPath, openId)
      .then((fresh) => {
        if (cancelled) return;
        setOpened(fresh);
        setDoc(fresh.document);
        setEtag(fresh.etag);
        setDiagnostics(fresh.diagnostics);
        setDirty(false);
        setSelection(null);
        undoStack.current = [];
        redoStack.current = [];
        setCopyPath(
          `tests/manual/${openId.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}-copy.test.yaml`,
        );
        setCopyId(`${openId}-COPY`);
      })
      .catch((err: unknown) => {
        if (!cancelled) setListError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [openPath, openId]);

  const readOnly = !canEdit || (opened?.summary.readOnly ?? false);

  const applyDoc = useCallback(
    (next: BuilderDocumentDto) => {
      if (doc !== null) {
        undoStack.current.push(doc);
        if (undoStack.current.length > 100) undoStack.current.shift();
        redoStack.current = [];
      }
      setDoc(next);
      setDirty(true);
      setSaveOk(null);
      setHistoryTick((n) => n + 1);
    },
    [doc],
  );

  const undo = useCallback(() => {
    const prev = undoStack.current.pop();
    if (prev === undefined || doc === null) return;
    redoStack.current.push(doc);
    setDoc(prev);
    setDirty(true);
    setHistoryTick((n) => n + 1);
  }, [doc]);

  const redo = useCallback(() => {
    const next = redoStack.current.pop();
    if (next === undefined || doc === null) return;
    undoStack.current.push(doc);
    setDoc(next);
    setDirty(true);
    setHistoryTick((n) => n + 1);
  }, [doc]);

  // Kiểm tra tức thời (debounce) qua server: loader M3 + resolve.
  useEffect(() => {
    if (doc === null || !dirty) return;
    const timer = setTimeout(() => {
      void validateBuilder({ document: doc })
        .then((res) => {
          setDiagnostics(res.diagnostics);
        })
        .catch(() => undefined);
    }, 400);
    return () => {
      clearTimeout(timer);
    };
  }, [doc, dirty]);

  const test = useMemo(() => (doc === null ? null : builderTestOf(doc)), [doc]);

  const doSave = useCallback(
    async (confirmCommentLoss: boolean) => {
      if (doc === null) return;
      setSaveError(null);
      try {
        const result = await saveBuilderTest({
          path: doc.file,
          document: doc,
          etag,
          confirmCommentLoss,
        });
        setEtag(result.etag);
        setDirty(false);
        setDiffConfirm(null);
        setSaveOk(`${t(lang, 'verify.builder.saved')}: ${result.path} (${result.id})`);
        setDiagnostics(result.warnings);
        await reloadList();
      } catch (err) {
        if (
          err instanceof VerifyBuilderApiError &&
          err.code === 'VF-W005' &&
          isRecord(err.detail) &&
          Array.isArray(err.detail['diff'])
        ) {
          setDiffConfirm({
            diff: err.detail['diff'] as { kind: string; text: string }[],
          });
        }
        setSaveError(err instanceof Error ? err.message : String(err));
      }
    },
    [doc, etag, lang, reloadList],
  );

  const doCopy = useCallback(async () => {
    if (doc === null) return;
    setSaveError(null);
    try {
      const copyDoc = copyToManualDocument(doc, copyPath, copyId);
      const result = await saveBuilderTest({
        path: copyPath,
        document: copyDoc,
        etag: null,
        confirmCommentLoss: false,
      });
      setSaveOk(`${t(lang, 'verify.builder.saved')}: ${result.path} (${result.id})`);
      await reloadList();
      if (projectId !== null) {
        navigate(
          `/p/${projectId}/verify/builder/${encodeURIComponent(result.id)}?path=${encodeURIComponent(result.path)}`,
        );
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    }
  }, [copyId, copyPath, doc, lang, navigate, projectId, reloadList]);

  const doDelete = useCallback(async () => {
    if (doc === null || etag === null || test === null) return;
    setSaveError(null);
    try {
      await deleteBuilderTest(doc.file, str(test['id']), etag);
      await reloadList();
      if (projectId !== null) navigate(`/p/${projectId}/verify/builder`);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    }
  }, [doc, etag, navigate, projectId, reloadList, test]);

  if (openPath === null || openId === null) {
    return (
      <main className="mx-auto max-w-6xl p-4" data-testid="verify-builder-list">
        <h1 className="text-2xl font-semibold">{t(lang, 'verify.builder.title')}</h1>
        <p className="mt-1 text-muted">{t(lang, 'verify.builder.subtitle')}</p>
        {listError !== null && (
          <p role="alert" className="mt-4 rounded border border-notice-error-border p-3">
            {t(lang, 'verify.builder.error')}: {listError}
          </p>
        )}
        {canEdit && (
          <section className="mt-6 rounded border border-line p-4">
            <h2 className="font-semibold">{t(lang, 'verify.builder.create')}</h2>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label>
                {t(lang, 'verify.builder.createPath')}
                <input
                  data-testid="builder-create-path"
                  className="mt-1 block min-h-11 rounded border border-line bg-surface px-2"
                  value={createPath}
                  onChange={(e) => {
                    setCreatePath(e.target.value);
                  }}
                />
              </label>
              <label>
                {t(lang, 'verify.builder.createId')}
                <input
                  data-testid="builder-create-id"
                  className="mt-1 block min-h-11 rounded border border-line bg-surface px-2"
                  value={createId}
                  onChange={(e) => {
                    setCreateId(e.target.value);
                  }}
                />
              </label>
              <button
                type="button"
                data-testid="builder-create"
                className="min-h-11 rounded border border-line px-4"
                onClick={() => {
                  void (async () => {
                    try {
                      const fresh = newBuilderDocument(createPath, createId);
                      const result = await saveBuilderTest({
                        path: createPath,
                        document: fresh,
                        etag: null,
                        confirmCommentLoss: false,
                      });
                      await reloadList();
                      if (projectId !== null) {
                        navigate(
                          `/p/${projectId}/verify/builder/${encodeURIComponent(result.id)}?path=${encodeURIComponent(result.path)}`,
                        );
                      }
                    } catch (err) {
                      setListError(err instanceof Error ? err.message : String(err));
                    }
                  })();
                }}
              >
                {t(lang, 'verify.builder.create')}
              </button>
            </div>
          </section>
        )}
        {tests === null ? (
          <p className="mt-6">{t(lang, 'verify.builder.loading')}</p>
        ) : tests.length === 0 ? (
          <p className="mt-6" data-testid="builder-empty">
            {t(lang, 'verify.builder.empty')}
          </p>
        ) : (
          <table className="mt-6 w-full" data-testid="builder-tests-table">
            <thead>
              <tr className="text-left">
                <th>{t(lang, 'verify.builder.colId')}</th>
                <th>{t(lang, 'verify.builder.colTitle')}</th>
                <th>{t(lang, 'verify.builder.colSource')}</th>
                <th>{t(lang, 'verify.builder.colPath')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {tests.map((summary) => (
                <tr key={`${summary.path}#${summary.id}`} className="border-t border-line">
                  <td className="py-2 font-mono">{summary.id}</td>
                  <td>{summary.title ?? ''}</td>
                  <td>
                    {t(lang, `verify.builder.source.${summary.source}`)}
                    {summary.readOnly && (
                      <span className="ml-2 rounded border border-line px-2 py-0.5 text-xs">
                        {t(lang, 'verify.builder.readOnly')}
                      </span>
                    )}
                  </td>
                  <td className="font-mono text-sm">{summary.path}</td>
                  <td>
                    {summary.source !== 'template' && (
                      <button
                        type="button"
                        data-testid={`builder-open-${summary.id}`}
                        className="min-h-11 rounded border border-line px-3"
                        onClick={() => {
                          if (projectId !== null) {
                            navigate(
                              `/p/${projectId}/verify/builder/${encodeURIComponent(summary.id)}?path=${encodeURIComponent(summary.path)}`,
                            );
                          }
                        }}
                      >
                        {t(lang, 'verify.builder.open')}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </main>
    );
  }

  if (doc === null || test === null || opened === null) {
    return (
      <main className="mx-auto max-w-6xl p-4" data-testid="verify-builder-editor">
        <p>{t(lang, 'verify.builder.loading')}</p>
        {listError !== null && <p role="alert">{listError}</p>}
      </main>
    );
  }

  const selectedItem =
    selection === null
      ? null
      : (sectionItems(doc, selection.section)[selection.index] ?? null);

  const updateSelected = (item: unknown): void => {
    if (selection === null) return;
    applyDoc(updateItem(doc, selection.section, selection.index, item));
  };

  return (
    <main className="mx-auto max-w-7xl p-4" data-testid="verify-builder-editor">
      <button
        type="button"
        className="min-h-11 rounded border border-line px-3"
        onClick={() => {
          if (projectId !== null) navigate(`/p/${projectId}/verify/builder`);
        }}
      >
        {t(lang, 'verify.builder.back')}
      </button>
      <h1 className="mt-2 text-2xl font-semibold">
        {t(lang, 'verify.builder.title')}: <span className="font-mono">{str(test['id'])}</span>
      </h1>
      <p className="text-muted">
        {doc.file} · {t(lang, `verify.builder.source.${opened.summary.source}`)}
        {opened.summary.readOnlyReason !== undefined && ` — ${opened.summary.readOnlyReason}`}
      </p>
      {!canEdit && <p className="mt-1 text-muted">{t(lang, 'verify.builder.engineerOnly')}</p>}
      {opened.summary.readOnly && (
        <p className="mt-1" data-testid="builder-readonly-note">
          {t(lang, 'verify.builder.readOnlyNote')}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2" aria-label={t(lang, 'verify.builder.title')}>
        {(['timeline', 'yaml', 'draft', 'parameterize'] as const).map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={tab === name}
            data-testid={`builder-tab-${name}`}
            className={`min-h-11 rounded border border-line px-4 ${tab === name ? 'bg-surface font-semibold' : ''}`}
            onClick={() => {
              setTab(name);
            }}
          >
            {t(lang, `verify.builder.tab.${name}`)}
          </button>
        ))}
        <span className="mx-2" />
        <button
          type="button"
          data-testid="builder-undo"
          className="min-h-11 rounded border border-line px-3"
          disabled={undoStack.current.length === 0 || readOnly}
          onClick={undo}
        >
          {t(lang, 'verify.builder.undo')}
        </button>
        <button
          type="button"
          data-testid="builder-redo"
          className="min-h-11 rounded border border-line px-3"
          disabled={redoStack.current.length === 0 || readOnly}
          onClick={redo}
        >
          {t(lang, 'verify.builder.redo')}
        </button>
        {!opened.summary.readOnly && (
          <button
            type="button"
            data-testid="builder-save"
            className="min-h-11 rounded border border-line px-4 font-semibold"
            disabled={!canEdit || !dirty}
            onClick={() => {
              void doSave(false);
            }}
          >
            {t(lang, 'verify.builder.save')}
          </button>
        )}
        {!opened.summary.readOnly && canEdit && (
          <button
            type="button"
            data-testid="builder-delete"
            className="min-h-11 rounded border border-line px-3"
            onClick={() => {
              void doDelete();
            }}
          >
            {t(lang, 'verify.builder.delete')}
          </button>
        )}
      </div>

      {saveOk !== null && (
        <p className="mt-3 rounded border border-notice-success-border p-3" data-testid="builder-save-ok">
          {saveOk}
        </p>
      )}
      {saveError !== null && (
        <p role="alert" className="mt-3 rounded border border-notice-error-border p-3" data-testid="builder-save-error">
          {saveError}
        </p>
      )}
      {diffConfirm !== null && (
        <section className="mt-3 rounded border border-notice-warning-border p-3" data-testid="builder-diff">
          <h2 className="font-semibold">{t(lang, 'verify.builder.diffTitle')}</h2>
          <pre className="mt-2 max-h-64 overflow-auto text-sm">
            {diffConfirm.diff
              .filter((d) => d.kind !== 'same')
              .map((d) => `${d.kind === 'add' ? '+' : '-'} ${d.text}`)
              .join('\n')}
          </pre>
          <button
            type="button"
            data-testid="builder-confirm-save"
            className="mt-2 min-h-11 rounded border border-line px-4"
            onClick={() => {
              void doSave(true);
            }}
          >
            {t(lang, 'verify.builder.confirmSave')}
          </button>
        </section>
      )}

      {opened.summary.readOnly && canEdit && (
        <section className="mt-4 rounded border border-line p-4" data-testid="builder-copy">
          <h2 className="font-semibold">{t(lang, 'verify.builder.copyManual')}</h2>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label>
              {t(lang, 'verify.builder.createPath')}
              <input
                data-testid="builder-copy-path"
                className="mt-1 block min-h-11 rounded border border-line bg-surface px-2"
                value={copyPath}
                onChange={(e) => {
                  setCopyPath(e.target.value);
                }}
              />
            </label>
            <label>
              {t(lang, 'verify.builder.createId')}
              <input
                data-testid="builder-copy-id"
                className="mt-1 block min-h-11 rounded border border-line bg-surface px-2"
                value={copyId}
                onChange={(e) => {
                  setCopyId(e.target.value);
                }}
              />
            </label>
            <button
              type="button"
              data-testid="builder-copy-apply"
              className="min-h-11 rounded border border-line px-4"
              onClick={() => {
                void doCopy();
              }}
            >
              {t(lang, 'verify.builder.copyManual')}
            </button>
          </div>
        </section>
      )}

      {tab !== 'timeline' ? (
        <BuilderPanels
          lang={lang}
          tab={tab}
          doc={doc}
          test={test}
          readOnly={readOnly}
          canEdit={canEdit}
          canDraft={canDraft}
          picker={opened.picker}
          onDocChange={applyDoc}
          onDiagnostics={setDiagnostics}
        />
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-[220px_1fr_340px]">
          <section aria-label={t(lang, 'verify.builder.palette')}>
            <h2 className="font-semibold">{t(lang, 'verify.builder.palette')}</h2>
            <div className="mt-2 flex flex-col gap-1">
              {PALETTE_KINDS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  draggable={!readOnly}
                  data-testid={`builder-palette-${kind}`}
                  className="min-h-11 rounded border border-line px-3 text-left font-mono"
                  disabled={readOnly}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', `palette:${kind}`);
                  }}
                  onClick={() => {
                    const section = selection?.section ?? 'steps';
                    const target = section === 'expect' ? 'steps' : section;
                    applyDoc(
                      addItem(doc, target, sectionItems(doc, target).length, defaultItem(kind)),
                    );
                  }}
                >
                  {kind}
                </button>
              ))}
              {EXPECT_KINDS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  draggable={!readOnly}
                  data-testid={`builder-palette-expect-${kind}`}
                  className="min-h-11 rounded border border-line px-3 text-left font-mono"
                  disabled={readOnly}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', `palette-expect:${kind}`);
                  }}
                  onClick={() => {
                    applyDoc(
                      addItem(doc, 'expect', sectionItems(doc, 'expect').length, defaultItem(kind)),
                    );
                  }}
                >
                  expect:{kind}
                </button>
              ))}
            </div>
          </section>

          <section aria-label={t(lang, 'verify.builder.tab.timeline')} data-testid="builder-timeline">
            {BUILDER_SECTIONS.map((section) => {
              const items = sectionItems(doc, section);
              return (
                <div
                  key={section}
                  className="mb-4 rounded border border-line p-3"
                  data-testid={`builder-section-${section}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (readOnly) return;
                    const data = e.dataTransfer.getData('text/plain');
                    if (data.startsWith('palette-expect:')) {
                      if (section === 'expect') {
                        applyDoc(addItem(doc, section, items.length, defaultItem(data.slice(15))));
                      }
                    } else if (data.startsWith('palette:')) {
                      if (section !== 'expect') {
                        applyDoc(addItem(doc, section, items.length, defaultItem(data.slice(8))));
                      }
                    } else if (data.startsWith('move:')) {
                      const [, from, fromIndex] = data.split(':');
                      if (
                        from !== undefined &&
                        fromIndex !== undefined &&
                        (section === 'expect') === (from === 'expect')
                      ) {
                        applyDoc(
                          moveItem(
                            doc,
                            from as BuilderSection,
                            Number(fromIndex),
                            section,
                            items.length,
                          ),
                        );
                      }
                    }
                  }}
                >
                  <h3 className="font-semibold">
                    {t(lang, `verify.builder.section.${section}`)} ({items.length})
                  </h3>
                  <ol className="mt-2 flex flex-col gap-1">
                    {items.map((item, index) => {
                      const lane = section === 'expect' ? 'expect' : laneOf(item);
                      const kind =
                        section === 'expect' ? expectKindOf(item) : stepKindOf(item);
                      const summary =
                        section === 'expect' ? expectSummaryOf(item) : stepSummaryOf(item);
                      const selected =
                        selection?.section === section && selection.index === index;
                      return (
                        <li
                          key={`${section}-${String(index)}`}
                          draggable={!readOnly}
                          data-testid={`builder-card-${section}-${String(index)}`}
                          className={`flex items-center gap-2 rounded border border-line bg-surface px-2 py-1 ${LANE_CLASS[lane] ?? ''} ${selected ? 'outline outline-2' : ''}`}
                          onDragStart={(e) => {
                            e.dataTransfer.setData(
                              'text/plain',
                              `move:${section}:${String(index)}`,
                            );
                          }}
                        >
                          <button
                            type="button"
                            className="min-h-11 flex-1 text-left"
                            onClick={() => {
                              setSelection({ section, index });
                            }}
                          >
                            <span className="font-mono font-semibold">{kind}</span>{' '}
                            <span className="text-sm text-muted">
                              [{t(lang, `verify.builder.lane.${lane}`)}]
                            </span>{' '}
                            <span className="font-mono text-sm">{summary}</span>
                            {kind === 'run' && (
                              <span className="ml-2 rounded border border-line px-1 text-xs">
                                macro opaque
                              </span>
                            )}
                          </button>
                          <button
                            type="button"
                            aria-label={`${t(lang, 'verify.builder.moveUp')} ${kind} ${String(index)}`}
                            data-testid={`builder-up-${section}-${String(index)}`}
                            className="min-h-11 min-w-11 rounded border border-line"
                            disabled={readOnly || index === 0}
                            onClick={() => {
                              applyDoc(moveItem(doc, section, index, section, index - 1));
                              setSelection({ section, index: index - 1 });
                            }}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            aria-label={`${t(lang, 'verify.builder.moveDown')} ${kind} ${String(index)}`}
                            data-testid={`builder-down-${section}-${String(index)}`}
                            className="min-h-11 min-w-11 rounded border border-line"
                            disabled={readOnly || index === items.length - 1}
                            onClick={() => {
                              applyDoc(moveItem(doc, section, index, section, index + 1));
                              setSelection({ section, index: index + 1 });
                            }}
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            aria-label={`${t(lang, 'verify.builder.duplicate')} ${kind} ${String(index)}`}
                            className="min-h-11 rounded border border-line px-2"
                            disabled={readOnly}
                            onClick={() => {
                              applyDoc(duplicateItem(doc, section, index));
                            }}
                          >
                            {t(lang, 'verify.builder.duplicate')}
                          </button>
                          <button
                            type="button"
                            aria-label={`${t(lang, 'verify.builder.remove')} ${kind} ${String(index)}`}
                            className="min-h-11 rounded border border-line px-2"
                            disabled={readOnly}
                            onClick={() => {
                              applyDoc(removeItem(doc, section, index));
                              setSelection(null);
                            }}
                          >
                            {t(lang, 'verify.builder.remove')}
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              );
            })}
          </section>

          <aside aria-label={t(lang, 'verify.builder.properties')} data-testid="builder-properties">
            <h2 className="font-semibold">{t(lang, 'verify.builder.properties')}</h2>
            <ZodForm
              key={str(test['id'])}
              lang={lang}
              schema={headerSchema}
              fields={[
                { name: 'id', label: t(lang, 'verify.builder.testId'), type: 'text' },
                { name: 'title', label: t(lang, 'verify.builder.testTitle'), type: 'text' },
                {
                  name: 'isolation',
                  label: t(lang, 'verify.builder.isolation'),
                  type: 'select',
                  options: [
                    { value: 'baseline', label: 'baseline' },
                    { value: 'reset', label: 'reset' },
                    { value: 'none', label: 'none' },
                  ],
                },
                { name: 'only', label: t(lang, 'verify.builder.only'), type: 'bool' },
              ]}
              initial={{
                id: str(test['id']),
                title: typeof test['title'] === 'string' ? test['title'] : '',
                isolation: typeof test['isolation'] === 'string' ? test['isolation'] : 'baseline',
                only: test['only'] === true,
              }}
              submitLabel={t(lang, 'verify.builder.save')}
              onSubmit={(data) => {
                if (readOnly) return;
                let next = setTestField(doc, 'id', data.id);
                next = setTestField(next, 'title', data.title === '' ? undefined : data.title);
                next = setTestField(next, 'isolation', data.isolation);
                next = setTestField(next, 'only', data.only ? true : undefined);
                applyDoc(next);
              }}
            />
            {selection === null || selectedItem === null ? (
              <p className="mt-4 text-muted">{t(lang, 'verify.builder.noSelection')}</p>
            ) : (
              <StepProperties
                lang={lang}
                section={selection.section}
                item={selectedItem}
                readOnly={readOnly}
                picker={opened.picker}
                onChange={updateSelected}
              />
            )}
          </aside>
        </div>
      )}

      <section className="mt-4 rounded border border-line p-3" data-testid="builder-diagnostics">
        <h2 className="font-semibold">{t(lang, 'verify.builder.diagnostics')}</h2>
        {diagnostics.length === 0 ? (
          <p className="text-muted">{t(lang, 'verify.builder.noDiagnostics')}</p>
        ) : (
          <ul className="mt-1">
            {diagnostics.map((d, i) => (
              <li key={`${d.code}-${String(i)}`} className="font-mono text-sm">
                {d.code} [{d.severity}] {d.message}
                {d.line !== undefined && ` (${String(d.line)}:${String(d.col ?? 1)})`}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

function StepProperties(props: {
  lang: Lang;
  section: BuilderSection;
  item: unknown;
  readOnly: boolean;
  picker: BuilderTestResponse['picker'];
  onChange: (item: unknown) => void;
}) {
  const { lang, item, readOnly, picker } = props;
  if (!isRecord(item)) return null;
  const kind = props.section === 'expect' ? expectKindOf(item) : stepKindOf(item);
  const value = props.section === 'expect' ? item : item[kind];

  const setField = (field: string, fieldValue: unknown): void => {
    if (props.section === 'expect') {
      props.onChange({ ...item, [field]: fieldValue });
      return;
    }
    if (isRecord(value)) {
      props.onChange({ [kind]: { ...value, [field]: fieldValue } });
    } else {
      props.onChange({ [kind]: fieldValue });
    }
  };

  const textField = (field: string, label: string, current: string) => (
    <label key={field} className="mt-3 block">
      {label}
      <input
        data-testid={`builder-prop-${field}`}
        type="text"
        className="mt-1 min-h-11 w-full rounded border border-line bg-surface px-2 font-mono"
        value={current}
        readOnly={readOnly}
        onChange={(e) => {
          setField(field, e.target.value);
        }}
      />
    </label>
  );

  const numberField = (field: string, label: string, current: number) => (
    <label key={field} className="mt-3 block">
      {label}
      <input
        data-testid={`builder-prop-${field}`}
        type="number"
        className="mt-1 min-h-11 w-full rounded border border-line bg-surface px-2"
        value={current}
        readOnly={readOnly}
        onChange={(e) => {
          setField(field, Number(e.target.value));
        }}
      />
    </label>
  );

  const equipmentPicker = (current: string) => (
    <div className="mt-3">
      <EntityPicker
        lang={lang}
        label="equipment"
        value={current}
        options={picker.equipment.map((eq) => ({
          id: eq.id,
          label: eq.id,
          detail: eq.model,
        }))}
        onPick={(option) => {
          if (!readOnly) setField('equipment', option.id);
        }}
      />
      <p className="font-mono text-sm">{current}</p>
    </div>
  );

  const tagPicker = (field: string, current: string) => (
    <div className="mt-3">
      <EntityPicker
        lang={lang}
        label={field}
        value={current}
        options={picker.tags.map((tag) => ({ id: tag, label: tag }))}
        onPick={(option) => {
          if (!readOnly) setField(field, option.id);
        }}
      />
      <p className="font-mono text-sm">{current}</p>
    </div>
  );

  if (props.section === 'expect') {
    const rec = item;
    return (
      <div data-testid="builder-step-properties">
        <h3 className="mt-4 font-mono font-semibold">expect:{kind}</h3>
        {kind === 'within' && numberField('within', 'within (ms)', Number(rec['within'] ?? 0))}
        {kind === 'never' && numberField('for', 'for (ms)', Number(rec['for'] ?? 0))}
        {(kind === 'assert' || kind === 'within') && (
          <ExprInput
            lang={lang}
            label="assert"
            value={typeof rec['assert'] === 'string' ? rec['assert'] : ''}
            readOnly={readOnly}
            onChange={(v) => {
              setField('assert', v);
            }}
          />
        )}
        {kind === 'never' && (
          <ExprInput
            lang={lang}
            label="never"
            value={typeof rec['never'] === 'string' ? rec['never'] : ''}
            readOnly={readOnly}
            onChange={(v) => {
              setField('never', v);
            }}
          />
        )}
        {kind === 'stableFor' && isRecord(rec['stableFor']) && (
          <>
            <ExprInput
              lang={lang}
              label="stableFor.assert"
              value={str(rec['stableFor']['assert'])}
              readOnly={readOnly}
              onChange={(v) => {
                props.onChange({
                  stableFor: { ...(rec['stableFor'] as RawRecord), assert: v },
                });
              }}
            />
            {numberField('duration', 'duration (ms)', Number(rec['stableFor']['duration'] ?? 0))}
          </>
        )}
        {textField('message', 'message', typeof rec['message'] === 'string' ? rec['message'] : '')}
      </div>
    );
  }

  return (
    <div data-testid="builder-step-properties">
      <h3 className="mt-4 font-mono font-semibold">{kind}</h3>
      {kind === 'inject' && isRecord(value) && (
        <>
          {equipmentPicker(str(value['equipment']))}
          <div className="mt-3">
            <EntityPicker
              lang={lang}
              label="fault"
              value={str(value['fault'])}
              options={(
                picker.equipment.find((eq) => eq.id === value['equipment'])?.faults ?? []
              ).map((fault) => ({ id: fault, label: fault }))}
              onPick={(option) => {
                if (!readOnly) setField('fault', option.id);
              }}
            />
            <p className="font-mono text-sm">{str(value['fault'])}</p>
          </div>
          {textField('fault', 'fault', str(value['fault']))}
        </>
      )}
      {kind === 'source' && isRecord(value) && (
        <>
          {equipmentPicker(str(value['equipment']))}
          {textField(
            'value',
            'value',
            typeof value['value'] === 'string' || typeof value['value'] === 'number' || typeof value['value'] === 'boolean'
              ? String(value['value'])
              : '',
          )}
        </>
      )}
      {kind === 'pulse' && isRecord(value) && (
        <>
          {tagPicker('tag', str(value['tag']))}
          {numberField('ms', 'ms', Number(value['ms'] ?? 0))}
        </>
      )}
      {(kind === 'set' || kind === 'force' || kind === 'plcWrite') && isRecord(value) && (
        <div className="mt-3">
          {Object.entries(value).map(([tag, v]) => (
            <div key={tag} className="flex items-center gap-2">
              <span className="font-mono">{tag}</span>
              <input
                aria-label={`${kind} ${tag}`}
                data-testid={`builder-prop-set-${tag}`}
                type="text"
                className="min-h-11 flex-1 rounded border border-line bg-surface px-2 font-mono"
                value={String(v)}
                readOnly={readOnly}
                onChange={(e) => {
                  const raw = e.target.value;
                  const parsed =
                    raw === 'true' ? true : raw === 'false' ? false : Number.isNaN(Number(raw)) || raw === '' ? raw : Number(raw);
                  props.onChange({ [kind]: { ...value, [tag]: parsed } });
                }}
              />
            </div>
          ))}
          <EntityPicker
            lang={lang}
            label="tag"
            options={picker.tags.map((tag) => ({ id: tag, label: tag }))}
            onPick={(option) => {
              if (!readOnly) props.onChange({ [kind]: { ...value, [option.id]: true } });
            }}
          />
        </div>
      )}
      {kind === 'wait' && typeof value === 'number' && (
        <label className="mt-3 block">
          wait (ms)
          <input
            data-testid="builder-prop-wait"
            type="number"
            className="mt-1 min-h-11 w-full rounded border border-line bg-surface px-2"
            value={value}
            readOnly={readOnly}
            onChange={(e) => {
              props.onChange({ wait: Number(e.target.value) });
            }}
          />
        </label>
      )}
      {kind === 'wait' && isRecord(value) && (
        <>
          <ExprInput
            lang={lang}
            label="wait.until"
            value={str(value['until'])}
            readOnly={readOnly}
            onChange={(v) => {
              setField('until', v);
            }}
          />
          {numberField('timeout', 'timeout (ms)', Number(value['timeout'] ?? 0))}
        </>
      )}
      {kind === 'log' && (
        <label className="mt-3 block">
          log
          <input
            data-testid="builder-prop-log"
            type="text"
            className="mt-1 min-h-11 w-full rounded border border-line bg-surface px-2"
            value={str(value)}
            readOnly={readOnly}
            onChange={(e) => {
              props.onChange({ log: e.target.value });
            }}
          />
        </label>
      )}
      {kind === 'controller' && isRecord(value) && (
        <label className="mt-3 block">
          action
          <select
            data-testid="builder-prop-action"
            className="mt-1 min-h-11 w-full rounded border border-line bg-surface px-2"
            value={(str(value['action']) || 'start')}
            disabled={readOnly}
            onChange={(e) => {
              setField('action', e.target.value);
            }}
          >
            <option value="start">start</option>
            <option value="stop">stop</option>
            <option value="reset">reset</option>
          </select>
        </label>
      )}
      {kind === 'run' && (
        <p className="mt-3 text-muted">
          macro opaque — {stepSummaryOf(item)} (sửa qua tab YAML)
        </p>
      )}
      {kind === 'expect' && Array.isArray(value) && (
        <div className="mt-3">
          {value.map((exp, i) => (
            <p key={String(i)} className="font-mono text-sm">
              {expectKindOf(exp)}: {expectSummaryOf(exp)}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
