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
  tia-export/         # P5.6 — vcs-tia-export (net48, chỉ-đọc, ĐÃ CÓ MÃ)
    VCS.TiaExport.Core/   # thuần C# 5: manifest schema v2/hash/CLI/lọc/đặt tên
    VCS.TiaExport/        # exe adapter Openness reflection, một binary một version
    VCS.TiaExport.Tests/  # xUnit net8.0, 46 test contract (không cần TIA)
```

## Trạng thái (P5.3 Bridge Agent + P5.6 tia-export ĐÃ CÓ MÃ)

Bridge Agent .NET Core + Fake đã viết ở P5.3 (nhánh `m5/p5.3-bridge-agent`):
`VCS.Bridge.Core` (VBP/1, hàng đợi lệnh, `IBackend`, auth HMAC, server TCP),
`VCS.Bridge.Fake` (bộ nhớ I/Q/M + tag symbolic + JSON logic DSL + lockstep giả),
`VCS.Bridge.Agent` (exe, `bridge-agent.json`, chọn backend, token HMAC),
`VCS.Bridge.Tests` (xUnit, 140 test net8.0). Backend PlcSim **chưa viết**
(D3 — P5.4, cần X-006 + T-002 V21 E8/E9); chạy `--backend plcsim` báo lỗi
rõ ràng + exit 2, không rơi về fake im lặng.

- Giao thức VBP/1 mà Bridge Agent nói đã có ở phía TypeScript:
  `packages/comms/src/plcsim/vbp.ts` + ADR docs/adr/0011-vbp-protocol.md
  (khung + JSON + nhị phân + HMAC) và ADR docs/adr/0012-bridge-agent-multitarget-fake-dsl.md
  (multi-target net48;net8.0 + Fake JSON logic DSL). Agent giả TS dùng để test chéo:
  `packages/comms/test/fixtures/fake-bridge-agent.ts`.
- Test chéo ngôn ngữ thật (BridgeClient TS ↔ agent .NET Fake):
  `tests/integration/bridge-agent-dotnet.test.ts` (7 test; bỏ qua khi không
  có `dotnet` — CI Windows luôn có nên chạy ở job integration-windows).
  Lỗi VBP/1 bắt được nhờ test này: sym list count / độ dài tên / độ dài
  String phải là **u16** (ADR 0011 đã ghi đúng; port .NET ban đầu dùng u32).
- Backend PlcSim **không viết từ trí nhớ**: chỉ khi có thư mục API PLCSIM
  Advanced V8.0 + xác nhận tên phương thức bulk-I/O (xem AMENDMENTS C3/C4,
  docs/open-questions.md/OQ-422).

## Build / test

```powershell
dotnet build tools/bridge-agent/VCS.Bridge.Agent/VCS.Bridge.Agent.csproj
dotnet test tools/bridge-agent/VCS.Bridge.Tests/VCS.Bridge.Tests.csproj
```

Yêu cầu .NET SDK trên Windows (net48, x64). Job CI Windows `dotnet-test`
chạy `dotnet test` (cả hai TFM net48 + net8.0) — xem docs/open-questions.md/OQ-426.
Trên Linux chỉ chạy được `-f net8.0` (net48 không có runtime .NET Framework);
VM dev Linux có một quirk loopback: socket dual-mode IPv6 của .NET bị
sandbox chuyển ra egress proxy — chạy `dotnet test` với
`DOTNET_SYSTEM_NET_DISABLEIPV6=true` (xem báo cáo P5.3).

## Luật

- **DLL Siemens và dữ liệu dự án TIA/SimaticML thật KHÔNG vào repo**
  (docs/AGENTS.md/§8). DLL chỉ nằm trên máy chạy TIA/PLCSIM thật.
- .NET ở đây là Windows-first: đường dẫn, build, test theo Windows;
  code TypeScript vẫn là công dân hạng nhất đa nền tảng.
- Mọi lời gọi API Siemens đi qua **một luồng chuyên trách** (hàng đợi lệnh,
  không song song) — xem M5 §5.

Exporter `tools/tia-export/` đã viết ở P5.6 (nhánh
`m5/p5.6-tia-export`, productize prototype T-003 v5 PASS 10/10 rig
V21): Core thuần C# 5 (`net48;net8.0`, 46 test xUnit net8) + exe
adapter Openness reflection net48, props riêng (không dùng chung
bridge-agent vì chuẩn C# 5 cho `csc.exe` trên máy không dotnet SDK).
Build không cần DLL Siemens; `build.bat` ra một
`vcs-tia-export-v21.exe` duy nhất (bản V19 build được, UNVERIFIED —
OQ-449). Hướng dẫn + checklist live T3: `docs/tia-export.md`.
