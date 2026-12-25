// Map model rung 0.1.0 → snapshot viewer trung lập hãng — @vcs/importers
// (M6.8, P6.8.2 docs/plans/P6.8.2.md/mục 5). Hàm thuần trên JSON đã qua
// zod strict (rung-sidecar.ts): inventory/tag/routine, độ phủ đếm thật,
// xref suy tất định từ operand ladder + dòng text. Block protected chỉ
// tên/kind/số: text opaque và declaration của program chứa protected
// không vào snapshot (không lộ logic/interface suy đoán).

import type { Diagnostic } from '@vcs/schemas';
import type {
  IntakeAddOn,
  IntakeCounts,
  IntakeCoverage,
  IntakeDataType,
  IntakeFact,
  IntakeInstruction,
  IntakeNode,
  IntakeOperand,
  IntakeProgram,
  IntakeProtectedBlock,
  IntakeRoutine,
  IntakeRoutineBody,
  IntakeRung,
  IntakeTag,
  IntakeViewerSnapshot,
  IntakeXrefEntry,
  IntakeXrefUse,
} from './model.js';
import type {
  RungInstruction,
  RungNode,
  RungOpen,
  RungOperand,
  RungProgram,
  RungRoutine,
  RungTag,
} from './rung-sidecar.js';

/** Enum serde snake_case hoặc `{other: "..."}` → chuỗi hiển thị. */
export function enumText(value: string | { other: string }): string {
  return typeof value === 'string' ? value : value.other;
}

function opt(value: string | null): { value?: string } {
  return value === null ? {} : { value };
}

function mapTag(tag: RungTag, scope: IntakeTag['scope'], owner?: string): IntakeTag {
  const description = opt(tag.description).value;
  const dimensions = opt(tag.dimensions).value;
  const aliasFor = opt(tag.alias_for).value;
  const address = opt(tag.address).value;
  const initialValue = opt(tag.initial_value).value;
  const externalAccess = opt(tag.external_access).value;
  return {
    name: tag.name,
    dataType: tag.data_type,
    ...(dimensions !== undefined ? { dimensions } : {}),
    ...(description !== undefined ? { description } : {}),
    usage: enumText(tag.usage),
    kind: enumText(tag.kind),
    ...(aliasFor !== undefined ? { aliasFor } : {}),
    ...(address !== undefined ? { address } : {}),
    constant: tag.constant,
    ...(initialValue !== undefined ? { initialValue } : {}),
    safety: tag.safety,
    ...(externalAccess !== undefined ? { externalAccess } : {}),
    scope,
    ...(owner !== undefined ? { owner } : {}),
    members: tag.members.map((m) => mapTag(m, 'member', tag.name)),
    config: { ...tag.config },
  };
}

function mapOperand(operand: RungOperand): IntakeOperand {
  const pin = opt(operand.pin).value;
  const label = opt(operand.label).value;
  const base: IntakeOperand = {
    ...(pin !== undefined ? { pin } : {}),
    direction: operand.direction,
    negated: operand.negated,
    kind: operand.kind,
    access: operand.access,
    ...(label !== undefined ? { label } : {}),
  };
  if (typeof operand.value === 'object' && 'text' in operand.value) {
    base.text = operand.value.text;
  } else if (typeof operand.value === 'object' && 'power' in operand.value) {
    base.power = mapNode(operand.value.power);
  }
  return base;
}

function mapInstruction(instruction: RungInstruction): IntakeInstruction {
  const symbol = instruction.symbol;
  const symbolText = typeof symbol === 'string' ? symbol : (Object.keys(symbol)[0] ?? 'box');
  const detail: { negated: boolean; edge: string; latch?: string } | undefined =
    typeof symbol === 'object'
      ? 'contact' in symbol
        ? symbol.contact
        : symbol.coil
      : undefined;
  const canonical = opt(instruction.canonical).value;
  const instance = opt(instruction.instance).value;
  return {
    mnemonic: instruction.mnemonic,
    ...(canonical !== undefined ? { canonical } : {}),
    role: instruction.role,
    symbol: symbolText,
    ...(detail !== undefined ? { negated: detail.negated, edge: detail.edge } : {}),
    ...(detail?.latch !== undefined ? { latch: detail.latch } : {}),
    ...(instance !== undefined ? { instance } : {}),
    operands: instruction.operands.map(mapOperand),
    attrs: { ...instruction.attrs },
  };
}

