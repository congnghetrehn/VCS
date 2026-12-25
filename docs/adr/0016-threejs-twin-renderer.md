# ADR-0016: Three.js offline cho 3D twin read-only (chunk lazy, trần riêng)

## Mục lục

- [Bối cảnh](#bối-cảnh)
- [Các lựa chọn đã xem xét](#các-lựa-chọn-đã-xem-xét)
- [Quyết định](#quyết-định)
- [Hệ quả](#hệ-quả)

- **Trạng thái:** đã quyết — anh Tiến chốt A hết Q1–Q3 P6.6.1 ngày 2026-12-24 12:36 (docs/plans/P6.6.1.md)
- **Ngày:** 2026-12-24
- **Liên quan:** docs/specs/M6-webapp-spec.md/§12, §16 (ngân sách bundle); docs/skills/SKILL-3d-twin.md; guardrail Electron (chunk offline/CSP, renderer không Node)

## Bối cảnh

M6.6 cần renderer 3D cho twin read-only: nạp GLB tự chứa đã qua validator lõi (`@vcs/twin`, mã TWN-xxx), tô màu node theo tag/alarm, orbit/pick/hover, instancing thiết bị lặp, fallback list khi không WebGL. Ngân sách shell hiện hành ≤ 350 KB gzip (scripts/check-bundle.mjs) không chứa nổi thư viện 3D; rig/máy dự án offline nên cấm CDN/tải model mạng ngoài; CSP không nới.

## Các lựa chọn đã xem xét

- **Tự viết WebGL/WebGL2 trần:** không thêm dependency nhưng phải tự làm GLTF loader (accessor/material/texture/skin), orbit control, raycast, instancing, shadow — bề mặt lỗi lớn, trái nguyên tắc đơn giản thỏa spec; loại.
- **Three.js từ CDN:** vi phạm offline/CSP/Electron guardrail; loại.
- **Three.js bản mới nhất 0.188.0** (phát hành 2026-12-21, quan sát npm 2026-12-24): mới hơn 14 ngày theo AGENTS.md/§5 (dependency lớn/bản mới < 14 ngày cần ADR + thận trọng); loại ở phase này.
- **Babylon.js / PlayCanvas:** nặng hơn, hệ sinh thái GLB loader tương đương nhưng bundle lớn hơn Three.js cho nhu cầu read-only; không có lợi thế đo được; loại.

## Quyết định

- Thêm `three@0.187.0` (phát hành 2026-10-30, > 14 ngày) + `@types/three@0.187.0` (dev), ghim phiên bản chính xác, lockfile cập nhật; chỉ `apps/web` phụ thuộc, lõi `@vcs/twin` thuần không three.
- Renderer ở `apps/web/src/views/twin-scene.ts`, chỉ dynamic import từ TwinView khi scene tồn tại + WebGL khả dụng: chunk `twin-scene-*.js` lazy, vắng `twin/twin.yaml` thì không tải chunk 3D.
- Đo thật 2026-12-24 (vite build + scripts/check-bundle.mjs): shell index JS+CSS 304,5 KB gzip / trần 350 KB không đổi; chunk twin-scene 629,8 KB raw, 156,3 KB gzip. Trần riêng chunk 3D **200 KB gzip** ghi trong check-bundle (đỏ khi vượt, khi chunk lọt index.html, hoặc khi thiếu chunk — three lọt shell). Không nới trần shell.
- Chỉ import `three` + hai addon `GLTFLoader`, `OrbitControls`. Không decoder Draco/meshopt/KTX2 ở P6.6.1: validator lõi từ chối tường minh các extension đó (TWN-E003) thay vì render gần đúng; thêm decoder là quyết định riêng kèm test + ngân sách chunk.

## Hệ quả

- PWA precache thêm chunk twin-scene (~630 KB raw) để mở twin offline sau lần nạp đầu; tổng precache tăng tương ứng, vẫn dưới trần file 8 MiB hiện hành.
- Nâng version three sau này: kiểm tuổi bản phát hành ≥ 14 ngày, đo lại chunk, cập nhật trần nếu có căn cứ trong ADR bổ sung — không nới lặng để qua gate.
- Renderer chỉ quan sát: không đường ghi tag/journal/operator-log từ twin; lệnh thiết bị vẫn qua faceplate/HMI hiện có (confirm + audit riêng).
