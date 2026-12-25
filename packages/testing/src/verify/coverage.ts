// Coverage 7 loại hai lớp — @vcs/testing (M6 §9.5, P6.3.3, Q2/Q3=A):
// dự kiến = phân tích tĩnh định nghĩa test; chứng minh = chỉ test
// PASS thật (results.json khớp id + generated.hash, stale không phủ).
// Ngưỡng verify.yaml xét lớp chứng minh, dưới ngưỡng chỉ VF-W003
// warning (cổng chặn P6.3.5). Coverage alarm chưa nối dữ liệu alarm
// thật (engine đã giao P6.4.1/P6.4.2; nối coverage để sau M6, OQ P6.7.2)
// → noData, không hiển thị 0%.

import { defaultRegistry, type ModelRegistry } from '@vcs/plant';
import {
  GS_CASES,
  VF_CATALOG,
  diag,
  type CoverageItem,
  type CoverageKind,
  type CoverageKindResult,
  type Diagnostic,
  type EquipmentInstance,
  type TagDef,
  type VerifyConfig,
} from '@vcs/schemas';

import type { CeMatrix } from '../ce/model.js';
import type { TestBody } from './signature.js';

/** Vũ trụ coverage (biên I/O nạp từ dự án). */
export interface CoverageUniverse {
  tags: TagDef[];
  equipment: EquipmentInstance[];
  ce?: CeMatrix;
  /** Ô C&E UNBOUND (cause×effect) — tính riêng, ngoài mẫu số. */
  ceUnboundCells?: ReadonlySet<string>;
  sequences: { id: string; na: Partial<Record<string, string>> }[];
  requirements: { id: string; title?: string }[];
  registry?: ModelRegistry;
}

/** Một test trong results.json (adapter bằng chứng, đọc lỏng). */
export interface EvidenceTest {
  id: string;
  status: string;
  generatedHash?: string;
  requirement: string[];
  expectations: {
    status: string;
    requirement?: string[];
    ceCell?: { cause: string; effect: string };
    observed: { ref: string; value: unknown }[];
  }[];
  traceEvents: { ref: string; value: unknown }[];
}

export interface CoverageResult {
  kinds: CoverageKindResult[];
  evidence: { passTests: number; staleTests: number };
  diagnostics: Diagnostic[];
}

/** Parse lỏng results.json → EvidenceTest[] (null khi không đúng dạng). */
export function parseEvidenceResults(value: unknown): EvidenceTest[] | null {
  if (typeof value !== 'object' || value === null) return null;
  const rec = value as Record<string, unknown>;
  if (!Array.isArray(rec['tests'])) return null;
  const out: EvidenceTest[] = [];
  for (const item of rec['tests']) {
    if (typeof item !== 'object' || item === null) continue;
    const t = item as Record<string, unknown>;
    if (typeof t['id'] !== 'string' || typeof t['status'] !== 'string') continue;
    const generated =
      typeof t['generated'] === 'object' && t['generated'] !== null
        ? (t['generated'] as Record<string, unknown>)
        : undefined;
    const expectations: EvidenceTest['expectations'] = [];
    if (Array.isArray(t['expectations'])) {
      for (const e of t['expectations']) {
        if (typeof e !== 'object' || e === null) continue;
        const er = e as Record<string, unknown>;
        const ceCell =
          typeof er['ceCell'] === 'object' && er['ceCell'] !== null
            ? (er['ceCell'] as Record<string, unknown>)
            : undefined;
        expectations.push({
          status: typeof er['status'] === 'string' ? er['status'] : '',
          ...(Array.isArray(er['requirement'])
            ? {
                requirement: er['requirement'].filter(
                  (x): x is string => typeof x === 'string',
                ),
              }
            : {}),
          ...(ceCell !== undefined &&
          typeof ceCell['cause'] === 'string' &&
          typeof ceCell['effect'] === 'string'
            ? { ceCell: { cause: ceCell['cause'], effect: ceCell['effect'] } }
            : {}),
          observed: Array.isArray(er['observed'])
            ? er['observed'].flatMap((o) => {
                if (typeof o !== 'object' || o === null) return [];
                const or = o as Record<string, unknown>;
                return typeof or['ref'] === 'string'
                  ? [{ ref: or['ref'], value: or['value'] }]
                  : [];
              })
            : [],
        });
      }
    }
    const trace =
      typeof t['trace'] === 'object' && t['trace'] !== null
        ? (t['trace'] as Record<string, unknown>)
        : undefined;
    out.push({
      id: t['id'],
      status: t['status'],
      ...(typeof generated?.['hash'] === 'string'
        ? { generatedHash: generated['hash'] }
        : {}),
      requirement: Array.isArray(t['requirement'])
        ? t['requirement'].filter((x): x is string => typeof x === 'string')
        : [],
      expectations,
      traceEvents:
        trace !== undefined && Array.isArray(trace['events'])
          ? trace['events'].flatMap((e) => {
              if (typeof e !== 'object' || e === null) return [];
              const er = e as Record<string, unknown>;
              return typeof er['ref'] === 'string'
                ? [{ ref: er['ref'], value: er['value'] }]
                : [];
            })
          : [],
    });
  }
  return out;
}

