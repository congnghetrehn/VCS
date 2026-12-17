// HMI screen/symbol store trên đĩa — @vcs/server (M4 §11.9, P4.8).
// Layout: <project>/<hmiDir>/screens/<id>.json, <project>/<hmiDir>/symbols/*.json
// (hmiDir mặc định 'hmi/', theo model.config.files.hmi).
// - Ghi luôn qua stringifyScreen (JSON tất định) — file trên đĩa lúc nào
//   cũng ở dạng chuẩn; etag = sha256 của bytes chuẩn đó.
// - id dùng làm tên file nên phải khớp SCREEN_ID_RE (chặn path traversal);
//   file nào tên khác screen.id bên trong được báo lỗi ở list (không im lặng).
// - Giới hạn 2 MB cho một màn hình (PUT); vượt → 413 HMI-E001 (routes).
// Store chỉ làm fs + parse nhẹ; validate đầy đủ (tag/equipment/binding) ở
// hmi-routes (nó có ctx từ project model).

import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import {
  SCREEN_ID_RE,
  parseHmiConfig,
  parseScreenJson,
  parseSymbolJson,
  stringifyScreen,
  type HmiConfig,
  type HmiScreen,
  type HmiSymbol,
} from '@vcs/hmi';
import { diag, type Diagnostic } from '@vcs/schemas';

/** Giới hạn một màn hình HMI (bytes chuẩn) — P4.8, tier B (OQ-418). */
export const HMI_MAX_SCREEN_BYTES = 2 * 1024 * 1024;

/** etag = sha256 hex của bytes chuẩn (stringifyScreen). */
export function hmiEtag(canonicalBytes: string): string {
  return createHash('sha256').update(canonicalBytes, 'utf8').digest('hex');
}

export interface HmiScreenEntry {
  id: string;
  title: string;
  etag: string;
}

export type HmiReadScreenResult =
  | { ok: true; screen: HmiScreen; etag: string }
  | { ok: false; code: 'not-found' | 'invalid'; diagnostics: Diagnostic[] };

export type HmiWriteScreenResult =
  | { ok: true; etag: string; created: boolean }
  | { ok: false; code: 'conflict' | 'too-big' | 'id-mismatch'; message: string; etag?: string };

function hmiE001(message: string, file: string): Diagnostic {
  return diag('HMI-E001', 'error', message, { file }, 'Sửa JSON theo schema docs/specs/M4-comms-and-hmi-spec.md/§11.1–§11.2 (id, kích thước, khóa lạ bị từ chối).');
}

export class HmiStore {
  readonly #dir: string;

  constructor(projectDir: string, hmiRel = 'hmi/') {
    this.#dir = join(projectDir, ...hmiRel.split('/').filter((s) => s !== ''));
  }

  get dir(): string {
    return this.#dir;
  }

  #screensDir(): string {
    return join(this.#dir, 'screens');
  }

  #symbolsDir(): string {
    return join(this.#dir, 'symbols');
  }

  #screenPath(id: string): string {
    return join(this.#screensDir(), `${id}.json`);
  }

