// Block / interface SimaticML → model VCS — @vcs/vendor-siemens (M5 §9.4, P5.7).
// Nguồn sự thật: 10 file mẫu thật `fixtures-real/T-003-V21/` (T-003, exporter
// v5 PASS 10/10 ngày 2026-12-11) + docs/facts/simaticml-v21.md (F-001…F-010).
// Không có XSD (F-007) nên parser sample-driven: phần tử lạ → `SML-W001`
// + version của file, không đoán cấu trúc (VF-§6.1/§6.4).
import { diag, SML_CATALOG, type Diagnostic, type TagValue } from '@vcs/schemas';
import type { DataType } from '@vcs/schemas';
import { getStdBlockDef } from '@vcs/runtime-iec';
import type { FieldType } from '@vcs/runtime-iec';
import type { IrType } from '@vcs/runtime-iec';
import {
  attrOf,
  childByLocalName,
  childrenByLocalName,
  textOf,
  type ParsedXml,
  type XmlNode,
} from './xml.js';

/** Loại block SimaticML (M5 §9.4). */
export type SimaticBlockKind =
  | 'OB'
  | 'FB'
  | 'FC'
  | 'GlobalDB'
  | 'InstanceDB'
  | 'PlcStruct'
  | 'PlcTagTable';

export type MemoryLayoutKind = 'Standard' | 'Optimized';

/** Kiểu dữ liệu SimaticML sau khi phân tích chuỗi `Datatype`. */
export type SimaticDatatype =
  | { kind: 'primitive'; type: DataType }
  | { kind: 'udt'; name: string }
  | { kind: 'array'; lo: number; hi: number; elem: SimaticDatatype };

export interface SimaticMember {
  name: string;
  /** Chuỗi `Datatype` gốc (vd `Bool`, `"UDT_Motor"`, `Array[0..9] of Int`). */
  datatype: string;
  /** Địa chỉ logic của tag-table (`LogicalAddress`, vd `%I0.0`); chỉ tag-table có. */
  address?: string;
  /** Member hệ thống của OB (`Informative="true"` — vd `Initial_Call`): không phải biến thật. */
  informative: boolean;
  /** Chuỗi `<StartValue>` gốc (chưa parse theo kiểu). */
  startValue?: string;
  /** Thuộc tính `Remanence` gốc (OQ-467: đo được `"Retain"`; vắng = non-retain). */
  remanence?: string;
  /** `BooleanAttribute SetPoint` (chỉ ghi nhận, P5.7 không dùng). */
  setPoint: boolean;
  /** Member lồng inline (struct viết trực tiếp, không qua UDT). */
  children: SimaticMember[];
}

export interface SimaticSection {
  name: string;
  members: SimaticMember[];
}

/** Một mạng logic trong block (một `SW.Blocks.CompileUnit` trong `<ObjectList>`).
 * P5.8 — logic mode: `source` là node nội dung (`<StructuredText>` hoặc
 * `<FlgNet>`); `undefined` khi `<NetworkSource />` rỗng (B3 — bỏ qua, đếm networksEmpty (OQ-447),
 * đếm vào report). */
export interface SimaticNetwork {
  /** Chỉ số CompileUnit trong file (0-based, theo thứ tự xuất hiện). */
  index: number;
  /** Ngôn ngữ của CompileUnit (ưu tiên hơn ngôn ngữ cấp block); undefined khi không ghi. */
  language?: string;
  /** Node nội dung mạng: `<StructuredText>` hoặc `<FlgNet>`. */
  source?: XmlNode;
}

export interface SimaticBlock {
  kind: SimaticBlockKind;
  name: string;
  number?: number;
  /** `ProgrammingLanguage` (vd `SCL`, `LAD`, `DB`); UDT/tag-table không có. */
  language?: string;
  memoryLayout?: MemoryLayoutKind;
  /** OB: vd `ProgramCycle`. */
  secondaryType?: string;
  /** InstanceDB: tên FB (`InstanceOfName`). */
  instanceOfName?: string;
  /** InstanceDB: loại (`InstanceOfType`, vd `FB`). */
  instanceOfType?: string;
  sections: SimaticSection[];
  /** Các mạng logic của block (P5.8); rỗng với DB/UDT/tag-table. */
  networks: SimaticNetwork[];
  /** Thuộc tính `ID` của element SW.* (hex). */
  id?: string;
  /** Tên file nguồn. */
  source: string;
}

