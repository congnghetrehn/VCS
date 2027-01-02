# Skill — Docs, tutorial, Help, kit học viên

Khi dùng: mọi task docs/tutorial/Help/kit/content M7/M8. Spec/AMENDMENTS thắng skill; skill chỉ dạy cách làm và kiểm chứng.

## Hai loại kit, không nhầm

- Kit khởi động lịch sử `docs/KIT.md` (chủ sản phẩm, M0–M5) ≠ kit học viên offline (webapp + tutorial Markdown/PDF + training-data + MANIFEST.yaml, `chay-crusher.bat`/`vcs.bat`).
- Link kit học viên luôn trỏ tutorial/training-data + runbook đóng kit, không trỏ `docs/KIT.md`.

## Nguồn sự thật

- Tutorial chương 0–21 + phụ lục A–G, coverage-matrix; Help vi/en parity **76/76 topic key** (không phải 99/99).
- Manifest training-data **17/17 fixture synthetic có nhãn**, waiver ghi rõ.
- Deep-link Help topic `tutorial` ↔ `docs/tutorial/README.md`, anchor chương trong PDF/Markdown cùng nguồn.
- Trạng thái/cổng lấy từ `docs/STATE.md` §1 và `docs/ROADMAP.md`, không ghi quá cổng đã ký hay quyết định duyệt-sau.

## Nhãn bằng chứng, không trộn

- **ĐÃ CHẠY** = lệnh + exit code + kết quả nguyên văn.
- **CHƯA CHẠY/NOT RUN** = lý do + ai gỡ.
- **SUY ĐOÁN** = cách kiểm chứng.
- Ảnh swiftshader/headless phải ghi nhãn, không thay GPU thật.
- Số Đi nhanh (Problems 0 error·30 warning, C&E 20/9/70, FAT 6/6·5/5, hash phụ lục F) chỉ khẳng định khi đo runtime trên exact head; lệch số thì báo nguyên văn, không sửa kỳ vọng.

## Đóng kit

Thứ tự: bản sao sạch exact head + frozen install → đo số runtime → rà chương nhóm gián tiếp → `check:tutorial` + parity 76/76 + manifest 17/17 → đóng gói + `--verify` unzip sạch + PDF → Windows thật `chay-crusher.bat` cổng 4170/`vcs.bat`/PDF/MANIFEST. `windowsVerified:true` chỉ sau Windows thật; trước đó ghi false + giới hạn.

## Checklist trước báo xong

- Diff chỉ file khai; link/anchor khớp slug heading thật, không đổi heading để sửa anchor.
- Help vi/en cùng số/mã/topic key.
- Không ghi quá cổng/duyệt-sau/`windowsVerified`.
- Dữ liệu synthetic có nhãn, không dữ liệu thật/khách hàng.
