// Validator GLB (glTF 2.0 binary) thuần — @vcs/twin (M6 §12,
// P6.6.1 Q1/Q3=A, docs/plans/P6.6.1.md mục 3.1). GLB từ pack/upload/
// pipeline ngoài là dữ liệu không tin cậy: kiểm ngân sách cứng +
// external/data URI + accessor/bufferView tràn/khai lệch + JSON
// hỏng + extension chưa hỗ trợ TRƯỚC khi renderer (Three.js) thấy
// byte. Không giải nén Draco/meshopt/KTX2 ở nền này — gặp là
// TWN-E003 tường minh, không render gần đúng. Mọi lỗi là Diagnostic
// TWN-*, gom tối đa 50, không ném.

import { twinDiag, type Diagnostic } from '@vcs/schemas';

export const MAX_GLB_BYTES = 50 * 1024 * 1024;
export const MAX_GLB_TRIANGLES = 1_000_000;
export const MAX_GLB_TEXTURES = 64;
export const MAX_TEXTURE_DIMENSION = 4096;
export const MAX_TEXTURE_PIXELS_TOTAL = 33_554_432;
export const MAX_GLB_NODES = 5_000;
export const MAX_GLB_MESHES = 2_000;
export const MAX_GLB_MATERIALS = 512;
export const MAX_GLB_JSON_BYTES = 8 * 1024 * 1024;
export const MAX_DATA_URI_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_GLB_ACCESSORS = 20_000;
export const MAX_GLB_BUFFER_VIEWS = 20_000;
export const MAX_GLB_IMAGES = 256;
export const MAX_GLB_ANIMATIONS = 64;
export const MAX_GLB_SKINS = 64;
/** Trần primitive tổng (draw call): JSON 8 MiB khai được ~100k primitive. */
export const MAX_GLB_PRIMITIVES = 5_000;
/**
 * Trần đỉnh vẽ mode points/lines (0 tam giác theo plan §3.1 nhưng
 * vẫn tốn vertex throughput; node lặp mesh nhân bản đỉnh vẽ).
 */
export const MAX_GLB_DRAWN_VERTICES = 3_000_000;

export interface GlbLimits {
  maxBytes: number;
  maxTriangles: number;
  maxTextures: number;
  maxTextureDimension: number;
  maxTexturePixelsTotal: number;
  maxNodes: number;
  maxMeshes: number;
  maxMaterials: number;
  maxJsonBytes: number;
  maxDataUriImageBytes: number;
  maxPrimitives: number;
  maxDrawnVertices: number;
}

export const DEFAULT_GLB_LIMITS: GlbLimits = {
  maxBytes: MAX_GLB_BYTES,
  maxTriangles: MAX_GLB_TRIANGLES,
  maxTextures: MAX_GLB_TEXTURES,
  maxTextureDimension: MAX_TEXTURE_DIMENSION,
  maxTexturePixelsTotal: MAX_TEXTURE_PIXELS_TOTAL,
  maxNodes: MAX_GLB_NODES,
  maxMeshes: MAX_GLB_MESHES,
  maxMaterials: MAX_GLB_MATERIALS,
  maxJsonBytes: MAX_GLB_JSON_BYTES,
  maxDataUriImageBytes: MAX_DATA_URI_IMAGE_BYTES,
  maxPrimitives: MAX_GLB_PRIMITIVES,
  maxDrawnVertices: MAX_GLB_DRAWN_VERTICES,
};

export interface GlbStats {
  bytes: number;
  triangles: number;
  vertices: number;
  textures: number;
  texturePixels: number;
  images: number;
  glbNodes: number;
  meshes: number;
  primitives: number;
  materials: number;
  animations: number;
  /**
   * Tam giác vẽ thật của scene mặc định: node lặp cùng mesh nhân
   * bản (định nghĩa mesh đếm 1 lần ở `triangles`, GPU vẽ mỗi node).
   * Ngân sách trần áp lên số này, không chỉ định nghĩa.
   */
  drawnTriangles?: number;
  /** Đỉnh vẽ mode points/lines của scene mặc định (nhân bản theo node). */
  drawnVertices?: number;
  /** Tam giác subtree theo tên node (scene mặc định) — ngân sách clone twin. */
  nodeTriangles?: Record<string, number>;
  /** Tổng accessor byte khai báo (count × elemBytes, bão hòa trần+1). */
  accessorBytes?: number;
  /** Primitive vẽ của scene mặc định (subtree root nhân bản theo node). */
  drawnPrimitives?: number;
  /** Thống kê subtree theo tên node — ngân sách clone/instance tổng. */
  nodeStats?: Record<string, GlbNodeStats>;
  /** Tên node GLB trong scene mặc định — binding modelNode tra ở đây. */
  nodeNames: string[];
  /** Tên node trùng: binding theo tên đó mơ hồ -> TWN-E005 khi tham chiếu. */
  duplicateNodeNames: string[];
}

/** Ngân sách subtree một node GLB đặt tên (clone twin nhân bản). */
export interface GlbNodeStats {
  triangles: number;
  drawnVertices: number;
  primitives: number;
  accessorBytes: number;
}

export interface GlbValidation {
  ok: boolean;
  diagnostics: Diagnostic[];
  stats?: GlbStats;
}

const COMPONENT_BYTES: Record<number, number> = {
  5120: 1, // BYTE
  5121: 1, // UNSIGNED_BYTE
  5122: 2, // SHORT
  5123: 2, // UNSIGNED_SHORT
  5125: 4, // UNSIGNED_INT
  5126: 4, // FLOAT
};
const TYPE_COMPONENTS: Record<string, number> = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};
/** Extension nén/chưa decoder: gặp là chặn tường minh, không đoán hình học. */
const UNSUPPORTED_EXTENSIONS = new Set([
  'KHR_draco_mesh_compression',
  'EXT_meshopt_compression',
  'KHR_texture_basisu',
  'EXT_mesh_gpu_instancing',
]);
/** Extension bắt buộc đã hiểu đủ ở nền read-only (vật liệu/đèn/transform). */
const SUPPORTED_REQUIRED_EXTENSIONS = new Set([
  'KHR_materials_unlit',
  'KHR_materials_emissive_strength',
  'KHR_materials_specular',
  'KHR_materials_ior',
  'KHR_materials_transmission',
  'KHR_materials_volume',
  'KHR_materials_clearcoat',
  'KHR_materials_sheen',
  'KHR_materials_iridescence',
  'KHR_materials_anisotropy',
  'KHR_texture_transform',
  'KHR_lights_punctual',
  'KHR_materials_variants',
]);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
/** Ngữ nghĩa attribute chuẩn glTF: type/componentType bắt buộc. */
const ATTRIBUTE_RULES: Array<{
  pattern: RegExp;
  types: string[];
  componentTypes: number[];
}> = [
  { pattern: /^NORMAL$/, types: ['VEC3'], componentTypes: [5126] },
  { pattern: /^TANGENT$/, types: ['VEC4'], componentTypes: [5126] },
  { pattern: /^TEXCOORD_\d+$/, types: ['VEC2'], componentTypes: [5126, 5121, 5123] },
  { pattern: /^COLOR_\d+$/, types: ['VEC3', 'VEC4'], componentTypes: [5126, 5121, 5123] },
  { pattern: /^JOINTS_\d+$/, types: ['VEC4'], componentTypes: [5121, 5123] },
  { pattern: /^WEIGHTS_\d+$/, types: ['VEC4'], componentTypes: [5126, 5121, 5123] },
];

type Rec = Record<string, unknown>;

function isRec(value: unknown): value is Rec {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isNonNegInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}
function show(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : typeof value;
}
function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Tìm khóa trùng trong JSON chunk (JSON.parse last-wins lặng: công
 * cụ khác đọc bản đầu sẽ lệch ngữ nghĩa với twin). Scanner giả định
 * JSON đã parse hợp lệ; chuỗi giải mã escape để so khóa đúng
 * ("asset" trùng "\u0061sset"). Trả tên khóa trùng đầu tiên.
 */