const BLOCK_ELEMENTS: Readonly<Record<string, SimaticBlockKind>> = {
  'SW.Blocks.OB': 'OB',
  'SW.Blocks.FB': 'FB',
  'SW.Blocks.FC': 'FC',
  'SW.Blocks.GlobalDB': 'GlobalDB',
  'SW.Blocks.InstanceDB': 'InstanceDB',
  'SW.Types.PlcStruct': 'PlcStruct',
  'SW.Tags.PlcTagTable': 'PlcTagTable',
};

/** Ngôn ngữ logic hỗ trợ ở symbols mode (M5 §9.4); `DB` là marker của file DB.
 * `ST` ≡ `SCL` (B4 — OQ-447): cùng parser M1, không U001. */
const SUPPORTED_LANGUAGES: ReadonlySet<string> = new Set(['SCL', 'ST', 'LAD', 'FBD', 'DB']);

/** Kiểu nguyên thủy Siemens → `DataType` của VCS (M5 §9.4). */
const PRIMITIVE_TYPES: Readonly<Record<string, DataType>> = {
  Bool: 'Bool',
  Byte: 'Byte',
  Word: 'Word',
  DWord: 'DWord',
  SInt: 'SInt',
  USInt: 'USInt',
  UInt: 'UInt',
  UDInt: 'UDInt',
  Int: 'Int',
  DInt: 'DInt',
  Real: 'Real',
  LReal: 'LReal',
  Time: 'Time',
};

/** Kiểu chưa hỗ trợ ở P5.7 (M5 §9.4 → `SML-U010`): `String` có kích thước,
 * `Variant`/`Pointer`/`DTL`/… — không đoán kích thước/layout. */
const KNOWN_UNSUPPORTED_TYPES: ReadonlySet<string> = new Set([
  'String',
  'WString',
  'Char',
  'WChar',
  'Variant',
  'Pointer',
  'Any',
  'DTL',
  'Date',
  'Time_Of_Day',
  'Date_And_Time',
]);

const KNOWN_SECTIONS: ReadonlySet<string> = new Set([
  'Input',
  'Output',
  'InOut',
  'Static',
  'Temp',
  'Constant',
  'Return',
  'None',
]);

function smlDiag(
  code: string,
  message: string,
  source: string,
  node?: XmlNode,
): Diagnostic {
  const loc: { file: string; line?: number; col?: number } = { file: source };
  if (node?.line !== undefined) loc.line = node.line;
  if (node?.col !== undefined) loc.col = node.col;
  return diag(code, SML_CATALOG.get(code)?.severity ?? 'warning', message, loc, SML_CATALOG.get(code)?.hint);
}

/** Phân tích chuỗi `Datatype` Siemens (vd `Bool`, `"UDT_Motor"`, `Array[0..9] of Int`). */
export function parseDatatype(
  raw: string,
): { ok: true; datatype: SimaticDatatype } | { ok: false; reason: string } {
  const text = raw.trim();
  const arrayMatch = /^Array\[(-?\d+)\.\.(-?\d+)\] of (.+)$/i.exec(text);
  if (arrayMatch !== null) {
    const lo = Number(arrayMatch[1]);
    const hi = Number(arrayMatch[2]);
    const elemRaw = (arrayMatch[3] as string).trim();
    if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo > hi) {
      return { ok: false, reason: `mảng '${text}' có khoảng không hợp lệ` };
    }
    const elem = parseDatatype(elemRaw);
    if (!elem.ok) return elem;
    return { ok: true, datatype: { kind: 'array', lo, hi, elem: elem.datatype } };
  }
  const quoted = /^"([^"]+)"$/.exec(text);
  if (quoted !== null) {
    return { ok: true, datatype: { kind: 'udt', name: quoted[1] as string } };
  }
  const primitive = PRIMITIVE_TYPES[text];
  if (primitive !== undefined) {
    return { ok: true, datatype: { kind: 'primitive', type: primitive } };
  }
  if (KNOWN_UNSUPPORTED_TYPES.has(text)) {
    return { ok: false, reason: `kiểu '${text}' chưa hỗ trợ (SML-U010)` };
  }
  // P5.8: tên hộp chuẩn không ngoặc (vd Static TON — multi-instance) →
  // kiểu 'udt' để caller lấy struct từ def layout (convert.ts fallback).
  const stdDef = getStdBlockDef(text);
  if (stdDef !== undefined) {
    return { ok: true, datatype: { kind: 'udt', name: stdDef.name } };
  }
  return { ok: false, reason: `kiểu '${text}' không nhận diện được (không phải kiểu nguyên thủy, không phải "UDT", không phải Array[...])` };
}

