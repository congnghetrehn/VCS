// Model Studio canvas — @vcs/web (P6.5.3 Q1=A, docs/plans/P6.5.3.md
// mục 3.1): palette catalog process-kit kéo-thả/bấm-thêm, canvas khối
// + cổng + dây nối SVG, nối kiểm đơn vị ngay khi nối, inspector
// params/cổng/output/input validate, xóa/nhân bản, undo/redo,
// auto-layout, lưu validate-trước-ghi etag atomic phía server.
// Engineer sửa; instructor/witness read-only (điều khiển disabled);
// trainee không vào route + API 403. UI chỉ qua API (Electron
// guardrail), catalog/đơn vị suy do server cấp DTO.
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  Diagnostic,
  ProcessBlockCatalogDto,
  ProcessGraphDto,
} from '@vcs/schemas';
import { saveProcessGraph, validateProcessYaml } from '../api/process.js';
import { t, type Lang } from '../i18n/index.js';
import { Alert } from '../ui/Alert.js';
import { buttonClassName } from '../ui/Button.js';
import { inputClassName } from '../ui/Field.js';
import {
  addBlock,
  addDeclaredInput,
  addOutput,
  applyAutoLayout,
  blockInputMap,
  cloneDef,
  connectPort,
  createHistory,
  duplicateBlock,
  emptyStudioDef,
  moveBlock,
  parseBlockRef,
  pushHistory,
  redoHistory,
  removeBlock,
  removeDeclaredInput,
  removeOutput,
  serializeProcessYaml,
  setBlockExpr,
  setBlockParam,
  setBlockUnit,
  setPortSource,
  studioPositions,
  undoHistory,
  validateParamText,
  type OutputUnits,
  type StudioDef,
  type StudioHistory,
} from './process-studio-core.js';

export interface ProcessStudioProps {
  lang: Lang;
  graph: ProcessGraphDto;
  readOnly: boolean;
  onSaved: (graph: ProcessGraphDto) => void;
}

const BLOCK_W = 190;

