# build.py — spike dung model crusher line bang Blender headless (bpy).
# Chay: blender -b --factory-startup --python-exit-code 1 --python build.py -- <outdir> [still|anim|all]
# Nguyen tac (rut tu bai Claude+Blender, ap cho VCS):
#  - parts.json la thong so/checklist; script nay dung hinh hoc tu code, sua so = dung lai.
#  - Moi bo phan chuyen dong la 1 node mesh rieng, origin dung pivot (tam truc),
#    object rotation = 0, hinh hoc bake trong mesh -> behavior rotate cua VCS
#    (cong goc vao base rotation) quay dung truc. Truc Y Blender -> truc Z glTF.
#  - Khong bake keyframe chuyen dong vao GLB: chuyen dong do behavior VCS lai
#    theo tag/simTime. Animation o day chi de render preview kiem pivot.
#  - Kich thuoc synthetic minh hoa, khong phai ban ve thiet bi that (X-011).
import bpy
import json
import math
import os
import sys
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
MODE = argv[1] if len(argv) > 1 else "all"
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0

# ---------- vat lieu ----------
MATS = {}
def mat(name, rgb, rough=0.55, metal=0.15):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    MATS[name] = m
    return m

mat("concrete", (0.62, 0.64, 0.66), 0.9, 0.0)
mat("steel_blue", (0.13, 0.32, 0.48), 0.5, 0.25)
mat("steel_teal", (0.08, 0.42, 0.45), 0.5, 0.25)
mat("galv", (0.55, 0.60, 0.65), 0.45, 0.4)
mat("dark_steel", (0.16, 0.17, 0.19), 0.6, 0.3)
mat("belt", (0.05, 0.05, 0.06), 0.95, 0.0)
mat("safety_yellow", (0.95, 0.72, 0.08), 0.5, 0.1)
mat("rotor_orange", (0.85, 0.38, 0.10), 0.5, 0.3)
mat("motor_grey", (0.32, 0.36, 0.42), 0.5, 0.35)
mat("sand", (0.76, 0.62, 0.42), 1.0, 0.0)
mat("red", (0.80, 0.12, 0.10), 0.45, 0.1)
mat("white", (0.92, 0.93, 0.94), 0.6, 0.05)

# ---------- helper hinh hoc: object rotation luon 0, xoay bake vao mesh ----------
_counter = [0]
def _finish(obj, material, smooth=False):
    _counter[0] += 1
    obj.name = f"tmp_{_counter[0]:04d}"
    if material:
        obj.data.materials.append(MATS[material])
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    return obj

def box(center, size, material, rot_deg=None):
    bpy.ops.mesh.primitive_cube_add(location=center)
    o = bpy.context.object
    o.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if rot_deg:
        m = Matrix.Rotation(math.radians(rot_deg[2]), 4, "Z") @ \
            Matrix.Rotation(math.radians(rot_deg[1]), 4, "Y") @ \
            Matrix.Rotation(math.radians(rot_deg[0]), 4, "X")
        o.data.transform(m)
    return _finish(o, material)

def cyl(center, radius, depth, material, axis="Z", verts=28):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=center)
    o = bpy.context.object
    if axis == "Y":
        o.data.transform(Matrix.Rotation(math.radians(90), 4, "X"))
    elif axis == "X":
        o.data.transform(Matrix.Rotation(math.radians(90), 4, "Y"))
    return _finish(o, material, smooth=True)

def cone(center, r_bottom, r_top, depth, material, verts=28, rot_deg=None, scale_y=1.0):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r_bottom, radius2=r_top,
                                    depth=depth, location=center)
    o = bpy.context.object
    if scale_y != 1.0:
        o.scale.y = scale_y
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if rot_deg:
        m = Matrix.Rotation(math.radians(rot_deg[2]), 4, "Z") @ \
            Matrix.Rotation(math.radians(rot_deg[1]), 4, "Y") @ \
            Matrix.Rotation(math.radians(rot_deg[0]), 4, "X")
        o.data.transform(m)
    return _finish(o, material, smooth=(verts > 8))

def torus(center, major, minor, material, axis="Z"):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor,
                                     major_segments=36, minor_segments=10, location=center)
    o = bpy.context.object
    if axis == "Y":
        o.data.transform(Matrix.Rotation(math.radians(90), 4, "X"))
    return _finish(o, material, smooth=True)

