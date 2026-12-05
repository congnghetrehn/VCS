// VersionSelector — thành phần duy nhất được phép chọn adapter theo version
// (docs/specs/version-framework-spec.md/§4, P5.1b).
// Hàm thuần: nhận yêu cầu + registry + môi trường đã phát hiện, trả về
// entry matrix khớp hoặc diagnostic. KHÔNG đọc file, KHÔNG tự chọn hộ
// (VF-4.3: phát hiện chỉ để hiển thị/kiểm tra, không để chọn hộ).

import { VER_CATALOG, diag, type Diagnostic } from '@vcs/schemas';
import {
  parseTiaVersion,
  plcsimApiMajor,
  tiaVersionsMatch,
  type ParsedTiaVersion,
  type RegistryEntry,
  type VersionRegistry,
} from './registry.js';

/** Yêu cầu chọn version (VF-4.1/4.2): trường `tiaVersion` trong cấu hình
 * controller, cờ CLI `--tia-version`, hoặc dropdown UI — cả ba đọc cùng
 * một selector này. Mọi trường đều optional có default (additive). */
export interface VersionRequest {
  /** Controller đang chọn (để diagnostic nêu đối tượng, VF-8.2). */
  controllerId?: string;
  /** Vendor, vd "siemens". Mặc định "siemens" (vendor duy nhất có adapter). */
  vendor?: string;
  /** TIA Portal yêu cầu: "21" | "V21" | "V21.0" | "19" ... Mặc định "21"
   * (VF-4.3). Bỏ trống = project cũ chưa ghi trường này → mặc định V21
   * kèm cảnh báo một lần (VF-4.4). */
  tiaVersion?: string;
  /** PLCSIM API yêu cầu: 6 | 8, hoặc "auto" (mặc định) = dò runtime đã
   * cài, chọn bản mới nhất mà matrix cho phép (VF-4.3). */
  plcsimApiVersion?: number | 'auto';
  /** Openness yêu cầu (chỉ khi exporter cần): "V19" | "V21" ... Bỏ trống
   * = lấy theo hàng matrix đã chọn. */
  opennessVersion?: string;
}

/** Môi trường đã phát hiện (VF-4.3): TIA đang chạy + các bản API đã cài
 * (đọc registry/thư mục `API\`). Chỉ để kiểm tra, không để chọn hộ. */
export interface DetectedEnvironment {
  /** Version TIA đang chạy (nếu có tiến trình TIA đang chạy). */
  tiaVersion?: string;
  /** Các bản PLCSIM API đã cài, vd [6, 8]. */
  plcsimApiVersions?: number[];
}

export type VersionSelection =
  | { ok: true; entry: RegistryEntry; warnings: string[] }
  | { ok: false; diagnostic: Diagnostic };

/** Ánh xạ mã VER-* (docs/specs/version-framework-spec.md/§8 — mã chốt
 * 2026-12-05, docs/open-questions.md/OQ-424 ĐÃ ĐÓNG):
 * - VER-E001: version/vendor yêu cầu không có trong registry, hoặc hàng
 *   matrix ở mức `planned` (đã biết, chưa có adapter).
 * - VER-E002: tổ hợp (tiaVersion, plcsimApiVersion, opennessVersion)
 *   rơi vào hàng `unsupported`, hoặc version phát hiện khác version cấu
 *   hình (VF-4.6/4.8). Hai version đã thấy đều nêu trong message.
 * VER-W001 (version mới hơn version đã biết) thuộc về importer
 * (P5.7/P5.8, file SimaticML) — selector này không phát. */
function verError(code: 'VER-E001' | 'VER-E002', message: string): Diagnostic {
  const info = VER_CATALOG.get(code);
  return diag(code, info?.severity ?? 'error', message, undefined, info?.hint);
}

function withController(req: VersionRequest, message: string): string {
  return req.controllerId === undefined ? message : `controller ${req.controllerId}: ${message}`;
}

function availableTiaVersions(rows: RegistryEntry[]): string {
  const majors = [...new Set(rows.map((e) => parseTiaVersion(e.tia)?.major).filter((m): m is number => m !== undefined))];
  return majors.sort((a, b) => a - b).join(', ');
}

function availablePlcsimVersions(rows: RegistryEntry[]): string {
  const versions = [...new Set(rows.map((e) => e.plcsim))];
  return versions.sort().join(', ');
}

/** Cảnh báo project cũ (VF-4.4): project chưa ghi `tiaVersion` chạy với
 * mặc định V21 — hiện ồn ào một lần (log + UI), không suy đoán version
 * từ tên file `.ap19`/`.ap21`. */
export function legacyProjectWarning(): string {
  return (
    'Project chưa ghi tiaVersion — đang chạy với mặc định V21. ' +
    'Nếu project TIA gốc là V19 thì đặt tiaVersion: "19".'
  );
}

