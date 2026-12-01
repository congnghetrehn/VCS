# `@vcs/comms` (M4)

- Modbus TCP tự cài codec + server bằng `node:net` (docs/specs/M4-comms-and-hmi-spec.md/§6); `modbus-serial` chỉ dùng trong test làm client độc lập (§13.2, §17 #5).
- Codec thuần (`modbus/codec.ts`): MBAP + PDU, FC 1,2,3,4,5,6,15,16 + exception 1–4; `FrameParser` tách/gộp stream TCP.
- Mã hóa kiểu × `byteOrder` (`modbus/encoding.ts`): ABCD = big-endian chuẩn; CDAB = đổi từng cặp word; BADC = đổi byte trong word; DCBA = đảo toàn bộ byte. String → `COM-E012`.
- `autoMap` tất định theo thứ tự catalog, liên tục, không căn chẵn; `map:` ghi đè, trùng/chồng → `COM-E011`; file khóa `comms/modbus-<id>.lock.yaml` giữ lỗ cho tag đã xóa.
- Server ghi tất-cả-hoặc-không (§6.4): unmapped → exception 2; read-only → `readOnlyException` (cấu hình); partial multi-word → exception 3; RANGE/TYPE → exception 3. `unitId` lạ → không trả lời (mặc định `ignore`).
- Ghi qua `TagBroker.write(..., 'gateway')` — KHÔNG ghi TagDB trực tiếp. Quyền ghi kiểm LIVE lúc ghi (CSV chỉ phản ánh owner mặc định lúc export).
- Package được dùng thời gian thật (AMENDMENTS B10): `Date.now`/`setTimeout` cho idle timeout/thống kê.
- *Hay sai:* quên `length` MBAP = 1 + PDU; bit LSB = địa chỉ nhỏ nhất; đọc một phần tag nhiều-word được phép, ghi một phần thì không.