def join_group(name, objs, pivot=(0, 0, 0), bevel=0.0):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.object
    o.name = name
    o.data.name = name + "_mesh"
    scene.cursor.location = pivot
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR", center="MEDIAN")
    if bevel > 0:
        mod = o.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(35)
    return o

def legs(objs, xs, ys, z_top, material="dark_steel", thick=0.14, z_bottom=0.0):
    for x in xs:
        for y in ys:
            objs.append(box((x, y, (z_top + z_bottom) / 2), (thick, thick, z_top - z_bottom), material))
    return objs

def roller(pivot, radius, width, material="dark_steel", marker=True):
    objs = [cyl(pivot, radius, width, material, axis="Y")]
    for sy in (-1, 1):
        objs.append(cyl((pivot[0], sy * (width / 2 + 0.05), pivot[2]), radius * 1.25, 0.08,
                        "safety_yellow", axis="Y"))
    if marker:  # thanh danh dau tren mat dau truc: thay ro chuyen dong quay
        objs.append(box((pivot[0] + radius * 0.55, -(width / 2 + 0.12), pivot[2]),
                        (radius * 1.1, 0.05, 0.09), "red"))
    objs.append(cyl(pivot, radius * 0.35, width + 0.5, "galv", axis="Y"))
    return objs

def motor(center, radius, depth, material="motor_grey"):
    """Dong co truc Y (mat truoc -Y), kem canh tan nhiet + hop dau day + chan."""
    objs = [cyl(center, radius, depth, material, axis="Y", verts=24)]
    for i in range(5):
        y = center[1] - depth / 2 + (i + 0.5) * depth / 5
        objs.append(cyl((center[0], y, center[2]), radius * 1.08, 0.05, "dark_steel", axis="Y", verts=24))
    objs.append(box((center[0], center[1], center[2] + radius + 0.14),
                    (radius * 0.9, depth * 0.45, 0.28), "dark_steel"))
    objs.append(cyl((center[0], center[1] - depth / 2 - 0.22, center[2]),
                    radius * 0.22, 0.45, "galv", axis="Y"))
    return objs

# ---------- nen ----------
join_group("Ground", [box((2.5, 0, -0.1), (24.5, 7.5, 0.2), "concrete")])

# ---------- AF01 apron feeder: x -7.5..-3.2, mat bang z 2.3 ----------
af = []
legs(af, [-7.2, -5.3, -3.5], [-0.75, 0.75], 1.95)
af.append(box((-5.35, 0, 2.02), (4.5, 1.7, 0.16), "steel_teal"))            # khung duoi
for sy in (-1, 1):                                                            # thanh ben
    af.append(box((-5.35, sy * 0.87, 2.5), (4.5, 0.1, 0.95), "steel_blue"))
for i in range(11):                                                           # thanh xich (slat)
    af.append(box((-7.3 + i * 0.4, 0, 2.34), (0.3, 1.62, 0.09), "dark_steel"))
af.append(box((-5.35, 0, 2.2), (4.3, 1.62, 0.06), "belt"))
join_group("AF01_Body", af, bevel=0.015)
join_group("AF01_Hopper", [
    cone((-6.7, 0, 3.70), 0.85, 1.55, 1.5, "galv", verts=4, rot_deg=(0, 0, 45), scale_y=0.72),
    box((-6.7, 0, 4.55), (2.3, 1.65, 0.1), "safety_yellow"),
], bevel=0.01)
join_group("AF01_RollerHead", roller((-3.35, 0, 2.15), 0.28, 1.7), pivot=(-3.35, 0, 2.15))
join_group("AF01_RollerTail", roller((-7.35, 0, 2.15), 0.28, 1.7), pivot=(-7.35, 0, 2.15))
join_group("AF01_Motor", motor((-3.35, 1.75, 2.15), 0.42, 1.0) +
           [box((-3.35, 1.75, 1.55), (0.9, 1.1, 0.35), "dark_steel")], bevel=0.015)

