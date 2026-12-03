# tools/ — Công cụ .NET (Windows) của VCS

Thư mục này chứa các công cụ .NET chạy trên Windows, ngoài workspace pnpm
(`pnpm-workspace.yaml` chỉ gồm `apps/*` + `packages/*`): build/test bằng
`dotnet`, không bằng pnpm. Xem docs/specs/M5-plcsim-s7-simaticml-spec.md/§4
+ docs/plans/M5-plan.md/§"Mới" cho danh sách đầy đủ.

## Bố cục (theo M5 plan)

```
tools/
  README.md           # file này
  bridge-agent/       # P5.3 — Bridge Agent .NET (net48, x64), nói VBP/1
    VCS.Bridge.Core/      # giao thức VBP/1, hàng đợi lệnh, IBackend
    VCS.Bridge.Agent/     # exe: bridge-agent.json, chọn backend, token HMAC
    VCS.Bridge.Fake/      # backend giả (bộ nhớ I/Q/M + tag symbolic + lockstep giả)
    VCS.Bridge.PlcSim/    # backend PLCSIM thật — CHƯA viết (xem C3/C4)
    VCS.Bridge.Tests/     # xUnit (≥ 40 test, gồm cross-language agent giả ↔ client TS)
    Directory.Build.props
  tia-export/         # P5.6 — vcs-tia-export (net48, chỉ-đọc)
    VCS.TiaExport/        # manifest chuẩn §8.3, build theo TiaVersion (V21 rồi V19)
    VCS.TiaExport.Tests/  # ≥ 15 test (manifest/exporter contract)
```

## Trạng thái (P5.1a, C8 — chỉ phần cấu trúc)

P5.1a chỉ tạo thư mục + file README này. **Chưa có mã .NET nào** — mã đầu
tiên (Bridge Agent Core + Fake) tới ở P5.3; `vcs-tia-export` tới ở P5.6.

- Giao thức VBP/1 mà Bridge Agent nói đã có ở phía TypeScript:
  `packages/comms/src/plcsim/vbp.ts` + ADR docs/adr/0011-vbp-protocol.md
  (khung + JSON + nhị phân + HMAC). Agent giả TS dùng để test chéo:
  `packages/comms/test/fixtures/fake-bridge-agent.ts`.
- Backend PlcSim **không viết từ trí nhớ**: chỉ khi có thư mục API PLCSIM
  Advanced V8.0 + xác nhận tên phương thức bulk-I/O (xem AMENDMENTS C3/C4,
  docs/open-questions.md/OQ-422).

## Build / test

```powershell
dotnet build tools/bridge-agent/VCS.Bridge.Agent/VCS.Bridge.Agent.csproj
dotnet test tools/bridge-agent/VCS.Bridge.Tests/VCS.Bridge.Tests.csproj
```

Yêu cầu .NET SDK trên Windows (net48, x64). Job CI Windows chạy
`dotnet test` được thêm ở P5.3 — khi mã .NET đầu tiên tồn tại (xem
docs/open-questions.md/OQ-426); job không có `.csproj` sẽ chỉ là stub
nên P5.1a chưa thêm.

## Luật

- **DLL Siemens và dữ liệu dự án TIA/SimaticML thật KHÔNG vào repo**
  (docs/AGENTS.md/§8). DLL chỉ nằm trên máy chạy TIA/PLCSIM thật.
- .NET ở đây là Windows-first: đường dẫn, build, test theo Windows;
  code TypeScript vẫn là công dân hạng nhất đa nền tảng.
- Mọi lời gọi API Siemens đi qua **một luồng chuyên trách** (hàng đợi lệnh,
  không song song) — xem M5 §5.
