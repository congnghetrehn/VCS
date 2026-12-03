"""Probe S7 bằng python-snap7 — test interop P5.5 (test-only, không vào sản phẩm).
Dùng: python3 s7-interop-snap7.py <port>  (rack 0 slot 1, 127.0.0.1).
In JSON ra stdout: DB1/M/I/Q đọc được, CPU info/state, và M_Count sau khi ghi.
"""
import json
import sys

import snap7
from snap7.type import Areas
from snap7.util import get_dint, set_dint


def _text(raw: bytes) -> str:
    return raw.decode("ascii", "replace").rstrip("\x00").strip()


def main() -> int:
    port = int(sys.argv[1])
    client = snap7.client.Client()
    client.connect("127.0.0.1", 0, 1, port)
    try:
        db = list(client.db_read(1, 0, 4))
        m = list(client.read_area(Areas.MK, 0, 0, 4))
        i = list(client.read_area(Areas.PE, 0, 0, 4))
        q = list(client.read_area(Areas.PA, 0, 0, 4))
        info = client.get_cpu_info()
        state = client.get_cpu_state()
        # Ghi M_Count (MW2, DInt) = 70001 rồi đọc lại.
        buf = bytearray(4)
        set_dint(buf, 0, 70001)
        client.write_area(Areas.MK, 0, 2, buf)
        m2 = list(client.read_area(Areas.MK, 0, 2, 4))
        m_count = get_dint(bytearray(m2), 0)
        print(
            json.dumps(
                {
                    "db1": db,
                    "m": m,
                    "i": i,
                    "q": q,
                    "moduleTypeName": _text(info.ModuleTypeName),
                    "moduleName": _text(info.ModuleName),
                    "serialNumber": _text(info.SerialNumber),
                    "cpuState": state,
                    "mCountAfterWrite": m_count,
                }
            )
        )
        return 0
    finally:
        client.disconnect()


if __name__ == "__main__":
    raise SystemExit(main())