/** `SimaticDatatype` → `FieldType` của layout (cần map UDT đã parse). */
export function datatypeToFieldType(
  dt: SimaticDatatype,
  udtFields: ReadonlyMap<string, readonly SimaticMember[]>,
): FieldType | undefined {
  switch (dt.kind) {
    case 'primitive':
      return { kind: 'elem', type: dt.type };
    case 'array': {
      const elem = datatypeToFieldType(dt.elem, udtFields);
      if (elem === undefined) return undefined;
      return { kind: 'array', elem, lo: dt.lo, hi: dt.hi };
    }
    case 'udt': {
      const members = udtFields.get(dt.name);
      if (members === undefined) return undefined;
      const fields = membersToFieldDecls(members, udtFields);
      if (fields === undefined) return undefined;
      return { kind: 'struct', name: dt.name, fields };
    }
  }
}

function membersToFieldDecls(
  members: readonly SimaticMember[],
  udtFields: ReadonlyMap<string, readonly SimaticMember[]>,
): { name: string; type: FieldType }[] | undefined {
  const out: { name: string; type: FieldType }[] = [];
  for (const m of members) {
    const fieldType = memberToFieldType(m, udtFields);
    if (fieldType === undefined) return undefined;
    out.push({ name: m.name, type: fieldType });
  }
  return out;
}

/**
 * Member → `FieldType` (phục vụ layout), không phát diagnostic (caller đã
 * báo lỗi kiểu qua `expandMembers`/`parseDatatype`). Member có con lồng
 * (struct inline) → struct từ các con, bỏ qua chuỗi `Datatype` của chính nó.
 */
export function memberToFieldType(
  m: SimaticMember,
  udtFields: ReadonlyMap<string, readonly SimaticMember[]>,
): FieldType | undefined {
  if (m.children.length > 0) {
    const fields = membersToFieldDecls(m.children, udtFields);
    if (fields === undefined) return undefined;
    return { kind: 'struct', name: m.name, fields };
  }
  const parsed = parseDatatype(m.datatype);
  if (!parsed.ok) return undefined;
  return datatypeToFieldType(parsed.datatype, udtFields);
}

/** Map tên UDT → members của UDT (dùng cho `datatypeToFieldType`/`memberToFieldType`). */
export function udtFieldsMap(
  udts: ReadonlyMap<string, SimaticBlock>,
): Map<string, readonly SimaticMember[]> {
  const map = new Map<string, readonly SimaticMember[]>();
  for (const [name, udt] of udts) {
    map.set(name, udt.sections.flatMap((s) => s.members));
  }
  return map;
}

/** `SimaticDatatype` → `IrType` (cho C3 `compileProject`; cần map UDT → IrType). */
export function datatypeToIrType(
  dt: SimaticDatatype,
  udtTypes: ReadonlyMap<string, IrType>,
): IrType | undefined {
  switch (dt.kind) {
    case 'primitive':
      // 'String' là DataType nhưng không phải IrType (PrimitiveType =
      // Exclude<DataType, 'String'>) — không biểu diễn được ở IR.
      if (dt.type === 'String') return undefined;
      return dt.type;
    case 'array': {
      const elem = datatypeToIrType(dt.elem, udtTypes);
      if (elem === undefined) return undefined;
      return { kind: 'array', elem, lo: dt.lo, hi: dt.hi };
    }
    case 'udt':
      return udtTypes.get(dt.name);
  }
}

/** Parse `<StartValue>` theo kiểu (Bool/Int/Real/…); không parse được → `undefined`. */
export function parseStartValue(text: string, type: DataType): TagValue | undefined {
  const raw = text.trim();
  if (type === 'Bool') {
    if (/^true$/i.test(raw)) return true;
    if (/^false$/i.test(raw)) return false;
    return undefined;
  }
  if (type === 'String') return raw;
  const num = Number(raw);
  if (!Number.isFinite(num)) return undefined;
  if (type === 'Real' || type === 'LReal') return num;
  if (!Number.isInteger(num)) return undefined;
  return num;
}

