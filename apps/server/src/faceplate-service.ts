// Faceplate service — @vcs/server (M6 §10.4, P6.4.5 Q1–Q3=A).
// Nguồn binding: plant equipment signals (role model + MEM), pid từ tag
// equipment/role, group từ sequences/*.yaml + bindings lệnh nhóm
// tests/bindings.yaml. Resolve thuần bằng @vcs/hmi theo vai người gọi;
// lệnh ghi qua WS tag.write + đối chiếu ở ws.ts (không route ghi mới).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  resolveFaceplate,
  validateFaceplateCommand,
  type FaceplateEquipmentInput,
  type FaceplateTagInfo,
  type ResolvedFaceplate,
} from '@vcs/hmi';
import {
  diag,
  type Bindings,
  type Diagnostic,
  type EquipmentInstance,
  type Role,
  type SequenceSummary,
  type TagDef,
  type TagValue,
} from '@vcs/schemas';
import { loadBindings } from '@vcs/testing';

export interface FaceplateBrokerTag {
  name: string;
  type: string;
  area: string;
  writable: boolean;
  scaling?: { unit?: string | undefined } | undefined;
}

export interface FaceplateServiceDeps {
  dir: string;
  plant: () => readonly EquipmentInstance[];
  catalog: () => readonly TagDef[];
  brokerTags: () => readonly FaceplateBrokerTag[];
  sequences: () => readonly SequenceSummary[];
}

export interface FaceplateListResult {
  faceplates: ResolvedFaceplate[];
  errors: Diagnostic[];
}

const PID_ROLES = new Set(['pv', 'sp', 'out', 'output', 'mv', 'auto', 'man',
  'hmiAuto', 'hmiMan', 'hmiReset', 'hmiSetpoint']);

function tagInfoOf(t: FaceplateBrokerTag): FaceplateTagInfo {
  return {
    type: t.type === 'Bool' ? 'bool' : t.type === 'String' ? 'string' : 'number',
    writable: t.writable,
    area: t.area,
    ...(t.scaling?.unit !== undefined ? { unit: t.scaling.unit } : {}),
  };
}

/** Tag đích của bindings action pulse/set đơn tag; nhiều tag → undefined. */
function bindingTag(action: { pulse: { tag: string } } | { set: Record<string, TagValue> } | undefined): string | undefined {
  if (action === undefined) return undefined;
  if ('pulse' in action) return action.pulse.tag;
  const keys = Object.keys(action.set);
  return keys.length === 1 ? keys[0] : undefined;
}

export class FaceplateService {
  readonly #deps: FaceplateServiceDeps;

  constructor(deps: FaceplateServiceDeps) {
    this.#deps = deps;
  }

