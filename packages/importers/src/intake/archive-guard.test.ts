// Test archive guard (P6.8.1 commit 4): archive tổng hợp tự sinh.
import { mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { preflightArchive, prepareArchiveCopy } from './archive-guard.js';
import { buildZip } from './test-helpers.js';

describe('archive guard', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'vcs-intake-guard-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  async function write(name: string, data: Buffer): Promise<string> {
    const path = join(root, name);
    await writeFile(path, data);
    return path;
  }

  it('zip hợp lệ nhỏ qua, nhận diện theo nội dung không theo đuôi', async () => {
    const zip = buildZip([
      { name: 'Program blocks/Main.xml', data: Buffer.from('<Main/>') },
      { name: 'Tags.xml', data: Buffer.from('<Tags/>') },
    ]);
    for (const name of ['synthetic.zap21', 'renamed.zip', 'khong-duoi']) {
      const result = await preflightArchive(await write(name, zip));
      expect(result.ok, name).toBe(true);
      expect(result.entries).toHaveLength(2);
      expect(result.fileSha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('file không phải zip / cắt ngắn / rỗng / không tồn tại → mã rõ', async () => {
    const notZip = await preflightArchive(await write('a.zap21', Buffer.from('hello world')));
    expect(notZip.diagnostics[0]?.code).toBe('INTAKE-E005');
    const zip = buildZip([{ name: 'a.txt', data: Buffer.from('hello') }]);
    const truncated = await preflightArchive(
      await write('b.zap21', zip.subarray(0, Math.floor(zip.length / 2))),
    );
    expect(truncated.ok).toBe(false);
    expect(truncated.diagnostics[0]?.code).toBe('INTAKE-E005');
    const empty = await preflightArchive(await write('c.zap21', Buffer.alloc(0)));
    expect(empty.diagnostics[0]?.code).toBe('INTAKE-E005');
    const missing = await preflightArchive(join(root, 'khong-co.zap21'));
    expect(missing.diagnostics[0]?.code).toBe('INTAKE-E012');
    const dirResult = await preflightArchive(root);
    expect(dirResult.diagnostics[0]?.code).toBe('INTAKE-E012');
  });

  it('symlink đầu vào bị từ chối', async () => {
    const target = await write('real.zap21', buildZip([{ name: 'a.txt', data: Buffer.from('x') }]));
    const link = join(root, 'link.zap21');
    try {
      await symlink(target, link);
    } catch {
      return; // Windows không có quyền symlink: ca này CHƯA CHẠY tại máy đó.
    }
    const result = await preflightArchive(link);
    expect(result.diagnostics[0]?.code).toBe('INTAKE-E012');
  });

  it.each([
    ['traversal', [{ name: '../evil.txt', data: Buffer.from('x') }]],
    ['traversal lồng', [{ name: 'a/../../evil.txt', data: Buffer.from('x') }]],
    ['tuyệt đối', [{ name: '/etc/passwd', data: Buffer.from('x') }]],
    ['ổ Windows', [{ name: 'C:/evil.txt', data: Buffer.from('x') }]],
    ['backslash thoát', [{ name: 'a\\..\\evil.txt', data: Buffer.from('x') }]],
    ['đoạn chấm', [{ name: 'a/./b.txt', data: Buffer.from('x') }]],
    ['kết thúc chấm', [{ name: 'a./b.txt', data: Buffer.from('x') }]],
    [
      'trùng tên',
      [
        { name: 'a.txt', data: Buffer.from('x') },
        { name: 'a.txt', data: Buffer.from('y') },
      ],
    ],
    [
      'trùng hoa/thường',
      [
        { name: 'Tags.xml', data: Buffer.from('x') },
        { name: 'tags.XML', data: Buffer.from('y') },
      ],
    ],
    [
      'trùng chuẩn hóa Unicode NFC/NFD',
      [
        { name: 'caf\u00e9.txt', data: Buffer.from('x') },
        { name: 'cafe\u0301.txt', data: Buffer.from('y') },
      ],
    ],
    [
      'symlink entry',
      [{ name: 'link', data: Buffer.from('/etc/passwd'), externalAttrs: 0o120777 << 16 }],
    ],
    [
      'device entry',
      [{ name: 'dev', data: Buffer.alloc(0), externalAttrs: 0o020666 << 16 }],
    ],
    ['mã hóa', [{ name: 'a.txt', data: Buffer.from('x'), flags: 0x0801 }]],
    ['method lạ', [{ name: 'a.txt', data: Buffer.from('x'), method: 99 }]],
  ])('entry độc %s → INTAKE-E006', async (_label, entries) => {
    const result = await preflightArchive(await write('evil.zap21', buildZip(entries)));
    expect(result.ok).toBe(false);
    expect(result.diagnostics[0]?.code).toBe('INTAKE-E006');
  });

  it('zip bomb giả lập: tổng giải nén / tỉ lệ nén / số entry / kích thước file → INTAKE-E007', async () => {
    const bomb = buildZip([
      {
        name: 'bomb.bin',
        data: Buffer.from('x'.repeat(100)),
        method: 8,
        declaredCompressed: 100,
        declaredUncompressed: 500 * 1024 * 1024,
      },
    ]);
    // declaredCompressed lệch dữ liệu thật trong local sẽ tràn central:
    // guard bắt tỉ lệ/tổng trước khi kiểm local data end? Thứ tự hiện tại
    // kiểm tổng/tỉ lệ trước local — kỳ vọng E007.
    const bombResult = await preflightArchive(await write('bomb.zap21', bomb));
    expect(bombResult.diagnostics[0]?.code).toBe('INTAKE-E007');

    const many = buildZip(
      Array.from({ length: 5 }, (_, i) => ({ name: `f${String(i)}.txt`, data: Buffer.from('x') })),
    );
    const manyResult = await preflightArchive(await write('many.zip', many), { maxEntries: 3 });
    expect(manyResult.diagnostics[0]?.code).toBe('INTAKE-E007');

    const bigResult = await preflightArchive(await write('big.zip', many), { maxFileBytes: 10 });
    expect(bigResult.diagnostics[0]?.code).toBe('INTAKE-E007');

    const ratio = buildZip([
      {
        name: 'ratio.bin',
        data: Buffer.alloc(10_000),
        method: 8,
        declaredCompressed: 10_000,
        declaredUncompressed: 2 * 1024 * 1024,
      },
    ]);
    const ratioResult = await preflightArchive(await write('ratio.zip', ratio));
    expect(ratioResult.diagnostics[0]?.code).toBe('INTAKE-E007');
  });

  it('central directory hỏng (sửa signature) → INTAKE-E005', async () => {
    const zip = Buffer.from(buildZip([{ name: 'a.txt', data: Buffer.from('hello') }]));
    const centralAt = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    expect(centralAt).toBeGreaterThan(0);
    zip[centralAt + 2] = 0x09;
    const result = await preflightArchive(await write('corrupt.zip', zip));
    expect(result.diagnostics[0]?.code).toBe('INTAKE-E005');
  });

  it('bản sao chỉ-đọc tên ngẫu nhiên + cleanup dọn thư mục tạm', async () => {
    const zip = buildZip([{ name: 'a.txt', data: Buffer.from('hello') }]);
    const path = await write('synthetic.zap21', zip);
    const prepared = await prepareArchiveCopy(path, undefined, root);
    expect(prepared.copyPath).toBeDefined();
    expect(prepared.copyPath).not.toContain('synthetic');
    if (prepared.copyPath !== undefined && prepared.dir !== undefined) {
      expect(await readFile(prepared.copyPath)).toEqual(zip);
      if (process.platform !== 'win32') {
        const mode = (await stat(prepared.copyPath)).mode & 0o777;
        expect(mode & 0o222).toBe(0);
      }
      await prepared.cleanup();
      await expect(stat(prepared.dir)).rejects.toThrow();
    }
    // Gốc không đổi.
    expect(await readFile(path)).toEqual(zip);
  });

  it('preflight chặn thì không tạo thư mục tạm/bản sao', async () => {
    const path = await write(
      'evil.zap21',
      buildZip([{ name: '../evil.txt', data: Buffer.from('x') }]),
    );
    const prepared = await prepareArchiveCopy(path, undefined, root);
    expect(prepared.copyPath).toBeUndefined();
    expect(prepared.diagnostics[0]?.code).toBe('INTAKE-E006');
    await prepared.cleanup();
  });
});