export default function ProcessStudio(props: ProcessStudioProps) {
  const { lang, graph, readOnly } = props;
  const catalog = graph.catalog;
  // Dựng lại khi DTO đồ thị đổi (nạp lại/lưu xong etag mới); sửa
  // canvas cục bộ không đổi object graph của cha nên không mất dirty.
  const initialDef = useMemo(
    () => cloneDef(graph.def ?? emptyStudioDef()),
    [graph],
  );
  const [history, setHistory] = useState<StudioHistory>(() => createHistory(initialDef));
  const [selectedId, setSelectedId] = useState<string | null>(
    initialDef.blocks[0]?.id ?? null,
  );
  const [pending, setPending] = useState<{ blockId: string; output: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
  const [busy, setBusy] = useState(false);
  const [paramErrors, setParamErrors] = useState<Record<string, string>>({});
  const [outputName, setOutputName] = useState('');
  const [outputFrom, setOutputFrom] = useState('');
  const [outputUnit, setOutputUnit] = useState('');
  const [inputName, setInputName] = useState('');
  const [inputUnit, setInputUnit] = useState('');
  const dragRef = useRef<{
    id: string;
    dx: number;
    dy: number;
    startDef: StudioDef;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    setHistory(createHistory(initialDef));
    setSelectedId(initialDef.blocks[0]?.id ?? null);
    setPending(null);
    setDiagnostics([]);
  }, [initialDef]);

  const def = history.present;
  const dirty = JSON.stringify(def) !== JSON.stringify(initialDef);
  const positions = useMemo(() => studioPositions(def, catalog), [def, catalog]);
  const outputUnits = useMemo<OutputUnits>(() => {
    const units: Record<string, Record<string, string>> = {};
    for (const block of graph.blocks) units[block.id] = { ...block.outputUnits };
    // Unit khai cục bộ trên canvas thắng bản đã lưu (chưa lưu vẫn
    // kiểm nối được); server compile lại khi validate/lưu là chốt.
    for (const block of def.blocks) {
      if (block.unit !== undefined) {
        units[block.id] = { ...(units[block.id] ?? {}), out: block.unit };
      }
    }
    return units;
  }, [graph.blocks, def.blocks]);

  const selected = def.blocks.find((b) => b.id === selectedId);
  const selectedSpec: ProcessBlockCatalogDto | undefined = catalog.find(
    (c) => c.type === selected?.type,
  );

  const apply = (next: StudioDef): void => {
    setHistory((h) => pushHistory(h, next));
    setMessage(null);
  };

  const canvasW = Math.max(
    760,
    ...Object.values(positions).map((p) => p.x + BLOCK_W + 60),
  );
  const canvasH = Math.max(440, ...Object.values(positions).map((p) => p.y + 190));

  const connections = useMemo(() => {
    const lines: Array<{
      key: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }> = [];
    for (const block of def.blocks) {
      const spec = catalog.find((c) => c.type === block.type);
      const ports = [
        ...(spec?.inputs ?? []),
        ...(spec?.optionalInputs ?? []),
        ...Object.keys(blockInputMap(block, catalog)).filter(
          (p) => !(spec?.inputs ?? []).includes(p) && !(spec?.optionalInputs ?? []).includes(p),
        ),
      ];
      for (const [port, ref] of Object.entries(blockInputMap(block, catalog))) {
        const parsed = parseBlockRef(ref);
        if (parsed === undefined) continue;
        const fromPos = positions[parsed.blockId];
        const toPos = positions[block.id];
        const fromBlock = def.blocks.find((b) => b.id === parsed.blockId);
        const fromSpec = catalog.find((c) => c.type === fromBlock?.type);
        if (fromPos === undefined || toPos === undefined) continue;
        const outIndex = Math.max(0, (fromSpec?.outputs ?? ['out']).indexOf(parsed.output));
        const inIndex = Math.max(0, ports.indexOf(port));
        lines.push({
          key: `${parsed.blockId}.${parsed.output}->${block.id}.${port}`,
          x1: fromPos.x + BLOCK_W,
          y1: fromPos.y + 52 + outIndex * 22,
          x2: toPos.x,
          y2: toPos.y + 52 + inIndex * 22,
        });
      }
    }
    return lines;
  }, [def, catalog, positions]);

  const onPortOut = (blockId: string, output: string): void => {
    if (readOnly) return;
    setPending({ blockId, output });
    setError(null);
  };

  const onPortIn = (blockId: string, port: string): void => {
    if (readOnly || pending === null) return;
    const result = connectPort(
      def,
      catalog,
      outputUnits,
      pending.blockId,
      pending.output,
      blockId,
      port,
    );
    if (!result.ok) {
      setError(
        result.reason === 'unit'
          ? `${t(lang, 'process.studio.unitMismatch')} ${pending.blockId}.${pending.output} (${result.fromUnit ?? '?'}) → ${blockId}.${port} (${result.toUnit ?? '?'})`
          : t(lang, 'process.studio.invalidValue'),
      );
      return;
    }
    apply(result.def);
    setPending(null);
    setSelectedId(blockId);
  };

  const addFromPalette = (type: ProcessBlockCatalogDto['type'], pos?: { x: number; y: number }): void => {
    if (readOnly) return;
    const count = def.blocks.length;
    const added = addBlock(
      def,
      catalog,
      type,
      pos ?? { x: 40 + (count % 4) * 240, y: 40 + Math.floor(count / 4) * 150 },
    );
    apply(added.def);
    setSelectedId(added.id);
  };

  const runValidate = async (save: boolean): Promise<void> => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const yaml = serializeProcessYaml(def);
      const validated = await validateProcessYaml(yaml);
      setDiagnostics(validated.diagnostics);
      if (validated.diagnostics.some((d) => d.severity === 'error')) {
        setError(t(lang, 'process.studio.diagnostics'));
        return;
      }
      if (!save) {
        setMessage(t(lang, 'process.studio.validateOk'));
        return;
      }
      const saved = await saveProcessGraph(yaml, graph.etag);
      setDiagnostics(saved.diagnostics);
      setMessage(t(lang, 'process.studio.saved'));
      props.onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const applyParam = (
    spec: ProcessBlockCatalogDto['params'][number],
    raw: string,
  ): void => {
    if (selected === undefined || readOnly) return;
    const key = `${selected.id}.${spec.name}`;
    if (raw.trim() === '' && spec.required !== true && spec.default === undefined) {
      setParamErrors((prev) => ({ ...prev, [key]: '' }));
      apply(setBlockParam(def, selected.id, spec.name, undefined));
      return;
    }
    const result = validateParamText(spec, raw);
    if (result.error !== undefined || result.value === undefined) {
      setParamErrors((prev) => ({
        ...prev,
        [key]: `${t(lang, 'process.studio.paramError')}: ${spec.name} (${result.error ?? '?'})`,
      }));
      return;
    }
    setParamErrors((prev) => ({ ...prev, [key]: '' }));
    if (selected.type === 'Expr' && spec.name === 'expr') {
      apply(setBlockExpr(def, selected.id, raw.trim()));
    } else {
      apply(setBlockParam(def, selected.id, spec.name, result.value));
    }
  };

  const applyPortSource = (port: string, raw: string): void => {
    if (selected === undefined || readOnly) return;
    const text = raw.trim();
    if (text === '') {
      apply(setPortSource(def, catalog, selected.id, port, undefined));
      return;
    }
    const parsed = parseBlockRef(text);
    if (parsed !== undefined) {
      const result = connectPort(
        def,
        catalog,
        outputUnits,
        parsed.blockId,
        parsed.output,
        selected.id,
        port,
      );
      if (!result.ok) {
        setError(
          result.reason === 'unit'
            ? `${t(lang, 'process.studio.unitMismatch')} ${text} (${result.fromUnit ?? '?'}) → ${selected.id}.${port} (${result.toUnit ?? '?'})`
            : t(lang, 'process.studio.invalidValue'),
        );
        return;
      }
      apply(result.def);
      return;
    }
    const numeric = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(text)
      ? Number(text)
      : undefined;
    apply(setPortSource(def, catalog, selected.id, port, numeric ?? text));
  };

  return (
    <article
      className="mt-6 rounded border border-line bg-surface p-4"
      data-testid="process-studio"
    >
      <h2 className="font-bold">{t(lang, 'process.studio.title')}</h2>
      <p className="mt-1 text-sm text-muted">{t(lang, 'process.studio.hint')}</p>
      {!graph.exists && (
        <p className="mt-2 text-sm text-muted" data-testid="process-studio-empty">
          {t(lang, 'process.studio.emptyCreate')}
        </p>
      )}
      {readOnly && (
        <p className="mt-2 text-sm text-muted" data-testid="process-studio-readonly">
          {t(lang, 'process.studio.readOnly')}
        </p>
      )}
      {error !== null && (
        <div className="mt-3" data-testid="process-studio-error">
          <Alert level="error" lang={lang}>
            {error}
          </Alert>
        </div>
      )}
      {message !== null && (
        <div className="mt-3" data-testid="process-studio-message">
          <Alert level="success" lang={lang}>
            {message}
          </Alert>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={buttonClassName()}
          data-testid="process-studio-undo"
          disabled={readOnly || history.past.length === 0}
          onClick={() => {
            setHistory((h) => undoHistory(h));
          }}
        >
          {t(lang, 'process.studio.undo')}
        </button>
        <button
          type="button"
          className={buttonClassName()}
          data-testid="process-studio-redo"
          disabled={readOnly || history.future.length === 0}
          onClick={() => {
            setHistory((h) => redoHistory(h));
          }}
        >
          {t(lang, 'process.studio.redo')}
        </button>
        <button
          type="button"
          className={buttonClassName()}
          data-testid="process-studio-autolayout"
          disabled={readOnly}
          onClick={() => {
            apply(applyAutoLayout(def, catalog));
          }}
        >
          {t(lang, 'process.studio.autoLayout')}
        </button>
        <button
          type="button"
          className={buttonClassName()}
          data-testid="process-studio-validate"
          disabled={busy}
          onClick={() => {
            void runValidate(false);
          }}
        >
          {t(lang, 'process.studio.validate')}
        </button>
        <button
          type="button"
          className={buttonClassName()}
          data-testid="process-studio-save"
          disabled={readOnly || busy || !dirty}
          onClick={() => {
            void runValidate(true);
          }}
        >
          {busy ? t(lang, 'process.studio.saving') : t(lang, 'process.studio.save')}
        </button>
        {dirty && (
          <span className="text-sm text-muted" data-testid="process-studio-dirty">
            {t(lang, 'process.studio.dirty')}
          </span>
        )}
        <span className="text-sm text-muted">
          {pending === null
            ? t(lang, 'process.studio.connectHint')
            : `${t(lang, 'process.studio.connectPending')} ${pending.blockId}.${pending.output}…`}
        </span>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[220px_1fr]">
        <div>
          <h3 className="text-sm font-bold">{t(lang, 'process.studio.palette')}</h3>
          <p className="text-xs text-muted">{t(lang, 'process.studio.paletteHint')}</p>
          <div className="mt-2 flex max-h-[440px] flex-col gap-1 overflow-y-auto pr-1">
            {catalog.map((item) => (
              <button
                key={item.type}
                type="button"
                className={`${buttonClassName()} text-left`}
                data-testid={`process-palette-${item.type}`}
                disabled={readOnly}
                draggable={!readOnly}
                title={item.description}
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', item.type);
                }}
                onClick={() => {
                  addFromPalette(item.type);
                }}
              >
                {item.type}
                {item.stateful ? ' •' : ''}
              </button>
            ))}
          </div>
        </div>

        <div
          className="relative overflow-auto rounded border border-line"
          data-testid="process-studio-canvas"
          style={{ maxHeight: 520 }}
          onDragOver={(e) => {
            if (!readOnly) e.preventDefault();
          }}
          onDrop={(e) => {
            if (readOnly) return;
            e.preventDefault();
            const type = e.dataTransfer.getData('text/plain');
            const item = catalog.find((c) => c.type === type);
            if (item === undefined) return;
            const rect = e.currentTarget.getBoundingClientRect();
            addFromPalette(item.type, {
              x: e.clientX - rect.left + e.currentTarget.scrollLeft - 40,
              y: e.clientY - rect.top + e.currentTarget.scrollTop - 20,
            });
          }}
        >
          <div className="relative" style={{ width: canvasW, height: canvasH }}>
            <svg
              className="absolute inset-0 text-muted"
              width={canvasW}
              height={canvasH}
              aria-hidden="true"
            >
              {connections.map((line) => (
                <line
                  key={line.key}
                  x1={line.x1}
                  y1={line.y1}
                  x2={line.x2}
                  y2={line.y2}
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
              ))}
            </svg>
            {def.blocks.map((block) => {
              const pos = positions[block.id] ?? { x: 40, y: 40 };
              const spec = catalog.find((c) => c.type === block.type);
              const inputMap = blockInputMap(block, catalog);
              const ports = [
                ...(spec?.inputs ?? []),
                ...(spec?.optionalInputs ?? []),
                ...Object.keys(inputMap).filter(
                  (p) =>
                    !(spec?.inputs ?? []).includes(p) &&
                    !(spec?.optionalInputs ?? []).includes(p),
                ),
              ];
              const isSelected = block.id === selectedId;
              return (
                <div
                  key={block.id}
                  className={`absolute rounded border bg-surface p-2 text-sm ${
                    isSelected ? 'border-2' : 'border-line'
                  }`}
                  style={{ left: pos.x, top: pos.y, width: BLOCK_W }}
                  data-testid={`process-studio-block-${block.id}`}
                >
                  <div
                    className={readOnly ? '' : 'cursor-move'}
                    data-testid={`process-studio-drag-${block.id}`}
                    onPointerDown={(e) => {
                      setSelectedId(block.id);
                      if (readOnly) return;
                      dragRef.current = {
                        id: block.id,
                        dx: e.clientX - pos.x,
                        dy: e.clientY - pos.y,
                        startDef: cloneDef(def),
                        moved: false,
                      };
                      const onMove = (ev: PointerEvent): void => {
                        const drag = dragRef.current;
                        if (drag === null) return;
                        drag.moved = true;
                        setHistory((h) => ({
                          ...h,
                          present: moveBlock(h.present, drag.id, {
                            x: ev.clientX - drag.dx,
                            y: ev.clientY - drag.dy,
                          }),
                        }));
                      };
                      const onUp = (): void => {
                        window.removeEventListener('pointermove', onMove);
                        window.removeEventListener('pointerup', onUp);
                        const drag = dragRef.current;
                        dragRef.current = null;
                        if (drag !== null && drag.moved) {
                          setHistory((h) => ({
                            past: [...h.past, drag.startDef].slice(-100),
                            present: h.present,
                            future: [],
                          }));
                        }
                      };
                      window.addEventListener('pointermove', onMove);
                      window.addEventListener('pointerup', onUp);
                    }}
                  >
                    <strong>{block.id}</strong>{' '}
                    <span className="text-muted">
                      {block.type}
                      {block.unit !== undefined ? ` (${block.unit})` : ''}
                    </span>
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-1">
                    <div className="flex flex-col items-start gap-1">
                      {ports.map((port) => (
                        <button
                          key={port}
                          type="button"
                          className="rounded border border-line px-1 text-xs"
                          data-testid={`process-port-in-${block.id}-${port}`}
                          disabled={readOnly}
                          title={String(inputMap[port] ?? '')}
                          onClick={() => {
                            setSelectedId(block.id);
                            onPortIn(block.id, port);
                          }}
                        >
                          ▸{port}
                          {inputMap[port] !== undefined ? `=${String(inputMap[port])}` : ''}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      {(spec?.outputs ?? ['out']).map((output) => (
                        <button
                          key={output}
                          type="button"
                          className={`rounded border px-1 text-xs ${
                            pending?.blockId === block.id && pending.output === output
                              ? 'border-2'
                              : 'border-line'
                          }`}
                          data-testid={`process-port-out-${block.id}-${output}`}
                          disabled={readOnly}
                          onClick={() => {
                            setSelectedId(block.id);
                            onPortOut(block.id, output);
                          }}
                        >
                          {output}
                          {outputUnits[block.id]?.[output] !== undefined
                            ? ` (${outputUnits[block.id]?.[output] ?? ''})`
                            : ''}
                          ▸
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div data-testid="process-studio-inspector">
          <h3 className="text-sm font-bold">{t(lang, 'process.studio.inspector')}</h3>
          {selected === undefined ? (
            <p className="mt-1 text-sm text-muted">{t(lang, 'process.studio.noSelection')}</p>
          ) : (
            <div className="mt-2 flex flex-col gap-2 text-sm">
              <p>
                <strong>{selected.id}</strong> · {selected.type}
                {selectedSpec !== undefined ? ` — ${selectedSpec.description}` : ''}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={buttonClassName()}
                  data-testid="process-studio-duplicate"
                  disabled={readOnly}
                  onClick={() => {
                    const dup = duplicateBlock(def, selected.id);
                    if (dup !== undefined) {
                      apply(dup.def);
                      setSelectedId(dup.id);
                    }
                  }}
                >
                  {t(lang, 'process.studio.duplicate')}
                </button>
                <button
                  type="button"
                  className={buttonClassName()}
                  data-testid="process-studio-delete"
                  disabled={readOnly}
                  onClick={() => {
                    apply(removeBlock(def, catalog, selected.id));
                    setSelectedId(null);
                  }}
                >
                  {t(lang, 'process.studio.delete')}
                </button>
              </div>
              <label>
                {t(lang, 'process.studio.unit')}
                <input
                  key={`${selected.id}-unit-${selected.unit ?? ''}`}
                  className={`${inputClassName} ml-2 w-28`}
                  data-testid="process-studio-unit"
                  defaultValue={selected.unit ?? ''}
                  disabled={readOnly}
                  onBlur={(e) => {
                    const next = setBlockUnit(def, selected.id, e.target.value);
                    if (next === undefined) {
                      setError(t(lang, 'process.studio.invalidValue'));
                    } else {
                      apply(next);
                    }
                  }}
                />
              </label>
              <fieldset>
                <legend className="font-bold">{t(lang, 'process.studio.params')}</legend>
                {(selectedSpec?.params ?? []).map((spec) => {
                  const current =
                    selected.type === 'Expr' && spec.name === 'expr'
                      ? selected.expr
                      : selected.params?.[spec.name];
                  const text =
                    current === undefined
                      ? ''
                      : typeof current === 'object'
                        ? JSON.stringify(current)
                        : String(current);
                  const errorKey = `${selected.id}.${spec.name}`;
                  return (
                    <label key={spec.name} className="mt-1 block">
                      {spec.name}
                      {spec.required === true ? ' *' : ''}
                      <input
                        key={`${errorKey}-${text}`}
                        className={`${inputClassName} ml-2 w-56 font-mono`}
                        data-testid={`process-param-${selected.id}-${spec.name}`}
                        defaultValue={text}
                        disabled={readOnly}
                        onBlur={(e) => {
                          if (e.target.value !== text) applyParam(spec, e.target.value);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            applyParam(spec, (e.target as HTMLInputElement).value);
                          }
                        }}
                      />
                      {paramErrors[errorKey] !== undefined && paramErrors[errorKey] !== '' && (
                        <span className="ml-2 text-xs">{paramErrors[errorKey]}</span>
                      )}
                    </label>
                  );
                })}
                {Object.entries(selected.params ?? {})
                  .filter(
                    ([name]) =>
                      !(selectedSpec?.params ?? []).some((p) => p.name === name),
                  )
                  .map(([name, value]) => (
                    <label key={name} className="mt-1 block">
                      {name}
                      <input
                        key={`${selected.id}-${name}-${JSON.stringify(value)}`}
                        className={`${inputClassName} ml-2 w-56 font-mono`}
                        data-testid={`process-param-${selected.id}-${name}`}
                        defaultValue={typeof value === 'object' ? JSON.stringify(value) : String(value)}
                        disabled={readOnly}
                        onBlur={(e) => {
                          const num = Number(e.target.value);
                          if (!Number.isFinite(num)) {
                            setError(
                              `${t(lang, 'process.studio.paramError')}: ${name} (finite)`,
                            );
                            return;
                          }
                          apply(setBlockParam(def, selected.id, name, num));
                        }}
                      />
                    </label>
                  ))}
              </fieldset>
              <fieldset>
                <legend className="font-bold">{t(lang, 'process.studio.portSource')}</legend>
                {[
                  ...(selectedSpec?.inputs ?? []),
                  ...(selectedSpec?.optionalInputs ?? []),
                  ...Object.keys(blockInputMap(selected, catalog)).filter(
                    (p) =>
                      !(selectedSpec?.inputs ?? []).includes(p) &&
                      !(selectedSpec?.optionalInputs ?? []).includes(p),
                  ),
                ].map((port) => {
                  const current = blockInputMap(selected, catalog)[port];
                  return (
                    <div key={port} className="mt-1 flex items-center gap-1">
                      <label>
                        {port}
                        <input
                          key={`${selected.id}-${port}-${String(current ?? '')}`}
                          className={`${inputClassName} ml-2 w-44 font-mono`}
                          data-testid={`process-port-source-${selected.id}-${port}`}
                          defaultValue={current === undefined ? '' : String(current)}
                          disabled={readOnly}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              applyPortSource(port, (e.target as HTMLInputElement).value);
                            }
                          }}
                          onBlur={(e) => {
                            if (e.target.value !== String(current ?? '')) {
                              applyPortSource(port, e.target.value);
                            }
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        className={buttonClassName()}
                        data-testid={`process-port-disconnect-${selected.id}-${port}`}
                        disabled={readOnly || current === undefined}
                        onClick={() => {
                          apply(setPortSource(def, catalog, selected.id, port, undefined));
                        }}
                      >
                        {t(lang, 'process.studio.disconnect')}
                      </button>
                    </div>
                  );
                })}
              </fieldset>
            </div>
          )}
        </div>

        <div data-testid="process-studio-outputs">
          <h3 className="text-sm font-bold">{t(lang, 'process.studio.outputs')}</h3>
          <ul className="mt-1 text-sm">
            {(def.outputs ?? []).map((output) => (
              <li key={output.name} className="flex items-center gap-2">
                <span>
                  {output.name} ← {output.from} ({output.unit ?? '?'})
                </span>
                <button
                  type="button"
                  className={buttonClassName()}
                  data-testid={`process-output-remove-${output.name}`}
                  disabled={readOnly}
                  onClick={() => {
                    apply(removeOutput(def, output.name));
                  }}
                >
                  {t(lang, 'process.studio.remove')}
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap gap-1 text-sm">
            <input
              className={`${inputClassName} w-28`}
              aria-label={t(lang, 'process.studio.outputName')}
              data-testid="process-output-name"
              placeholder={t(lang, 'process.studio.outputName')}
              value={outputName}
              disabled={readOnly}
              onChange={(e) => {
                setOutputName(e.target.value);
              }}
            />
            <select
              className={inputClassName}
              aria-label={t(lang, 'process.studio.outputFrom')}
              data-testid="process-output-from"
              value={outputFrom}
              disabled={readOnly}
              onChange={(e) => {
                setOutputFrom(e.target.value);
              }}
            >
              <option value="">{t(lang, 'process.studio.outputFrom')}</option>
              {def.blocks.flatMap((block) =>
                (catalog.find((c) => c.type === block.type)?.outputs ?? ['out']).map(
                  (output) => (
                    <option key={`${block.id}.${output}`} value={`${block.id}.${output}`}>
                      {block.id}.{output}
                    </option>
                  ),
                ),
              )}
            </select>
            <input
              className={`${inputClassName} w-24`}
              aria-label={t(lang, 'process.studio.unit')}
              data-testid="process-output-unit"
              placeholder={t(lang, 'process.studio.unit')}
              value={outputUnit}
              disabled={readOnly}
              onChange={(e) => {
                setOutputUnit(e.target.value);
              }}
            />
            <button
              type="button"
              className={buttonClassName()}
              data-testid="process-output-add"
              disabled={readOnly}
              onClick={() => {
                const next = addOutput(def, outputName.trim(), outputFrom, outputUnit);
                if (next === undefined) {
                  setError(t(lang, 'process.studio.invalidValue'));
                  return;
                }
                apply(next);
                setOutputName('');
              }}
            >
              {t(lang, 'process.studio.addOutput')}
            </button>
          </div>
        </div>

        <div data-testid="process-studio-inputs">
          <h3 className="text-sm font-bold">{t(lang, 'process.studio.inputs')}</h3>
          <ul className="mt-1 text-sm">
            {(def.inputs ?? []).map((input) => (
              <li key={input.name} className="flex items-center gap-2">
                <span>
                  {input.name} ({input.unit})
                  {input.default !== undefined ? ` = ${String(input.default)}` : ''}
                </span>
                <button
                  type="button"
                  className={buttonClassName()}
                  data-testid={`process-input-remove-${input.name}`}
                  disabled={readOnly}
                  onClick={() => {
                    apply(removeDeclaredInput(def, catalog, input.name));
                  }}
                >
                  {t(lang, 'process.studio.remove')}
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap gap-1 text-sm">
            <input
              className={`${inputClassName} w-28`}
              aria-label={t(lang, 'process.studio.inputName')}
              data-testid="process-input-name"
              placeholder={t(lang, 'process.studio.inputName')}
              value={inputName}
              disabled={readOnly}
              onChange={(e) => {
                setInputName(e.target.value);
              }}
            />
            <input
              className={`${inputClassName} w-24`}
              aria-label={t(lang, 'process.studio.unit')}
              data-testid="process-input-unit"
              placeholder={t(lang, 'process.studio.unit')}
              value={inputUnit}
              disabled={readOnly}
              onChange={(e) => {
                setInputUnit(e.target.value);
              }}
            />
            <button
              type="button"
              className={buttonClassName()}
              data-testid="process-input-add"
              disabled={readOnly}
              onClick={() => {
                const next = addDeclaredInput(def, inputName.trim(), inputUnit);
                if (next === undefined) {
                  setError(t(lang, 'process.studio.invalidValue'));
                  return;
                }
                apply(next);
                setInputName('');
              }}
            >
              {t(lang, 'process.studio.addInput')}
            </button>
          </div>
          {diagnostics.length > 0 && (
            <div className="mt-3" data-testid="process-studio-diagnostics">
              <h3 className="text-sm font-bold">
                {t(lang, 'process.studio.diagnostics')}
              </h3>
              <ul className="mt-1 text-sm">
                {diagnostics.map((d, i) => (
                  <li key={`${d.code}-${String(i)}`}>
                    {d.code}: {d.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
