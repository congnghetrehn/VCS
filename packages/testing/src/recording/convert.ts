// Converter recording → test DSL — @vcs/testing (M6 §8.3, P6.2.5 Q1/Q3).
// Thuần: journal + (trace tùy chọn) → bước DSL + gợi ý expectation kèm
// bằng chứng + YAML tất định. KHÔNG tự khẳng định expectation: chỉ
// expectation người dùng tick/sửa (opts.expectations) mới vào file.
// Sự kiện không có DSL tương đương không bị nuốt: timeScale bỏ kèm
// REC-W006, reset/snapshot.restore + fault.clear nhập nhằng → blocked
// REC-E007 (server/CLI từ chối lưu/chạy như đã đạt).

import { stringify as stringifyYaml } from 'yaml';
import type {
  ApprovedExpectation,
  ExpectationCandidate,
  JournalEvent,
  RecordingFile,
  RecordingTraceFile,
  RecordingTracePoint,
} from '@vcs/schemas';

export interface ConvertWarning {
  code: string;
  seq?: number;
  message: string;
}

export interface ConvertBlocked {
  code: 'REC-E007';
  seq?: number;
  message: string;
}

export type CandidateProvenance = ExpectationCandidate['provenance'];

export interface ConvertRecordingOptions {
  slug: string;
  title?: string;
  /** Expectation đã tick/sửa — rỗng = chỉ steps + cảnh báo (CLI). */
  expectations?: readonly ApprovedExpectation[];
  /** Seq tag.write được duyệt thành pulse (mặc định set+wait). */
  pulseSeqs?: readonly number[];
  /** Seq fault.clear → equipment khi nhập nhằng. */
  faultClearEquipment?: Readonly<Record<string, string>>;
  isolation?: 'baseline' | 'reset' | 'none';
  trace?: RecordingTraceFile;
  provenance?: CandidateProvenance;
  maxCandidates?: number;
}

export interface ConvertRecordingResult {
  testId: string;
  yaml: string;
  /** Bước DSL dạng plain object (đúng thứ tự trong YAML). */
  steps: Record<string, unknown>[];
  warnings: ConvertWarning[];
  blocked: ConvertBlocked[];
  candidates: ExpectationCandidate[];
  setupSuggestions: string[];
}

const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function exprTagRef(name: string): string {
  return IDENT_RE.test(name) ? name : `"${name.replace(/"/g, '')}"`;
}

function fmtNum(v: number): string {
  if (!Number.isFinite(v)) return String(v);
  return String(Number(v.toPrecision(10)));
}

interface TimelineItem {
  offset: number;
  order: number;
  step?: Record<string, unknown>;
  expectation?: ApprovedExpectation;
  /** Wait chèn thêm (preset có lịch) — cộng vào cursor sau item. */
  extraWaitMs?: number;
}