function mapNode(node: RungNode): IntakeNode {
  if ('series' in node) return { kind: 'series', children: node.series.map(mapNode) };
  if ('parallel' in node) return { kind: 'parallel', children: node.parallel.map(mapNode) };
  return { kind: 'instruction', instruction: mapInstruction(node.instruction) };
}

function opaqueBody(opaque: { kind: string; reason: string; text: string }): IntakeRoutineBody {
  const isProtected = opaque.reason === 'protected';
  return {
    kind: 'opaque',
    opaqueKind: opaque.kind,
    reason: opaque.reason,
    protected: isProtected,
    // Protected: không đưa text opaque (danh tính ổn định của file) vào
    // snapshot — chỉ tên/kind/số + diagnostic (plan mục 5).
    ...(isProtected ? {} : { text: opaque.text }),
  };
}

function mapRoutine(routine: RungRoutine): IntakeRoutine {
  const sourceLanguage = opt(routine.source_language).value;
  const description = opt(routine.description).value;
  const folder = opt(routine.folder).value;
  let body: IntakeRoutineBody;
  if (routine.body === 'empty') {
    body = { kind: 'empty' };
  } else if ('text' in routine.body) {
    body = { kind: 'text', lines: [...routine.body.text] };
  } else if ('opaque' in routine.body) {
    body = opaqueBody(routine.body.opaque);
  } else {
    const rungs: IntakeRung[] = routine.body.rungs.map((rung) => {
      const label = opt(rung.label).value;
      const title = opt(rung.title).value;
      const comment = opt(rung.comment).value;
      const content: IntakeRung['content'] =
        'ladder' in rung.content
          ? { kind: 'ladder', node: mapNode(rung.content.ladder) }
          : 'text' in rung.content
            ? {
                kind: 'text',
                language: enumText(rung.content.text.language),
                lines: [...rung.content.text.lines],
              }
            : (() => {
                const mapped = opaqueBody(rung.content.opaque);
                return mapped.kind === 'opaque'
                  ? {
                      kind: 'opaque' as const,
                      opaqueKind: mapped.opaqueKind,
                      reason: mapped.reason,
                      protected: mapped.protected,
                      ...(mapped.text !== undefined ? { text: mapped.text } : {}),
                    }
                  : { kind: 'opaque' as const, opaqueKind: '', reason: '', protected: false };
              })();
      return {
        number: rung.number,
        ...(label !== undefined ? { label } : {}),
        ...(title !== undefined ? { title } : {}),
        ...(comment !== undefined ? { comment } : {}),
        content,
      };
    });
    body = { kind: 'rungs', rungs };
  }
  return {
    name: routine.name,
    kind: enumText(routine.kind),
    language: enumText(routine.language),
    ...(sourceLanguage !== undefined ? { sourceLanguage } : {}),
    safety: routine.safety,
    ...(description !== undefined ? { description } : {}),
    pendingEdits: routine.pending_edits,
    ...(folder !== undefined ? { folder } : {}),
    body,
  };
}

function routineIsProtected(routine: RungRoutine): boolean {
  if (typeof routine.body !== 'object') return false;
  if ('opaque' in routine.body) return routine.body.opaque.reason === 'protected';
  if ('rungs' in routine.body) {
    return routine.body.rungs.some(
      (rung) => 'opaque' in rung.content && rung.content.opaque.reason === 'protected',
    );
  }
  return false;
}

function snapshotRoutineIsProtected(routine: IntakeRoutine): boolean {
  if (routine.body.kind === 'opaque') return routine.body.protected;
  if (routine.body.kind === 'rungs') {
    return routine.body.rungs.some(
      (rung) => rung.content.kind === 'opaque' && rung.content.protected,
    );
  }
  return false;
}

