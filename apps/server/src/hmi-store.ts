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

import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { parse as parseYaml } from 'yaml';
import {
  SCREEN_ID_RE,
  parseHmiConfig,
  parseScreenJson,
  parseSymbolJson,
  stringifyScreen,
  stringifySymbol,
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

export interface HmiSymbolEntry {
  id: string;
  etag: string;
  file: string;
}

export type HmiReadSymbolResult =
  | { ok: true; symbol: HmiSymbol; etag: string }
  | { ok: false; code: 'not-found' | 'invalid'; diagnostics: Diagnostic[] };

export type HmiWriteSymbolResult =
  | { ok: true; etag: string; created: boolean }
  | {
      ok: false;
      code: 'conflict' | 'too-big' | 'id-mismatch' | 'symlink' | 'exists';
      message: string;
      etag?: string;
    };

export type HmiDeleteSymbolResult =
  | { ok: true }
  | { ok: false; code: 'not-found' | 'symlink' | 'invalid'; message: string };

function hmiE001(message: string, file: string): Diagnostic {
  return diag('HMI-E001', 'error', message, { file }, 'Sửa JSON theo schema docs/specs/M4-comms-and-hmi-spec.md/§11.1–§11.2 (id, kích thước, khóa lạ bị từ chối).');
}

export class HmiStore {
  readonly #dir: string;
  readonly #projectDir: string;
  /** Hàng đợi ghi symbol: hai import đồng thời cùng etag chỉ một thắng. */
  #symbolQueue: Promise<unknown> = Promise.resolve();

  constructor(projectDir: string, hmiRel = 'hmi/') {
    this.#projectDir = projectDir;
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
      // Symlink file/thư mục thoát gốc dự án: không đọc symbol ngoài
      // dự án (ghi/xóa đã chặn; đọc cũng phải chặn — gate P6.4.3).
      if (!(await this.#pathInsideProject(join(this.#symbolsDir(), name)))) {
        errors.push(hmiE001(`symbol '${file}' thoát gốc dự án qua symlink — không đọc`, file));
        continue;
      }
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

  #symbolPath(id: string): string {
    return join(this.#symbolsDir(), `${id}.json`);
  }

  /** Đích ghi có nằm trong gốc dự án thật không (chặn symlink thoát gốc). */
  async #pathInsideProject(probe: string): Promise<boolean> {
    let rootReal: string;
    try {
      rootReal = await realpath(this.#projectDir);
    } catch {
      return true;
    }
    let current = probe;
    for (;;) {
      try {
        const real = await realpath(current);
        const rel = relative(rootReal, real);
        return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') return false;
        const parent = dirname(current);
        if (parent === current) return false;
        current = parent;
      }
    }
  }

  /** Đọc mọi màn hình parse được (workspace dùng-ở-đâu); lỗi file lộ ra. */
  async readAllScreens(): Promise<{ screens: HmiScreen[]; errors: Diagnostic[] }> {
    const { screens: entries, errors } = await this.listScreens();
    const screens: HmiScreen[] = [];
    for (const entry of entries) {
      const read = await this.readScreen(entry.id);
      if (read.ok) screens.push(read.screen);
      else errors.push(...read.diagnostics);
    }
    return { screens, errors };
  }

  /** Symbol dự án kèm etag/file (symbol manager); file lỗi báo như listSymbols. */
  async listSymbolEntries(): Promise<{
    symbols: HmiSymbol[];
    entries: HmiSymbolEntry[];
    errors: Diagnostic[];
  }> {
    const { symbols, errors } = await this.listSymbols();
    const entries: HmiSymbolEntry[] = symbols.map((symbol) => ({
      id: symbol.id,
      etag: hmiEtag(stringifySymbol(symbol)),
      file: `hmi/symbols/${symbol.id}.json`,
    }));
    return { symbols, entries, errors };
  }

  async readSymbol(id: string): Promise<HmiReadSymbolResult> {
    if (!SCREEN_ID_RE.test(id)) {
      return {
        ok: false,
        code: 'invalid',
        diagnostics: [hmiE001(`id symbol '${id}' không hợp lệ (chỉ a-z 0-9 _ -, tối đa 64 ký tự)`, `hmi/symbols/${id}.json`)],
      };
    }
    if (!(await this.#pathInsideProject(this.#symbolPath(id)))) {
      return {
        ok: false,
        code: 'invalid',
        diagnostics: [hmiE001(`symbol 'hmi/symbols/${id}.json' thoát gốc dự án qua symlink — không đọc`, `hmi/symbols/${id}.json`)],
      };
    }
    let text: string;
    try {
      text = await readFile(this.#symbolPath(id), 'utf8');
    } catch {
      return { ok: false, code: 'not-found', diagnostics: [] };
    }
    const parsed = parseSymbolJson(text);
    if (!parsed.ok) return { ok: false, code: 'invalid', diagnostics: parsed.diagnostics };
    if (parsed.symbol.id !== id) {
      return {
        ok: false,
        code: 'invalid',
        diagnostics: [hmiE001(`tên file '${id}.json' khác id symbol '${parsed.symbol.id}'`, `hmi/symbols/${id}.json`)],
      };
    }
    return { ok: true, symbol: parsed.symbol, etag: hmiEtag(stringifySymbol(parsed.symbol)) };
  }

  /**
   * Ghi symbol dự án atomic (tmp+fsync+rename) trong hàng đợi tuần tự.
   * expectedEtag: null = phải chưa tồn tại (trừ overwrite tường minh
   * kèm etag khớp); chuỗi = etag đĩa hiện tại phải khớp.
   */
  writeSymbol(
    symbol: HmiSymbol,
    opts: { overwrite: boolean; expectedEtag: string | null },
  ): Promise<HmiWriteSymbolResult> {
    const run = this.#symbolQueue.then(() => this.#writeSymbolInner(symbol, opts));
    this.#symbolQueue = run.catch(() => undefined);
    return run;
  }

  async #writeSymbolInner(
    symbol: HmiSymbol,
    opts: { overwrite: boolean; expectedEtag: string | null },
  ): Promise<HmiWriteSymbolResult> {
    if (!SCREEN_ID_RE.test(symbol.id)) {
      return { ok: false, code: 'id-mismatch', message: `id symbol '${symbol.id}' không hợp lệ` };
    }
    const canonical = stringifySymbol(symbol);
    if (Buffer.byteLength(canonical, 'utf8') > HMI_MAX_SCREEN_BYTES) {
      return { ok: false, code: 'too-big', message: `symbol '${symbol.id}' vượt giới hạn 2 MB` };
    }
    if (!(await this.#pathInsideProject(this.#symbolPath(symbol.id)))) {
      return {
        ok: false,
        code: 'symlink',
        message: `hmi/symbols thoát gốc dự án qua symlink — bị chặn, không ghi symbol '${symbol.id}'`,
      };
    }
    const current = await this.readSymbol(symbol.id);
    if (current.ok) {
      if (!opts.overwrite) {
        return {
          ok: false,
          code: 'exists',
          message: `symbol dự án '${symbol.id}' đã tồn tại — gửi overwrite kèm expectedEtag để ghi đè tường minh`,
          etag: current.etag,
        };
      }
      if (opts.expectedEtag !== current.etag) {
        return {
          ok: false,
          code: 'conflict',
          message: `etag không khớp — symbol '${symbol.id}' đã đổi (etag hiện tại ${current.etag}); tải lại rồi ghi lại`,
          etag: current.etag,
        };
      }
    } else if (current.code === 'invalid') {
      // File hỏng trên đĩa: chỉ ghi đè khi overwrite tường minh, etag
      // của nội dung hỏng không suy được nên không kiểm etag ở đây.
      if (!opts.overwrite) {
        return {
          ok: false,
          code: 'exists',
          message: `file symbol '${symbol.id}' trên đĩa đang hỏng — gửi overwrite để thay thế tường minh`,
        };
      }
    } else if (opts.expectedEtag !== null) {
      return {
        ok: false,
        code: 'conflict',
        message: `symbol '${symbol.id}' chưa tồn tại nhưng expectedEtag không phải null — tải lại rồi ghi lại`,
      };
    }
    await mkdir(this.#symbolsDir(), { recursive: true });
    // Kiểm lại sau mkdir: thư mục vừa tạo có thể là symlink cài sẵn.
    if (!(await this.#pathInsideProject(this.#symbolPath(symbol.id)))) {
      return {
        ok: false,
        code: 'symlink',
        message: `hmi/symbols thoát gốc dự án qua symlink — bị chặn, không ghi symbol '${symbol.id}'`,
      };
    }
    const tmp = join(this.#symbolsDir(), `.${symbol.id}.${randomUUID()}.tmp`);
    const handle = await open(tmp, 'w');
    try {
      await handle.writeFile(canonical, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(tmp, this.#symbolPath(symbol.id));
    return { ok: true, etag: hmiEtag(canonical), created: !current.ok };
  }

  /** Xóa symbol dự án trong cùng hàng đợi ghi; symbol chuẩn không ở đây. */
  deleteSymbol(id: string): Promise<HmiDeleteSymbolResult> {
    const run = this.#symbolQueue.then(() => this.#deleteSymbolInner(id));
    this.#symbolQueue = run.catch(() => undefined);
    return run;
  }

  async #deleteSymbolInner(id: string): Promise<HmiDeleteSymbolResult> {
    if (!SCREEN_ID_RE.test(id)) {
      return { ok: false, code: 'invalid', message: `id symbol '${id}' không hợp lệ` };
    }
    if (!(await this.#pathInsideProject(this.#symbolPath(id)))) {
      return { ok: false, code: 'symlink', message: 'hmi/symbols thoát gốc dự án qua symlink — bị chặn, không xóa' };
    }
    const current = await this.readSymbol(id);
    if (!current.ok && current.code === 'not-found') {
      return { ok: false, code: 'not-found', message: `không có symbol dự án id '${id}'` };
    }
    await rm(this.#symbolPath(id), { force: true });
    return { ok: true };
  }
}