  async listScreens(): Promise<{ screens: HmiScreenEntry[]; errors: Diagnostic[] }> {
    const screens: HmiScreenEntry[] = [];
    const errors: Diagnostic[] = [];
    let names: string[];
    try {
      names = await readdir(this.#screensDir());
    } catch {
      return { screens, errors }; // Chưa có thư mục → chưa có màn hình.
    }
    for (const name of names.filter((n) => n.endsWith('.json')).sort()) {
      const file = `hmi/screens/${name}`;
      let text: string;
      try {
        text = await readFile(join(this.#screensDir(), name), 'utf8');
      } catch (err) {
        errors.push(hmiE001(`không đọc được màn hình '${file}': ${err instanceof Error ? err.message : String(err)}`, file));
        continue;
      }
      const parsed = parseScreenJson(text);
      if (!parsed.ok) {
        errors.push(...parsed.diagnostics.map((d) => ({ ...d, file })));
        continue;
      }
      const stem = name.slice(0, -'.json'.length);
      if (stem !== parsed.screen.id) {
        errors.push(
          hmiE001(`tên file '${name}' khác id màn hình '${parsed.screen.id}' (đổi tên file cho khớp id)`, file),
        );
        continue;
      }
      const canonical = stringifyScreen(parsed.screen);
      screens.push({ id: parsed.screen.id, title: parsed.screen.title, etag: hmiEtag(canonical) });
    }
    return { screens, errors };
  }

  async readScreen(id: string): Promise<HmiReadScreenResult> {
    if (!SCREEN_ID_RE.test(id)) {
      return {
        ok: false,
        code: 'invalid',
        diagnostics: [hmiE001(`id màn hình '${id}' không hợp lệ (chỉ a-z 0-9 _ -, tối đa 64 ký tự)`, `hmi/screens/${id}.json`)],
      };
    }
    let text: string;
    try {
      text = await readFile(this.#screenPath(id), 'utf8');
    } catch {
      return { ok: false, code: 'not-found', diagnostics: [] };
    }
    const parsed = parseScreenJson(text);
    if (!parsed.ok) {
      return { ok: false, code: 'invalid', diagnostics: parsed.diagnostics };
    }
    return { ok: true, screen: parsed.screen, etag: hmiEtag(stringifyScreen(parsed.screen)) };
  }

  async writeScreen(id: string, screen: HmiScreen, ifMatch?: string): Promise<HmiWriteScreenResult> {
    if (screen.id !== id) {
      return { ok: false, code: 'id-mismatch', message: `id màn hình '${screen.id}' khác id trên URL '${id}'` };
    }
    const canonical = stringifyScreen(screen);
    if (Buffer.byteLength(canonical, 'utf8') > HMI_MAX_SCREEN_BYTES) {
      return { ok: false, code: 'too-big', message: `màn hình '${id}' vượt giới hạn 2 MB` };
    }
    const etag = hmiEtag(canonical);
    const current = await this.readScreen(id);
    if (current.ok && ifMatch !== undefined && ifMatch !== current.etag) {
      return {
        ok: false,
        code: 'conflict',
        message: `etag không khớp — màn hình '${id}' đã đổi (etag hiện tại ${current.etag}); tải lại rồi Publish lại`,
        etag: current.etag,
      };
    }
    await mkdir(this.#screensDir(), { recursive: true });
    await writeFile(this.#screenPath(id), canonical, 'utf8');
    return { ok: true, etag, created: !current.ok };
  }

  /** Xóa màn hình; trả false khi không có file. */
  async deleteScreen(id: string): Promise<boolean> {
    if (!SCREEN_ID_RE.test(id)) return false;
    const current = await this.readScreen(id);
    if (!current.ok) return false;
    await rm(this.#screenPath(id), { force: true });
    return true;
  }

  /**
   * Cấu hình `hmi/hmi.yaml` (§11.1, OQ-418 điểm 3): vắng file →
   * config null, không lỗi (web dùng mặc định); file sai → config
   * null + diagnostics (không im lặng).
   */
  async readConfig(): Promise<{ config: HmiConfig | null; errors: Diagnostic[] }> {
    let text: string;
    try {
      text = await readFile(join(this.#dir, 'hmi.yaml'), 'utf8');
    } catch {
      return { config: null, errors: [] };
    }
    let value: unknown;
    try {
      value = parseYaml(text) as unknown;
    } catch (err) {
      return {
        config: null,
        errors: [hmiE001(`hmi.yaml không parse được: ${err instanceof Error ? err.message : String(err)}`, 'hmi/hmi.yaml')],
      };
    }
    const parsed = parseHmiConfig(value);
    if (!parsed.ok) {
      return { config: null, errors: parsed.diagnostics.map((d) => ({ ...d, file: 'hmi/hmi.yaml' })) };
    }
    return { config: parsed.config, errors: [] };
  }

  /** Symbol dự án (hmi/symbols/*.json); file lỗi được báo, không im lặng. */
  async listSymbols(): Promise<{ symbols: HmiSymbol[]; errors: Diagnostic[] }> {
    const symbols: HmiSymbol[] = [];
    const errors: Diagnostic[] = [];
    let names: string[];
    try {
      names = await readdir(this.#symbolsDir());
    } catch {
      return { symbols, errors }; // Chưa có thư mục → không có symbol dự án.
    }
    for (const name of names.filter((n) => n.endsWith('.json')).sort()) {
      const file = `hmi/symbols/${name}`;
      let text: string;
      try {
        text = await readFile(join(this.#symbolsDir(), name), 'utf8');
      } catch (err) {
        errors.push(hmiE001(`không đọc được symbol '${file}': ${err instanceof Error ? err.message : String(err)}`, file));
        continue;
      }
      const parsed = parseSymbolJson(text);
      if (!parsed.ok) {
        errors.push(...parsed.diagnostics.map((d) => ({ ...d, file })));
        continue;
      }
      symbols.push(parsed.symbol);
    }
    return { symbols, errors };
  }
}
