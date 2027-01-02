// Primitive spec + strict validator + SGN diagnostics (PREP-05-32).
// Tier-C A semantics; unknown fields are errors, never silently defaulted.

export type Quality = 'good' | 'uncertain' | 'bad';
export interface Sample { value: number; quality: Quality }
export interface Diagnostic {
  code: string; severity: 'error' | 'warning';
  object: string; path: string; message: string; hint: string;
}

export type PrimitiveSpec =
  | { type: 'step'; id: string; from: number; to: number; atMs: number }
  | { type: 'ramp'; id: string; from: number; to: number; startMs: number; endMs: number }
  | { type: 'sine'; id: string; offset: number; amplitude: number; periodMs: number; phaseRad: number }
  | { type: 'noise'; id: string; sigma: number }
  | { type: 'drift'; id: string; base: number; ratePerSec: number }
  | { type: 'spike'; id: string; base: number; amplitude: number; atMs: number; widthSamples: number }
  | { type: 'delay'; id: string; delayMs: number; buffer: number[] }
  | { type: 'firstOrderLag'; id: string; tauMs: number; y0: number }
  | { type: 'rateLimit'; id: string; limitPerSec: number; y0: number }
  | { type: 'quantize'; id: string; step: number }
  | { type: 'stuckAt'; id: string; value: number; startMs: number; endMs: number }
  | { type: 'dropout'; id: string; startMs: number; endMs: number; lastGood: number }
  | { type: 'sum' | 'product'; id: string; children: PrimitiveSpec[] }
  | { type: 'chain'; id: string; stages: PrimitiveSpec[] }
  | { type: 'follow'; id: string; delayMs: number; buffer: number[]; rateLimitPerSec: number; y0: number };

const FIELDS: Record<string, string[]> = {
  step: ['type', 'id', 'from', 'to', 'atMs'],
  ramp: ['type', 'id', 'from', 'to', 'startMs', 'endMs'],
  sine: ['type', 'id', 'offset', 'amplitude', 'periodMs', 'phaseRad'],
  noise: ['type', 'id', 'sigma'],
  drift: ['type', 'id', 'base', 'ratePerSec'],
  spike: ['type', 'id', 'base', 'amplitude', 'atMs', 'widthSamples'],
  delay: ['type', 'id', 'delayMs', 'buffer'],
  firstOrderLag: ['type', 'id', 'tauMs', 'y0'],
  rateLimit: ['type', 'id', 'limitPerSec', 'y0'],
  quantize: ['type', 'id', 'step'],
  stuckAt: ['type', 'id', 'value', 'startMs', 'endMs'],
  dropout: ['type', 'id', 'startMs', 'endMs', 'lastGood'],
  sum: ['type', 'id', 'children'],
  product: ['type', 'id', 'children'],
  chain: ['type', 'id', 'stages'],
  follow: ['type', 'id', 'delayMs', 'buffer', 'rateLimitPerSec', 'y0'],
};

function diag(code: string, object: string, path: string, message: string, hint: string): Diagnostic {
  return { code, severity: 'error', object, path, message, hint };
}