/** Gợi ý expectation từ trace quan sát (Q1): bằng chứng offset/trước→sau/sự kiện liên quan. */
export function suggestExpectations(
  file: RecordingFile,
  trace: RecordingTraceFile,
  provenance: CandidateProvenance,
  maxCandidates = 50,
): ExpectationCandidate[] {
  const stepMs = file.header.stepMs;
  const totalSteps = file.footer.totalSteps;
  const direct = new Set<string>();
  for (const e of file.events) {
    if (e.kind === 'tag.write') direct.add(e.name);
    if (e.kind === 'plc.write' || e.kind === 'force') direct.add(e.ref);
  }
  const stimulus = file.events.filter((e) => e.kind !== 'timeScale');
  const relatedFor = (offset: number): JournalEvent | undefined => {
    let found: JournalEvent | undefined;
    for (const e of stimulus) {
      if (e.offset <= offset) found = e;
      else break;
    }
    return found;
  };
  const byTag = new Map<string, RecordingTracePoint[]>();
  for (const t of trace.header.tags) byTag.set(t.name, []);
  for (const p of trace.points) byTag.get(p.tag)?.push(p);

  const candidates: ExpectationCandidate[] = [];
  const defaultSelected = provenance === 'recorded' || provenance === 'replay-matched';
  const push = (c: Omit<ExpectationCandidate, 'id' | 'provenance' | 'defaultSelected'>): void => {
    candidates.push({
      ...c,
      id: `cand-${String(candidates.length + 1)}-${c.tag}-${String(c.offset)}`,
      provenance,
      defaultSelected,
    });
  };

  for (const tagDef of trace.header.tags) {
    const tag = tagDef.name;
    if (direct.has(tag)) continue;
    const points = byTag.get(tag) ?? [];
    if (points.length === 0) continue;
    if (tagDef.kind === 'bool') {
      let transitions = 0;
      for (let i = 1; i < points.length; i++) {
        const prev = points[i - 1] as RecordingTracePoint;
        const cur = points[i] as RecordingTracePoint;
        if (prev.value === cur.value || cur.offset === 0) continue;
        transitions += 1;
        if (transitions > 4) break;
        const rel = relatedFor(cur.offset);
        const armOffset = rel?.offset ?? 0;
        const delaySteps = Math.max(0, cur.offset - armOffset);
        push({
          tag,
          kind: 'within',
          expr: `${exprTagRef(tag)} == ${String(cur.value)}`,
          withinMs: delaySteps * stepMs + 500,
          offset: armOffset,
          simTimeMs: cur.simTimeMs,
          before: prev.value,
          after: cur.value,
          relatedSeqs: rel !== undefined ? [rel.seq] : [],
          evidence:
            `${tag}: ${String(prev.value)} → ${String(cur.value)} tại offset ${String(cur.offset)} ` +
            `(sim ${String(cur.simTimeMs)}ms)` +
            (rel !== undefined
              ? `, sau sự kiện seq ${String(rel.seq)} (${rel.kind}) ở offset ${String(rel.offset)}`
              : ', không có sự kiện đầu vào trước đó'),
          score: 100 - Math.min(40, delaySteps),
        });
      }
      // Never: giữ nguyên suốt bản ghi trong khi có đầu vào — bằng chứng âm.
      if (transitions === 0 && stimulus.length > 0 && totalSteps > 0) {
        const first = points[0] as RecordingTracePoint;
        const rel = stimulus[0] as JournalEvent;
        const forMs = Math.max(stepMs, (totalSteps - rel.offset) * stepMs);
        push({
          tag,
          kind: 'never',
          expr: `${exprTagRef(tag)} == ${String(!(first.value as boolean))}`,
          withinMs: forMs,
          forMs,
          offset: rel.offset,
          simTimeMs: first.simTimeMs,
          before: first.value,
          after: first.value,
          relatedSeqs: [rel.seq],
          evidence:
            `${tag} giữ ${String(first.value)} suốt ${String(totalSteps)} bước ` +
            `dù có ${String(stimulus.length)} sự kiện đầu vào (đầu tiên seq ${String(rel.seq)} ${rel.kind})`,
          score: 40,
        });
      }
    } else {
      // Analog: điểm ổn định (giữ ≥10 bước hoặc cuối) lệch đáng kể so với đầu.
      const first = points[0] as RecordingTracePoint;
      const firstV = first.value as number;
      let emitted = 0;
      for (let i = 1; i < points.length && emitted < 3; i++) {
        const cur = points[i] as RecordingTracePoint;
        const next = points[i + 1];
        const holdSteps = (next?.offset ?? totalSteps) - cur.offset;
        const isLast = next === undefined;
        if (!isLast && holdSteps < 10) continue;
        const v = cur.value as number;
        const delta = Math.abs(v - firstV);
        const threshold = Math.max(0.001, Math.abs(firstV) * 0.05);
        if (delta < threshold) continue;
        // Bỏ qua nếu gần giá trị đã gợi ý cho tag này.
        const tol = Math.max(Math.abs(v) * 0.02, delta * 0.1, 0.001);
        const rel = relatedFor(cur.offset);
        const armOffset = rel?.offset ?? 0;
        const delaySteps = Math.max(0, cur.offset - armOffset);
        push({
          tag,
          kind: 'within',
          expr:
            `${exprTagRef(tag)} >= ${fmtNum(v - tol)} and ${exprTagRef(tag)} <= ${fmtNum(v + tol)}`,
          withinMs: delaySteps * stepMs + 500,
          offset: armOffset,
          simTimeMs: cur.simTimeMs,
          before: firstV,
          after: v,
          relatedSeqs: rel !== undefined ? [rel.seq] : [],
          evidence:
            `${tag}: ${fmtNum(firstV)} → ${fmtNum(v)} (ổn định từ offset ${String(cur.offset)}, ` +
            `sim ${String(cur.simTimeMs)}ms, dung sai ±${fmtNum(tol)})` +
            (rel !== undefined
              ? `, sau sự kiện seq ${String(rel.seq)} (${rel.kind}) ở offset ${String(rel.offset)}`
              : ''),
          score: 80 - Math.min(30, delaySteps),
        });
        emitted += 1;
        // Giá trị nền mới cho gợi ý tiếp theo cùng tag.
        // (firstV giữ nguyên để delta đo từ đầu — dedupe theo emitted.)
      }
    }
  }

  // Dedupe (tag+expr+offset) + xếp hạng + giới hạn.
  const seen = new Set<string>();
  const deduped = candidates.filter((c) => {
    const key = `${c.tag}|${c.expr}|${String(c.offset)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  deduped.sort((a, b) => b.score - a.score || a.offset - b.offset || a.tag.localeCompare(b.tag));
  return deduped.slice(0, maxCandidates);
}

export function convertRecordingToTest(
  file: RecordingFile,
  opts: ConvertRecordingOptions,
): ConvertRecordingResult {
  const stepMs = file.header.stepMs;
  const warnings: ConvertWarning[] = [];
  const blocked: ConvertBlocked[] = [];
  const items: TimelineItem[] = [];
  let order = 0;
  const addStep = (offset: number, step: Record<string, unknown>, extraWaitMs?: number): void => {
    items.push({
      offset,
      order: order++,
      step,
      ...(extraWaitMs !== undefined && extraWaitMs > 0 ? { extraWaitMs } : {}),
    });
  };

  const pulseSeqs = new Set(opts.pulseSeqs ?? []);
  const consumed = new Set<number>();
  // fault.clear: theo dõi inject đang active trong journal.
  const activeFaults: { equipment: string; seq: number }[] = [];
  let faultStateUnknown = false;

  for (const event of file.events) {
    if (consumed.has(event.seq)) continue;
    switch (event.kind) {
      case 'tag.write': {
        if (pulseSeqs.has(event.seq) && typeof event.value === 'boolean') {
          const next = file.events.find(
            (e) =>
              e.seq > event.seq &&
              e.kind === 'tag.write' &&
              e.name === event.name &&
              e.value === !event.value,
          );
          if (next !== undefined && next.offset > event.offset) {
            consumed.add(next.seq);
            addStep(event.offset, {
              pulse: {
                tag: event.name,
                ms: (next.offset - event.offset) * stepMs,
                value: event.value,
              },
            });
            break;
          }
          warnings.push({
            code: 'REC-W006',
            seq: event.seq,
            message: `tag.write seq ${String(event.seq)} (${event.name}) được duyệt pulse nhưng không thấy lần ghi ngược sau đó — giữ set`,
          });
        }
        addStep(event.offset, { set: { [event.name]: event.value } });
        break;
      }
      case 'plc.write':
        addStep(event.offset, { plcWrite: { [event.ref]: event.value } });
        break;
      case 'force':
        addStep(event.offset, { force: { [event.ref]: event.value } });
        break;
      case 'unforce':
        addStep(event.offset, { unforce: [event.ref] });
        break;
      case 'fault.inject': {
        const req = event.request;
        activeFaults.push({ equipment: req.target.equipment, seq: event.seq });
        const at =
          req.when.at === 'after'
            ? req.when.afterMs
            : req.when.at === 'time'
              ? Math.max(0, req.when.timeMs - event.simTimeMs)
              : undefined;
        const inject: Record<string, unknown> = { equipment: req.target.equipment };
        if ('fault' in req.target) inject['fault'] = req.target.fault;
        else {
          inject['signal'] = req.target.signal;
          inject['type'] = req.target.type;
        }
        if (req.params !== undefined) inject['params'] = req.params;
        if (at !== undefined && at > 0) inject['at'] = at;
        if (req.durationMs !== undefined) inject['duration'] = req.durationMs;
        addStep(event.offset, { inject });
        break;
      }
      case 'fault.clear': {
        const override = opts.faultClearEquipment?.[String(event.seq)];
        if (override !== undefined) {
          addStep(event.offset, { clearFault: { equipment: override } });
          const idx = activeFaults.findIndex((f) => f.equipment === override);
          if (idx >= 0) activeFaults.splice(idx, 1);
        } else if (!faultStateUnknown && activeFaults.length === 1) {
          const only = activeFaults[0] as { equipment: string; seq: number };
          addStep(event.offset, { clearFault: { equipment: only.equipment } });
          activeFaults.splice(0, 1);
        } else {
          blocked.push({
            code: 'REC-E007',
            seq: event.seq,
            message:
              `fault.clear seq ${String(event.seq)} (id ${event.id}) nhập nhằng: ` +
              `${String(activeFaults.length)} lỗi đang active trong journal` +
              (faultStateUnknown ? ' + preset không rõ số lỗi' : '') +
              ' — chọn thiết bị trong wizard (faultClearEquipment) rồi chuyển lại',
          });
          addStep(event.offset, {
            log: `REC-E007 fault.clear ${event.id} chưa map được thiết bị — chọn trong wizard`,
          });
        }
        break;
      }
      case 'fault.clearAll':
        activeFaults.length = 0;
        faultStateUnknown = false;
        addStep(event.offset, { clearFault: 'all' });
        break;
      case 'fault.preset': {
        faultStateUnknown = true;
        const when = event.when;
        const delta =
          when === undefined || when.at === 'now'
            ? 0
            : when.at === 'after'
              ? when.afterMs
              : Math.max(0, when.timeMs - event.simTimeMs);
        if (delta > 0) {
          warnings.push({
            code: 'REC-W006',
            seq: event.seq,
            message: `fault.preset seq ${String(event.seq)} có lịch +${String(delta)}ms: DSL preset không có at nên chèn wait trước preset, mốc sự kiện sau có thể lệch`,
          });
          addStep(event.offset, { wait: delta }, delta);
        }
        addStep(event.offset + Math.ceil(delta / stepMs), {
          inject: { equipment: event.equipment, preset: event.preset },
        });
        break;
      }
      case 'source.set': {
        const source: Record<string, unknown> = {
          equipment: event.equipment,
          spec: { ...event.spec },
        };
        if (event.name !== undefined) source['name'] = event.name;
        addStep(event.offset, { source });
        break;
      }
      case 'manual.set': {
        const source: Record<string, unknown> = {
          equipment: event.equipment,
          value: event.value,
        };
        if (event.name !== undefined) source['name'] = event.name;
        addStep(event.offset, { source });
        break;
      }
      case 'controller.runstop': {
        const controller: Record<string, unknown> = {
          action: event.action === 'run' ? 'start' : event.action,
        };
        if (event.controller !== undefined) controller['id'] = event.controller;
        addStep(event.offset, { controller });
        break;
      }
      case 'timeScale':
        warnings.push({
          code: 'REC-W006',
          seq: event.seq,
          message: `timeScale seq ${String(event.seq)} (${String(event.value)}) bị bỏ: test chạy timeScale max, không đổi ngữ nghĩa sim`,
        });
        break;
      case 'alarm.ack':
      case 'alarm.shelve':
      case 'alarm.unshelve':
      case 'reset':
      case 'snapshot.restore':
        blocked.push({
          code: 'REC-E007',
          seq: event.seq,
          message: `${event.kind} seq ${String(event.seq)} ở offset ${String(event.offset)} không có DSL tương đương — không lưu test như đã đạt; ghi lại đoạn không có ${event.kind}`,
        });
        addStep(event.offset, {
          log: `REC-E007 ${event.kind} trong recording không chuyển được thành DSL`,
        });
        break;
    }
  }

  for (const exp of opts.expectations ?? []) {
    items.push({
      offset: exp.offset ?? file.footer.totalSteps,
      order: order++,
      expectation: exp,
    });
  }
  items.sort((a, b) => a.offset - b.offset || a.order - b.order);

  // Dựng steps + wait theo delta offset × stepMs (cùng offset giữ seq).
  const steps: Record<string, unknown>[] = [];
  let cursor = 0;
  for (const item of items) {
    if (item.offset > cursor) {
      steps.push({ wait: (item.offset - cursor) * stepMs });
      cursor = item.offset;
    } else if (item.offset < cursor) {
      warnings.push({
        code: 'REC-W006',
        message: `mốc offset ${String(item.offset)} đứng sau cursor ${String(cursor)} (lịch preset chèn wait) — bước chạy muộn hơn bản ghi`,
      });
    }
    if (item.step !== undefined) steps.push(item.step);
    if (item.expectation !== undefined) {
      const exp = item.expectation;
      const entry: Record<string, unknown> = {};
      if (exp.kind === 'within') {
        entry['within'] = exp.withinMs ?? 2000;
        entry['assert'] = exp.expr;
      } else if (exp.kind === 'never') {
        entry['never'] = exp.expr;
        if (exp.forMs !== undefined) entry['for'] = exp.forMs;
      } else {
        entry['assert'] = exp.expr;
      }
      if (exp.message !== undefined) entry['message'] = exp.message;
      steps.push({ expect: [entry] });
    }
    if (item.extraWaitMs !== undefined) {
      cursor += Math.ceil(item.extraWaitMs / stepMs);
    }
  }
  if (file.footer.totalSteps > cursor) {
    steps.push({ wait: (file.footer.totalSteps - cursor) * stepMs });
  }

  const setupSuggestions: string[] = [];
  if (file.header.startStep > 0 || file.header.startSimTimeMs > 0) {
    warnings.push({
      code: 'REC-W007',
      message:
        `recording bắt đầu giữa trạng thái (step ${String(file.header.startStep)}, ` +
        `sim ${String(file.header.startSimTimeMs)}ms): isolation baseline của test có thể khác ` +
        'snapshot gốc — preview chạy thật là cổng quyết định',
    });
    setupSuggestions.push(
      'Kiểm setup/isolation: recording không bắt đầu từ trạng thái baseline; bổ sung setup set/source nếu preview lệch.',
    );
  }
  // Trace của bản ghi khác không phải bằng chứng của bản ghi này:
  // bỏ candidate/setup từ nó + cảnh báo tường minh (gate P6.2.5).
  const trace =
    opts.trace !== undefined && opts.trace.header.recordingId === file.header.id
      ? opts.trace
      : undefined;
  if (opts.trace !== undefined && trace === undefined) {
    warnings.push({
      code: 'REC-W007',
      message:
        `trace thuộc bản ghi '${opts.trace.header.recordingId}' không khớp bản ghi ` +
        `'${file.header.id}' — bỏ qua trace, không gợi ý expectation từ bằng chứng lạ`,
    });
  }
  if (trace !== undefined) {
    const initial = trace.points.filter((p) => p.offset === 0);
    const notable = initial
      .filter((p) => p.value === true || (typeof p.value === 'number' && p.value !== 0))
      .slice(0, 20)
      .map((p) => `${p.tag}=${String(p.value)}`);
    if (notable.length > 0) {
      setupSuggestions.push(`Giá trị đầu trace đáng chú ý: ${notable.join(', ')}`);
    }
    if (trace.footer.droppedTotal > 0) {
      warnings.push({
        code: 'REC-W005',
        message: `trace bị cắt ${String(trace.footer.droppedTotal)} điểm (droppedTotal) — gợi ý expectation có thể thiếu đoạn sau`,
      });
    }
  }
  if (!file.header.deterministic) {
    warnings.push({
      code: 'REC-W007',
      message:
        'recording có controller ngoài không tất định (best-effort): expectation gợi ý không tick mặc định, preview là bằng chứng quyết định',
    });
  }

  // Best-effort không tick mặc định kể cả khi trace ghi kèm mang
  // provenance 'recorded': controller ngoài không tất định thì bằng
  // chứng chỉ best-effort (Q1/OQ-535, gate P6.2.5 bắt được đường server
  // truyền provenance 'recorded' cho trace ghi kèm của bản ghi ngoài).
  const requestedProvenance =
    opts.provenance ?? (file.header.deterministic ? 'recorded' : 'best-effort');
  const provenance: CandidateProvenance =
    (!file.header.deterministic || trace?.header.deterministic === false) &&
    requestedProvenance !== 'mismatch'
      ? 'best-effort'
      : requestedProvenance;
  const candidates =
    trace !== undefined
      ? suggestExpectations(file, trace, provenance, opts.maxCandidates ?? 50)
      : [];

  const testId = `REC-${opts.slug.toUpperCase().replace(/-/g, '_')}`;
  const yaml = serializeRecordedTest(file, opts, testId, steps, warnings, blocked);
  return { testId, yaml, steps, warnings, blocked, candidates, setupSuggestions };
}

function serializeRecordedTest(
  file: RecordingFile,
  opts: ConvertRecordingOptions,
  testId: string,
  steps: Record<string, unknown>[],
  warnings: ConvertWarning[],
  blocked: ConvertBlocked[],
): string {
  const doc = {
    suite: `recorded-${opts.slug}`,
    description:
      `Sinh từ recording ${file.header.id} (P6.2.5): journal ${String(file.footer.eventCount)} sự kiện, ` +
      `${String(file.footer.totalSteps)} bước, stepMs ${String(file.header.stepMs)}. ` +
      'Expectation chỉ gồm mục người dùng đã tick/sửa.',
    tests: [
      {
        id: testId,
        title: opts.title ?? `Recording ${file.header.label ?? file.header.id}`,
        requirement: [] as string[],
        isolation: opts.isolation ?? 'baseline',
        setup: [] as unknown[],
        steps,
        teardown: [{ clearFault: 'all' }],
        generated: {
          source: 'recording',
          recording: file.header.id,
          hash: file.footer.traceHash,
          projectHash: file.header.projectHash,
        },
      },
    ],
  };
  const header = [
    '# GENERATED từ recording — sửa tay được, nhưng generated.source=recording',
    '# giữ truy vết tới bản ghi gốc. Expectation không tự khẳng định (Q1).',
    ...warnings.map((w) => `# ${w.code}: ${w.message}`),
    ...blocked.map((b) => `# ${b.code} BLOCKED: ${b.message}`),
  ];
  return `${header.join('\n')}\n${stringifyYaml(doc, { lineWidth: 0 })}`;
}
