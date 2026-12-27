# scripts/blender-crusher — nguồn dựng model twin crusher-sequence

Provenance: spike Blender headless 2026-12-27 (Blender 4.5.14 LTS
portable trên VM), đưa vào repo ở P6.6.4 (docs/plans/P6.6.4.md Q2=A).
Model synthetic minh họa topology AF01 → CR01 → BC01 → BC02 → BC03 →
BIN01 + FN01/OP01/ESTOP của `examples/crusher-sequence`; kích thước
không phải bản vẽ thiết bị thật (X-011 vẫn mở), không phải bằng chứng
FAT. Tốc độ quay trong twin.yaml là tốc độ hiển thị, không phải tốc độ
trục thật.

## File

- `parts.json` — thông số/checklist từng bộ phận (nguồn số liệu).
- `build.py` — script bpy dựng 26 node: node chuyển động là mesh riêng,
  origin đúng pivot tâm trục, object rotation = 0, hình học bake trong
  mesh (behavior rotate của VCS cộng góc vào base rotation nên quay
  đúng trục; trục Y Blender → trục Z glTF). Không bake keyframe chuyển
  động vào GLB — chuyển động do behavior VCS lái theo tag/simTime.
- `check_asset.py` — kiểm node đủ, pivot lệch ≤ 1 mm, rotation = 0,
  khe hở AABB theo danh sách điểm tựa `on` trong parts.json.

## Chạy lại (ngoài CI)

Blender KHÔNG vào CI: GLB đã commit
(`examples/crusher-sequence/twin/models/crusher-line.glb`, pin sha256
trong `examples/crusher-sequence/twin/twin.yaml`) là artifact được
gate bằng validator/test `@vcs/twin` hiện có. Dựng lại bằng Blender
khác phiên bản có thể lệch byte — khi đó cập nhật pin sha256 có chủ
đích trong cùng thay đổi, không tuyên bố tất định byte xuyên phiên
bản Blender.

```bash
blender -b --factory-startup --python-exit-code 1 --python build.py -- "$PWD/out" all
blender -b out/crusher-line.blend --python-exit-code 1 --python check_asset.py -- parts.json out/crusher-line.glb
```

Sau khi dựng lại: chép `out/crusher-line.glb` →
`examples/crusher-sequence/twin/models/crusher-line.glb`, cập nhật
`sha256` pin trong twin.yaml, chạy test twin crusher + Problems
golden crusher (0 error/30 warning) trước khi commit.
