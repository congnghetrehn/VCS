// Dùng chung F2/F3 — @vcs/web (M6 §9.12, P6.3.8): parse snapshot
// ExpandedProcedure, dấu trạng thái bước, evidence refs của kết quả.
import type { FatEvidenceRef, FatResultDto, FatSessionDetailDto } from '../api/fat.js';
import { buttonClassName } from '../ui/Button.js';
import { inputClassName } from '../ui/Field.js';

export interface SnapshotStep {
  id: string;
  sectionId: string;
  sectionTitle: string;
  kind: string;
  title: string;
  instruction?: string | undefined;
  acceptance?: string | undefined;
  requirement: string[];
  witnessRequired: boolean;
  evidenceRequired: boolean;
  optional: boolean;
  testId?: string | undefined;
  parentStepId?: string | undefined;
  quantity?: string | undefined;
  unit?: string | undefined;
  min?: number | undefined;
  max?: number | undefined;
  rule?: string | undefined;
  loop?: LoopSnapshotData | undefined;
}

export interface LoopSnapshotPoint {
  id: string;
  label: string;
  stimulus: boolean | number;
  expectedPlc: boolean | number | null;
  expectedHmi: boolean | number | null;
  expectedRaw?: number | null | undefined;
  unit?: string | undefined;
}

export interface LoopSnapshotData {
  tag: string;
  controller: string;
  signalKind: string;
  address: string;
  equipment?: string | undefined;
  role?: string | undefined;
  cabinet?: string | undefined;
  module?: string | undefined;
  channel?: string | undefined;
  terminal?: string | undefined;
  polarity?: string | undefined;
  polarityAssumed?: boolean | undefined;
  tolerancePctSpan?: number | undefined;
  unbound?: boolean | undefined;
  warnings: string[];
  points: LoopSnapshotPoint[];
}

function loopData(v: unknown): LoopSnapshotData | undefined {
  if (typeof v !== 'object' || v === null) return undefined;
  const rec = v as Record<string, unknown>;
  const points = (Array.isArray(rec['points']) ? rec['points'] : [])
    .filter((p): p is Record<string, unknown> => typeof p === 'object' && p !== null)
    .map((p) => ({
      id: str(p['id']) ?? '',
      label: str(p['label']) ?? '',
      stimulus: (typeof p['stimulus'] === 'boolean' || typeof p['stimulus'] === 'number'
        ? p['stimulus'] : false),
      expectedPlc: (typeof p['expectedPlc'] === 'boolean' || typeof p['expectedPlc'] === 'number'
        ? p['expectedPlc'] : null),
      expectedHmi: (typeof p['expectedHmi'] === 'boolean' || typeof p['expectedHmi'] === 'number'
        ? p['expectedHmi'] : null),
      ...(typeof p['expectedRaw'] === 'number' || p['expectedRaw'] === null
        ? { expectedRaw: p['expectedRaw'] } : {}),
      ...(str(p['unit']) !== undefined ? { unit: str(p['unit']) } : {}),
    }));
  return {
    tag: str(rec['tag']) ?? '',
    controller: str(rec['controller']) ?? '',
    signalKind: str(rec['signalKind']) ?? '',
    address: str(rec['address']) ?? '',
    ...(str(rec['equipment']) !== undefined ? { equipment: str(rec['equipment']) } : {}),
    ...(str(rec['role']) !== undefined ? { role: str(rec['role']) } : {}),
    ...(str(rec['cabinet']) !== undefined ? { cabinet: str(rec['cabinet']) } : {}),
    ...(str(rec['module']) !== undefined ? { module: str(rec['module']) } : {}),
    ...(str(rec['channel']) !== undefined ? { channel: str(rec['channel']) } : {}),
    ...(str(rec['terminal']) !== undefined ? { terminal: str(rec['terminal']) } : {}),
    ...(str(rec['polarity']) !== undefined ? { polarity: str(rec['polarity']) } : {}),
    ...(rec['polarityAssumed'] === true ? { polarityAssumed: true } : {}),
    ...(num(rec['tolerancePctSpan']) !== undefined
      ? { tolerancePctSpan: num(rec['tolerancePctSpan']) } : {}),
    ...(rec['unbound'] === true ? { unbound: true } : {}),
    warnings: Array.isArray(rec['warnings'])
      ? (rec['warnings'] as unknown[]).filter((w): w is string => typeof w === 'string')
      : [],
    points,
  };
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined;
}
function num(v: unknown): number | undefined {
  return typeof v === 'number' ? v : undefined;
}

export function snapshotSteps(detail: FatSessionDetailDto): SnapshotStep[] {
  const snap = detail.snapshot as Record<string, unknown> | null;
  if (snap === null || typeof snap !== 'object') return [];
  const steps = (snap['steps'] as Array<Record<string, unknown>> | undefined) ?? [];
  return steps.map((step) => ({
    id: str(step['id']) ?? '',
    sectionId: str(step['sectionId']) ?? '',
    sectionTitle: str(step['sectionTitle']) ?? '',
    kind: str(step['kind']) ?? '',
    title: str(step['title']) ?? '',
    ...(str(step['instruction']) !== undefined ? { instruction: str(step['instruction']) } : {}),
    ...(str(step['acceptance']) !== undefined ? { acceptance: str(step['acceptance']) } : {}),
    requirement: Array.isArray(step['requirement'])
      ? (step['requirement'] as unknown[]).filter((r): r is string => typeof r === 'string')
      : [],
    witnessRequired: step['witnessRequired'] === true,
    evidenceRequired: step['evidenceRequired'] === true,
    optional: step['optional'] === true,
    ...(str(step['testId']) !== undefined ? { testId: str(step['testId']) } : {}),
    ...(str(step['parentStepId']) !== undefined ? { parentStepId: str(step['parentStepId']) } : {}),
    ...(str(step['quantity']) !== undefined ? { quantity: str(step['quantity']) } : {}),
    ...(str(step['unit']) !== undefined ? { unit: str(step['unit']) } : {}),
    ...(num(step['min']) !== undefined ? { min: num(step['min']) } : {}),
    ...(num(step['max']) !== undefined ? { max: num(step['max']) } : {}),
    ...(str(step['rule']) !== undefined ? { rule: str(step['rule']) } : {}),
    ...(loopData(step['loop']) !== undefined ? { loop: loopData(step['loop']) } : {}),
  }));
}

export function currentResult(
  detail: FatSessionDetailDto,
  stepId: string,
): FatResultDto | undefined {
  return detail.results.find((r) => r.stepId === stepId && r.current);
}

export function statusMark(status: string | undefined): string {
  switch (status) {
    case 'pass': return '✔';
    case 'fail': return '✘';
    case 'na': return '—';
    case 'deferred': return '◐';
    default: return '○';
  }
}

export function evidenceRefs(result: FatResultDto | undefined): FatEvidenceRef[] {
  if (result === undefined || !Array.isArray(result.evidence)) return [];
  return (result.evidence as Array<Record<string, unknown>>)
    .filter((e) => typeof e['artifactId'] === 'string')
    .map((e) => ({
      artifactId: e['artifactId'] as string,
      name: typeof e['name'] === 'string' ? e['name'] : (e['artifactId'] as string),
      mime: typeof e['mime'] === 'string' ? e['mime'] : '',
      size: typeof e['size'] === 'number' ? e['size'] : 0,
    }));
}

export const fatInputCls = inputClassName;
export const fatBtnCls = buttonClassName('secondary');
