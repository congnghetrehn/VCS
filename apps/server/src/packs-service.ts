// Library Manager service — @vcs/server (M6 §11.4, P6.5.1 Q2/Q3=A,
// docs/plans/P6.5.1.md). Registry quét tươi mỗi lần gọi (file là nguồn
// sự thật, không cache lệch đĩa); ghi qua @vcs/packs atomic; audit mọi
// thao tác ghi; quyền ép ở route + rút gọn trainee ở đây. SVG
// sanitizer strict @vcs/hmi tiêm vào validator pack; nội dung
// process + twin (GLB/twin.yaml P6.6.1) kiểm hợp nhất khi cài/bật.

import { lstat, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { sanitizeSymbolSvg } from '@vcs/hmi';
import { validatePackContentAll } from './twin-service.js';
import {
  PACK_COMPAT_VERSION,
  PackError,
  createPackZip,
  diffPacks,
  entryToSummary,
  installPackFiles,
  listProjectPackFiles,
  loadPackDir,
  loadPackZipBuffer,
  packImpact,
  packVersionSatisfies,
  readProjectFileForCreate,
  scanPackRegistry,
  scanProjectTextFiles,
  sha256Hex,
  swapPackDir,
  writePacksLock,
  type PackRegistry,
  type RegistryEntry,
  type ValidatedPack,
} from '@vcs/packs';
import {
  can,
  packDiag,
  type Diagnostic,
  type PackDetailDto,
  type PackListDto,
  type PackLockEntry,
  type PackProjectFileDto,
  type PackSource,
  type PackUpgradePreviewDto,
  type PacksLock,
  type Role,
} from '@vcs/schemas';
import type { AuditSink, AuthContext } from './auth.js';

export interface PacksServiceOptions {
  projectDir: string;
  /** libraries/ của workspace (env VCS_LIBRARIES_DIR ghi đè ở config). */
  librariesDir?: string;
  /** Gốc workspace để cài từ thư mục tương đối; vắng = chỉ trong dự án. */
  workspaceDir?: string;
  audit: AuditSink;
}

export interface PackInstallInput {
  target: 'workspace' | 'project';
  zip?: Buffer;
  /** Thư mục tương đối workspace/dự án chứa pack.yaml. */
  dir?: string;
}

interface PendingUpgrade {
  id: string;
  previewHash: string;
  pack: ValidatedPack;
  toSource: PackSource;
  /** Bản cũ để rollback swap dự án khi ghi lock lỗi. */
  oldPack?: ValidatedPack;
  wasEnabled: boolean;
  /**
   * Fingerprint trạng thái hiện tại lúc preview (nguồn/version/hash
   * bản đang hiệu lực + ghim lock). Áp phải khớp — bản hiện tại bị
   * thay/tắt/bật lại sau preview là tráo trạng thái, buộc preview lại
   * thay vì ghi đè theo diff/impact đã cũ.
   */
  fromFingerprint: string;
}

const TEXT_CONTENT_EXTENSIONS = new Set(['.yaml', '.yml', '.json', '.svg', '.md', '.txt', '.csv']);

export class PacksService {
  readonly #projectDir: string;
  readonly #librariesDir: string | undefined;
  readonly #workspaceDir: string | undefined;
  readonly #audit: AuditSink;
  #lastDiagnostics: Diagnostic[] = [];
  readonly #pendingUpgrades = new Map<string, PendingUpgrade>();

  constructor(opts: PacksServiceOptions) {
    this.#projectDir = opts.projectDir;
    this.#librariesDir = opts.librariesDir;
    this.#workspaceDir = opts.workspaceDir;
    this.#audit = opts.audit;
  }

  get librariesDir(): string | undefined {
    return this.#librariesDir;
  }

  /** Diagnostics registry lần quét gần nhất (Problems hợp nhất). */
  diagnostics(): Diagnostic[] {
    return this.#lastDiagnostics;
  }

  async #registry(): Promise<PackRegistry> {
    const registry = await scanPackRegistry({
      projectDir: this.#projectDir,
      ...(this.#librariesDir !== undefined ? { librariesDir: this.#librariesDir } : {}),
      sanitizeSvg: sanitizeSymbolSvg,
      validateContent: validatePackContentAll,
      vcsVersion: PACK_COMPAT_VERSION,
    });
    this.#lastDiagnostics = registry.diagnostics;
    return registry;
  }

  /** Làm tươi diagnostics cho Problems (gọi lúc mở session). */
  async refresh(): Promise<void> {
    await this.#registry();
  }

  #validateOpts() {
    return {
      sanitizeSvg: sanitizeSymbolSvg,
      validateContent: validatePackContentAll,
      vcsVersion: PACK_COMPAT_VERSION,
    };
  }

  async list(role: Role): Promise<PackListDto> {
    const registry = await this.#registry();
    if (!can(role, 'viewPacks')) {
      // Trainee: chỉ pack đã bật (winner + enabled + hash khớp), rút
      // gọn — không checksum/số file/diagnostics/requires, không lộ
      // pack chưa bật hay nguồn workspace chưa bật.
      const packs = registry.entries
        .filter((e) => e.winner && e.status === 'enabled')
        .map((e) => {
          const summary = entryToSummary(e);
          return {
            ...summary,
            manifestHash: '',
            sumsHash: '',
            fileCount: 0,
            totalBytes: 0,
            diagnostics: [],
            requires: undefined,
          };
        });
      return { packs, diagnostics: [], restricted: true };
    }
    return {
      packs: registry.entries.map(entryToSummary),
      diagnostics: registry.diagnostics,
      restricted: false,
    };
  }

  #detailOf(registry: PackRegistry, entry: RegistryEntry): PackDetailDto {
    const summary = entryToSummary(entry);
    const alternatives = registry.entries
      .filter((e) => e.id === entry.id && e !== entry)
      .map(entryToSummary);
    return {
      ...summary,
      manifest:
        entry.pack?.manifest ??
        {
          id: entry.id,
          version: entry.version,
          title: summary.title,
          provides: {},
          checksums: { algorithm: 'sha256', file: 'SHA256SUMS' },
        },
      files: (entry.pack?.files ?? []).map((f) => ({
        path: f.path,
        size: f.data.length,
        sha256: sha256Hex(f.data),
      })),
      alternatives,
      ...(entry.lock !== undefined ? { lock: entry.lock } : {}),
    };
  }

  async detail(id: string, role: Role): Promise<PackDetailDto> {
    const registry = await this.#registry();
    const entries = registry.entries.filter((e) => e.id === id);
    const winner = entries.find((e) => e.winner) ?? entries[0];
    if (!can(role, 'viewPacks')) {
      // Trainee: pack chưa bật và pack không tồn tại cùng 404 — không
      // lộ sự tồn tại của pack chưa bật.
      if (winner === undefined || !winner.winner || winner.status !== 'enabled') {
        throw new PackError('PCK-E010', `pack '${id}' không tồn tại hoặc chưa bật cho dự án`, 404);
      }
      const detail = this.#detailOf(registry, winner);
      const reduced: PackDetailDto = {
        ...detail,
        manifestHash: '',
        sumsHash: '',
        fileCount: 0,
        totalBytes: 0,
        diagnostics: [],
        files: [],
        alternatives: [],
        manifest: {
          id: detail.manifest.id,
          version: detail.manifest.version,
          title: detail.manifest.title,
          provides: detail.manifest.provides,
          checksums: detail.manifest.checksums,
        },
      };
      delete reduced.lock;
      delete reduced.requires;
      return reduced;
    }
    if (winner === undefined) {
      throw new PackError('PCK-E010', `pack '${id}' không tồn tại trong registry`, 404);
    }
    return this.#detailOf(registry, winner);
  }

  /** Nội dung text một file trong pack thắng (xem trước template). */
  async content(id: string, path: string): Promise<{ path: string; content: string }> {
    const registry = await this.#registry();
    const winner = registry.entries.find((e) => e.id === id && e.winner);
    if (winner?.pack === undefined) {
      throw new PackError('PCK-E010', `pack '${id}' không tồn tại hoặc không dùng được`, 404);
    }
    const file = winner.pack.files.find((f) => f.path === path);
    if (file === undefined) {
      throw new PackError('PCK-E010', `pack '${id}' không có file '${path}'`, 404);
    }
    const ext = path.slice(path.lastIndexOf('.')).toLowerCase();
    if (!TEXT_CONTENT_EXTENSIONS.has(ext)) {
      throw new PackError('PCK-E005', `file '${path}' không phải text xem trước được (chỉ YAML/JSON/SVG/MD/TXT/CSV)`);
    }
    if (file.data.length > 1024 * 1024) {
      throw new PackError('PCK-E010', `file '${path}' lớn hơn 1 MiB, không xem trước qua API`);
    }
    return { path, content: file.data.toString('utf8') };
  }

  async #loadInstallInput(input: { zip?: Buffer; dir?: string }): Promise<ValidatedPack> {
    if ((input.zip === undefined) === (input.dir === undefined)) {
      throw new PackError('PCK-E010', 'cài pack cần đúng một trong zip (upload) hoặc dir (thư mục tương đối workspace/dự án)', 400);
    }
    if (input.zip !== undefined) {
      const loaded = loadPackZipBuffer(input.zip, this.#validateOpts());
      if (!loaded.ok) throw this.#validationError(loaded.diagnostics);
      return loaded.pack;
    }
    const dir = input.dir ?? '';
    if (isAbsolute(dir) || dir.split(/[\\/]/).includes('..')) {
      throw new PackError(
        'PCK-E010',
        `thư mục cài pack '${dir}' phải tương đối trong workspace/dự án, không tuyệt đối/..`,
        400,
      );
    }
    const bases = [this.#workspaceDir, this.#projectDir].filter(
      (b): b is string => b !== undefined,
    );
    for (const base of bases) {
      const candidate = resolve(base, dir);
      const st = await lstat(candidate).catch(() => null);
      if (st === null || !st.isDirectory() || st.isSymbolicLink()) continue;
      const real = await realpath(candidate);
      const realBase = await realpath(base);
      if (real !== realBase && !real.startsWith(realBase + sep)) {
        throw new PackError('PCK-E010', `thư mục cài pack '${dir}' thoát gốc workspace/dự án qua symlink`);
      }
      const loaded = await loadPackDir(candidate, this.#validateOpts());
      if (!loaded.ok) throw this.#validationError(loaded.diagnostics);
      return loaded.pack;
    }
    throw new PackError('PCK-E010', `không thấy thư mục pack '${dir}' trong workspace/dự án`, 404);
  }

  #validationError(diagnostics: Diagnostic[]): PackError {
    const first = diagnostics.find((d) => d.severity === 'error') ?? diagnostics[0];
    const err = new PackError(
      first?.code ?? 'PCK-E001',
      diagnostics.map((d) => `${d.code}: ${d.message}`).join('; '),
      422,
    );
    return err;
  }

  #destFor(pack: ValidatedPack, target: 'workspace' | 'project'): { base: string; dest: string } {
    if (target === 'workspace') {
      if (this.#librariesDir === undefined) {
        throw new PackError('PCK-E010', 'workspace chưa cấu hình thư mục libraries (VCS_LIBRARIES_DIR)', 409);
      }
      return {
        base: this.#librariesDir,
        dest: join(this.#librariesDir, pack.manifest.id, pack.manifest.version),
      };
    }
    const base = join(this.#projectDir, 'packs');
    return { base, dest: join(base, pack.manifest.id) };
  }

  /**
   * libraries workspace không được nằm trong dự án (kể cả .vcs/):
   * VCS_LIBRARIES_DIR cấu hình nhầm vào dự án sẽ ghi pack vào store/
   * định nghĩa dự án và registry tự nuốt chính nó. Kiểm lexical +
   * realpath khi thư mục đã tồn tại (symlink trỏ vào dự án).
   */
  async #assertLibrariesOutsideProject(): Promise<void> {
    if (this.#librariesDir === undefined) return;
    const inside = (base: string, target: string): boolean => {
      const rel = relative(resolve(base), resolve(target));
      return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
    };
    let bad = inside(this.#projectDir, this.#librariesDir);
    if (!bad) {
      const [realLib, realProject] = await Promise.all([
        realpath(this.#librariesDir).catch(() => null),
        realpath(this.#projectDir).catch(() => null),
      ]);
      if (realLib !== null && realProject !== null) bad = inside(realProject, realLib);
    }
    if (bad) {
      throw new PackError(
        'PCK-E010',
        `thư mục libraries '${this.#librariesDir}' nằm trong dự án '${this.#projectDir}' (VCS_LIBRARIES_DIR cấu hình nhầm?) — đặt libraries ngoài dự án, không ghi pack vào .vcs/định nghĩa dự án`,
        409,
      );
    }
  }

  /**
   * Đích cài workspace libraries/<id>/<version> không được rơi vào
   * trong dự án (libraries là thư mục cha + id trùng tên thư mục dự
   * án là ca lọt qua guard libraries-ở-trong-dự-án).
   */
  #assertDestOutsideProject(dest: string): void {
    const rel = relative(resolve(this.#projectDir), resolve(dest));
    if (rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel))) {
      throw new PackError(
        'PCK-E010',
        `đích cài pack workspace '${dest}' nằm trong dự án '${this.#projectDir}' — đặt VCS_LIBRARIES_DIR ngoài dự án`,
        409,
      );
    }
  }

  /** Cài pack từ zip/thư mục vào workspace libraries hoặc packs/ dự án. */
  async install(input: PackInstallInput, ctx: AuthContext): Promise<PackDetailDto> {
    if (input.target === 'workspace') await this.#assertLibrariesOutsideProject();
    const pack = await this.#loadInstallInput(input);
    const { base, dest } = this.#destFor(pack, input.target);
    if (input.target === 'workspace') this.#assertDestOutsideProject(dest);
    const existing = await lstat(dest).catch(() => null);
    if (existing !== null) {
      const loaded = await loadPackDir(dest, this.#validateOpts());
      if (
        loaded.ok &&
        loaded.pack.manifestHash === pack.manifestHash &&
        loaded.pack.sumsHash === pack.sumsHash
      ) {
        // Cài lại đúng bản đã có: idempotent, vẫn audit.
        this.#audit({
          actor: ctx.actor,
          role: ctx.role,
          action: 'packs.install',
          entity: pack.manifest.id,
          detail: { version: pack.manifest.version, target: input.target, alreadyInstalled: true },
        });
        return this.detail(pack.manifest.id, ctx.role);
      }
      throw new PackError(
        'PCK-E008',
        `pack '${pack.manifest.id}@${pack.manifest.version}' đã tồn tại ở ${input.target} với nội dung khác — không ghi đè lặng, dùng nâng cấp có preview hoặc đổi version`,
        409,
      );
    }
    await installPackFiles(pack.files, base, dest);
    this.#audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'packs.install',
      entity: pack.manifest.id,
      detail: {
        version: pack.manifest.version,
        target: input.target,
        manifestHash: pack.manifestHash,
        sumsHash: pack.sumsHash,
      },
    });
    return this.detail(pack.manifest.id, ctx.role);
  }

  #assertLockWritable(registry: PackRegistry): void {
    if (registry.lockDiagnostics.length > 0) {
      throw new PackError(
        'PCK-E001',
        `packs.lock.yaml đang hỏng (${registry.lockDiagnostics.map((d) => d.message).join('; ')}) — sửa/khôi phục lock trước khi bật/tắt/nâng cấp, không ghi đè lặng`,
        409,
      );
    }
  }

  async #writeLock(lock: PacksLock): Promise<void> {
    await writePacksLock(this.#projectDir, lock);
  }

  /** Bật pack thắng ưu tiên: kiểm requires.packs rồi ghim lock. */
  async enable(id: string, ctx: AuthContext): Promise<PackDetailDto> {
    const registry = await this.#registry();
    this.#assertLockWritable(registry);
    const winner = registry.entries.find((e) => e.id === id && e.winner);
    if (winner?.pack === undefined) {
      throw new PackError('PCK-E010', `pack '${id}' không tồn tại hoặc không dùng được để bật`, 404);
    }
    for (const [depId, range] of Object.entries(winner.pack.manifest.requires?.packs ?? {})) {
      const dep = registry.entries.find((e) => e.id === depId && e.winner);
      if (dep?.pack === undefined || !packVersionSatisfies(dep.version, range)) {
        throw new PackError(
          'PCK-E009',
          `pack '${id}' phụ thuộc '${depId} ${range}' nhưng registry ${dep === undefined ? 'không có pack đó' : `chỉ có ${dep.version}`} — cài pack phụ thuộc trước`,
          409,
        );
      }
    }
    const pin: PackLockEntry = {
      id,
      version: winner.version,
      source: winner.source,
      manifestHash: winner.pack.manifestHash,
      sumsHash: winner.pack.sumsHash,
      enabled: true,
    };
    const packs = registry.lock.packs.filter((p) => p.id !== id);
    packs.push(pin);
    await this.#writeLock({ version: 1, packs });
    this.#audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'packs.enable',
      entity: id,
      detail: { version: pin.version, source: pin.source, manifestHash: pin.manifestHash },
    });
    return this.detail(id, ctx.role);
  }

  async disable(id: string, ctx: AuthContext): Promise<PackDetailDto> {
    const registry = await this.#registry();
    this.#assertLockWritable(registry);
    const pin = registry.lock.packs.find((p) => p.id === id);
    if (pin === undefined) {
      throw new PackError('PCK-E010', `pack '${id}' chưa ghim trong packs.lock.yaml`, 404);
    }
    const packs = registry.lock.packs.map((p) =>
      p.id === id ? { ...p, enabled: false } : p,
    );
    await this.#writeLock({ version: 1, packs });
    this.#audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'packs.disable',
      entity: id,
      detail: { version: pin.version, source: pin.source },
    });
    return this.detail(id, ctx.role);
  }

  async removeFromLock(id: string, ctx: AuthContext): Promise<PackDetailDto> {
    const registry = await this.#registry();
    this.#assertLockWritable(registry);
    const pin = registry.lock.packs.find((p) => p.id === id);
    if (pin === undefined) {
      throw new PackError('PCK-E010', `pack '${id}' chưa ghim trong packs.lock.yaml`, 404);
    }
    await this.#writeLock({
      version: 1,
      packs: registry.lock.packs.filter((p) => p.id !== id),
    });
    this.#audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'packs.remove',
      entity: id,
      detail: { version: pin.version, source: pin.source },
    });
    return this.detail(id, ctx.role);
  }

  /** Fingerprint bản hiện hiệu lực + ghim lock của một id trong registry. */
  #fromFingerprint(registry: PackRegistry, id: string): string {
    const current =
      registry.entries.find((e) => e.id === id && e.winner) ??
      registry.entries.find((e) => e.id === id && e.lock !== undefined);
    const pin = registry.lock.packs.find((p) => p.id === id);
    return sha256Hex(
      JSON.stringify({
        source: current?.source ?? null,
        version: current?.version ?? null,
        status: current?.status ?? null,
        manifestHash: current?.pack?.manifestHash ?? null,
        sumsHash: current?.pack?.sumsHash ?? null,
        pin: pin ?? null,
      }),
    );
  }

  /**
   * Preview nâng cấp: diff manifest/file + impact định nghĩa dự án.
   * Bản mới giữ trong bộ nhớ theo previewHash; áp phải khớp hash đã
   * preview (tráo bản sau preview bị chặn PCK-E010).
   */
  async upgradePreview(
    id: string,
    input: { zip?: Buffer; dir?: string },
  ): Promise<PackUpgradePreviewDto> {
    const registry = await this.#registry();
    this.#assertLockWritable(registry);
    const current =
      registry.entries.find((e) => e.id === id && e.winner) ??
      registry.entries.find((e) => e.id === id && e.lock !== undefined);
    if (current === undefined) {
      throw new PackError('PCK-E010', `pack '${id}' không tồn tại để nâng cấp`, 404);
    }
    const next = await this.#loadInstallInput(input);
    if (next.manifest.id !== id) {
      throw new PackError(
        'PCK-E010',
        `bản nâng cấp là pack '${next.manifest.id}' khác id '${id}' — cài như pack mới thay vì nâng cấp`,
        400,
      );
    }
    const toSource: PackSource = current.source === 'builtin' ? 'workspace' : current.source;
    if (toSource === 'workspace') await this.#assertLibrariesOutsideProject();
    const previewHash = sha256Hex(
      `${id}@${next.manifest.version}:${next.manifestHash}:${next.sumsHash}`,
    );
    const diff =
      current.pack !== undefined
        ? diffPacks(current.pack, next)
        : {
            manifestChanges: [
              { field: 'version', from: current.version, to: next.manifest.version },
            ],
            added: next.files.map((f) => f.path).sort(),
            removed: [],
            changed: [],
          };
    const impact = packImpact(next, await scanProjectTextFiles(this.#projectDir));
    this.#pendingUpgrades.set(id, {
      id,
      previewHash,
      pack: next,
      toSource,
      ...(current.pack !== undefined ? { oldPack: current.pack } : {}),
      wasEnabled: current.lock?.enabled ?? current.status === 'enabled',
      fromFingerprint: this.#fromFingerprint(registry, id),
    });
    return {
      id,
      fromVersion: current.version,
      toVersion: next.manifest.version,
      fromSource: current.source,
      toSource,
      diff,
      impact,
      previewHash,
      diagnostics: [
        packDiag(
          'PCK-W001',
          `bản nâng cấp '${id}@${next.manifest.version}' chưa có chữ ký PKI — kiểm diff/impact và nguồn file trước khi áp`,
        ),
      ],
    };
  }

  /** Áp nâng cấp đã preview, atomic + cập nhật lock + audit. */
  async upgradeApply(
    id: string,
    previewHash: string,
    ctx: AuthContext,
  ): Promise<PackDetailDto> {
    const pending = this.#pendingUpgrades.get(id);
    if (pending === undefined || pending.previewHash !== previewHash) {
      throw new PackError(
        'PCK-E010',
        `nâng cấp pack '${id}' chưa preview hoặc bản đã tráo sau preview (hash không khớp) — preview lại rồi mới áp`,
        409,
      );
    }
    const registry = await this.#registry();
    this.#assertLockWritable(registry);
    if (this.#fromFingerprint(registry, id) !== pending.fromFingerprint) {
      this.#pendingUpgrades.delete(id);
      throw new PackError(
        'PCK-E010',
        `pack '${id}' đã đổi trạng thái sau preview (bản hiện tại/lock khác lúc preview) — preview lại để diff/impact đúng trước khi áp`,
        409,
      );
    }
    if (pending.toSource === 'workspace') await this.#assertLibrariesOutsideProject();
    const next = pending.pack;
    let swappedProject = false;
    if (pending.toSource === 'workspace') {
      const { base, dest } = this.#destFor(next, 'workspace');
      this.#assertDestOutsideProject(dest);
      const existing = await lstat(dest).catch(() => null);
      if (existing === null) {
        await installPackFiles(next.files, base, dest);
      } else {
        const loaded = await loadPackDir(dest, this.#validateOpts());
        if (
          !loaded.ok ||
          loaded.pack.manifestHash !== next.manifestHash ||
          loaded.pack.sumsHash !== next.sumsHash
        ) {
          throw new PackError(
            'PCK-E008',
            `libraries/${id}/${next.manifest.version} đã tồn tại với nội dung khác bản preview — không ghi đè lặng`,
            409,
          );
        }
      }
    } else {
      const { base, dest } = this.#destFor(next, 'project');
      await swapPackDir(next.files, base, dest);
      swappedProject = true;
    }
    const pin: PackLockEntry = {
      id,
      version: next.manifest.version,
      source: pending.toSource,
      manifestHash: next.manifestHash,
      sumsHash: next.sumsHash,
      enabled: pending.wasEnabled,
    };
    try {
      await this.#writeLock({
        version: 1,
        packs: [...registry.lock.packs.filter((p) => p.id !== id), pin],
      });
    } catch (err) {
      // Lock ghi hỏng sau khi đã hoán đổi thư mục dự án: hoán đổi ngược
      // bản cũ để trạng thái đĩa + lock nhất quán như trước nâng cấp.
      if (swappedProject && pending.oldPack !== undefined) {
        const { base, dest } = this.#destFor(next, 'project');
        await swapPackDir(pending.oldPack.files, base, dest).catch(() => undefined);
      }
      throw err;
    }
    this.#pendingUpgrades.delete(id);
    this.#audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'packs.upgrade',
      entity: id,
      detail: {
        toVersion: next.manifest.version,
        toSource: pending.toSource,
        manifestHash: next.manifestHash,
        previewHash,
      },
    });
    return this.detail(id, ctx.role);
  }

  async projectFiles(): Promise<PackProjectFileDto[]> {
    return listProjectPackFiles(this.#projectDir);
  }

  /** Tạo pack zip từ file định nghĩa dự án đã chọn (loại secret cứng). */
  async create(
    input: {
      id: string;
      version: string;
      title: { vi: string; en: string };
      description?: { vi: string; en: string };
      files: string[];
    },
    ctx: AuthContext,
  ): Promise<{ filename: string; zip: Buffer }> {
    const files = [];
    for (const path of input.files) {
      // Helper chung @vcs/packs: realpath containment — symlink thư
      // mục cha trỏ ra ngoài/.vcs bị từ chối, không rò nội dung.
      files.push(await readProjectFileForCreate(this.#projectDir, path));
    }
    const created = createPackZip(
      {
        id: input.id,
        version: input.version,
        title: input.title,
        ...(input.description !== undefined ? { description: input.description } : {}),
        author: ctx.actor,
        files,
      },
      this.#validateOpts(),
    );
    this.#audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'packs.create',
      entity: input.id,
      detail: { version: input.version, files: input.files },
    });
    return { filename: `${input.id}-${input.version}.zip`, zip: created.zip };
  }
}