export function findDuplicateJsonKey(text: string): string | undefined {
  let pos = 0;
  const skipWs = (): void => {
    while (pos < text.length && ' \t\n\r'.includes(text[pos] as string)) pos += 1;
  };
  const parseString = (): string => {
    const start = pos;
    pos += 1; // dấu ngoặc mở
    while (pos < text.length) {
      const ch = text[pos] as string;
      if (ch === '\\') {
        pos += 2;
        continue;
      }
      pos += 1;
      if (ch === '"') break;
    }
    try {
      return JSON.parse(text.slice(start, pos)) as string;
    } catch {
      return text.slice(start, pos);
    }
  };
  const parseValue = (depth: number): string | undefined => {
    if (depth > 128) return undefined;
    skipWs();
    const ch = text[pos];
    if (ch === '{') {
      pos += 1;
      const keys = new Set<string>();
      skipWs();
      if (text[pos] === '}') {
        pos += 1;
        return undefined;
      }
      for (;;) {
        skipWs();
        const key = parseString();
        if (keys.has(key)) return key;
        keys.add(key);
        skipWs();
        pos += 1; // ':'
        const dup = parseValue(depth + 1);
        if (dup !== undefined) return dup;
        skipWs();
        if (text[pos] === ',') {
          pos += 1;
          continue;
        }
        pos += 1; // '}'
        return undefined;
      }
    }
    if (ch === '[') {
      pos += 1;
      skipWs();
      if (text[pos] === ']') {
        pos += 1;
        return undefined;
      }
      for (;;) {
        const dup = parseValue(depth + 1);
        if (dup !== undefined) return dup;
        skipWs();
        if (text[pos] === ',') {
          pos += 1;
          continue;
        }
        pos += 1; // ']'
        return undefined;
      }
    }
    if (ch === '"') {
      parseString();
      return undefined;
    }
    // Số/true/false/null: đọc tới dấu phân cách.
    while (pos < text.length && !',}] \t\n\r'.includes(text[pos] as string)) pos += 1;
    return undefined;
  };
  return parseValue(0);
}

/** Dimension ảnh từ header PNG/JPEG/WebP; undefined = không đọc được. */
export function imageDimensions(
  mime: string,
  data: Uint8Array,
): { width: number; height: number } | undefined {
  const buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (mime === 'image/png') {
    if (buf.length < 24 || buf.toString('latin1', 12, 16) !== 'IHDR') return undefined;
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (mime === 'image/jpeg') {
    if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return undefined;
    let offset = 2;
    while (offset + 4 <= buf.length) {
      if (buf[offset] !== 0xff) return undefined;
      const marker = buf[offset + 1] ?? 0;
      if (marker === 0xd9 || marker === 0xda) return undefined;
      const length = buf.readUInt16BE(offset + 2);
      if (length < 2 || offset + 2 + length > buf.length) return undefined;
      const isSof =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof && length >= 7) {
        return { height: buf.readUInt16BE(offset + 5), width: buf.readUInt16BE(offset + 7) };
      }
      offset += 2 + length;
    }
    return undefined;
  }
  if (mime === 'image/webp') {
    if (
      buf.length < 30 ||
      buf.toString('latin1', 0, 4) !== 'RIFF' ||
      buf.toString('latin1', 8, 12) !== 'WEBP'
    ) {
      return undefined;
    }
    const chunk = buf.toString('latin1', 12, 16);
    if (chunk === 'VP8X') {
      return {
        width: 1 + buf.readUIntLE(24, 3),
        height: 1 + buf.readUIntLE(27, 3),
      };
    }
    if (chunk === 'VP8L') {
      if (buf[20] !== 0x2f) return undefined;
      const bits = buf.readUInt32LE(21);
      return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
    }
    if (chunk === 'VP8 ') {
      // Frame tag 3 byte + start code 9d 01 2a + scale/dimension 14 bit.
      if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return undefined;
      return {
        width: buf.readUInt16LE(26) & 0x3fff,
        height: buf.readUInt16LE(28) & 0x3fff,
      };
    }
    return undefined;
  }
  return undefined;
}

function imageMagicMatches(mime: string, data: Uint8Array): boolean {
  if (mime === 'image/png') {
    return (
      data.length >= 8 &&
      data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47
    );
  }
  if (mime === 'image/jpeg') {
    return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  }
  if (mime === 'image/webp') {
    const buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    return (
      buf.length >= 12 &&
      buf.toString('latin1', 0, 4) === 'RIFF' &&
      buf.toString('latin1', 8, 12) === 'WEBP'
    );
  }
  return false;
}

/**
 * Validate GLB đầy đủ cho twin/pack. `file` chỉ để diagnostic trỏ vị
 * trí. Trả stats kể cả khi có lỗi ngân sách (để UI hiện số đo),
 * trừ khi cấu trúc hỏng tới mức không đếm tin cậy được.
 */