// --- Phân tích tĩnh một test ---

interface StaticFacts {
  /** tag → tập giá trị bool kích/quan sát tĩnh. */
  boolStates: Map<string, Set<boolean>>;
  /** tag → giá trị số kích/quan sát tĩnh. */
  analogValues: Map<string, number[]>;
  ceCells: Set<string>;
  requirements: Set<string>;
  /** equipment → fault tiêm, kèm có expect sau inject hay không. */
  faults: Map<string, Set<string>>;
  faultWithExpect: Set<string>;
}

function addBool(facts: StaticFacts, tag: string, value: boolean): void {
  let set = facts.boolStates.get(tag);
  if (set === undefined) {
    set = new Set();
    facts.boolStates.set(tag, set);
  }
  set.add(value);
}
function addAnalog(facts: StaticFacts, tag: string, value: number): void {
  const list = facts.analogValues.get(tag) ?? [];
  list.push(value);
  facts.analogValues.set(tag, list);
}

export function analyzeTestStatic(
  test: TestBody,
  universe: CoverageUniverse,
): StaticFacts {
  const facts: StaticFacts = {
    boolStates: new Map(),
    analogValues: new Map(),
    ceCells: new Set(),
    requirements: new Set(test.requirement),
    faults: new Map(),
    faultWithExpect: new Set(),
  };
  const tagNames = new Set(universe.tags.map((t) => t.name));
  const resolveRef = (ref: string): string | undefined => {
    if (tagNames.has(ref)) return ref;
    const m = /^\$([A-Za-z0-9_]+)\.([A-Za-z0-9_]+)$/.exec(ref);
    if (m !== null) {
      const eq = universe.equipment.find((e) => e.id === m[1]);
      return eq?.signals?.[m[2] as string];
    }
    return undefined;
  };
  const analyzeExpr = (expr: string): void => {
    // $EQ.role / TAG ==|!= true|false|number (và đảo vế).
    const cmp =
      /(\$[A-Za-z0-9_]+\.[A-Za-z0-9_]+|[A-Za-z_][A-Za-z0-9_.-]*)\s*(==|!=|>=|<=|>|<)\s*(true|false|-?\d+(?:\.\d+)?)/g;
    for (const m of expr.matchAll(cmp)) {
      const tag = resolveRef(m[1] as string);
      if (tag === undefined) continue;
      const raw = m[3] as string;
      if (raw === 'true' || raw === 'false') {
        const v = raw === 'true';
        addBool(facts, tag, m[2] === '!=' ? !v : v);
      } else {
        addAnalog(facts, tag, Number(raw));
      }
    }
    const neg = /\bnot\s+(\$[A-Za-z0-9_]+\.[A-Za-z0-9_]+|[A-Za-z_][A-Za-z0-9_.-]*)/g;
    for (const m of expr.matchAll(neg)) {
      const tag = resolveRef(m[1] as string);
      if (tag !== undefined) addBool(facts, tag, false);
    }
    // Ref trần trong assert/wait (không kèm so sánh/not) = quan sát true.
    for (const m of expr.matchAll(/\$([A-Za-z0-9_]+)\.([A-Za-z0-9_]+)/g)) {
      const tag = resolveRef(`$${m[1] as string}.${m[2] as string}`);
      if (tag === undefined) continue;
      const after = expr.slice(m.index + m[0].length).trimStart();
      const before = expr.slice(0, m.index).trimEnd();
      if (!/^(==|!=|>=|<=|>|<)/.test(after) && !before.endsWith('not')) {
        addBool(facts, tag, true);
      }
    }
  };

  const injectSeen: string[] = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const v of value) walk(v);
      return;
    }
    if (typeof value !== 'object' || value === null) return;
    const rec = value as Record<string, unknown>;
    if (typeof rec['set'] === 'object' && rec['set'] !== null) {
      for (const [tag, v] of Object.entries(rec['set'] as Record<string, unknown>)) {
        if (typeof v === 'boolean') addBool(facts, tag, v);
        else if (typeof v === 'number') addAnalog(facts, tag, v);
      }
    }
    if (typeof rec['pulse'] === 'object' && rec['pulse'] !== null) {
      const pulse = rec['pulse'] as Record<string, unknown>;
      if (typeof pulse['tag'] === 'string') {
        const v = typeof pulse['value'] === 'boolean' ? pulse['value'] : true;
        addBool(facts, pulse['tag'], v);
        addBool(facts, pulse['tag'], !v);
      }
    }
    if (typeof rec['inject'] === 'object' && rec['inject'] !== null) {
      const inject = rec['inject'] as Record<string, unknown>;
      if (typeof inject['equipment'] === 'string' && typeof inject['fault'] === 'string') {
        const key = `${inject['equipment']}:${inject['fault']}`;
        let set = facts.faults.get(inject['equipment']);
        if (set === undefined) {
          set = new Set();
          facts.faults.set(inject['equipment'], set);
        }
        set.add(inject['fault']);
        injectSeen.push(key);
      }
    }
    if (Array.isArray(rec['expect'])) {
      for (const key of injectSeen) facts.faultWithExpect.add(key);
      for (const e of rec['expect']) {
        if (typeof e !== 'object' || e === null) continue;
        const er = e as Record<string, unknown>;
        if (typeof er['ceCell'] === 'object' && er['ceCell'] !== null) {
          const cell = er['ceCell'] as Record<string, unknown>;
          if (typeof cell['cause'] === 'string' && typeof cell['effect'] === 'string') {
            facts.ceCells.add(`${cell['cause']}×${cell['effect']}`);
          }
        }
        if (Array.isArray(er['requirement'])) {
          for (const r of er['requirement']) {
            if (typeof r === 'string') facts.requirements.add(r);
          }
        }
        for (const key of ['assert', 'never'] as const) {
          if (typeof er[key] === 'string') analyzeExpr(er[key]);
        }
        const stable = er['stableFor'];
        if (typeof stable === 'object' && stable !== null) {
          const assert = (stable as Record<string, unknown>)['assert'];
          if (typeof assert === 'string') analyzeExpr(assert);
        }
        const ordered = er['ordered'];
        if (typeof ordered === 'object' && ordered !== null) {
          const events = (ordered as Record<string, unknown>)['events'];
          if (Array.isArray(events)) {
            for (const ev of events) if (typeof ev === 'string') analyzeExpr(ev);
          }
        }
      }
    }
    if (typeof rec['wait'] === 'object' && rec['wait'] !== null) {
      const until = (rec['wait'] as Record<string, unknown>)['until'];
      if (typeof until === 'string') analyzeExpr(until);
    }
    for (const v of Object.values(rec)) walk(v);
  };
  walk(test.setup);
  walk(test.steps);
  if (test.expect !== undefined) walk([{ expect: test.expect }]);
  walk(test.teardown);
  return facts;
}