function parseMember(
  node: XmlNode,
  source: string,
  diagnostics: Diagnostic[],
): SimaticMember | undefined {
  const name = attrOf(node, 'Name');
  const datatype = attrOf(node, 'Datatype');
  if (name === undefined || name === '') {
    diagnostics.push(
      smlDiag('SML-W001', `Member thiếu thuộc tính Name trong file '${source}' — bỏ qua member này`, source, node),
    );
    return undefined;
  }
  if (datatype === undefined || datatype === '') {
    diagnostics.push(
      smlDiag('SML-U010', `Member '${name}' thiếu Datatype trong file '${source}' — bỏ qua member này`, source, node),
    );
    return undefined;
  }
  const children: SimaticMember[] = [];
  for (const child of childrenByLocalName(node, 'Member')) {
    const parsed = parseMember(child, source, diagnostics);
    if (parsed !== undefined) children.push(parsed);
  }
  const member: SimaticMember = {
    name,
    datatype,
    informative: attrOf(node, 'Informative') === 'true',
    setPoint: false,
    children,
  };
  const remanence = attrOf(node, 'Remanence');
  if (remanence !== undefined) member.remanence = remanence;
  const startValueNode = childByLocalName(node, 'StartValue');
  if (startValueNode !== undefined) {
    const value = textOf(startValueNode);
    if (value !== '') member.startValue = value;
  }
  const attrList = childByLocalName(node, 'AttributeList');
  if (attrList !== undefined) {
    for (const boolAttr of childrenByLocalName(attrList, 'BooleanAttribute')) {
      if (attrOf(boolAttr, 'Name') === 'SetPoint' && textOf(boolAttr) === 'true') {
        member.setPoint = true;
      }
    }
    // Thuộc tính lạ trong AttributeList của Member → W001 (không đoán).
    for (const child of attrList.children) {
      if (child.localName !== 'BooleanAttribute') {
        diagnostics.push(
          smlDiag(
            'SML-W001',
            `Thuộc tính lạ <${child.localName}> trong AttributeList của member '${name}' (file '${source}') — bỏ qua`,
            source,
            child,
          ),
        );
      }
    }
  }
  return member;
}

function parseSection(
  node: XmlNode,
  source: string,
  engineeringVersion: string | undefined,
  diagnostics: Diagnostic[],
): SimaticSection {
  const name = attrOf(node, 'Name') ?? '';
  if (name !== '' && !KNOWN_SECTIONS.has(name)) {
    diagnostics.push(
      smlDiag(
        'SML-W001',
        `Section lạ '${name}' (file '${source}', Engineering version ${engineeringVersion ?? 'không rõ'}) — vẫn đọc các member bên trong`,
        source,
        node,
      ),
    );
  }
  const members: SimaticMember[] = [];
  for (const child of childrenByLocalName(node, 'Member')) {
    const parsed = parseMember(child, source, diagnostics);
    if (parsed !== undefined) members.push(parsed);
  }
  return { name, members };
}

/**
 * Đọc các hàng `<SW.Tags.PlcTag>` trong `<ObjectList>` của tag-table thành
 * section tên `'Tags'` (members `{name, datatype: DataTypeName, address:
 * LogicalAddress}` — P5.7, commit 7; trước đó parseSimaticBlock chỉ đọc
 * `<Interface><Sections>` nên tag-table rỗng).
 */
function parseTagTable(
  objectList: XmlNode,
  source: string,
  diagnostics: Diagnostic[],
): SimaticSection {
  const members: SimaticMember[] = [];
  for (const row of objectList.children) {
    if (row.localName !== 'SW.Tags.PlcTag') {
      diagnostics.push(
        smlDiag(
          'SML-W001',
          `Phần tử lạ <${row.localName}> trong <ObjectList> của tag-table (file '${source}') — bỏ qua`,
          source,
          row,
        ),
      );
      continue;
    }
    const attrList = childByLocalName(row, 'AttributeList');
    if (attrList === undefined) {
      diagnostics.push(
        smlDiag('SML-W001', `Tag thiếu <AttributeList> trong file '${source}' — bỏ qua tag này`, source, row),
      );
      continue;
    }
    const nameNode = childByLocalName(attrList, 'Name');
    const name = nameNode !== undefined ? textOf(nameNode) : '';
    if (name === '') {
      diagnostics.push(
        smlDiag('SML-W001', `Tag thiếu <Name> trong file '${source}' — bỏ qua tag này`, source, row),
      );
      continue;
    }
    const typeNode = childByLocalName(attrList, 'DataTypeName');
    const datatype = typeNode !== undefined ? textOf(typeNode) : '';
    if (datatype === '') {
      diagnostics.push(
        smlDiag('SML-U010', `Tag '${name}' thiếu DataTypeName trong file '${source}' — bỏ qua tag này`, source, row),
      );
      continue;
    }
    const addrNode = childByLocalName(attrList, 'LogicalAddress');
    const address = addrNode !== undefined ? textOf(addrNode) : '';
    if (address === '') {
      diagnostics.push(
        smlDiag('SML-W001', `Tag '${name}' thiếu LogicalAddress trong file '${source}' — bỏ qua tag này`, source, row),
      );
      continue;
    }
    members.push({ name, datatype, address, informative: false, setPoint: false, children: [] });
  }
  return { name: 'Tags', members };
}