export function selectVersion(
  req: VersionRequest,
  registry: VersionRegistry,
  detected?: DetectedEnvironment,
): VersionSelection {
  // 1. Vendor (VF-§2): vendor lạ → VER-E001.
  const vendor = req.vendor ?? 'siemens';
  const vendorRows = registry.entries.filter((e) => e.vendor === vendor);
  if (vendorRows.length === 0) {
    const known = [...new Set(registry.entries.map((e) => e.vendor))].sort().join(', ');
    return {
      ok: false,
      diagnostic: verError(
        'VER-E001',
        withController(
          req,
          `vendor "${vendor}" không hỗ trợ — các vendor có sẵn: ${known} — ` +
            'thêm vendor mới theo docs/specs/version-framework-spec.md/§9.2 (thêm mục registry + adapter).',
        ),
      ),
    };
  }

  // 2. TIA yêu cầu (VF-4.3/4.4): bỏ trống → mặc định V21 + cảnh báo
  // project cũ; sai dạng hoặc không có trong registry → VER-E001.
  const legacy = req.tiaVersion === undefined;
  const requestedTia: ParsedTiaVersion = legacy
    ? { major: 21 }
    : parseTiaVersion(req.tiaVersion ?? '') ?? { major: Number.NaN };
  if (Number.isNaN(requestedTia.major)) {
    return {
      ok: false,
      diagnostic: verError(
        'VER-E001',
        withController(
          req,
          `tiaVersion "${String(req.tiaVersion)}" sai định dạng — dùng "21", "V21", "V21.0" hoặc "19" (vd "V21").`,
        ),
      ),
    };
  }
  const tiaLabel = `V${String(requestedTia.major)}`;
  const tiaRows = vendorRows.filter((e) => {
    const rowTia = parseTiaVersion(e.tia);
    return rowTia !== undefined && tiaVersionsMatch(requestedTia, rowTia);
  });
  if (tiaRows.length === 0) {
    return {
      ok: false,
      diagnostic: verError(
        'VER-E001',
        withController(
          req,
          `tiaVersion "${String(req.tiaVersion)}" không hỗ trợ — các version TIA có sẵn: ${availableTiaVersions(vendorRows)} — ` +
            'đặt tiaVersion thành một version có sẵn, hoặc thêm version mới theo docs/specs/version-framework-spec.md/§9.1.',
        ),
      ),
    };
  }

  // 3. TIA đang chạy thắng version cấu hình cho thao tác attach (VF-4.8):
  // mismatch → VER-E002.
  if (detected?.tiaVersion !== undefined) {
    const running = parseTiaVersion(detected.tiaVersion);
    if (running !== undefined && running.major !== requestedTia.major) {
      return {
        ok: false,
        diagnostic: verError(
          'VER-E002',
          withController(
            req,
            `mismatch version: cấu hình yêu cầu TIA ${tiaLabel} nhưng TIA đang chạy là ${detected.tiaVersion} — ` +
              'đổi cấu hình về version TIA đang chạy, hoặc đóng TIA đang chạy rồi mở đúng version.',
          ),
        ),
      };
    }
  }

  // 4. PLCSIM API: explicit → đúng hàng đó; auto → bản mới nhất mà matrix
  // cho phép trong số runtime đã cài (VF-4.3); không có detected → hàng
  // primary của TIA đã chọn.
  const warnings: string[] = legacy ? [legacyProjectWarning()] : [];
  let entry: RegistryEntry | undefined;
  if (typeof req.plcsimApiVersion === 'number') {
    // Một cặp (tia, plcsim) có thể có nhiều hàng (hàng 1 và hàng 5 cùng
    // là V21 + API 8.0, chỉ khác Openness) — ưu tiên hàng primary rồi
    // supported, để thứ tự hàng trong YAML không đổi kết quả chọn.
    const pairs = tiaRows.filter((e) => plcsimApiMajor(e.plcsim) === req.plcsimApiVersion);
    const pair =
      pairs.find((e) => e.supportLevel === 'primary') ??
      pairs.find((e) => e.supportLevel === 'supported') ??
      pairs[0];
    if (pair === undefined) {
      return {
        ok: false,
        diagnostic: verError(
          'VER-E001',
          withController(
            req,
            `tổ hợp TIA ${tiaLabel} + PLCSIM API ${String(req.plcsimApiVersion)} không có trong matrix — ` +
              `các bản PLCSIM API có sẵn cho TIA ${tiaLabel}: ${availablePlcsimVersions(tiaRows)} — ` +
              'xem docs/compat-matrix.md.',
          ),
        ),
      };
    }
    if (pair.supportLevel === 'unsupported') {
      const supportedForTia = tiaRows.filter((e) => e.supportLevel === 'primary' || e.supportLevel === 'supported');
      const upgradeTo =
        supportedForTia.length > 0
          ? supportedForTia.map((e) => e.plcsimDetail).join(' hoặc ')
          : availablePlcsimVersions(tiaRows);
      return {
        ok: false,
        diagnostic: verError(
          'VER-E002',
          withController(
            req,
            `mismatch version: TIA ${tiaLabel} không chạy với PLCSIM API ${String(req.plcsimApiVersion)} ` +
              `(hàng matrix unsupported) — đổi PLCSIM lên ${upgradeTo} theo docs/compat-matrix.md, ` +
              'hoặc đổi tiaVersion cho khớp PLCSIM đã cài.',
          ),
        ),
      };
    }
    if (pair.supportLevel === 'planned') {
      return {
        ok: false,
        diagnostic: verError(
          'VER-E001',
          withController(
            req,
            `tổ hợp TIA ${tiaLabel} + PLCSIM API ${String(req.plcsimApiVersion)} đang ở mức planned — ` +
              'chưa có adapter (cần đo T-002 nhánh V21 trước khi dùng) — ' +
              `dùng PLCSIM API ${availablePlcsimVersions(tiaRows.filter((e) => e.supportLevel === 'primary' || e.supportLevel === 'supported'))} cho TIA ${tiaLabel}, ` +
              'hoặc đo xong rồi đổi planned → supported theo docs/specs/version-framework-spec.md/§9.1.',
          ),
        ),
      };
    }
    entry = pair;
  } else {
    const usable = tiaRows.filter((e) => e.supportLevel === 'primary' || e.supportLevel === 'supported');
    const detectedApis = detected?.plcsimApiVersions ?? [];
    if (detectedApis.length > 0) {
      const picked = usable
        .filter((e) => detectedApis.includes(plcsimApiMajor(e.plcsim)))
        .sort((a, b) => plcsimApiMajor(b.plcsim) - plcsimApiMajor(a.plcsim))[0];
      if (picked !== undefined) {
        entry = picked;
      } else {
        const matching = tiaRows.filter((e) => detectedApis.includes(plcsimApiMajor(e.plcsim)));
        if (matching.some((e) => e.supportLevel === 'unsupported')) {
          return {
            ok: false,
            diagnostic: verError(
              'VER-E002',
              withController(
                req,
                `mismatch version: máy chỉ cài PLCSIM API ${detectedApis.join(', ')} nhưng TIA ${tiaLabel} cần ` +
                  `${usable.map((e) => e.plcsimDetail).join(' hoặc ')} — nâng cấp PLCSIM theo docs/compat-matrix.md.`,
              ),
            ),
          };
        }
        if (matching.some((e) => e.supportLevel === 'planned')) {
          return {
            ok: false,
            diagnostic: verError(
              'VER-E001',
              withController(
                req,
                `tổ hợp TIA ${tiaLabel} + PLCSIM API ${detectedApis.join(', ')} đang ở mức planned — ` +
                  'chưa có adapter (cần đo T-002 nhánh V21 trước khi dùng) — ' +
                  `dùng PLCSIM API ${availablePlcsimVersions(usable)} cho TIA ${tiaLabel}.`,
              ),
            ),
          };
        }
        return {
          ok: false,
          diagnostic: verError(
            'VER-E001',
            withController(
              req,
              `PLCSIM API ${detectedApis.join(', ')} không có trong matrix cho TIA ${tiaLabel} — ` +
                `các bản PLCSIM API có sẵn: ${availablePlcsimVersions(tiaRows)} — xem docs/compat-matrix.md.`,
            ),
          ),
        };
      }
    } else {
      // Không có thông tin runtime đã cài: ưu tiên hàng primary.
      entry =
        usable.find((e) => e.supportLevel === 'primary') ??
        usable.sort((a, b) => plcsimApiMajor(b.plcsim) - plcsimApiMajor(a.plcsim))[0];
      if (entry === undefined) {
        return {
          ok: false,
          diagnostic: verError(
            'VER-E001',
            withController(
              req,
              `không có tổ hợp nào được hỗ trợ cho TIA ${tiaLabel} — ` +
                'xem docs/compat-matrix.md.',
            ),
          ),
        };
      }
    }
  }

  // 5. Openness (VF-3.4 hàng 5): exporter V19 không chạy trên TIA V21.
  if (req.opennessVersion !== undefined) {
    const requestedOpenness = parseTiaVersion(req.opennessVersion);
    if (requestedOpenness === undefined) {
      return {
        ok: false,
        diagnostic: verError(
          'VER-E001',
          withController(
            req,
            `opennessVersion "${req.opennessVersion}" sai định dạng — dùng "V21" hoặc "V19".`,
          ),
        ),
      };
    }
    const rowOpenness = parseTiaVersion(entry.openness);
    if (rowOpenness !== undefined && !tiaVersionsMatch(requestedOpenness, rowOpenness)) {
      return {
        ok: false,
        diagnostic: verError(
          'VER-E002',
          withController(
            req,
            `mismatch version: exporter Openness ${req.opennessVersion} không chạy trên TIA ${tiaLabel} ` +
              `(hàng matrix dùng Openness ${entry.openness}) — build exporter ${entry.openness} ` +
              'theo docs/specs/version-framework-spec.md/§5.2.',
          ),
        ),
      };
    }
  }

  return { ok: true, entry, warnings };
}