function mergeFacts(into: StaticFacts, from: StaticFacts): void {
  for (const [tag, states] of from.boolStates) {
    for (const s of states) addBool(into, tag, s);
  }
  for (const [tag, values] of from.analogValues) {
    for (const v of values) addAnalog(into, tag, v);
  }
  for (const c of from.ceCells) into.ceCells.add(c);
  for (const r of from.requirements) into.requirements.add(r);
  for (const [eq, faults] of from.faults) {
    let set = into.faults.get(eq);
    if (set === undefined) {
      set = new Set();
      into.faults.set(eq, set);
    }
    for (const f of faults) set.add(f);
  }
  for (const k of from.faultWithExpect) into.faultWithExpect.add(k);
}

function emptyFacts(): StaticFacts {
  return {
    boolStates: new Map(),
    analogValues: new Map(),
    ceCells: new Set(),
    requirements: new Set(),
    faults: new Map(),
    faultWithExpect: new Set(),
  };
}

function pct(covered: number, total: number): number | null {
  return total === 0 ? null : Math.round((covered / total) * 1000) / 10;
}

function kindResult(
  kind: CoverageKind,
  items: CoverageItem[],
  config: VerifyConfig,
  extra?: Partial<CoverageKindResult>,
): CoverageKindResult {
  const total = items.length;
  const projected = items.filter((i) => i.projected).length;
  const proven = items.filter((i) => i.proven).length;
  const threshold = config.coverage.thresholds[kind];
  const provenPct = extra?.noData === true ? null : pct(proven, total);
  return {
    kind,
    total,
    projected,
    proven,
    projectedPct: extra?.noData === true ? null : pct(projected, total),
    provenPct,
    ...(threshold !== undefined ? { threshold } : {}),
    belowThreshold:
      threshold !== undefined && provenPct !== null && provenPct < threshold,
    noData: extra?.noData ?? false,
    ...(extra?.unavailablePhase !== undefined
      ? { unavailablePhase: extra.unavailablePhase }
      : {}),
    ...(extra?.unbound !== undefined ? { unbound: extra.unbound } : {}),
    items,
  };
}