/**
 * Parse một file SimaticML đã đọc (`ParsedXml`) thành `SimaticBlock`.
 * Ném `Error` khi file không chứa element SW.* nào (không phải file SimaticML).
 * Ngôn ngữ không hỗ trợ (STL/GRAPH/…) → `SML-U001` (logic để P5.8);
 * symbols (interface) vẫn đọc được vì không phụ thuộc ngôn ngữ logic
 * (docs/open-questions.md/OQ-440).
 */
export function parseSimaticBlock(doc: ParsedXml): { block: SimaticBlock; diagnostics: Diagnostic[] } {
  const { root, source } = doc;
  const diagnostics: Diagnostic[] = [];
  const engineeringNode = childByLocalName(root, 'Engineering');
  const engineeringVersion =
    engineeringNode !== undefined ? attrOf(engineeringNode, 'version') : undefined;
  let swNode: XmlNode | undefined;
  let kind: SimaticBlockKind | undefined;
  for (const child of root.children) {
    const found = BLOCK_ELEMENTS[child.name];
    if (found !== undefined) {
      swNode = child;
      kind = found;
      break;
    }
  }
  if (swNode === undefined || kind === undefined) {
    throw new Error(`File SimaticML không chứa block/tag-table nào (SW.*): '${source}'`);
  }
  const attrList = childByLocalName(swNode, 'AttributeList');
  let name = '';
  if (attrList !== undefined) {
    const nameNode = childByLocalName(attrList, 'Name');
    if (nameNode !== undefined) name = textOf(nameNode);
  }
  if (name === '') {
    throw new Error(`Block/tag-table thiếu <Name> trong file '${source}'`);
  }
  const block: SimaticBlock = {
    kind,
    name,
    sections: [],
    networks: [],
    source,
  };
  if (swNode.id !== undefined) block.id = swNode.id;
  if (attrList === undefined) {
    return { block, diagnostics };
  }
  const numberText = childByLocalName(attrList, 'Number');
  if (numberText !== undefined) {
    const n = Number(textOf(numberText));
    if (Number.isInteger(n)) block.number = n;
  }
  const languageNode = childByLocalName(attrList, 'ProgrammingLanguage');
  if (languageNode !== undefined) {
    const language = textOf(languageNode);
    if (language !== '') {
      block.language = language;
      if (!SUPPORTED_LANGUAGES.has(language)) {
        diagnostics.push(
          smlDiag(
            'SML-U001',
            `Ngôn ngữ '${language}' của block '${name}' chưa hỗ trợ (file '${source}', Engineering version ${engineeringVersion ?? 'không rõ'}) — chỉ import symbols, logic để P5.8`,
            source,
            languageNode,
          ),
        );
      }
    }
  }
  const memoryLayoutNode = childByLocalName(attrList, 'MemoryLayout');
  if (memoryLayoutNode !== undefined) {
    const layout = textOf(memoryLayoutNode);
    if (layout === 'Standard' || layout === 'Optimized') block.memoryLayout = layout;
    else {
      diagnostics.push(
        smlDiag(
          'SML-W001',
          `MemoryLayout lạ '${layout}' của block '${name}' (file '${source}') — coi như không rõ layout`,
          source,
          memoryLayoutNode,
        ),
      );
    }
  }
  const secondaryTypeNode = childByLocalName(attrList, 'SecondaryType');
  if (secondaryTypeNode !== undefined) {
    const secondary = textOf(secondaryTypeNode);
    if (secondary !== '') block.secondaryType = secondary;
  }
  const instanceOfNameNode = childByLocalName(attrList, 'InstanceOfName');
  if (instanceOfNameNode !== undefined) {
    const instanceOf = textOf(instanceOfNameNode);
    if (instanceOf !== '') block.instanceOfName = instanceOf;
  }
  const instanceOfTypeNode = childByLocalName(attrList, 'InstanceOfType');
  if (instanceOfTypeNode !== undefined) {
    const instanceOfType = textOf(instanceOfTypeNode);
    if (instanceOfType !== '') block.instanceOfType = instanceOfType;
  }
  const interfaceNode = childByLocalName(attrList, 'Interface');
  if (interfaceNode !== undefined) {
    const sectionsNode = childByLocalName(interfaceNode, 'Sections');
    if (sectionsNode !== undefined) {
      for (const sectionNode of childrenByLocalName(sectionsNode, 'Section')) {
        block.sections.push(parseSection(sectionNode, source, engineeringVersion, diagnostics));
      }
      // Phần tử lạ trong <Sections> (vd NVT mới ở V21 — VF-§6.3) → W001, không đoán.
      for (const child of sectionsNode.children) {
        if (child.localName !== 'Section') {
          diagnostics.push(
            smlDiag(
              'SML-W001',
              `Phần tử lạ <${child.localName}> trong <Sections> của block '${name}' (file '${source}', Engineering version ${engineeringVersion ?? 'không rõ'}) — bỏ qua`,
              source,
              child,
            ),
          );
        }
      }
    }
  }
  if (kind === 'PlcTagTable') {
    const objectList = childByLocalName(swNode, 'ObjectList');
    if (objectList !== undefined) {
      block.sections.push(parseTagTable(objectList, source, diagnostics));
    }
  }
  // Các mạng logic (P5.8): CompileUnit trong <ObjectList>; DB/UDT/tag-table
  // không có CompileUnit nên networks rỗng.
  block.networks = parseNetworks(swNode, source, block.language, diagnostics);
  return { block, diagnostics };
}

