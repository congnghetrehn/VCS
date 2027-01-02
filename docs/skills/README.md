# SKILLS — Sổ tay kỹ năng theo lĩnh vực

> Skill = **kiến thức cô đọng + quy trình + khuôn mẫu + lỗi hay gặp** cho một nhóm việc. Khác `AGENTS.md` (luật) và spec (yêu cầu): skill dạy **cách làm tốt**. Nạp skill **liên quan** theo bảng dưới (không nạp tất cả). Skill **không** thay spec: khi mâu thuẫn, spec/AMENDMENTS thắng; chỗ skill nói "mẫu minh họa" chỉ là gợi ý, không phải API có thật.

| Skill | Khi dùng | Prompt |
|---|---|---|
| [`SKILL-plc-simulation.md`](SKILL-plc-simulation.md) | Soft-PLC, bước mô phỏng, plant model, thuật toán thời gian/số học | P0.3–P0.4, P1.*, P2.1–P2.4, P3.3, P5.2 |
| [`SKILL-testing-and-verification.md`](SKILL-testing-and-verification.md) | Mọi prompt có test; đặc biệt golden tính tay, property, mutation, tất định | tất cả (đọc trước P0.3), nhấn mạnh P1.4–P1.5, P2.2, P2.4, P3.* |
| [`SKILL-tools-and-protocols.md`](SKILL-tools-and-protocols.md) | CLI, importer, generator, codec/ giao thức, server/client mạng, công cụ cầu nối | P0.2, P0.4, P2.5–P2.7, P3.2–P3.6, P4.2–P4.6, P5.1, P5.3, P5.5–P5.8 |
| [`SKILL-ui-pwa-hmi.md`](SKILL-ui-pwa-hmi.md) | Web UI, bảng thời gian thực, HMI/SVG designer, a11y, i18n, PWA | P0.6, P2.8, P3.8, P4.6–P4.8, P0.9 |
| [`SKILL-siemens-integration.md`](SKILL-siemens-integration.md) | PLCSIM Advanced, TIA Openness, SimaticML, S7comm, OPC UA node id — **quy trình "sự thật trước"** | P4.4, P5.* (bắt buộc) |
| [`SKILL-fat-and-reporting.md`](SKILL-fat-and-reporting.md) | Procedure/phiên/kết quả/punch/deviation/evidence/báo cáo FAT-SAT-loop-check, bất biến chỉ-thêm | P6.3.7–P6.3.10 (bắt buộc) |
| [`SKILL-process-modeling.md`](SKILL-process-modeling.md) | Process Model Kit, đồ thị khối, vòng đại số, đơn vị, seed, Equipment Model DSL + golden, giới hạn modelApproved/FAT | P6.5.2–P6.5.5 (bắt buộc) |
| [`SKILL-ux-ui-webapp.md`](SKILL-ux-ui-webapp.md) | UX/UI webapp: menu nhóm workflow, màu nhóm/token, phân cấp nút, icon lucide, contrast/touch, Help screenshot | P6.7.1 trở đi (mọi phase chạm `apps/web/src`) |
| [`SKILL-3d-twin.md`](SKILL-3d-twin.md) | 3D twin read-only, GLB/twin.yaml validator, binding node↔thiết bị/tag/alarm, ngân sách asset, fallback WebGL, giới hạn FAT | P6.6.1–P6.6.3 (bắt buộc) |
| [`SKILL-docs-tutorial-kit.md`](SKILL-docs-tutorial-kit.md) | Docs/tutorial/Help/kit học viên: parity Help 76/76, manifest 17/17, nhãn bằng chứng, phân biệt hai loại kit, đóng kit + Windows thật | mọi task docs/content/kit, P7.1/P7.2/P8.1 docs |

## Map phase M7/M8

| Skill | Phase M7/M8 |
|---|---|
| `SKILL-3d-twin.md` | P7.1/P7.2/P7.6 |
| `SKILL-process-modeling.md` | P7.2/P8.1 |
| `SKILL-ux-ui-webapp.md` | mọi phase chạm web |
| `SKILL-testing-and-verification.md` | mọi phase |
| `SKILL-siemens-integration.md` | P8.0c/G8.0a |
| `SKILL-fat-and-reporting.md` | P8.5/G8 |
| `SKILL-docs-tutorial-kit.md` | mọi task docs/content/kit + P7.1/P7.2/P8.1 docs |

Thêm: `docs/SPIKES.md` (các thử nghiệm nhỏ nên làm **trước** để giảm rủi ro) và `docs/facts/` (sổ sự thật về giao diện hãng — xem skill Siemens).

**Cách dùng trong prompt:** thêm dòng *"Nạp thêm: docs/agent/SOUL.md, docs/skills/SKILL-… (mục …)"* sau dòng "Đọc:". AI đọc skill **sau** spec và tự kiểm bằng checklist cuối skill trước khi báo xong.
