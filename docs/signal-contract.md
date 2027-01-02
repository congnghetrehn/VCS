# Signal contract v1 + role registry r1.0 (P7.0)

Nguồn duy nhất: `@vcs/schemas` (`packages/schemas/src/signal-contract.ts`,
fixture synthetic ở `signal-fixtures.ts`). Spec: M7 §5 + Phụ lục A;
plan: `docs/plans/P7.0.md`, `docs/plans/P7.0-BUILD.md`.

- **Registry:** `ROLE_REGISTRY_R1` (`registryVersion: 1.0.0`, tách khỏi
  `schemaVersion`). Role ID namespaced (`motor.runFeedback`), healthy
  role riêng (D3), namespace đa loại dự án dành sẵn chưa có ID (D10).
  Thêm role = tăng minor, chỉ registry core; đổi nghĩa ID đã phát
  hành bị cấm (ID mới + deprecated/replacedBy, D2, `SIG-E015`).
- **Ánh xạ M2:** `MODEL_ROLE_MAP` / `semanticRoleFor(model, localRole)`;
  plant giữ `RoleDef` M2, không đổi tên trong `equipment.yaml`; model
  tổng quát (`analog_sensor.raw`, `switch_di.di`) → `unclassified`.
  `valve.fault` là fault-positive trên code hiện hành
  (`faultNC` mặc định false) → `valve.faultActive`.
- **Contract v1 đóng băng cứng:** strict, `schemaVersion: 1`; thêm
  trường phải tăng version + migration (`migrateSignalContract`);
  extension `mustUnderstand: false` bỏ qua có ghi nhận,
  `mustUnderstand: true` chưa biết → `SIG-E013`. Không `invert` ở
  contract/binding — polarity giữ tham số model M2.
- **Analog:** engineering {type, unit, range} + conversion
  identity|linear tường minh + provenance bắt buộc. Converter thuần
  `decodeSignal`/`encodeSignal`: không clamp/extrapolate phía tiêu
  thụ, rounding `Math.round` trùng adapter M2 trong dải; raw
  over-range → `SIG-E009`. Identity lệch range (AF01-like) →
  `SIG-E008`. Golden: raw 0/13824/27648 → 0/5/10 bar.
- **Quality/source:** quality `good|bad|uncertain` (M0), `forced` là
  cờ riêng trong `SignalObservation`. Một primary writer theo
  direction; scene chỉ seed; generator/injector cần capability
  tường minh (`validateSignalSources`). Arbiter runtime thuộc M8.
- **State:** `unknown|stopped|starting|running|stopping|fault`;
  `resolveSignalState` — fault usable → fault, required
  thiếu/bad/uncertain/forced-không-cho-phép → unknown, không rule
  khớp → unknown. `MODEL_STATE_MAP` ánh xạ state nội bộ M2.
- **Element assembly (A3):** chỉ identity/machineClass/behavior/
  mapping + part/sub-slot; nameplate/LOTO/checklist thuộc P7.5 và bị
  strict từ chối ở v1 này. Element v1 đầy đủ đóng băng cuối P7.1.
- **Diagnostics:** `SIG-E001…E015`, `SIG-W002` trong
  `docs/diagnostics.md` (sinh từ catalog, không sửa tay).