/** Strict validation. Returns diagnostics; empty array means valid. */
export function validatePrimitive(spec: unknown, dtMs: number, path = '$'): Diagnostic[] {
  const out: Diagnostic[] = [];
  if (typeof spec !== 'object' || spec === null) {
    return [diag('SGN-E009', '?', path, 'primitive must be an object', 'provide a primitive spec object')];
  }
  const s = spec as Record<string, unknown>;
  const id = typeof s.id === 'string' ? s.id : '?';
  const type = s.type;
  if (typeof type !== 'string' || !(type in FIELDS)) {
    return [diag('SGN-E009', id, `${path}.type`, `unknown primitive type ${String(type)}`, 'use one of the 12 primitives or compose types')];
  }
  const allowed = FIELDS[type]!;
  for (const key of Object.keys(s)) {
    if (!allowed.includes(key)) out.push(diag('SGN-E001', id, `${path}.${key}`, `unknown field ${key}`, 'remove the field; schema is strict'));
  }
  for (const key of allowed) {
    if (!(key in s)) out.push(diag('SGN-E002', id, `${path}.${key}`, `missing field ${key}`, `declare ${key} explicitly; no silent default`));
  }
  const num = (key: string): number | undefined => {
    const v = s[key];
    if (v === undefined) return undefined;
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      out.push(diag('SGN-E003', id, `${path}.${key}`, `${key} must be a finite number`, 'use a finite number; NaN/Infinity only as runtime input (PD8-9)'));
      return undefined;
    }
    return v;
  };
  const positive = (key: string) => { const v = num(key); if (v !== undefined && v <= 0) out.push(diag('SGN-E003', id, `${path}.${key}`, `${key} must be > 0`, 'declare a positive value')); };
  const nonNegative = (key: string) => { const v = num(key); if (v !== undefined && v < 0) out.push(diag('SGN-E003', id, `${path}.${key}`, `${key} must be >= 0`, 'declare a non-negative value')); };
  const window = () => {
    const a = num('startMs'); const b = num('endMs');
    if (a !== undefined && b !== undefined && b < a) out.push(diag('SGN-E003', id, `${path}.endMs`, 'endMs < startMs', 'declare endMs >= startMs (inclusive window)'));
  };
  const bufferCheck = () => {
    const delayMs = num('delayMs');
    const buf = s.buffer;
    if (!Array.isArray(buf) || buf.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
      if (buf !== undefined) out.push(diag('SGN-E002', id, `${path}.buffer`, 'buffer must be finite numbers', 'declare the initial buffer explicitly'));
      return;
    }
    if (delayMs !== undefined && buf.length !== Math.round(delayMs / dtMs)) {
      out.push(diag('SGN-E003', id, `${path}.buffer`, 'buffer length ' + String(buf.length) + ' != delayMs/dtMs ' + String(Math.round(delayMs / dtMs)), 'size buffer to delayMs/dtMs samples'));
    }
  };
  switch (type) {
    case 'step': num('from'); num('to'); nonNegative('atMs'); break;
    case 'ramp': num('from'); num('to'); window(); break;
    case 'sine': num('offset'); num('amplitude'); positive('periodMs'); num('phaseRad'); break;
    case 'noise': nonNegative('sigma'); break;
    case 'drift': num('base'); num('ratePerSec'); break;
    case 'spike': {
      num('base'); num('amplitude'); nonNegative('atMs');
      const w = num('widthSamples');
      if (w !== undefined && (!Number.isInteger(w) || w < 1)) out.push(diag('SGN-E003', id, `${path}.widthSamples`, 'widthSamples must be integer >= 1', 'declare width in samples'));
      break;
    }
    case 'delay': nonNegative('delayMs'); bufferCheck(); break;
    case 'firstOrderLag': positive('tauMs'); num('y0'); break;
    case 'rateLimit': positive('limitPerSec'); num('y0'); break;
    case 'quantize': positive('step'); break;
    case 'stuckAt': num('value'); window(); break;
    case 'dropout': window(); num('lastGood'); break;
    case 'sum': case 'product': case 'chain': {
      const key = type === 'chain' ? 'stages' : 'children';
      const list = s[key];
      if (!Array.isArray(list) || list.length < (type === 'chain' ? 1 : 2)) {
        out.push(diag('SGN-E007', id, `${path}.${key}`, key + ' needs at least ' + String(type === 'chain' ? 1 : 2) + ' entries', 'declare child primitives in order'));
      } else {
        const seen = new Set<string>();
        list.forEach((child, i) => {
          out.push(...validatePrimitive(child, dtMs, path + '.' + key + '[' + String(i) + ']'));
          const cid = (child as Record<string, unknown>).id;
          if (typeof cid === 'string') {
            if (seen.has(cid)) out.push(diag('SGN-E007', id, path + '.' + key + '[' + String(i) + '].id', `duplicate child id ${cid}`, 'child ids must be unique'));
            seen.add(cid);
          }
        });
      }
      break;
    }
    case 'follow': nonNegative('delayMs'); bufferCheck(); positive('rateLimitPerSec'); num('y0'); break;
  }
  return out;
}

export function worstQuality(a: Quality, b: Quality): Quality {
  if (a === 'bad' || b === 'bad') return 'bad';
  if (a === 'uncertain' || b === 'uncertain') return 'uncertain';
  return 'good';
}