/** Tính coverage hai lớp cho tập test + bằng chứng PASS. */
export function computeCoverage(input: {
  universe: CoverageUniverse;
  tests: TestBody[];
  evidence: EvidenceTest[];
  config: VerifyConfig;
}): CoverageResult {
  const { universe, tests, evidence, config } = input;
  const diagnostics: Diagnostic[] = [];

  const projectedFacts = emptyFacts();
  const factsByTestId = new Map<string, StaticFacts>();
  for (const test of tests) {
    const facts = analyzeTestStatic(test, universe);
    factsByTestId.set(test.id, facts);
    mergeFacts(projectedFacts, facts);
  }

  // Bằng chứng chứng minh: PASS khớp id + generated.hash hiện tại.
  const testById = new Map(tests.map((t) => [t.id, t]));
  const provenFacts = emptyFacts();
  const provenTestIds = new Set<string>();
  let passTests = 0;
  let staleTests = 0;
  for (const ev of evidence) {
    if (ev.status !== 'PASS') continue;
    const current = testById.get(ev.id);
    if (current === undefined) {
      staleTests++;
      continue;
    }
    const currentHash =
      typeof current.generated?.['hash'] === 'string'
        ? current.generated['hash']
        : undefined;
    if (
      (currentHash !== undefined && ev.generatedHash !== currentHash) ||
      (currentHash === undefined && ev.generatedHash !== undefined)
    ) {
      staleTests++;
      continue;
    }
    passTests++;
    provenTestIds.add(ev.id);
    const facts = factsByTestId.get(ev.id);
    if (facts !== undefined) mergeFacts(provenFacts, facts);
    for (const r of ev.requirement) provenFacts.requirements.add(r);
    for (const exp of ev.expectations) {
      if (exp.status !== 'pass') continue;
      if (exp.ceCell !== undefined) {
        provenFacts.ceCells.add(`${exp.ceCell.cause}×${exp.ceCell.effect}`);
      }
      for (const r of exp.requirement ?? []) provenFacts.requirements.add(r);
      for (const obs of exp.observed) {
        const tag = resolveObservedRef(obs.ref, universe);
        if (tag === undefined) continue;
        if (typeof obs.value === 'boolean') addBool(provenFacts, tag, obs.value);
        else if (typeof obs.value === 'number') addAnalog(provenFacts, tag, obs.value);
      }
    }
    for (const event of ev.traceEvents) {
      const tag = resolveObservedRef(event.ref, universe);
      if (tag === undefined) continue;
      if (typeof event.value === 'boolean') addBool(provenFacts, tag, event.value);
      else if (typeof event.value === 'number') addAnalog(provenFacts, tag, event.value);
    }
  }

  const assignedTags = new Set<string>();
  for (const eq of universe.equipment) {
    for (const tag of Object.values(eq.signals ?? {})) assignedTags.add(tag);
  }
  const isAssigned = (tag: TagDef): boolean =>
    tag.equipment !== undefined || assignedTags.has(tag.name);

  const digitalItems: CoverageItem[] = universe.tags
    .filter(
      (t) =>
        (t.signal?.kind === 'DI' || t.signal?.kind === 'DO') && isAssigned(t),
    )
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .map((t) => {
      const proj = projectedFacts.boolStates.get(t.name);
      const prov = provenFacts.boolStates.get(t.name);
      return {
        id: t.name,
        label: `${t.name} (${t.signal?.kind ?? ''})`,
        projected: proj !== undefined && proj.has(true) && proj.has(false),
        proven: prov !== undefined && prov.has(true) && prov.has(false),
        detail: `dự kiến: ${stateLabel(proj)} · chứng minh: ${stateLabel(prov)}`,
        ...(t.equipment !== undefined
          ? { generate: { source: 'template' as const, equipmentId: t.equipment } }
          : {}),
      };
    });

  const analogItems: CoverageItem[] = universe.tags
    .filter(
      (t) =>
        (t.signal?.kind === 'AI' || t.signal?.kind === 'AO') &&
        t.signal.scaling !== undefined,
    )
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .map((t) => {
      const scaling = t.signal?.scaling;
      const bands = (values: number[] | undefined): Set<number> => {
        const out = new Set<number>();
        if (scaling === undefined) return out;
        const lo = Math.min(scaling.engMin, scaling.engMax);
        const hi = Math.max(scaling.engMin, scaling.engMax);
        for (const v of values ?? []) {
          if (hi === lo) continue;
          const ratio = (v - lo) / (hi - lo);
          out.add(ratio < 1 / 3 ? 0 : ratio < 2 / 3 ? 1 : 2);
        }
        return out;
      };
      const projBands = bands(projectedFacts.analogValues.get(t.name));
      const provBands = bands(provenFacts.analogValues.get(t.name));
      return {
        id: t.name,
        label: `${t.name} (${t.signal?.kind ?? ''})`,
        projected: projBands.size >= 3,
        proven: provBands.size >= 3,
        detail: `dải dự kiến ${String(projBands.size)}/3 · chứng minh ${String(provBands.size)}/3`,
        ...(t.equipment !== undefined
          ? { generate: { source: 'template' as const, equipmentId: t.equipment } }
          : {}),
      };
    });

  const unboundCells = universe.ceUnboundCells ?? new Set<string>();
  const ceItems: CoverageItem[] = (universe.ce?.cells ?? [])
    .filter((c) => !unboundCells.has(`${c.cause}×${c.effect}`))
    .sort((a, b) =>
      `${a.cause}×${a.effect}` < `${b.cause}×${b.effect}` ? -1 : 1,
    )
    .map((c) => ({
      id: `${c.cause}×${c.effect}`,
      label: `${c.cause} → ${c.effect} (${c.action})`,
      projected: projectedFacts.ceCells.has(`${c.cause}×${c.effect}`),
      proven: provenFacts.ceCells.has(`${c.cause}×${c.effect}`),
      generate: { source: 'ce' as const },
    }));

  const registry = universe.registry ?? defaultRegistry;
  const faultItems: CoverageItem[] = [];
  for (const eq of [...universe.equipment].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const model = registry.get(eq.model);
    for (const fault of model?.faults ?? []) {
      const key = `${eq.id}:${fault.id}`;
      faultItems.push({
        id: key,
        label: `${eq.id} · ${fault.id}`,
        projected: projectedFacts.faultWithExpect.has(key),
        proven: provenFacts.faultWithExpect.has(key),
        detail: projectedFacts.faults.get(eq.id)?.has(fault.id)
          ? 'đã tiêm trong test'
          : 'chưa tiêm',
        generate: { source: 'template', equipmentId: eq.id },
      });
    }
  }

  const sequenceItems: CoverageItem[] = universe.sequences.map((seq) => {
    const needed = GS_CASES.filter((c) => seq.na[c] === undefined);
    const hasTest = (gsCase: string, provenOnly: boolean): boolean =>
      tests.some((t) => {
        // Id GS sinh thật: GS_<seq>_<case> hoặc kèm hậu tố _<variant>
        // (vd _perm_ok); tiền tố trần GS-01evil không tính (gate P6.3.3).
        const prefix = `GS_${seq.id}_${gsCase}`;
        return (
          (t.id === prefix || t.id.startsWith(`${prefix}_`)) &&
          (!provenOnly || provenTestIds.has(t.id))
        );
      });
    const projMissing = needed.filter((c) => !hasTest(c, false));
    const provMissing = needed.filter((c) => !hasTest(c, true));
    return {
      id: seq.id,
      label: `Sequence ${seq.id}`,
      projected: projMissing.length === 0,
      proven: provMissing.length === 0,
      detail: `GS dự kiến thiếu: ${projMissing.join(', ') || 'không'} · chứng minh thiếu: ${provMissing.join(', ') || 'không'}${Object.keys(seq.na).length > 0 ? ` · N/A: ${Object.keys(seq.na).join(', ')}` : ''}`,
      generate: { source: 'sequence' as const, sequenceId: seq.id },
    };
  });

  const requirementItems: CoverageItem[] = universe.requirements.map((r) => ({
    id: r.id,
    label: r.title !== undefined ? `${r.id} — ${r.title}` : r.id,
    projected: projectedFacts.requirements.has(r.id),
    proven: provenFacts.requirements.has(r.id),
  }));

  const kinds: CoverageKindResult[] = [
    kindResult('ioDigital', digitalItems, config),
    kindResult('ioAnalog', analogItems, config),
    kindResult('ce', ceItems, config, { unbound: unboundCells.size }),
    kindResult('equipmentFault', faultItems, config),
    kindResult('alarm', [], config, { noData: true, unavailablePhase: 'sau M6 (chưa xếp phase)' }),
    kindResult('sequence', sequenceItems, config),
    kindResult('requirement', requirementItems, config),
  ];

  for (const kind of kinds) {
    if (kind.belowThreshold) {
      diagnostics.push(
        diag(
          'VF-W003',
          'warning',
          `coverage ${kind.kind} chứng minh ${String(kind.provenPct)}% dưới ngưỡng ${String(kind.threshold)}% (dự kiến ${String(kind.projectedPct)}%) — chỉ cảnh báo P6.3.3, cổng chặn P6.3.5`,
          { file: 'verify/verify.yaml' },
          VF_CATALOG.get('VF-W003')?.hint,
        ),
      );
    }
  }

  return { kinds, evidence: { passTests, staleTests }, diagnostics };
}