# ---------- CR01 crusher: tam x0, rotor pivot (0,0,2.6) truc Y ----------
fr = []
legs(fr, [-1.35, 1.35], [-0.95, 0.95], 1.25, thick=0.18)
fr.append(box((0, 0, 1.28), (3.1, 2.2, 0.14), "dark_steel"))
fr.append(box((0, 1.95, 0.55), (1.6, 1.5, 1.1), "concrete"))                  # be dong co
join_group("CR01_Frame", fr, bevel=0.015)

hs = []
hs.append(box((0, 1.02, 2.6), (3.0, 0.12, 2.8), "steel_blue"))                # thanh sau +Y
hs.append(box((0, -1.02, 1.62), (3.0, 0.12, 0.85), "steel_blue"))             # thanh truoc duoi (cutaway)
hs.append(box((0, -1.02, 3.72), (3.0, 0.12, 0.55), "steel_blue"))             # thanh truoc tren
for sx in (-1, 1):
    hs.append(box((sx * 1.5, 0, 2.6), (0.12, 2.15, 2.8), "steel_teal"))
hs.append(box((0, 0, 4.06), (3.1, 2.2, 0.12), "steel_blue"))                  # nap
hs.append(box((-1.15, 0, 4.45), (1.5, 1.5, 0.7), "galv"))                     # co cap lieu
hs.append(box((-2.35, 0, 3.62), (2.0, 1.35, 0.14), "galv", rot_deg=(0, 32, 0)))  # mang truot tu AF01
hs.append(cone((0.7, 0, 0.95), 0.42, 0.95, 0.75, "galv", verts=4, rot_deg=(0, 0, 45), scale_y=0.8))
hs.append(box((1.28, 1.45, 2.6), (0.55, 1.15, 1.7), "safety_yellow"))         # hop che dai
join_group("CR01_Housing", hs, bevel=0.02)

rotor = [cyl((0, 0, 2.6), 0.17, 2.9, "galv", axis="Y")]
for y in (-0.62, 0, 0.62):
    rotor.append(cyl((0, y, 2.6), 0.72, 0.13, "dark_steel", axis="Y", verts=32))
for i in range(6):                                                            # bua nghien
    a = math.radians(i * 60)
    cx, cz = 0.95 * math.sin(a), 2.6 + 0.95 * math.cos(a)
    rotor.append(box((cx, 0, cz), (0.30, 1.45, 0.20), "rotor_orange", rot_deg=(0, math.degrees(a), 0)))
    rotor.append(box((cx * 0.62, 0, 2.6 + (cz - 2.6) * 0.62), (0.12, 1.45, 0.62),
                     "dark_steel", rot_deg=(0, math.degrees(a), 0)))
join_group("CR01_Rotor", rotor, pivot=(0, 0, 2.6))
join_group("CR01_Motor", motor((0.35, 2.15, 2.15), 0.58, 1.5) +
           [box((0.35, 2.15, 1.30), (0.95, 1.25, 0.48), "dark_steel")], bevel=0.015)

# ---------- bang tai: ham dung chung ----------
def conveyor(name, tail, head, width=1.1):
    """tail/head = (x,z) tam con lan dau-cuoi; bang nghieng theo duong noi."""
    (x1, z1), (x2, z2) = tail, head
    length = math.hypot(x2 - x1, z2 - z1)
    ang = math.degrees(math.atan2(z2 - z1, x2 - x1))
    mid = ((x1 + x2) / 2, 0, (z1 + z2) / 2)
    objs = [box((mid[0], 0, mid[2] + 0.30), (length + 0.3, width, 0.07), "belt", rot_deg=(0, -ang, 0))]
    for sy in (-1, 1):
        objs.append(box((mid[0], sy * (width / 2 + 0.09), mid[2] + 0.32),
                        (length + 0.3, 0.08, 0.34), "steel_teal", rot_deg=(0, -ang, 0)))
    n = max(4, int(length / 0.55))
    for i in range(n + 1):                                                    # gan bang (cleat)
        t = i / n
        objs.append(box((x1 + (x2 - x1) * t, 0, z1 + (z2 - z1) * t + 0.37),
                        (0.09, width - 0.08, 0.07), "galv", rot_deg=(0, -ang, 0)))
    for i in range(1, n):                                                     # con lan do
        t = i / n
        objs.append(cyl((x1 + (x2 - x1) * t, 0, z1 + (z2 - z1) * t + 0.16),
                        0.09, width, "dark_steel", axis="Y", verts=16))
    for fx in (0.15, 0.55, 0.92):                                             # chan
        lx, lz = x1 + (x2 - x1) * fx, z1 + (z2 - z1) * fx + 0.1
        legs(objs, [lx], [-(width / 2 + 0.05), width / 2 + 0.05], lz, thick=0.12)
    join_group(name, objs, bevel=0.012)
    return ang