  #bindings(errors: Diagnostic[]): Bindings | undefined {
    const path = join(this.#deps.dir, 'tests', 'bindings.yaml');
    if (!existsSync(path)) return undefined;
    let text: string;
    try {
      text = readFileSync(path, 'utf8');
    } catch (err) {
      errors.push(diag('HMI-E009', 'error',
        `không đọc được tests/bindings.yaml cho faceplate group: ${err instanceof Error ? err.message : String(err)}`));
      return undefined;
    }
    const loaded = loadBindings(text, {
      tags: [...this.#deps.catalog()],
      equipment: [...this.#deps.plant()],
    }, 'tests/bindings.yaml');
    errors.push(...loaded.diagnostics.filter((d) => d.severity === 'error'));
    return loaded.bindings;
  }

  /** Mọi đầu vào faceplate (plant + pid + group), khử trùng id plant thắng. */
  inputs(errors: Diagnostic[]): FaceplateEquipmentInput[] {
    const plant = this.#deps.plant();
    const out: FaceplateEquipmentInput[] = plant.map((inst) => ({
      id: inst.id,
      model: inst.model,
      signals: { ...(inst.signals ?? {}) },
      params: { ...(inst.params ?? {}) },
    }));
    const seen = new Set(out.map((e) => e.id));

    // PID: nhóm tag equipment/role ngoài plant có role pv/sp/out/MEM.
    const pidSignals = new Map<string, Record<string, string>>();
    const pidUnit = new Map<string, string>();
    for (const tag of this.#deps.catalog()) {
      if (tag.equipment === undefined || tag.role === undefined || seen.has(tag.equipment)) continue;
      if (!PID_ROLES.has(tag.role)) continue;
      const signals = pidSignals.get(tag.equipment) ?? {};
      signals[tag.role] = tag.name;
      pidSignals.set(tag.equipment, signals);
      if (tag.signal?.scaling?.unit !== undefined) pidUnit.set(tag.equipment, tag.signal.scaling.unit);
    }
    for (const [id, signals] of [...pidSignals.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
      if (signals['pv'] === undefined && signals['sp'] === undefined && signals['out'] === undefined) continue;
      out.push({
        id, model: 'pid', kind: 'pid', signals,
        ...(pidUnit.has(id) ? { params: { unit: pidUnit.get(id) } } : {}),
      });
      seen.add(id);
    }

    // Group: sequence + bindings lệnh nhóm (start/stop/reset đơn tag).
    const bindings = this.#bindings(errors);
    for (const seq of this.#deps.sequences()) {
      if (seen.has(seq.id)) continue;
      const group = bindings?.groups[seq.id];
      const signals: Record<string, string> = {};
      const start = bindingTag(group?.start);
      const stop = bindingTag(group?.stop);
      const reset = bindingTag(group?.reset);
      if (start !== undefined) signals['hmiStart'] = start;
      if (stop !== undefined) signals['hmiStop'] = stop;
      if (reset !== undefined) signals['hmiReset'] = reset;
      out.push({
        id: seq.id, model: 'group', kind: 'group', signals,
        members: [...seq.group],
        ...(seq.title !== undefined ? { title: seq.title } : {}),
      });
      seen.add(seq.id);
    }
    return out;
  }

  #tags(): Record<string, FaceplateTagInfo> {
    const out: Record<string, FaceplateTagInfo> = {};
    for (const t of this.#deps.brokerTags()) out[t.name] = tagInfoOf(t);
    return out;
  }

  list(role: Role | null): FaceplateListResult {
    const errors: Diagnostic[] = [];
    const tags = this.#tags();
    const faceplates: ResolvedFaceplate[] = [];
    for (const input of this.inputs(errors)) {
      const r = resolveFaceplate(input, tags, role);
      if (r.ok) faceplates.push(r.faceplate);
      else errors.push(...r.diagnostics);
    }
    faceplates.sort((a, b) => (a.equipmentId < b.equipmentId ? -1 : a.equipmentId > b.equipmentId ? 1 : 0));
    return { faceplates, errors };
  }

  get(equipmentId: string, role: Role | null): { faceplate: ResolvedFaceplate } | { diagnostics: Diagnostic[] } {
    const errors: Diagnostic[] = [];
    const input = this.inputs(errors).find((e) => e.id === equipmentId);
    if (input === undefined) {
      return {
        diagnostics: [diag('HMI-E009', 'error',
          `không có thiết bị/sequence '${equipmentId}' để mở faceplate`,
          undefined, 'Kiểm tra id trong plant/equipment.yaml, tag equipment/role (pid) hoặc sequences/*.yaml (group).')],
      };
    }
    const r = resolveFaceplate(input, this.#tags(), role);
    return r.ok ? { faceplate: r.faceplate } : { diagnostics: r.diagnostics };
  }

  /**
   * Đối chiếu lệnh WS tag.write khai faceplate (Q3): equipment/command/
   * tag đích/giá trị/pulse/confirm phải khớp template đã resolve theo
   * vai; lệch → diagnostic HMI-E009, caller không ghi.
   */
  validateCommand(args: {
    equipment: string;
    command: string;
    confirm?: boolean | undefined;
    tag: string;
    value: TagValue;
    pulseMs?: number | undefined;
    role: Role | null;
  }): { ok: true } | { ok: false; diagnostics: Diagnostic[] } {
    const got = this.get(args.equipment, args.role);
    if (!('faceplate' in got)) return { ok: false, diagnostics: got.diagnostics };
    const numeric = got.faceplate.commands.find((c) => c.id === args.command)?.kind === 'numeric';
    const r = validateFaceplateCommand(
      got.faceplate, args.command, numeric ? args.value : undefined, args.confirm === true,
    );
    if (!r.ok) return { ok: false, diagnostics: r.diagnostics };
    const write = r.writes[0];
    if (write === undefined || write.tag !== args.tag || write.value !== args.value
      || (write.pulseMs ?? undefined) !== (args.pulseMs ?? undefined)) {
      return {
        ok: false,
        diagnostics: [diag('HMI-E009', 'error',
          `lệnh faceplate ${args.equipment}.${args.command} phải ghi tag '${write?.tag ?? '?'}' giá trị ${JSON.stringify(write?.value)}${write?.pulseMs !== undefined ? ` pulse ${String(write.pulseMs)}ms` : ''}, nhận tag '${args.tag}' giá trị ${JSON.stringify(args.value)}${args.pulseMs !== undefined ? ` pulse ${String(args.pulseMs)}ms` : ''}`,
          undefined, 'Gửi lệnh từ popup faceplate để tag/giá trị khớp binding MEM.')],
      };
    }
    return { ok: true };
  }
}