function mapProgram(program: RungProgram): IntakeProgram {
  const description = opt(program.description).value;
  const folder = opt(program.folder).value;
  const mainRoutine = opt(program.main_routine).value;
  const faultRoutine = opt(program.fault_routine).value;
  const hasProtected = program.routines.some(routineIsProtected);
  const declaration = hasProtected ? undefined : opt(program.declaration).value;
  const number = program.config['Number'];
  return {
    name: program.name,
    kind: enumText(program.kind),
    ...(description !== undefined ? { description } : {}),
    ...(folder !== undefined ? { folder } : {}),
    safety: program.safety,
    disabled: program.disabled,
    ...(mainRoutine !== undefined ? { mainRoutine } : {}),
    ...(faultRoutine !== undefined ? { faultRoutine } : {}),
    children: [...program.children],
    ...(number !== undefined ? { number } : {}),
    ...(declaration !== undefined ? { declaration } : {}),
    tags: program.tags.map((t) => mapTag(t, 'program', program.name)),
    routines: program.routines.map(mapRoutine),
    config: { ...program.config },
  };
}

/** Mọi routine của snapshot kèm owner (program + add-on). */
function allRoutines(
  snapshot: Pick<IntakeViewerSnapshot, 'programs' | 'addOns'>,
): Array<{ owner: string; routine: IntakeRoutine }> {
  return [
    ...snapshot.programs.flatMap((p) => p.routines.map((routine) => ({ owner: p.name, routine }))),
    ...snapshot.addOns.flatMap((a) => a.routines.map((routine) => ({ owner: a.name, routine }))),
  ];
}

function buildCoverage(
  snapshot: Pick<
    IntakeViewerSnapshot,
    'counts' | 'programs' | 'addOns' | 'controllerTags' | 'diagnostics'
  >,
): IntakeCoverage {
  const protectedBlocks: IntakeProtectedBlock[] = [];
  const routinesByBody = { rungs: 0, text: 0, opaque: 0, empty: 0 };
  const opaqueByReason: Record<string, number> = {};
  for (const program of snapshot.programs) {
    for (const routine of program.routines) {
      if (snapshotRoutineIsProtected(routine)) {
        protectedBlocks.push({
          program: program.name,
          routine: routine.name,
          kind: program.kind,
          ...(program.number !== undefined ? { number: program.number } : {}),
        });
      }
    }
  }
  for (const addOn of snapshot.addOns) {
    for (const routine of addOn.routines) {
      if (snapshotRoutineIsProtected(routine)) {
        protectedBlocks.push({ program: addOn.name, routine: routine.name, kind: 'add-on' });
      }
    }
  }
  for (const { routine } of allRoutines(snapshot)) {
    routinesByBody[routine.body.kind] += 1;
    if (routine.body.kind === 'opaque') {
      opaqueByReason[routine.body.reason] = (opaqueByReason[routine.body.reason] ?? 0) + 1;
    }
    if (routine.body.kind === 'rungs') {
      for (const rung of routine.body.rungs) {
        if (rung.content.kind === 'opaque') {
          opaqueByReason[rung.content.reason] = (opaqueByReason[rung.content.reason] ?? 0) + 1;
        }
      }
    }
  }
  const programTags = snapshot.programs.reduce((n, p) => n + p.tags.length, 0);
  const allTags = [...snapshot.controllerTags, ...snapshot.programs.flatMap((p) => p.tags)];
  const diagnosticsByCode: Record<string, number> = {};
  for (const d of snapshot.diagnostics) {
    diagnosticsByCode[d.code] = (diagnosticsByCode[d.code] ?? 0) + 1;
  }
  return {
    counts: snapshot.counts,
    protectedBlocks,
    routinesByBody,
    opaqueByReason,
    tagsWithAddress: allTags.filter((t) => t.address !== undefined).length,
    tagsWithoutAddress: allTags.filter((t) => t.address === undefined).length,
    controllerTags: snapshot.controllerTags.length,
    programTags,
    diagnosticsByCode,
  };
}