/**
 * Đọc các `SW.Blocks.CompileUnit` trong `<ObjectList>` thành `SimaticNetwork[]`.
 * Ngôn ngữ lấy từ CompileUnit (ưu tiên) rồi cấp block. `<NetworkSource />`
 * rỗng → network không có `source` (B3 — bỏ qua, đếm networksEmpty vào report (OQ-447)).
 * Phần tử lạ trong NetworkSource → W001, không đoán cấu trúc (VF-§6.4).
 */
function parseNetworks(
  swNode: XmlNode,
  source: string,
  blockLanguage: string | undefined,
  diagnostics: Diagnostic[],
): SimaticNetwork[] {
  const networks: SimaticNetwork[] = [];
  const objectList = childByLocalName(swNode, 'ObjectList');
  if (objectList === undefined) return networks;
  let index = 0;
  for (const child of objectList.children) {
    if (child.localName !== 'SW.Blocks.CompileUnit') continue;
    const cuAttrList = childByLocalName(child, 'AttributeList');
    let language = blockLanguage;
    let sourceNode: XmlNode | undefined;
    if (cuAttrList !== undefined) {
      const langNode = childByLocalName(cuAttrList, 'ProgrammingLanguage');
      if (langNode !== undefined && textOf(langNode) !== '') language = textOf(langNode);
      const netSource = childByLocalName(cuAttrList, 'NetworkSource');
      if (netSource !== undefined) {
        const content = netSource.children.filter(
          (c) => c.localName === 'StructuredText' || c.localName === 'FlgNet',
        );
        if (content.length > 1) {
          diagnostics.push(
            smlDiag(
              'SML-W001',
              `CompileUnit ${String(index)} (file '${source}') có ${String(content.length)} nội dung mạng — chỉ lấy phần tử đầu tiên`,
              source,
              netSource,
            ),
          );
        }
        sourceNode = content[0];
        for (const c of netSource.children) {
          if (c.localName !== 'StructuredText' && c.localName !== 'FlgNet') {
            diagnostics.push(
              smlDiag(
                'SML-W001',
                `Phần tử lạ <${c.localName}> trong <NetworkSource> của CompileUnit ${String(index)} (file '${source}') — bỏ qua`,
                source,
                c,
              ),
            );
          }
        }
      }
    }
    const network: SimaticNetwork = { index };
    if (language !== undefined) network.language = language;
    if (sourceNode !== undefined) network.source = sourceNode;
    networks.push(network);
    index += 1;
  }
  return networks;
}

/** Version `Engineering version` của file (vd `V21`); `undefined` khi không có. */
export function engineeringVersionOf(doc: ParsedXml): string | undefined {
  const node = childByLocalName(doc.root, 'Engineering');
  return node !== undefined ? attrOf(node, 'version') : undefined;
}
