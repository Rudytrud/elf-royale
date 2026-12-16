"""Rigid-body 'mechanical' rig for non-humanoid props-as-characters (toy cannon): one body bone + optional
pivot, mechanical clips (rolling idle/walk, recoil attack, jolt hit, topple death, hop victory), LODs.
usage: python3 rig_rigid.py in.blend out.glb out.blend profile.json"""
import bpy, sys, json, math
from mathutils import Vector, Quaternion
src, out_glb, out_blend, prof_path = sys.argv[-4:]
P = json.load(open(prof_path))
bpy.ops.wm.open_mainfile(filepath=src)
body = bpy.data.objects[P.get("mesh", "RoyalElf")]
H = max((body.matrix_world @ v.co).z for v in body.data.vertices)
arm = bpy.data.armatures.new("Rig"); rig = bpy.data.objects.new("Rig", arm); bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT')
eb = arm.edit_bones
r = eb.new("root"); r.head = (0, 0, 0); r.tail = (0, 0, 0.1 * H); r.use_deform = False
b = eb.new("body"); b.head = (0, 0, 0); b.tail = (0, 0, 0.5 * H); b.parent = r
p = eb.new("prop.R"); p.head = (0, -0.3 * H, 0.5 * H); p.tail = (0, -0.3 * H, 0.56 * H); p.parent = b; p.use_deform = False
p2 = eb.new("prop.L"); p2.head = (0, 0, 0.8 * H); p2.tail = (0, 0, 0.86 * H); p2.parent = b; p2.use_deform = False
bpy.ops.object.mode_set(mode='OBJECT')
vg = body.vertex_groups.new(name="body"); vg.add(list(range(len(body.data.vertices))), 1.0, 'REPLACE')
body.parent = rig; am = body.modifiers.new("Armature", 'ARMATURE'); am.object = rig
def tri_count(o): return sum(len(q.vertices) - 2 for q in o.data.polygons)
body.name = "LOD0"; body.data.name = "LOD0"; lod_objs = [body]
for i, target in enumerate(P.get("lods", [20000, 6000, 2500])):
    if i == 0: o = body
    else:
        prev = lod_objs[-1]; o = prev.copy(); o.data = prev.data.copy(); o.name = f"LOD{i}"; o.data.name = f"LOD{i}"
        bpy.context.scene.collection.objects.link(o); o.parent = rig; lod_objs.append(o)
    rr = min(1.0, target / max(tri_count(o), 1))
    if rr < 0.97:
        bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = o; o.select_set(True)
        d = o.modifiers.new("dec", 'DECIMATE'); d.ratio = rr
        bpy.ops.object.modifier_move_to_index(modifier="dec", index=0); bpy.ops.object.modifier_apply(modifier="dec")
    print(f"[rig] LOD{i}: {tri_count(o)} tris")
TEX = P.get("tex", 1024)
for img in bpy.data.images:
    if img.size[0] > TEX: img.scale(TEX, TEX)
bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='POSE')
pb = rig.pose.bones; FPS = 30
for x in pb: x.rotation_mode = 'QUATERNION'
X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
actions = {}
def new_action(n):
    for x in pb: x.rotation_quaternion = Quaternion(); x.location = Vector()
    a = bpy.data.actions.new(n); rig.animation_data_create(); rig.animation_data.action = a; actions[n] = a
def key(bone, f, loc=(0, 0, 0), rot=()):
    q = Quaternion()
    for ax, d in rot: q = Quaternion(Vector(ax), math.radians(d)) @ q
    pb[bone].rotation_quaternion = q; pb[bone].keyframe_insert("rotation_quaternion", frame=f)
    pb[bone].location = Vector(loc) * H; pb[bone].keyframe_insert("location", frame=f)
# bone space: body bone's local Y = world up, local Z = world -Y (forward is -Y world = +Z local)
def idle():
    new_action("idle")
    for f in range(0, 61, 5):
        t = f / 60 * 2 * math.pi
        key("body", f, (0, 0.006 * (1 + math.sin(t)), 0), [(X, 1.0 * math.sin(t))])
def roll(name, L, amp):
    new_action(name)
    for f in range(0, L + 1, 2):
        t = f / L * 2 * math.pi
        key("body", f, (0, amp * abs(math.sin(t)), 0), [(X, 4 * math.sin(t)), (Z, 2 * math.sin(t / 2 * 2))])
def attack():
    new_action("attack")
    # aim up, fire (sharp recoil back + kick up), roll forward again
    for f, dz, dy, rx in [(0, 0, 0, 0), (5, 0, 0, -4), (7, -0.12, 0.03, -12), (10, -0.1, 0.02, -8), (18, -0.02, 0, -2), (24, 0, 0, 0)]:
        key("body", f, (0, dy, dz), [(X, rx)])
def hit():
    new_action("hit")
    for f, dz, rz in [(0, 0, 0), (3, -0.04, 6), (6, -0.02, -3), (12, 0, 0)]: key("body", f, (0, 0, dz), [(Z, rz)])
def death():
    new_action("death")
    for f, rz, dy in [(0, 0, 0), (6, -10, 0.04), (14, 60, 0.02), (22, 88, -0.05), (34, 90, -0.06)]: key("body", f, (0, dy, 0), [(Z, rz)])
def victory():
    new_action("victory")
    for f, dy, rx in [(0, 0, 0), (6, 0.12, -8), (12, 0, 0), (18, 0.1, 6), (24, 0, 0), (40, 0, 0)]: key("body", f, (0, dy, 0), [(X, rx)])
idle(); roll("walk", 24, 0.012); roll("run", 16, 0.02); attack(); hit(); death(); victory()
for a in actions.values():
    tr = rig.animation_data.nla_tracks.new(); tr.name = a.name; st = tr.strips.new(a.name, 0, a); st.name = a.name; a.use_fake_user = True
rig.animation_data.action = None
bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.wm.save_as_mainfile(filepath=out_blend)
bpy.ops.object.select_all(action='DESELECT'); rig.select_set(True)
for o in lod_objs: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', use_selection=True, export_animations=True, export_animation_mode='NLA_TRACKS', export_skins=True, export_image_format='WEBP')
print("[rig] exported", out_glb, list(actions))