// --------------------------------------------------------------------- xref

function operandRoot(text: string): string {
  const trimmed = text.trim();
  // Tên quoted có khoảng trắng: "Motor 1".Member → Motor 1.
  if (trimmed.startsWith('"')) {
    const end = trimmed.indexOf('"', 1);
    if (end > 0) return trimmed.slice(1, end);
  }
  const cut = trimmed.search(/[.[\s(]/);
  return (cut === -1 ? trimmed : trimmed.slice(0, cut)).replace(/^"+|"+$/g, '');
}

/**
 * Khớp tên trong routine của `owner`: tag program-scope của chính owner
 * thắng tag controller trùng tên (không gán một lần dùng cho cả hai).
 */
function matchEntries(
  byRoot: Map<string, IntakeXrefEntry[]>,
  root: string,
  owner: string,
): IntakeXrefEntry[] {
  const all = byRoot.get(root.toLowerCase()) ?? [];
  const own = all.filter((e) => e.scope === 'program' && e.owner === owner);
  if (own.length > 0) return own;
  return all.filter((e) => e.scope === 'controller');
}

function effectiveAccess(operand: IntakeOperand): IntakeXrefUse['access'] {
  if (operand.access === 'read' || operand.access === 'write' || operand.access === 'read_write') {
    return operand.access;
  }
  if (operand.direction === 'input') return 'read';
  if (operand.direction === 'output') return 'write';
  if (operand.direction === 'in_out') return 'read_write';
  return 'unknown';
}

function collectInstructions(node: IntakeNode, out: IntakeInstruction[]): void {
  if (node.kind === 'instruction') {
    for (const operand of node.instruction.operands) {
      if (operand.power !== undefined) collectInstructions(operand.power, out);
    }
    out.push(node.instruction);
    return;
  }
  for (const child of node.children) collectInstructions(child, out);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Xref suy từ snapshot: operand ladder kind tag/expression (root tên khớp
 * tag đã khai) + dòng text (gán `:=` vế trái là write, còn lại unknown —
 * không đoán read). Protected/opaque không có xref. Tất định theo thứ tự
 * model.
 */
export function buildIntakeXref(
  snapshot: Pick<IntakeViewerSnapshot, 'programs' | 'addOns' | 'controllerTags'>,
): IntakeXrefEntry[] {
  const entries = new Map<string, IntakeXrefEntry>();
  const ensure = (tag: IntakeTag): IntakeXrefEntry => {
    const key = `${tag.scope}:${tag.owner ?? ''}:${tag.name.toLowerCase()}`;
    let entry = entries.get(key);
    if (entry === undefined) {
      entry = {
        tag: tag.name,
        scope: tag.scope,
        ...(tag.owner !== undefined ? { owner: tag.owner } : {}),
        ...(tag.address !== undefined ? { address: tag.address } : {}),
        dataType: tag.dataType,
        uses: [],
        conditionFor: [],
      };
      entries.set(key, entry);
    }
    return entry;
  };
  for (const tag of snapshot.controllerTags) ensure(tag);
  for (const program of snapshot.programs) {
    for (const tag of program.tags) ensure(tag);
  }
  const byRoot = new Map<string, IntakeXrefEntry[]>();
  for (const entry of entries.values()) {
    const root = entry.tag.toLowerCase();
    const list = byRoot.get(root) ?? [];
    list.push(entry);
    byRoot.set(root, list);
  }
  const matchOperand = (text: string, owner: string): IntakeXrefEntry[] =>
    matchEntries(byRoot, operandRoot(text), owner);

  for (const { owner, routine } of allRoutines(snapshot)) {
    if (routine.body.kind === 'rungs') {
      for (const rung of routine.body.rungs) {
        if (rung.content.kind === 'ladder') {
          const instructions: IntakeInstruction[] = [];
          collectInstructions(rung.content.node, instructions);
          const conditionReads = new Set<IntakeXrefEntry>();
          for (const instruction of instructions) {
            for (const operand of instruction.operands) {
              if (operand.text === undefined) continue;
              if (
                operand.kind !== 'tag' &&
                operand.kind !== 'expression' &&
                operand.kind !== 'unknown'
              ) {
                continue;
              }
              for (const entry of matchOperand(operand.text, owner)) {
                const access = effectiveAccess(operand);
                entry.uses.push({
                  program: owner,
                  routine: routine.name,
                  location: `rung ${String(rung.number)}`,
                  instruction: instruction.mnemonic,
                  operand: operand.text,
                  access,
                  source: 'ladder',
                });
                if (instruction.role === 'condition' && access === 'read') {
                  conditionReads.add(entry);
                }
              }
            }
          }
          const actions = instructions
            .filter((i) => i.role === 'action' || i.role === 'block')
            .map((i) => {
              const first = i.operands.find((o) => o.text !== undefined)?.text;
              return first === undefined ? i.mnemonic : `${i.mnemonic}(${first})`;
            });
          for (const entry of conditionReads) {
            for (const action of actions) {
              if (!entry.conditionFor.includes(action)) entry.conditionFor.push(action);
            }
          }
        } else if (rung.content.kind === 'text') {
          scanTextLines(
            rung.content.lines,
            owner,
            routine.name,
            byRoot,
            `rung ${String(rung.number)}`,
          );
        }
      }
    } else if (routine.body.kind === 'text') {
      scanTextLines(routine.body.lines, owner, routine.name, byRoot, null);
    }
  }
  return [...entries.values()];
}

function scanTextLines(
  lines: string[],
  owner: string,
  routineName: string,
  byRoot: Map<string, IntakeXrefEntry[]>,
  locationPrefix: string | null,
): void {
  // Tokenize mỗi dòng một lượt (quoted name hoặc identifier) rồi tra
  // byRoot — không O(dòng × tag) regex như bản đầu (project lớn).
  const tokenRe = /"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*)/g;
  lines.forEach((line, index) => {
    const seen = new Set<string>();
    for (const match of line.matchAll(tokenRe)) {
      const root = (match[1] ?? match[2] ?? '').toLowerCase();
      if (root === '' || seen.has(root)) continue;
      const entriesForRoot = matchEntries(byRoot, root, owner);
      if (entriesForRoot.length === 0) continue;
      seen.add(root);
      const assign = new RegExp(
        `^\\s*"?${escapeRegExp(root)}"?(\\.[A-Za-z0-9_]+)?\\s*:=`,
        'i',
      );
      const access: IntakeXrefUse['access'] = assign.test(line) ? 'write' : 'unknown';
      for (const entry of entriesForRoot) {
        entry.uses.push({
          program: owner,
          routine: routineName,
          location:
            locationPrefix === null
              ? `line ${String(index + 1)}`
              : `${locationPrefix} line ${String(index + 1)}`,
          operand: entry.tag,
          access,
          source: 'text',
        });
      }
    }
  });
}

// ----------------------------------------------------------------- snapshot

export interface ViewerSnapshotInput {
  fileName: string;
  fileSizeBytes: number;
  fileSha256: string;
  archiveEntries?: number;
  rungVersion?: string;
  counts: IntakeCounts;
  facts: IntakeFact[];
  diagnostics: Diagnostic[];
}

/** Dựng snapshot viewer từ JSON open đã qua schema + metadata file. */
export function buildViewerSnapshot(
  open: RungOpen,
  input: ViewerSnapshotInput,
): IntakeViewerSnapshot {
  const controller = open.project.controller;
  const programs = controller.programs.map(mapProgram);
  const addOns: IntakeAddOn[] = controller.add_ons.map((addOn) => {
    const description = opt(addOn.description).value;
    const revision = opt(addOn.revision).value;
    const vendor = opt(addOn.vendor).value;
    return {
      name: addOn.name,
      ...(description !== undefined ? { description } : {}),
      ...(revision !== undefined ? { revision } : {}),
      ...(vendor !== undefined ? { vendor } : {}),
      safety: addOn.safety,
      protected: addOn.protected,
      parameters: addOn.parameters.map((t) => mapTag(t, 'add-on', addOn.name)),
      localTags: addOn.local_tags.map((t) => mapTag(t, 'add-on', addOn.name)),
      // Add-on khai protected: logic không vào snapshot kể cả khi model
      // lỡ kèm body text/rungs — chỉ tên/kind + opaque protected.
      routines: addOn.routines.map((routine) => {
        const mapped = mapRoutine(routine);
        if (!addOn.protected || snapshotRoutineIsProtected(mapped)) return mapped;
        return {
          ...mapped,
          body: {
            kind: 'opaque' as const,
            opaqueKind: mapped.body.kind,
            reason: 'protected',
            protected: true,
          },
        };
      }),
    };
  });
  const dataTypes: IntakeDataType[] = controller.data_types.map((dt) => {
    const description = opt(dt.description).value;
    const baseType = opt(dt.base_type).value;
    const declaration = opt(dt.declaration).value;
    return {
      name: dt.name,
      kind: enumText(dt.kind),
      ...(description !== undefined ? { description } : {}),
      ...(baseType !== undefined ? { baseType } : {}),
      safety: dt.safety,
      ...(declaration !== undefined ? { declaration } : {}),
      members: dt.members.map((m) => mapTag(m, 'data-type', dt.name)),
    };
  });
  const controllerTags = controller.tags.map((t) => mapTag(t, 'controller'));
  const source = open.project.source;
  const software = opt(source.software).value;
  const softwareVersion = opt(source.software_version).value;
  const controllerDescription = opt(controller.description).value;
  const processor = opt(controller.processor).value;
  const revision = opt(controller.revision).value;
  const partial: Omit<IntakeViewerSnapshot, 'coverage' | 'xref'> = {
    schemaVersion: 1,
    fileName: input.fileName,
    fileSizeBytes: input.fileSizeBytes,
    fileSha256: input.fileSha256,
    ...(input.archiveEntries !== undefined ? { archiveEntries: input.archiveEntries } : {}),
    fingerprint: open.fingerprint,
    ...(input.rungVersion !== undefined ? { rungVersion: input.rungVersion } : {}),
    modelVersion: open.project.model_version,
    counts: input.counts,
    facts: input.facts,
    diagnostics: input.diagnostics,
    source: {
      format: enumText(source.format),
      convention: source.convention,
      reader: source.reader,
      ...(software !== undefined ? { software } : {}),
      ...(softwareVersion !== undefined ? { softwareVersion } : {}),
      exportKind:
        typeof source.export === 'string' ? source.export : `partial:${source.export.partial}`,
    },
    controller: {
      name: controller.name,
      ...(controllerDescription !== undefined ? { description: controllerDescription } : {}),
      ...(processor !== undefined ? { processor } : {}),
      ...(revision !== undefined ? { revision } : {}),
    },
    controllerTags,
    programs,
    dataTypes,
    addOns,
    tasks: controller.tasks.map((task) => {
      const description = opt(task.description).value;
      const rate = opt(task.rate).value;
      const priority = opt(task.priority).value;
      return {
        name: task.name,
        ...(description !== undefined ? { description } : {}),
        kind: enumText(task.kind),
        ...(rate !== undefined ? { rate } : {}),
        ...(priority !== undefined ? { priority } : {}),
        safety: task.safety,
        inhibited: task.inhibited,
        programs: [...task.programs],
      };
    }),
    modules: controller.modules.map((mod) => {
      const catalogNumber = opt(mod.catalog_number).value;
      const modRevision = opt(mod.revision).value;
      const parent = opt(mod.parent).value;
      const description = opt(mod.description).value;
      return {
        name: mod.name,
        ...(catalogNumber !== undefined ? { catalogNumber } : {}),
        ...(modRevision !== undefined ? { revision: modRevision } : {}),
        ...(parent !== undefined ? { parent } : {}),
        inhibited: mod.inhibited,
        ...(description !== undefined ? { description } : {}),
      };
    }),
  };
  return {
    ...partial,
    coverage: buildCoverage(partial),
    xref: buildIntakeXref(partial),
  };
}
