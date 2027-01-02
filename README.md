# Virtual Commissioning Studio (VCS)

Nền tảng web mô phỏng điều khiển công nghiệp trước commissioning: soft-PLC Siemens, plant model, test tự động từ I/O list + C&E, báo cáo FAT, OPC UA/Modbus/S7, HMI, twin 3D, training/fault rehearsal, kết nối PLCSIM Advanced. Local-first, on-prem.

**Trạng thái (2027-01-02):** Milestone M0–M6 đã ký 7/7 (M6 ký 2026-12-26, waiver/gap ghi rõ). M7 (thư viện phần tử 3D + template) và M8 (fault-injection + rehearsal) đang build: P7.0 signal-contract v1 + role registry r1.0 đã merge PR #236, a0 P8.0a đang mở PR #237, **chưa cổng G7/G8 nào đã ký**. Xem [`docs/STATE.md`](docs/STATE.md) và [`docs/ROADMAP.md`](docs/ROADMAP.md).

## Tài liệu

- Trạng thái: [`docs/STATE.md`](docs/STATE.md) · Lộ trình: [`docs/ROADMAP.md`](docs/ROADMAP.md) · Kế hoạch phase: [`docs/plans/README.md`](docs/plans/README.md)
- Tutorial: [`docs/tutorial/`](docs/tutorial/README.md) · Help trong app (`/help`)
- Kit khởi động lịch sử: [`docs/KIT.md`](docs/KIT.md)
- Kit học viên: [`docs/tutorial/`](docs/tutorial/README.md) + training-data + runbook đóng kit [`docs/plans/tutorial-recheck-runbook.md`](docs/plans/tutorial-recheck-runbook.md)
- Kiến trúc: [`docs/architecture.md`](docs/architecture.md) · Ngữ nghĩa: [`docs/semantics.md`](docs/semantics.md) · ADR: [`docs/adr/`](docs/adr/) (0001–0016) · Mã chẩn đoán: [`docs/diagnostics.md`](docs/diagnostics.md)
- Luật agent/người đóng góp: [`AGENTS.md`](AGENTS.md) · Việc chủ sản phẩm: [`docs/OWNER-INBOX.md`](docs/OWNER-INBOX.md)

## Cài đặt

Yêu cầu Node ≥22, pnpm 10.15.0.

```bash
pnpm install --frozen-lockfile
```

## Chạy

```bash
pnpm vcs serve examples/hello-tags
```

Mở http://127.0.0.1:4170. Headless: `pnpm vcs run examples/hello-tags --until 5s --hash`, `pnpm vcs validate examples/hello-tags`.

## Bảo mật cục bộ

Server mặc định bind 127.0.0.1, workspace nhiều dự án + AuthLite 4 vai trò; chỉ dùng máy cục bộ/mạng tin cậy. Không đưa dữ liệu khách hàng thật vào repo/công cụ AI khi chưa ẩn danh và được phép.

## Cấu trúc

- `apps/cli`, `apps/server`, `apps/web`
- `packages/`: schemas, kernel, project, expr, runtime-iec, comms, importers, plant, process, hmi, alarms, fat, testing, training, twin, analysis, report, store, packs, vendor-siemens, test-utils
- `docs/specs/` spec M0–M8; `examples/hello-tags`