conveyor("BC01_Body", (2.0, 0.85), (6.2, 3.1))
join_group("BC01_RollerTail", roller((2.0, 0, 0.85), 0.26, 1.15), pivot=(2.0, 0, 0.85))
join_group("BC01_RollerHead", roller((6.2, 0, 3.1), 0.26, 1.15), pivot=(6.2, 0, 3.1))
join_group("BC01_Motor", motor((6.2, 1.35, 3.1), 0.36, 0.9) +
           [box((6.2, 1.35, 2.55), (0.8, 0.9, 0.3), "dark_steel")], bevel=0.015)

conveyor("BC02_Body", (6.55, 3.25), (9.2, 3.25))
join_group("BC02_RollerHead", roller((9.2, 0, 3.25), 0.26, 1.15), pivot=(9.2, 0, 3.25))

conveyor("BC03_Body", (9.5, 3.45), (11.9, 5.4))
join_group("BC03_RollerHead", roller((11.9, 0, 5.4), 0.26, 1.15), pivot=(11.9, 0, 5.4))

# ---------- BIN01 silo x13.2: khung vong + muc lieu nhin thay ----------
bin_objs = []
legs(bin_objs, [12.15, 14.25], [-1.05, 1.05], 2.45, thick=0.16)
bin_objs.append(cone((13.2, 0, 1.85), 0.32, 1.5, 1.2, "galv"))
bin_objs.append(cyl((13.2, 0, 0.95), 0.32, 0.65, "dark_steel", axis="Z"))
for z in (2.5, 3.7, 4.9, 6.0):
    bin_objs.append(torus((13.2, 0, z), 1.5, 0.055, "steel_blue"))
for i in range(8):
    a = math.radians(i * 45)
    bin_objs.append(box((13.2 + 1.5 * math.cos(a), 1.5 * math.sin(a), 4.25),
                        (0.09, 0.09, 3.55), "steel_blue"))
bin_objs.append(cone((13.2, 0, 6.45), 1.62, 0.22, 0.9, "steel_teal"))
bin_objs.append(box((12.15, 0, 5.95), (0.85, 0.95, 0.85), "galv"))            # hop nhan tu BC03
join_group("BIN01_Body", bin_objs, bevel=0.01)
level_h = 2.84                                                                # 80% cua 3.55
join_group("BIN01_Level", [
    cyl((13.2, 0, 2.45 + level_h / 2), 1.36, level_h, "sand", axis="Z", verts=32),
    cone((13.2, 0, 2.45 + level_h + 0.28), 1.36, 0.25, 0.56, "sand", verts=32),
], pivot=(13.2, 0, 2.45))
join_group("LSH01_Sensor", [box((11.62, -0.55, 5.15), (0.22, 0.3, 0.34), "safety_yellow")])
join_group("LSHH01_Sensor", [box((11.62, -0.55, 5.72), (0.22, 0.3, 0.34), "red")])

# ---------- FN01 quat hut bui sau CR01 ----------
fn = [cyl((-1.8, 2.62, 4.6), 0.88, 0.72, "steel_blue", axis="Y", verts=32),
      torus((-1.8, 2.22, 4.6), 0.62, 0.07, "safety_yellow", axis="Y"),
      box((-1.8, 2.62, 5.75), (0.55, 0.55, 0.9), "galv"),
      box((-1.15, 1.65, 4.35), (0.6, 1.5, 0.6), "galv")]
