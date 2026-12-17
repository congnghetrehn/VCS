# tools/tia-export — `vcs-tia-export` (P5.6)

## Mục lục

- [Bố cục](#bố-cục)
- [Build / test](#build--test)
- [Luật](#luật)

Xuất SimaticML **chỉ-đọc** từ TIA Portal bằng Openness (manifest
schema v2), productize từ prototype T-003 v5 đã PASS 10/10 trên rig
V21 thật. Hướng dẫn đầy đủ + checklist live T3: `docs/tia-export.md`.
Spec: docs/specs/M5-plcsim-s7-simaticml-spec.md/§8;
docs/specs/version-framework-spec.md/§5; plan: docs/plans/P5.6-plan.md.

## Bố cục

```text
tools/tia-export/
  Directory.Build.props      # riêng: C# 5, nullable/implicit usings tắt
  VCS.TiaExport.Core/        # thuần C# 5, net48;net8.0 — manifest/hash/CLI/lọc/đặt tên/mã thoát
  VCS.TiaExport/             # exe net48 x64 — adapter Openness (reflection) + Main
    VersionV21.cs            # hằng số V21 (đã chứng minh rig thật)
    VersionV19.cs            # hằng số V19 — UNVERIFIED (OQ-449), chỉ build khi define TIA_V19
  VCS.TiaExport.Tests/       # xUnit net8.0, chỉ tham chiếu Core (46 test contract)
  build.bat                  # csc.exe net48 C# 5 cho máy không dotnet SDK (CRLF)
```

## Build / test

```bat
build.bat          :: -> vcs-tia-export-v21.exe (một file, không cần DLL Siemens lúc build)
build.bat v19      :: -> vcs-tia-export-v19.exe (UNVERIFIED)
```

```powershell
dotnet build tools/tia-export/VCS.TiaExport -c Release
dotnet build tools/tia-export/VCS.TiaExport -c Release -p:TiaExportVersion=19
dotnet test tools/tia-export/VCS.TiaExport.Tests -f net8.0
```

Một binary một version (VF-5.1): version chọn lúc build bằng
`/define:TIA_V21|TIA_V19`; `--tia-version` lệch build → exit 2.
Core không chứa hằng số riêng version (VF-5.2, có test tĩnh grep).

## Luật

- Chỉ-đọc tuyệt đối: không Save/Import/Download/Compile
  (`--compile` chưa hỗ trợ, bị từ chối exit 2 — docs/OWNER-INBOX.md/D-015 quyết A 2026-12-17).
- Know-how protected: bỏ qua + `TIA-W010`, không bao giờ cố vượt.
- DLL Siemens và dữ liệu dự án thật **không** vào repo; DLL chỉ nằm
  trên máy chạy TIA, nạp lúc chạy qua `Assembly.LoadFile`
  (`TIA_PUBLICAPI_DIR` ghi đè thư mục).
- Chưa chứng minh thì lộ ra (skipped/warning/`[BIND]` fail loudly),
  không đoán tên API — bảng docs/plans/P5.6-plan.md/§5.
