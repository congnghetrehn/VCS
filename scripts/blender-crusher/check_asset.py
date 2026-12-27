# check_asset.py — kiem asset sau khi dung: node/pivot/rotation/khe ho/tam giac/GLB.
# Chay: blender -b out/crusher-line.blend --python-exit-code 1 --python check_asset.py -- parts.json out/crusher-line.glb
# Khe ho: AABB gap theo khai bao "on" (danh sach diem tua, ban sua loi script goc
# trong bai viet: moi bo phan khai du cac diem tua, khong chi mot).
import bpy
import json
import struct
import sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
parts = json.load(open(argv[0], encoding="utf-8"))["parts"]
glb_path = argv[1]
errors = []

def bbox(obj):
    pts = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    return [(min(p[i] for p in pts), max(p[i] for p in pts)) for i in range(3)]

def gap_mm(a, b):
    return max(max(x[0] - y[1], y[0] - x[1]) for x, y in zip(bbox(a), bbox(b))) * 1000

tris = 0
for p in parts:
    obj = bpy.data.objects.get(p["name"])
    if obj is None:
        errors.append(f"thieu node {p['name']}")
        continue
    rot = max(abs(v) for v in obj.rotation_euler)
    if rot > 1e-6:
        errors.append(f"{p['name']} rotation != 0 ({rot:.4f} rad) — behavior se lech truc")
    if p["kind"] == "moving":
        pivot = Vector(p["pivot"])
        err = (obj.location - pivot).length * 1000
        if err > 1.0:
            errors.append(f"{p['name']} origin lech pivot {err:.1f} mm")
    if obj.type == "MESH":
        obj.data.calc_loop_triangles()
        tris += len(obj.data.loop_triangles)
    for other in p.get("on", []):
        target = bpy.data.objects.get(other)
        if target is None:
            errors.append(f"{p['name']} khai on={other} khong ton tai")
            continue
        g = gap_mm(obj, target)
        status = "OK" if g <= 20 else "GAP"
        print(f"CHECK {status} {p['name']} -> {other}: gap {g:.1f} mm")
        if g > 20:
            errors.append(f"{p['name']} ho khoi {other} {g:.1f} mm")

# GLB: node du, khong extension nen (validator VCS tu choi Draco/meshopt/KTX2)
data = open(glb_path, "rb").read()
ln = struct.unpack("<I", data[12:16])[0]
gltf = json.loads(data[20:20 + ln])
node_names = {n.get("name") for n in gltf.get("nodes", [])}
missing = [p["name"] for p in parts if p["name"] not in node_names]
if missing:
    errors.append(f"GLB thieu node: {missing}")
ext = gltf.get("extensionsUsed", [])
if ext:
    errors.append(f"GLB co extensionsUsed {ext} — validator VCS co the tu choi")
rotated = [n["name"] for n in gltf.get("nodes", [])
           if any(abs(v) > 1e-6 for v in n.get("rotation", [0, 0, 0, 1])[:3])]
if rotated:
    errors.append(f"GLB node co rotation khac 0: {rotated}")

print(f"CHECK triangles={tris} glb_bytes={len(data)} nodes={len(node_names)} extensions={ext}")
if errors:
    for e in errors:
        print("CHECK_FAIL", e)
    sys.exit(1)
print("CHECK_PASS tat ca node/pivot/khe ho/GLB dat")