fn += motor((-1.8, 3.65, 4.6), 0.34, 0.85)
legs(fn, [-2.45, -1.15], [2.62], 3.85, thick=0.13)
join_group("FN01_Body", fn, bevel=0.015)
imp = [cyl((-1.8, 2.18, 4.6), 0.16, 0.3, "dark_steel", axis="Y")]
for i in range(8):
    a = math.radians(i * 45)
    imp.append(box((-1.8 + 0.42 * math.sin(a), 2.18, 4.6 + 0.42 * math.cos(a)),
                   (0.34, 0.06, 0.5), "rotor_orange", rot_deg=(0, math.degrees(a), 0)))
join_group("FN01_Impeller", imp, pivot=(-1.8, 2.18, 4.6))

# ---------- OP01 bom dau + ESTOP ----------
op = [box((2.9, 2.35, 0.42), (1.7, 1.0, 0.85), "steel_teal"),
      cyl((2.45, 2.35, 1.05), 0.26, 0.7, "dark_steel", axis="X", verts=20)]
op += motor((3.45, 2.35, 1.05), 0.3, 0.8)
join_group("OP01_Body", op, bevel=0.015)
join_group("ESTOP_Post", [
    cyl((-4.6, -2.3, 0.65), 0.05, 1.3, "dark_steel"),
    box((-4.6, -2.3, 1.42), (0.34, 0.22, 0.34), "safety_yellow"),
    cyl((-4.6, -2.3, 1.66), 0.11, 0.1, "red"),
])

# ---------- xuat GLB + .blend (truoc khi render/animate) ----------
for o in bpy.context.scene.objects:
    o.select_set(True)
glb_path = os.path.join(OUT, "crusher-line.glb")
bpy.ops.export_scene.gltf(filepath=glb_path, export_format="GLB", export_apply=True,
                          export_animations=False, export_cameras=False, export_lights=False,
                          export_materials="EXPORT", export_texcoords=False)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "crusher-line.blend"))
tris = 0
for o in bpy.context.scene.objects:
    if o.type == "MESH":
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
print(f"SPIKE_BUILD glb={glb_path} bytes={os.path.getsize(glb_path)} objects="
      f"{len(bpy.context.scene.objects)} triangles={tris}")

# ---------- render preview (Workbench, nhanh, mau vat lieu) ----------
def setup_render(res_x=1280, res_y=720):
    scene.render.engine = "CYCLES"  # VM khong GPU/EGL: Workbench/EEVEE abort, Cycles CPU
    scene.cycles.device = "CPU"
    scene.cycles.samples = 10
    scene.view_settings.view_transform = "Standard"
    scene.cycles.use_denoising = False
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("W")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.88, 0.91, 0.95, 1.0)
    bg.inputs[1].default_value = 0.85
    scene.world = world
    sun_data = bpy.data.lights.new("Sun", "SUN")
    sun_data.energy = 3.2
    sun = bpy.data.objects.new("Sun", sun_data)
    scene.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(52), math.radians(18), math.radians(-35))
    cam_data = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = (2.6, -27.5, 12.0)
    direction = Vector((2.6, 0, 2.7)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    cam_data.lens = 38
    scene.camera = cam

MOVING = ["AF01_RollerHead", "AF01_RollerTail", "CR01_Rotor", "BC01_RollerHead",
          "BC01_RollerTail", "BC02_RollerHead", "BC03_RollerHead", "FN01_Impeller"]

if MODE in ("still", "all"):
    setup_render()
    scene.render.filepath = os.path.join(OUT, "preview-still.png")
    bpy.ops.render.render(write_still=True)
    print("SPIKE_RENDER still done")

if MODE in ("anim", "all"):
    setup_render(960, 540)
    frames_dir = os.path.join(OUT, "frames")
    os.makedirs(frames_dir, exist_ok=True)
    n = 24
    for f in range(n):
        ang = 2 * math.pi * f / n
        for name in MOVING:
            bpy.data.objects[name].rotation_euler.y = ang
        bpy.data.objects["BIN01_Level"].scale.z = 1.0 + 0.05 * math.sin(ang)
        scene.render.filepath = os.path.join(frames_dir, f"f{f:03d}.png")
        bpy.ops.render.render(write_still=True)
    for name in MOVING:                                                       # tra ve trang thai xuat GLB
        bpy.data.objects[name].rotation_euler.y = 0.0
    bpy.data.objects["BIN01_Level"].scale.z = 1.0
    print(f"SPIKE_RENDER anim {n} frames done")