export function validateGlb(
  data: Uint8Array,
  file: string,
  limitsPartial?: Partial<GlbLimits>,
): GlbValidation {
  const limits: GlbLimits = { ...DEFAULT_GLB_LIMITS, ...(limitsPartial ?? {}) };
  const diagnostics: Diagnostic[] = [];
  const push = (code: string, message: string): void => {
    if (diagnostics.length < 50) diagnostics.push(twinDiag(code, message, file));
  };
  const fail = (): GlbValidation => ({ ok: false, diagnostics });

  if (data.byteLength > limits.maxBytes) {
    push(
      'TWN-E004',
      `'${file}' GLB ${String(data.byteLength)} byte vượt trần ${String(limits.maxBytes)} byte — đơn giản hóa model ở pipeline ngoài`,
    );
    return fail();
  }
  const buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (buf.length < 12 || buf.toString('latin1', 0, 4) !== 'glTF') {
    push('TWN-E003', `'${file}' không phải GLB (magic glTF/header 12 byte thiếu)`);
    return fail();
  }
  const version = buf.readUInt32LE(4);
  const declaredLength = buf.readUInt32LE(8);
  if (version !== 2) {
    push('TWN-E003', `'${file}' GLB version ${String(version)} không phải 2`);
    return fail();
  }
  if (declaredLength !== buf.length) {
    push(
      'TWN-E003',
      `'${file}' GLB khai length ${String(declaredLength)} lệch kích thước file ${String(buf.length)}`,
    );
    return fail();
  }
  // Chunk: đầu JSON, hai BIN (nếu có), không chunk lạ/trùng.
  let jsonText: string | undefined;
  let bin: Buffer | undefined;
  let offset = 12;
  let chunkIndex = 0;
  while (offset < buf.length) {
    if (offset + 8 > buf.length) {
      push('TWN-E003', `'${file}' GLB chunk header bị cắt ngắn tại byte ${String(offset)}`);
      return fail();
    }
    const chunkLength = buf.readUInt32LE(offset);
    const chunkType = buf.toString('latin1', offset + 4, offset + 8);
    if (chunkLength % 4 !== 0 || offset + 8 + chunkLength > buf.length) {
      push(
        'TWN-E003',
        `'${file}' GLB chunk '${chunkType}' khai ${String(chunkLength)} byte tràn file/không bội 4`,
      );
      return fail();
    }
    const payload = buf.subarray(offset + 8, offset + 8 + chunkLength);
    if (chunkIndex === 0) {
      if (chunkType !== 'JSON') {
        push('TWN-E003', `'${file}' GLB chunk đầu là '${chunkType}', bắt buộc JSON`);
        return fail();
      }
      if (chunkLength > limits.maxJsonBytes) {
        push(
          'TWN-E004',
          `'${file}' GLB JSON chunk ${String(chunkLength)} byte vượt trần ${String(limits.maxJsonBytes)} byte`,
        );
        return fail();
      }
      jsonText = payload.toString('utf8');
    } else if (chunkType === 'BIN\0') {
      if (bin !== undefined || chunkIndex !== 1) {
        push('TWN-E003', `'${file}' GLB có BIN chunk trùng/sai vị trí (chỉ chunk thứ hai)`);
        return fail();
      }
      bin = payload;
    } else {
      push('TWN-E003', `'${file}' GLB chunk lạ '${chunkType}' không thuộc JSON/BIN`);
      return fail();
    }
    chunkIndex += 1;
    offset += 8 + chunkLength;
  }
  if (jsonText === undefined) {
    push('TWN-E003', `'${file}' GLB không có chunk JSON (chỉ header)`);
    return fail();
  }
  let root: unknown;
  try {
    root = JSON.parse(jsonText) as unknown;
  } catch (err) {
    push(
      'TWN-E003',
      `'${file}' GLB JSON chunk không parse được: ${err instanceof Error ? err.message : String(err)}`,
    );
    return fail();
  }
  if (!isRec(root)) {
    push('TWN-E003', `'${file}' GLB JSON chunk không phải object glTF`);
    return fail();
  }
  const duplicateKey = findDuplicateJsonKey(jsonText);
  if (duplicateKey !== undefined) {
    push(
      'TWN-E003',
      `'${file}' GLB JSON khóa trùng '${duplicateKey}' — JSON.parse last-wins lặng làm lệch ngữ nghĩa giữa công cụ, xuất lại GLB không trùng khóa`,
    );
    return fail();
  }
  const arrayOf = (name: string): unknown[] => {
    const value = root[name];
    if (value === undefined) return [];
    if (!Array.isArray(value)) {
      push('TWN-E003', `'${file}' GLB '${name}' phải là mảng`);
      return [];
    }
    return value;
  };
  const extensionList = (name: string): string[] => {
    const raw = arrayOf(name);
    if (raw.some((e) => typeof e !== 'string')) {
      push('TWN-E003', `'${file}' GLB '${name}' phải là mảng chuỗi tên extension`);
    }
    return raw.filter((e): e is string => typeof e === 'string');
  };
  const extensionsUsed = extensionList('extensionsUsed');
  const extensionsRequired = extensionList('extensionsRequired');
  const extensionsUsedSet = new Set(extensionsUsed);

  // Khóa cấm + độ sâu + số không hữu hạn (1e999 -> Infinity khi
  // JSON.parse: material/camera/light factor độc) + extension
  // object không khai trong extensionsUsed (meshopt/gpu_instancing
  // lén trong bufferView/node: renderer bỏ qua lặng, hình sai).
  // extras là dữ liệu ứng dụng, không phải extension — bỏ qua luật
  // extension trong extras nhưng vẫn chặn khóa cấm/số độc.
  const walk = (value: unknown, path: string, depth: number, inExtras: boolean): void => {
    if (diagnostics.length >= 50) return;
    if (depth > 64) {
      push('TWN-E003', `'${file}' GLB JSON sâu hơn 64 cấp tại '${path}'`);
      return;
    }
    if (typeof value === 'number' && !Number.isFinite(value)) {
      push('TWN-E003', `'${file}' GLB JSON số không hữu hạn tại '${path}' (1e999/Infinity không hợp lệ trong glTF)`);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item, i) => { walk(item, `${path}[${String(i)}]`, depth + 1, inExtras); });
      return;
    }
    if (isRec(value)) {
      for (const [key, item] of Object.entries(value)) {
        if (FORBIDDEN_KEYS.has(key)) {
          push('TWN-E003', `'${file}' GLB JSON khóa cấm '${key}' tại '${path}'`);
          continue;
        }
        if (key === 'extensions' && isRec(item) && !inExtras) {
          for (const ext of Object.keys(item)) {
            if (UNSUPPORTED_EXTENSIONS.has(ext)) {
              push(
                'TWN-E003',
                `'${file}' GLB extension '${ext}' tại '${path}' chưa có decoder ở nền twin — xuất GLB không nén Draco/meshopt/KTX2`,
              );
            } else if (!extensionsUsedSet.has(ext)) {
              push(
                'TWN-E003',
                `'${file}' GLB extension '${ext}' tại '${path}' không khai trong extensionsUsed — từ chối thay vì render thiếu ngữ nghĩa lặng`,
              );
            }
          }
        }
        walk(item, path === '' ? key : `${path}.${key}`, depth + 1, inExtras || key === 'extras');
      }
    }
  };
  walk(root, '', 0, false);

  const asset = isRec(root['asset']) ? root['asset'] : undefined;
  if (asset === undefined || typeof asset['version'] !== 'string' || !asset['version'].startsWith('2')) {
    push('TWN-E003', `'${file}' GLB asset.version phải là "2.x" (glTF 2.0)`);
  }
  for (const ext of extensionsUsed) {
    if (UNSUPPORTED_EXTENSIONS.has(ext)) {
      push(
        'TWN-E003',
        `'${file}' GLB dùng extension '${ext}' chưa có decoder ở nền twin — xuất GLB không nén Draco/meshopt/KTX2 hoặc chờ phase hỗ trợ có test`,
      );
    }
  }
  for (const ext of extensionsRequired) {
    if (!extensionsUsed.includes(ext)) {
      push('TWN-E003', `'${file}' GLB extensionsRequired '${ext}' không nằm trong extensionsUsed`);
    } else if (!SUPPORTED_REQUIRED_EXTENSIONS.has(ext) && !UNSUPPORTED_EXTENSIONS.has(ext)) {
      push(
        'TWN-E003',
        `'${file}' GLB extension bắt buộc '${ext}' chưa được twin hỗ trợ — từ chối thay vì render thiếu ngữ nghĩa`,
      );
    }
  }

  // Buffers: chỉ BIN nhúng, mọi uri (kể cả data:) đều là external ref.
  const buffers = arrayOf('buffers');
  let bufferByteLength = 0;
  if (buffers.length > 1) {
    push('TWN-E002', `'${file}' GLB có ${String(buffers.length)} buffer — chỉ 1 BIN nhúng được phép, buffer ngoài bị từ chối`);
  }
  const buffer0 = isRec(buffers[0]) ? buffers[0] : undefined;
  if (buffer0 !== undefined) {
    if (buffer0['uri'] !== undefined) {
      push(
        'TWN-E002',
        `'${file}' GLB buffers[0].uri '${show(buffer0['uri']).slice(0, 64)}' là tham chiếu ngoài/data URI — buffer phải là BIN chunk nhúng`,
      );
    }
    if (!isNonNegInt(buffer0['byteLength'])) {
      push('TWN-E003', `'${file}' GLB buffers[0].byteLength phải là số nguyên >= 0`);
    } else {
      bufferByteLength = buffer0['byteLength'];
      if (bin === undefined && bufferByteLength > 0) {
        push('TWN-E003', `'${file}' GLB khai buffer ${String(bufferByteLength)} byte nhưng không có BIN chunk`);
      }
      if (bin !== undefined && bufferByteLength > bin.length) {
        push(
          'TWN-E003',
          `'${file}' GLB buffers[0].byteLength ${String(bufferByteLength)} vượt BIN chunk ${String(bin.length)} byte`,
        );
      }
    }
  } else if (bin !== undefined) {
    push('TWN-E003', `'${file}' GLB có BIN chunk nhưng không khai buffers[0]`);
  }
  const binLength = Math.min(bufferByteLength, bin?.length ?? 0);

  const bufferViews = arrayOf('bufferViews');
  if (bufferViews.length > MAX_GLB_BUFFER_VIEWS) {
    push('TWN-E004', `'${file}' GLB ${String(bufferViews.length)} bufferView vượt trần ${String(MAX_GLB_BUFFER_VIEWS)}`);
  }
  interface BvInfo { byteOffset: number; byteLength: number; byteStride?: number }
  const bvInfos: Array<BvInfo | undefined> = bufferViews.map((raw, i) => {
    if (!isRec(raw)) {
      push('TWN-E003', `'${file}' GLB bufferViews[${String(i)}] không phải object`);
      return undefined;
    }
    if (raw['buffer'] !== 0) {
      push('TWN-E003', `'${file}' GLB bufferViews[${String(i)}].buffer phải là 0 (BIN nhúng duy nhất)`);
      return undefined;
    }
    const byteOffset = raw['byteOffset'] ?? 0;
    const byteLength = raw['byteLength'];
    if (!isNonNegInt(byteOffset) || !isNonNegInt(byteLength) || byteLength === 0) {
      push('TWN-E003', `'${file}' GLB bufferViews[${String(i)}] byteOffset/byteLength không hợp lệ`);
      return undefined;
    }
    if (byteOffset + byteLength > binLength) {
      push(
        'TWN-E003',
        `'${file}' GLB bufferViews[${String(i)}] [${String(byteOffset)}, +${String(byteLength)}) tràn buffer ${String(binLength)} byte`,
      );
      return undefined;
    }
    const byteStride = raw['byteStride'];
    if (
      byteStride !== undefined &&
      (!isNonNegInt(byteStride) || byteStride < 4 || byteStride > 252 || byteStride % 4 !== 0)
    ) {
      push('TWN-E003', `'${file}' GLB bufferViews[${String(i)}].byteStride phải bội 4 trong 4..252`);
      return undefined;
    }
    return {
      byteOffset,
      byteLength,
      ...(typeof byteStride === 'number' ? { byteStride } : {}),
    };
  });

  const accessors = arrayOf('accessors');
  if (accessors.length > MAX_GLB_ACCESSORS) {
    push('TWN-E004', `'${file}' GLB ${String(accessors.length)} accessor vượt trần ${String(MAX_GLB_ACCESSORS)}`);
  }
  interface AccInfo {
    count: number;
    componentType: number;
    type: string;
    hasBufferView: boolean;
    /** count × elemBytes bão hòa tại trần byte+1 (không tràn/Infinity). */
    byteSize: number;
    bvIndex?: number;
    byteOffset: number;
    stride?: number;
    declaredMin?: number[];
    declaredMax?: number[];
  }
  // Accessor không bufferView = mảng 0 renderer tự cấp phát
  // count*elemBytes (Three GLTFLoader): tổng cấp phát phải theo
  // ngân sách file, count khai khổng lồ là DoS tab trình duyệt.
  let zeroAccessorBytes = 0;
  const accInfos: Array<AccInfo | undefined> = accessors.map((raw, i) => {
    if (!isRec(raw)) {
      push('TWN-E003', `'${file}' GLB accessors[${String(i)}] không phải object`);
      return undefined;
    }
    if (raw['sparse'] !== undefined) {
      push('TWN-E003', `'${file}' GLB accessors[${String(i)}] sparse chưa được hỗ trợ — xuất accessor đặc (dense)`);
      return undefined;
    }
    const componentType = raw['componentType'];
    const type = raw['type'];
    const count = raw['count'];
    if (
      typeof componentType !== 'number' ||
      COMPONENT_BYTES[componentType] === undefined ||
      typeof type !== 'string' ||
      TYPE_COMPONENTS[type] === undefined ||
      !isNonNegInt(count) ||
      count === 0
    ) {
      push(
        'TWN-E003',
        `'${file}' GLB accessors[${String(i)}] componentType/type/count không hợp lệ (count phải > 0)`,
      );
      return undefined;
    }
    const elemBytes = (COMPONENT_BYTES[componentType] ?? 1) * (TYPE_COMPONENTS[type] ?? 1);
    const byteOffset = raw['byteOffset'] ?? 0;
    if (!isNonNegInt(byteOffset)) {
      push('TWN-E003', `'${file}' GLB accessors[${String(i)}].byteOffset không hợp lệ`);
      return undefined;
    }
    if (raw['normalized'] !== undefined && typeof raw['normalized'] !== 'boolean') {
      push('TWN-E003', `'${file}' GLB accessors[${String(i)}].normalized phải là boolean`);
    }
    if (raw['normalized'] === true && componentType === 5126) {
      push('TWN-E003', `'${file}' GLB accessors[${String(i)}] FLOAT không được normalized`);
    }
    for (const bound of ['min', 'max'] as const) {
      const values = raw[bound];
      if (values !== undefined) {
        if (
          !Array.isArray(values) ||
          values.length !== (TYPE_COMPONENTS[type] ?? 1) ||
          values.some((v) => !isFiniteNumber(v))
        ) {
          push(
            'TWN-E003',
            `'${file}' GLB accessors[${String(i)}].${bound} phải là ${String(TYPE_COMPONENTS[type] ?? 1)} số hữu hạn`,
          );
        }
      }
    }
    const bvIndex = raw['bufferView'];
    if (bvIndex !== undefined) {
      if (!isNonNegInt(bvIndex) || bvInfos[bvIndex] === undefined) {
        push(
          'TWN-E003',
          `'${file}' GLB accessors[${String(i)}].bufferView ${show(bvIndex)} không tồn tại/hỏng`,
        );
        return undefined;
      }
      const bv = bvInfos[bvIndex];
      const componentBytes = COMPONENT_BYTES[componentType] ?? 1;
      if ((bv.byteOffset + byteOffset) % componentBytes !== 0) {
        push(
          'TWN-E003',
          `'${file}' GLB accessors[${String(i)}] offset ${String(bv.byteOffset + byteOffset)} không căn ${String(componentBytes)} byte của componentType — renderer đọc lệch/throw`,
        );
        return undefined;
      }
      const stride = bv.byteStride ?? elemBytes;
      if (stride < elemBytes) {
        push(
          'TWN-E003',
          `'${file}' GLB accessors[${String(i)}] byteStride ${String(stride)} nhỏ hơn phần tử ${String(elemBytes)} byte`,
        );
        return undefined;
      }
      const extent = byteOffset + (count - 1) * stride + elemBytes;
      if (extent > bv.byteLength) {
        push(
          'TWN-E003',
          `'${file}' GLB accessors[${String(i)}] count ${String(count)} cần ${String(extent)} byte, bufferView chỉ ${String(bv.byteLength)} byte (khai lệch/tràn)`,
        );
        return undefined;
      }
    }
    if (bvIndex === undefined) zeroAccessorBytes += count * elemBytes;
    const bv = bvIndex !== undefined ? bvInfos[bvIndex] : undefined;
    const declared = (bound: 'min' | 'max'): number[] | undefined => {
      const values = raw[bound];
      return Array.isArray(values) && values.every((v) => isFiniteNumber(v))
        ? values
        : undefined;
    };
    const declaredMin = declared('min');
    const declaredMax = declared('max');
    return {
      count,
      componentType,
      type,
      byteSize: Math.min(MAX_GLB_BYTES + 1, count * elemBytes),
      hasBufferView: bvIndex !== undefined,
      ...(bvIndex !== undefined ? { bvIndex } : {}),
      byteOffset,
      ...(bv?.byteStride !== undefined ? { stride: bv.byteStride } : {}),
      ...(declaredMin !== undefined ? { declaredMin } : {}),
      ...(declaredMax !== undefined ? { declaredMax } : {}),
    };
  });

  if (zeroAccessorBytes > limits.maxBytes) {
    push(
      'TWN-E004',
      `'${file}' GLB accessor không bufferView khai tổng ${String(zeroAccessorBytes)} byte mảng 0 renderer phải cấp phát, vượt ngân sách ${String(limits.maxBytes)} byte — nhúng dữ liệu thật vào BIN hoặc giảm count`,
    );
  }

  // Images/textures: ngân sách số lượng + dimension/pixel từ header thật.
  const images = arrayOf('images');
  if (images.length > MAX_GLB_IMAGES) {
    push('TWN-E004', `'${file}' GLB ${String(images.length)} image vượt trần ${String(MAX_GLB_IMAGES)}`);
  }
  let texturePixels = 0;
  images.forEach((raw, i) => {
    if (!isRec(raw)) {
      push('TWN-E003', `'${file}' GLB images[${String(i)}] không phải object`);
      return;
    }
    const uri = raw['uri'];
    const bvIndex = raw['bufferView'];
    if (uri !== undefined && bvIndex !== undefined) {
      push('TWN-E003', `'${file}' GLB images[${String(i)}] khai cả uri và bufferView`);
      return;
    }
    let mime = typeof raw['mimeType'] === 'string' ? raw['mimeType'] : undefined;
    let bytes: Uint8Array | undefined;
    if (typeof uri === 'string') {
      const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(uri);
      if (match === null) {
        push(
          'TWN-E002',
          `'${file}' GLB images[${String(i)}].uri '${uri.slice(0, 64)}' là tham chiếu ngoài/data URI độc — chỉ data:image png/jpeg/webp base64 nhỏ hoặc bufferView nhúng`,
        );
        return;
      }
      mime = match[1];
      const base64 = match[2] ?? '';
      if (base64.length % 4 !== 0) {
        push('TWN-E002', `'${file}' GLB images[${String(i)}] data URI base64 lệch độ dài`);
        return;
      }
      bytes = Buffer.from(base64, 'base64');
      if (bytes.byteLength > limits.maxDataUriImageBytes) {
        push(
          'TWN-E002',
          `'${file}' GLB images[${String(i)}] data URI ${String(bytes.byteLength)} byte vượt trần ${String(limits.maxDataUriImageBytes)} byte — nhúng bufferView thay data URI`,
        );
        return;
      }
    } else if (bvIndex !== undefined) {
      if (!isNonNegInt(bvIndex) || bvInfos[bvIndex] === undefined || bin === undefined) {
        push('TWN-E003', `'${file}' GLB images[${String(i)}].bufferView ${show(bvIndex)} không tồn tại/hỏng`);
        return;
      }
      const bv = bvInfos[bvIndex];
      bytes = bin.subarray(bv.byteOffset, bv.byteOffset + bv.byteLength);
    } else {
      push('TWN-E003', `'${file}' GLB images[${String(i)}] thiếu cả uri lẫn bufferView`);
      return;
    }
    if (mime === undefined || !['image/png', 'image/jpeg', 'image/webp'].includes(mime)) {
      push(
        'TWN-E003',
        `'${file}' GLB images[${String(i)}].mimeType '${String(mime)}' không thuộc png/jpeg/webp (KTX2 chưa hỗ trợ)`,
      );
      return;
    }
    if (!imageMagicMatches(mime, bytes)) {
      push('TWN-E003', `'${file}' GLB images[${String(i)}] magic bytes không khớp mimeType ${mime}`);
      return;
    }
    const dims = imageDimensions(mime, bytes);
    if (dims === undefined || dims.width === 0 || dims.height === 0) {
      push('TWN-E003', `'${file}' GLB images[${String(i)}] không đọc được dimension từ header ${mime}`);
      return;
    }
    if (dims.width > limits.maxTextureDimension || dims.height > limits.maxTextureDimension) {
      push(
        'TWN-E004',
        `'${file}' GLB images[${String(i)}] dimension ${String(dims.width)}x${String(dims.height)} vượt trần ${String(limits.maxTextureDimension)}`,
      );
    }
    texturePixels += dims.width * dims.height;
  });
  if (texturePixels > limits.maxTexturePixelsTotal) {
    push(
      'TWN-E004',
      `'${file}' GLB tổng texture ${String(texturePixels)} pixel vượt trần ${String(limits.maxTexturePixelsTotal)} pixel`,
    );
  }
  const textures = arrayOf('textures');
  if (textures.length > limits.maxTextures) {
    push('TWN-E004', `'${file}' GLB ${String(textures.length)} texture vượt trần ${String(limits.maxTextures)}`);
  }
  const samplers = arrayOf('samplers');
  textures.forEach((raw, i) => {
    if (!isRec(raw)) {
      push('TWN-E003', `'${file}' GLB textures[${String(i)}] không phải object`);
      return;
    }
    if (isRec(raw['extensions']) && raw['extensions']['KHR_texture_basisu'] !== undefined) {
      push('TWN-E003', `'${file}' GLB textures[${String(i)}] KTX2/basisu chưa được hỗ trợ`);
      return;
    }
    if (!isNonNegInt(raw['source']) || raw['source'] >= images.length) {
      push('TWN-E003', `'${file}' GLB textures[${String(i)}].source ${String(raw['source'])} không tồn tại`);
    }
    if (raw['sampler'] !== undefined && (!isNonNegInt(raw['sampler']) || raw['sampler'] >= samplers.length)) {
      push('TWN-E003', `'${file}' GLB textures[${String(i)}].sampler ${show(raw['sampler'])} không tồn tại`);
    }
  });

  const materials = arrayOf('materials');
  if (materials.length > limits.maxMaterials) {
    push('TWN-E004', `'${file}' GLB ${String(materials.length)} material vượt trần ${String(limits.maxMaterials)}`);
  }
  const checkTextureRef = (value: unknown, where: string): void => {
    if (value === undefined) return;
    if (!isRec(value) || !isNonNegInt(value['index']) || value['index'] >= textures.length) {
      push('TWN-E003', `'${file}' GLB ${where} texture index không tồn tại`);
    }
  };
  materials.forEach((raw, i) => {
    if (!isRec(raw)) {
      push('TWN-E003', `'${file}' GLB materials[${String(i)}] không phải object`);
      return;
    }
    const pbr = isRec(raw['pbrMetallicRoughness']) ? raw['pbrMetallicRoughness'] : undefined;
    checkTextureRef(pbr?.['baseColorTexture'], `materials[${String(i)}].baseColorTexture`);
    checkTextureRef(pbr?.['metallicRoughnessTexture'], `materials[${String(i)}].metallicRoughnessTexture`);
    checkTextureRef(raw['normalTexture'], `materials[${String(i)}].normalTexture`);
    checkTextureRef(raw['occlusionTexture'], `materials[${String(i)}].occlusionTexture`);
    checkTextureRef(raw['emissiveTexture'], `materials[${String(i)}].emissiveTexture`);
    const alphaMode = raw['alphaMode'];
    if (alphaMode !== undefined && !['OPAQUE', 'MASK', 'BLEND'].includes(show(alphaMode))) {
      push('TWN-E003', `'${file}' GLB materials[${String(i)}].alphaMode '${show(alphaMode)}' không hợp lệ`);
    }
  });

  // Meshes/primitives: đếm tam giác thật từ accessor count đã kiểm tràn.
  const meshes = arrayOf('meshes');
  if (meshes.length > limits.maxMeshes) {
    push('TWN-E004', `'${file}' GLB ${String(meshes.length)} mesh vượt trần ${String(limits.maxMeshes)}`);
  }
  let triangles = 0;
  let vertices = 0;
  let primitives = 0;
  /** Tam giác/đỉnh points-lines theo từng mesh (nhân bản theo node ở dưới). */
  const meshTriangles: number[] = [];
  const meshDrawnVertices: number[] = [];
  const meshPrimitives: number[] = [];
  const meshAccessorBytes: number[] = [];
  // Quét dữ liệu thật của POSITION/indices (không chỉ cấu trúc):
  // đỉnh NaN/Infinity, min/max khai lệch, index vượt count đều là
  // GLB hỏng/độc — renderer không phải nơi phát hiện đầu tiên.
  // Chi phí bị chặn bởi trần file 50 MiB; mỗi accessor quét 1 lần.
  const binView =
    bin !== undefined
      ? new DataView(bin.buffer, bin.byteOffset, bin.byteLength)
      : undefined;
  const scannedPositions = new Set<number>();
  const scanPosition = (accIndex: number, where: string): void => {
    if (scannedPositions.has(accIndex) || binView === undefined) return;
    scannedPositions.add(accIndex);
    const acc = accInfos[accIndex];
    const bv = acc?.bvIndex !== undefined ? bvInfos[acc.bvIndex] : undefined;
    if (acc === undefined || bv === undefined) return;
    const stride = acc.stride ?? 12;
    const base = bv.byteOffset + acc.byteOffset;
    const actualMin = [Infinity, Infinity, Infinity];
    const actualMax = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < acc.count; i += 1) {
      for (let axis = 0; axis < 3; axis += 1) {
        const v = binView.getFloat32(base + i * stride + axis * 4, true);
        if (!Number.isFinite(v)) {
          push(
            'TWN-E003',
            `'${file}' GLB ${where} POSITION đỉnh ${String(i)} trục ${String(axis)} không hữu hạn (${String(v)}) — xuất lại model, twin không render đỉnh NaN/Infinity`,
          );
          return;
        }
        if (v < (actualMin[axis] as number)) actualMin[axis] = v;
        if (v > (actualMax[axis] as number)) actualMax[axis] = v;
      }
    }
    const mismatch = (declared: number[] | undefined, actual: number[]): boolean =>
      declared !== undefined &&
      declared.some((v, axis) => {
        const a = actual[axis] as number;
        return Math.abs(v - a) > Math.max(1e-6, Math.abs(a) * 1e-5);
      });
    if (mismatch(acc.declaredMin, actualMin) || mismatch(acc.declaredMax, actualMax)) {
      push(
        'TWN-E003',
        `'${file}' GLB ${where} POSITION min/max khai [${String(acc.declaredMin)}..${String(acc.declaredMax)}] lệch dữ liệu thật [${actualMin.join(',')}..${actualMax.join(',')}] (khai lệch)`,
      );
    }
  };
  // Quét hữu hạn mọi accessor FLOAT được tham chiếu (NORMAL/TANGENT/
  // TEXCOORD/COLOR/WEIGHTS/animation/IBM): NaN ngoài POSITION cũng
  // làm shader/renderer sai lặng. Mỗi accessor quét 1 lần.
  const scannedFinite = new Set<number>();
  const scanFiniteAccessor = (accIndex: number, where: string): void => {
    if (scannedFinite.has(accIndex) || binView === undefined) return;
    scannedFinite.add(accIndex);
    const acc = accInfos[accIndex];
    const bv = acc?.bvIndex !== undefined ? bvInfos[acc.bvIndex] : undefined;
    if (acc === undefined || bv === undefined || acc.componentType !== 5126) return;
    const components = TYPE_COMPONENTS[acc.type] ?? 1;
    const stride = acc.stride ?? components * 4;
    const base = bv.byteOffset + acc.byteOffset;
    for (let i = 0; i < acc.count; i += 1) {
      for (let c = 0; c < components; c += 1) {
        const v = binView.getFloat32(base + i * stride + c * 4, true);
        if (!Number.isFinite(v)) {
          push(
            'TWN-E003',
            `'${file}' GLB ${where} phần tử ${String(i)} thành phần ${String(c)} không hữu hạn (${String(v)}) — xuất lại model, twin không render NaN/Infinity`,
          );
          return;
        }
      }
    }
  };
  const scannedIndices = new Set<string>();
  const scanIndices = (
    accIndex: number,
    positionCount: number,
    where: string,
  ): void => {
    if (binView === undefined) return;
    // Primitive lặp cùng indices accessor: quét 1 lần theo cặp
    // (accessor, positionCount), tránh CPU nhân bản theo primitive.
    const cacheKey = `${String(accIndex)}:${String(positionCount)}`;
    if (scannedIndices.has(cacheKey)) return;
    scannedIndices.add(cacheKey);
    const acc = accInfos[accIndex];
    const bv = acc?.bvIndex !== undefined ? bvInfos[acc.bvIndex] : undefined;
    if (acc === undefined || bv === undefined) return;
    const elemBytes = COMPONENT_BYTES[acc.componentType] ?? 2;
    const stride = acc.stride ?? elemBytes;
    const base = bv.byteOffset + acc.byteOffset;
    for (let i = 0; i < acc.count; i += 1) {
      const offset = base + i * stride;
      const v =
        acc.componentType === 5121
          ? binView.getUint8(offset)
          : acc.componentType === 5125
            ? binView.getUint32(offset, true)
            : binView.getUint16(offset, true);
      if (v >= positionCount) {
        push(
          'TWN-E003',
          `'${file}' GLB ${where} indices[${String(i)}]=${String(v)} vượt POSITION count ${String(positionCount)} (khai lệch/tràn)`,
        );
        return;
      }
    }
  };

  meshes.forEach((rawMesh, mi) => {
    meshTriangles[mi] = 0;
    meshDrawnVertices[mi] = 0;
    meshPrimitives[mi] = 0;
    meshAccessorBytes[mi] = 0;
    if (!isRec(rawMesh) || !Array.isArray(rawMesh['primitives']) || rawMesh['primitives'].length === 0) {
      push('TWN-E003', `'${file}' GLB meshes[${String(mi)}] thiếu primitives[]`);
      return;
    }
    (rawMesh['primitives'] as unknown[]).forEach((rawPrim, pi) => {
      primitives += 1;
      const where = `meshes[${String(mi)}].primitives[${String(pi)}]`;
      if (!isRec(rawPrim)) {
        push('TWN-E003', `'${file}' GLB ${where} không phải object`);
        return;
      }
      if (rawPrim['targets'] !== undefined) {
        push('TWN-E003', `'${file}' GLB ${where} morph targets chưa được hỗ trợ ở nền twin`);
      }
      if (isRec(rawPrim['extensions']) && rawPrim['extensions']['KHR_draco_mesh_compression'] !== undefined) {
        push('TWN-E003', `'${file}' GLB ${where} Draco chưa có decoder — xuất GLB không nén`);
      }
      const attributes = isRec(rawPrim['attributes']) ? rawPrim['attributes'] : undefined;
      const positionIndex = attributes?.['POSITION'];
      if (!isNonNegInt(positionIndex) || accInfos[positionIndex] === undefined) {
        push('TWN-E003', `'${file}' GLB ${where} thiếu attributes.POSITION hợp lệ`);
        return;
      }
      const position = accInfos[positionIndex];
      if (position.type !== 'VEC3' || position.componentType !== 5126 || !position.hasBufferView) {
        push('TWN-E003', `'${file}' GLB ${where} POSITION phải là VEC3 FLOAT có bufferView`);
        return;
      }
      if (position.declaredMin === undefined || position.declaredMax === undefined) {
        push(
          'TWN-E003',
          `'${file}' GLB ${where} POSITION thiếu min/max (glTF bắt buộc khai bounds đỉnh) — xuất lại model kèm min/max đúng dữ liệu`,
        );
      }
      scanPosition(positionIndex, where);
      // Mọi attribute cùng count với POSITION (glTF) + kiểu thành
      // phần đúng ngữ nghĩa: count lệch/type sai làm GPU đọc ngoài
      // buffer attribute hoặc shader nhận dữ liệu rác lặng.
      for (const [attr, accIndex] of Object.entries(attributes ?? {})) {
        if (!isNonNegInt(accIndex) || accInfos[accIndex] === undefined) {
          push('TWN-E003', `'${file}' GLB ${where}.attributes.${attr} accessor không tồn tại/hỏng`);
          continue;
        }
        if (attr === 'POSITION') continue;
        const acc = accInfos[accIndex];
        if (acc.count !== position.count) {
          push(
            'TWN-E003',
            `'${file}' GLB ${where}.attributes.${attr} count ${String(acc.count)} lệch POSITION count ${String(position.count)} — mọi attribute phải cùng số đỉnh`,
          );
        }
        const rule = ATTRIBUTE_RULES.find((r) => r.pattern.test(attr));
        if (
          rule !== undefined &&
          (!rule.types.includes(acc.type) || !rule.componentTypes.includes(acc.componentType))
        ) {
          push(
            'TWN-E003',
            `'${file}' GLB ${where}.attributes.${attr} phải là ${rule.types.join('/')} componentType ${rule.componentTypes.join('/')}, khai ${acc.type}/${String(acc.componentType)}`,
          );
        }
        scanFiniteAccessor(accIndex, `${where}.attributes.${attr}`);
      }
      meshPrimitives[mi] = (meshPrimitives[mi] ?? 0) + 1;
      {
        // Accessor byte của primitive: attribute + indices, bão hòa
        // trần+1 — clone/instance nhân bản ở ngân sách scene tổng.
        let primBytes = position.byteSize;
        for (const [attr, accIndex] of Object.entries(attributes ?? {})) {
          if (attr === 'POSITION') continue;
          if (isNonNegInt(accIndex) && accInfos[accIndex] !== undefined) {
            primBytes = Math.min(MAX_GLB_BYTES + 1, primBytes + accInfos[accIndex].byteSize);
          }
        }
        const indicesIndex = rawPrim['indices'];
        if (isNonNegInt(indicesIndex) && accInfos[indicesIndex] !== undefined) {
          primBytes = Math.min(MAX_GLB_BYTES + 1, primBytes + accInfos[indicesIndex].byteSize);
        }
        meshAccessorBytes[mi] = Math.min(
          MAX_GLB_BYTES + 1,
          (meshAccessorBytes[mi] ?? 0) + primBytes,
        );
      }
      vertices += position.count;
      const mode = rawPrim['mode'] ?? 4;
      if (!isNonNegInt(mode) || mode > 6) {
        push('TWN-E003', `'${file}' GLB ${where}.mode ${show(mode)} không hợp lệ (0..6)`);
        return;
      }
      let drawCount = position.count;
      if (rawPrim['indices'] !== undefined) {
        const indicesIndex = rawPrim['indices'];
        if (!isNonNegInt(indicesIndex) || accInfos[indicesIndex] === undefined) {
          push('TWN-E003', `'${file}' GLB ${where}.indices accessor không tồn tại/hỏng`);
          return;
        }
        const indices = accInfos[indicesIndex];
        if (
          indices.type !== 'SCALAR' ||
          ![5121, 5123, 5125].includes(indices.componentType) ||
          !indices.hasBufferView
        ) {
          push('TWN-E003', `'${file}' GLB ${where}.indices phải là SCALAR uint có bufferView`);
          return;
        }
        scanIndices(indicesIndex, position.count, where);
        drawCount = indices.count;
      }
      if (mode === 4) {
        if (drawCount % 3 !== 0) {
          push('TWN-E003', `'${file}' GLB ${where} TRIANGLES count ${String(drawCount)} không chia hết 3`);
        }
        const primTriangles = Math.floor(drawCount / 3);
        triangles += primTriangles;
        meshTriangles[mi] = (meshTriangles[mi] ?? 0) + primTriangles;
      } else if (mode === 5 || mode === 6) {
        const primTriangles = Math.max(0, drawCount - 2);
        triangles += primTriangles;
        meshTriangles[mi] = (meshTriangles[mi] ?? 0) + primTriangles;
      } else {
        // Points/lines: 0 tam giác nhưng đỉnh vẽ theo ngân sách riêng.
        meshDrawnVertices[mi] = (meshDrawnVertices[mi] ?? 0) + drawCount;
      }
      if (
        rawPrim['material'] !== undefined &&
        (!isNonNegInt(rawPrim['material']) || rawPrim['material'] >= materials.length)
      ) {
        push('TWN-E003', `'${file}' GLB ${where}.material ${show(rawPrim['material'])} không tồn tại`);
      }
    });
  });
  if (triangles > limits.maxTriangles) {
    push(
      'TWN-E004',
      `'${file}' GLB ${String(triangles)} tam giác vượt trần ${String(limits.maxTriangles)} — đơn giản hóa (decimate/LOD) ở pipeline ngoài`,
    );
  }
  if (primitives > limits.maxPrimitives) {
    push(
      'TWN-E004',
      `'${file}' GLB ${String(primitives)} primitive vượt trần ${String(limits.maxPrimitives)} (draw call) — gộp mesh/material ở pipeline ngoài`,
    );
  }

  // Nodes/scenes/skins/animations/cameras: chỉ số + cây không chu trình.
  const nodes = arrayOf('nodes');
  if (nodes.length > limits.maxNodes) {
    push('TWN-E004', `'${file}' GLB ${String(nodes.length)} node vượt trần ${String(limits.maxNodes)}`);
  }
  const skins = arrayOf('skins');
  if (skins.length > MAX_GLB_SKINS) {
    push('TWN-E004', `'${file}' GLB ${String(skins.length)} skin vượt trần ${String(MAX_GLB_SKINS)}`);
  }
  const cameras = arrayOf('cameras');
  const nodeNameByIndex: Array<string | undefined> = [];
  const childParent = new Map<number, number>();
  nodes.forEach((raw, i) => {
    if (!isRec(raw)) {
      push('TWN-E003', `'${file}' GLB nodes[${String(i)}] không phải object`);
      return;
    }
    if (typeof raw['name'] === 'string' && raw['name'] !== '') {
      if (raw['name'].length > 256) {
        push('TWN-E003', `'${file}' GLB nodes[${String(i)}].name dài hơn 256 ký tự`);
      }
      nodeNameByIndex[i] = raw['name'];
    }
    if (raw['mesh'] !== undefined && (!isNonNegInt(raw['mesh']) || raw['mesh'] >= meshes.length)) {
      push('TWN-E003', `'${file}' GLB nodes[${String(i)}].mesh ${show(raw['mesh'])} không tồn tại`);
    }
    if (raw['skin'] !== undefined && (!isNonNegInt(raw['skin']) || raw['skin'] >= skins.length)) {
      push('TWN-E003', `'${file}' GLB nodes[${String(i)}].skin ${show(raw['skin'])} không tồn tại`);
    }
    if (raw['camera'] !== undefined && (!isNonNegInt(raw['camera']) || raw['camera'] >= cameras.length)) {
      push('TWN-E003', `'${file}' GLB nodes[${String(i)}].camera ${show(raw['camera'])} không tồn tại`);
    }
    for (const [field, length] of [['translation', 3], ['rotation', 4], ['scale', 3], ['matrix', 16]] as const) {
      const value = raw[field];
      if (
        value !== undefined &&
        (!Array.isArray(value) || value.length !== length || value.some((v) => !isFiniteNumber(v)))
      ) {
        push('TWN-E003', `'${file}' GLB nodes[${String(i)}].${field} phải là ${String(length)} số hữu hạn`);
      }
    }
    if (raw['children'] !== undefined) {
      if (!Array.isArray(raw['children'])) {
        push('TWN-E003', `'${file}' GLB nodes[${String(i)}].children phải là mảng`);
        return;
      }
      for (const child of raw['children'] as unknown[]) {
        if (!isNonNegInt(child) || child >= nodes.length || child === i) {
          push('TWN-E003', `'${file}' GLB nodes[${String(i)}].children chứa chỉ số không hợp lệ ${String(child)}`);
          continue;
        }
        if (childParent.has(child)) {
          push(
            'TWN-E003',
            `'${file}' GLB nodes[${String(child)}] là con của cả nodes[${String(childParent.get(child))}] và nodes[${String(i)}] (cây glTF không DAG)`,
          );
        }
        childParent.set(child, i);
      }
    }
  });
  // Chu trình: đi theo parent từ mỗi node, quá số node là vòng.
  for (let i = 0; i < nodes.length; i += 1) {
    let current: number | undefined = i;
    let steps = 0;
    while (current !== undefined && steps <= nodes.length) {
      current = childParent.get(current);
      steps += 1;
    }
    if (steps > nodes.length) {
      push('TWN-E003', `'${file}' GLB cây node có chu trình qua nodes[${String(i)}]`);
      break;
    }
  }
  const scenes = arrayOf('scenes');
  if (scenes.length === 0) {
    push('TWN-E003', `'${file}' GLB không có scenes[] — twin cần scene mặc định để render/binding`);
  }
  // Node chỉ thuộc một scene, không vừa root vừa child: renderer
  // reparent lặng làm cây vẽ khác khai báo.
  const sceneRootOf = new Map<number, number>();
  scenes.forEach((raw, i) => {
    if (!isRec(raw) || !Array.isArray(raw['nodes'])) {
      push('TWN-E003', `'${file}' GLB scenes[${String(i)}] thiếu nodes[]`);
      return;
    }
    for (const nodeIndex of raw['nodes'] as unknown[]) {
      if (!isNonNegInt(nodeIndex) || nodeIndex >= nodes.length) {
        push('TWN-E003', `'${file}' GLB scenes[${String(i)}].nodes chứa chỉ số không hợp lệ ${String(nodeIndex)}`);
        continue;
      }
      if (sceneRootOf.has(nodeIndex)) {
        push(
          'TWN-E003',
          `'${file}' GLB nodes[${String(nodeIndex)}] là root của cả scenes[${String(sceneRootOf.get(nodeIndex))}] và scenes[${String(i)}] (hoặc trùng trong một scene)`,
        );
      }
      if (childParent.has(nodeIndex)) {
        push(
          'TWN-E003',
          `'${file}' GLB nodes[${String(nodeIndex)}] vừa là root scenes[${String(i)}] vừa là con của nodes[${String(childParent.get(nodeIndex))}]`,
        );
      }
      sceneRootOf.set(nodeIndex, i);
    }
  });
  const defaultSceneIndex =
    root['scene'] !== undefined && isNonNegInt(root['scene']) && root['scene'] < scenes.length
      ? root['scene']
      : 0;
  if (root['scene'] !== undefined && (!isNonNegInt(root['scene']) || root['scene'] >= scenes.length)) {
    push('TWN-E003', `'${file}' GLB scene mặc định ${show(root['scene'])} không tồn tại`);
  }
  const defaultScene = isRec(scenes[defaultSceneIndex]) ? scenes[defaultSceneIndex] : undefined;
  const defaultRoots: number[] =
    defaultScene !== undefined && Array.isArray(defaultScene['nodes'])
      ? (defaultScene['nodes'] as unknown[]).filter(
          (n): n is number => isNonNegInt(n) && n < nodes.length,
        )
      : [];
  if (scenes.length > 0 && defaultRoots.length === 0) {
    push('TWN-E003', `'${file}' GLB scene mặc định không có node root nào — model rỗng không render được`);
  }
  // Reachable từ scene mặc định = đúng phần renderer vẽ/binding tra
  // tên. Node ở scene khác không tính ngân sách vẽ, không bind được.
  const reachable = new Set<number>();
  const subtreeTriangles = new Map<number, number>();
  const subtreeVertices = new Map<number, number>();
  const subtreePrimitives = new Map<number, number>();
  const subtreeAccessorBytes = new Map<number, number>();
  // Iterative post-order: chuỗi node sâu tới trần 5.000 không đệ quy
  // (RangeError stack) — validator không bao giờ ném, chỉ diagnostic.
  const nodeState = new Map<number, 'visiting' | 'done'>();
  for (const rootIndex of defaultRoots) {
    const stack: Array<{ index: number; expanded: boolean }> = [
      { index: rootIndex, expanded: false },
    ];
    while (stack.length > 0) {
      const frame = stack.pop() as { index: number; expanded: boolean };
      const { index } = frame;
      if (!frame.expanded) {
        if (nodeState.has(index)) continue;
        nodeState.set(index, 'visiting');
        reachable.add(index);
        stack.push({ index, expanded: true });
        const raw = isRec(nodes[index]) ? nodes[index] : undefined;
        const children =
          raw !== undefined && Array.isArray(raw['children']) ? raw['children'] : [];
        for (const child of children as unknown[]) {
          if (!isNonNegInt(child) || child >= nodes.length) continue;
          if (!nodeState.has(child)) stack.push({ index: child, expanded: false });
        }
        continue;
      }
      const raw = isRec(nodes[index]) ? nodes[index] : undefined;
      const meshIndex = raw?.['mesh'];
      let tri = isNonNegInt(meshIndex) ? (meshTriangles[meshIndex] ?? 0) : 0;
      let vert = isNonNegInt(meshIndex) ? (meshDrawnVertices[meshIndex] ?? 0) : 0;
      let prim = isNonNegInt(meshIndex) ? (meshPrimitives[meshIndex] ?? 0) : 0;
      let accBytes = isNonNegInt(meshIndex) ? (meshAccessorBytes[meshIndex] ?? 0) : 0;
      const children =
        raw !== undefined && Array.isArray(raw['children']) ? raw['children'] : [];
      for (const child of children as unknown[]) {
        if (!isNonNegInt(child) || child >= nodes.length) continue;
        tri += subtreeTriangles.get(child) ?? 0;
        vert += subtreeVertices.get(child) ?? 0;
        prim += subtreePrimitives.get(child) ?? 0;
        accBytes = Math.min(
          MAX_GLB_BYTES + 1,
          accBytes + (subtreeAccessorBytes.get(child) ?? 0),
        );
      }
      subtreeTriangles.set(index, tri);
      subtreeVertices.set(index, vert);
      subtreePrimitives.set(index, prim);
      subtreeAccessorBytes.set(index, accBytes);
      nodeState.set(index, 'done');
    }
  }
  const drawnTriangles = defaultRoots.reduce(
    (sum, rootIndex) => sum + (subtreeTriangles.get(rootIndex) ?? 0),
    0,
  );
  const drawnVertices = defaultRoots.reduce(
    (sum, rootIndex) => sum + (subtreeVertices.get(rootIndex) ?? 0),
    0,
  );
  if (drawnTriangles > limits.maxTriangles) {
    push(
      'TWN-E004',
      `'${file}' GLB scene mặc định vẽ ${String(drawnTriangles)} tam giác (node lặp mesh nhân bản; định nghĩa ${String(triangles)}) vượt trần ${String(limits.maxTriangles)} — giảm node lặp/decimate/LOD ở pipeline ngoài`,
    );
  }
  if (drawnVertices > limits.maxDrawnVertices) {
    push(
      'TWN-E004',
      `'${file}' GLB scene mặc định vẽ ${String(drawnVertices)} đỉnh points/lines vượt trần ${String(limits.maxDrawnVertices)} — giảm mật độ điểm/đường hoặc node lặp`,
    );
  }
  const nodeNames: string[] = [];
  const nameCounts = new Map<string, number>();
  const nodeTriangles: Record<string, number> = {};
  const nodeStats: Record<string, GlbNodeStats> = {};
  for (const index of [...reachable].sort((a, b) => a - b)) {
    const name = nodeNameByIndex[index];
    if (name === undefined) continue;
    nodeNames.push(name);
    nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
    if (nodeTriangles[name] === undefined) {
      nodeTriangles[name] = subtreeTriangles.get(index) ?? 0;
      nodeStats[name] = {
        triangles: subtreeTriangles.get(index) ?? 0,
        drawnVertices: subtreeVertices.get(index) ?? 0,
        primitives: subtreePrimitives.get(index) ?? 0,
        accessorBytes: subtreeAccessorBytes.get(index) ?? 0,
      };
    }
  }
  skins.forEach((raw, i) => {
    if (!isRec(raw) || !Array.isArray(raw['joints']) || raw['joints'].length === 0) {
      push('TWN-E003', `'${file}' GLB skins[${String(i)}] thiếu joints[] không rỗng`);
      return;
    }
    const joints = raw['joints'] as unknown[];
    for (const joint of joints) {
      if (!isNonNegInt(joint) || joint >= nodes.length) {
        push('TWN-E003', `'${file}' GLB skins[${String(i)}].joints chứa chỉ số không hợp lệ ${String(joint)}`);
      }
    }
    if (raw['inverseBindMatrices'] !== undefined) {
      const ibmIndex = raw['inverseBindMatrices'];
      if (!isNonNegInt(ibmIndex) || accInfos[ibmIndex] === undefined) {
        push('TWN-E003', `'${file}' GLB skins[${String(i)}].inverseBindMatrices accessor không tồn tại`);
      } else {
        const ibm = accInfos[ibmIndex];
        if (ibm.type !== 'MAT4' || ibm.componentType !== 5126 || ibm.count !== joints.length) {
          push(
            'TWN-E003',
            `'${file}' GLB skins[${String(i)}].inverseBindMatrices phải là MAT4 FLOAT count bằng joints (${String(joints.length)}), khai ${ibm.type}/${String(ibm.componentType)}/count ${String(ibm.count)}`,
          );
        }
        scanFiniteAccessor(ibmIndex, `skins[${String(i)}].inverseBindMatrices`);
      }
    }
    if (
      raw['skeleton'] !== undefined &&
      (!isNonNegInt(raw['skeleton']) || raw['skeleton'] >= nodes.length)
    ) {
      push('TWN-E003', `'${file}' GLB skins[${String(i)}].skeleton không tồn tại`);
    }
  });
  const animations = arrayOf('animations');
  if (animations.length > MAX_GLB_ANIMATIONS) {
    push('TWN-E004', `'${file}' GLB ${String(animations.length)} animation vượt trần ${String(MAX_GLB_ANIMATIONS)}`);
  }
  animations.forEach((raw, i) => {
    if (!isRec(raw) || !Array.isArray(raw['channels']) || !Array.isArray(raw['samplers'])) {
      push('TWN-E003', `'${file}' GLB animations[${String(i)}] thiếu channels[]/samplers[]`);
      return;
    }
    const animSamplers = raw['samplers'] as unknown[];
    animSamplers.forEach((sampler, si) => {
      if (!isRec(sampler)) {
        push('TWN-E003', `'${file}' GLB animations[${String(i)}].samplers[${String(si)}] không phải object`);
        return;
      }
      for (const field of ['input', 'output'] as const) {
        if (!isNonNegInt(sampler[field]) || accInfos[sampler[field]] === undefined) {
          push(
            'TWN-E003',
            `'${file}' GLB animations[${String(i)}].samplers[${String(si)}].${field} accessor không tồn tại`,
          );
        }
      }
      const inputIndex = sampler['input'];
      if (isNonNegInt(inputIndex) && accInfos[inputIndex] !== undefined) {
        const input = accInfos[inputIndex];
        if (input.type !== 'SCALAR' || input.componentType !== 5126) {
          push(
            'TWN-E003',
            `'${file}' GLB animations[${String(i)}].samplers[${String(si)}].input phải là SCALAR FLOAT (thời gian giây), khai ${input.type}/${String(input.componentType)}`,
          );
        }
        scanFiniteAccessor(inputIndex, `animations[${String(i)}].samplers[${String(si)}].input`);
      }
      const outputIndex = sampler['output'];
      if (isNonNegInt(outputIndex)) {
        scanFiniteAccessor(outputIndex, `animations[${String(i)}].samplers[${String(si)}].output`);
      }
      if (
        sampler['interpolation'] !== undefined &&
        !['LINEAR', 'STEP', 'CUBICSPLINE'].includes(show(sampler['interpolation']))
      ) {
        push(
          'TWN-E003',
          `'${file}' GLB animations[${String(i)}].samplers[${String(si)}].interpolation '${show(sampler['interpolation'])}' không hợp lệ`,
        );
      }
    });
    (raw['channels'] as unknown[]).forEach((channel, ci) => {
      if (!isRec(channel) || !isRec(channel['target'])) {
        push('TWN-E003', `'${file}' GLB animations[${String(i)}].channels[${String(ci)}] thiếu target`);
        return;
      }
      const samplerIndex = channel['sampler'];
      if (!isNonNegInt(samplerIndex) || samplerIndex >= animSamplers.length) {
        push('TWN-E003', `'${file}' GLB animations[${String(i)}].channels[${String(ci)}].sampler không tồn tại`);
      }
      const target = channel['target'];
      if (target['node'] !== undefined && (!isNonNegInt(target['node']) || target['node'] >= nodes.length)) {
        push('TWN-E003', `'${file}' GLB animations[${String(i)}].channels[${String(ci)}].target.node không tồn tại`);
      }
      const path = String(target['path']);
      if (!['translation', 'rotation', 'scale', 'weights'].includes(path)) {
        push('TWN-E003', `'${file}' GLB animations[${String(i)}].channels[${String(ci)}].target.path không hợp lệ`);
        return;
      }
      if (path === 'weights') {
        push(
          'TWN-E003',
          `'${file}' GLB animations[${String(i)}].channels[${String(ci)}] path weights cần morph targets chưa được hỗ trợ ở nền twin`,
        );
        return;
      }
      // Output khớp input count + type theo path (CUBICSPLINE x3:
      // in-tangent/value/out-tangent mỗi keyframe).
      const sampler = isNonNegInt(samplerIndex) && isRec(animSamplers[samplerIndex])
        ? animSamplers[samplerIndex]
        : undefined;
      const inputAcc =
        sampler !== undefined && isNonNegInt(sampler['input'])
          ? accInfos[sampler['input']]
          : undefined;
      const outputAcc =
        sampler !== undefined && isNonNegInt(sampler['output'])
          ? accInfos[sampler['output']]
          : undefined;
      if (inputAcc !== undefined && outputAcc !== undefined) {
        const expectedType = path === 'rotation' ? 'VEC4' : 'VEC3';
        const factor = sampler?.['interpolation'] === 'CUBICSPLINE' ? 3 : 1;
        if (outputAcc.type !== expectedType || outputAcc.componentType !== 5126) {
          push(
            'TWN-E003',
            `'${file}' GLB animations[${String(i)}].channels[${String(ci)}] path ${path} output phải là ${expectedType} FLOAT, khai ${outputAcc.type}/${String(outputAcc.componentType)}`,
          );
        }
        if (outputAcc.count !== inputAcc.count * factor) {
          push(
            'TWN-E003',
            `'${file}' GLB animations[${String(i)}].channels[${String(ci)}] output count ${String(outputAcc.count)} lệch input count ${String(inputAcc.count)}${factor === 3 ? ' x3 CUBICSPLINE' : ''}`,
          );
        }
      }
    });
  });

  const totalAccessorBytes = accInfos.reduce(
    (sum, acc) => Math.min(MAX_GLB_BYTES + 1, sum + (acc?.byteSize ?? 0)),
    0,
  );
  if (totalAccessorBytes > limits.maxBytes) {
    push(
      'TWN-E004',
      `'${file}' GLB tổng accessor byte khai báo vượt ngân sách ${String(limits.maxBytes)} byte (accessor chồng lấn/khai khổng lồ cấp phát renderer) — giảm accessor/count ở pipeline ngoài`,
    );
  }
  const stats: GlbStats = {
    bytes: buf.length,
    triangles,
    vertices,
    textures: textures.length,
    texturePixels,
    images: images.length,
    glbNodes: nodes.length,
    meshes: meshes.length,
    primitives,
    materials: materials.length,
    animations: animations.length,
    drawnTriangles,
    drawnVertices,
    accessorBytes: totalAccessorBytes,
    drawnPrimitives: defaultRoots.reduce(
      (sum, rootIndex) => sum + (subtreePrimitives.get(rootIndex) ?? 0),
      0,
    ),
    nodeTriangles,
    nodeStats,
    nodeNames,
    duplicateNodeNames: [...nameCounts.entries()]
      .filter(([, count]) => count > 1)
      .map(([name]) => name)
      .sort(),
  };
  return { ok: diagnostics.every((d) => d.severity !== 'error'), diagnostics, stats };
}