function stateLabel(states: Set<boolean> | undefined): string {
  if (states === undefined || states.size === 0) return 'chưa thấy';
  return [...states].sort().map((s) => String(s)).join('+');
}

function resolveObservedRef(ref: string, universe: CoverageUniverse): string | undefined {
  if (universe.tags.some((t) => t.name === ref)) return ref;
  const m = /^\$([A-Za-z0-9_]+)\.([A-Za-z0-9_]+)$/.exec(ref);
  if (m !== null) {
    const eq = universe.equipment.find((e) => e.id === m[1]);
    return eq?.signals?.[m[2] as string];
  }
  return undefined;
}

/** CSV coverage: BOM, một hàng/mục, thứ tự tất định. */
export function coverageToCsv(kinds: CoverageKindResult[]): string {
  const cell = (v: string): string =>
    /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  const lines = ['kind,id,label,projected,proven,detail'];
  for (const kind of kinds) {
    if (kind.noData) {
      lines.push(
        [kind.kind, '', `noData (${kind.unavailablePhase ?? ''})`, '', '', 'chưa khả dụng']
          .map(cell)
          .join(','),
      );
      continue;
    }
    for (const item of kind.items) {
      lines.push(
        [
          kind.kind,
          item.id,
          item.label,
          item.projected ? 'yes' : 'no',
          item.proven ? 'yes' : 'no',
          item.detail ?? '',
        ]
          .map(cell)
          .join(','),
      );
    }
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
