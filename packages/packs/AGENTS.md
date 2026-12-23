# `@vcs/packs` (M6.5, P6.5.1)

- Data pack + Library Manager lõi (docs/specs/M6-webapp-spec.md/§11.4,
  plan docs/plans/P6.5.1.md): validate pack.yaml/SHA256SUMS strict, zip
  reader/writer tự viết chống traversal/ADS/duplicate/zip-bomb/header
  lệch, loader thư mục/zip, registry 3 nguồn ưu tiên
  dự án > workspace > built-in, lock ghim hash, diff/impact, tạo pack
  loại secret, 7 pack built-in nhúng.
- Chỉ import `schemas` (depcheck rule `packs-deps`, spec §3.1). SVG
  sanitizer strict của `@vcs/hmi` tiêm từ host (server/CLI) qua
  `ValidatePackOptions.sanitizeSvg`; pre-check thuần trong package vẫn
  từ chối script/handler/external ref/CSS-escape khi host quên tiêm.
- Chỉ data pack, không mã thực thi; chưa PKI — hash là mỏ neo duy nhất
  (docs/open-questions.md/OQ-662). Không marketplace/tải mạng.
