"""Auto-rig + animate a cleaned, normalized biped (feet z=0, height 1, facing -Y).
usage: python3 rig_biped.py in.blend out.glb out.blend profile.json
Skeleton is fitted from mesh landmarks; weights by bone-heat on a voxel proxy,
transferred to the render mesh. Animations are keyframed with per-character style."""
import bpy, bmesh, sys, json, math
import numpy as np
from mathutils import Vector, Quaternion, Matrix

src, out_glb, out_blend, prof_path = sys.argv[-4:]
P = json.load(open(prof_path))
bpy.ops.wm.open_mainfile(filepath=src)
body = bpy.data.objects[P.get("mesh", "RoyalElf")]
bpy.context.view_layer.objects.active = body
mw = body.matrix_world
# consistent outward winding (generated meshes mix orientations; three.js culls back faces)
bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); bpy.context.view_layer.objects.active = body
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.normals_make_consistent(inside=False)
bpy.ops.object.mode_set(mode='OBJECT')
V = np.array([tuple(mw @ v.co) for v in body.data.vertices])
H = V[:, 2].max()

# ---------- landmark detection ----------
def band(z0, z1):
    return V[(V[:, 2] >= z0 * H) & (V[:, 2] < z1 * H)]

feet = band(0.0, 0.06)
footL = feet[feet[:, 0] > 0].mean(0) if (feet[:, 0] > 0).any() else Vector((0.08, 0, 0.02))
footR = feet[feet[:, 0] < 0].mean(0) if (feet[:, 0] < 0).any() else Vector((-0.08, 0, 0.02))

# crotch: lowest z (above feet) of vertices near x=0 in the lower body
center = V[(np.abs(V[:, 0]) < 0.015 * H) & (V[:, 2] > 0.06 * H) & (V[:, 2] < 0.6 * H)]
crotch_z = center[:, 2].min() if len(center) else 0.3 * H
crotch_z = float(np.clip(crotch_z, 0.15 * H, 0.45 * H))

# hands: extreme |x| vertices between crotch and just below the shoulders (excludes hats/pompoms/ears)
_sz = P.get("shoulder_z", 0.55); _sz = _sz * H if _sz < 2 else _sz
mid = V[(V[:, 2] > crotch_z * 0.6) & (V[:, 2] < _sz - 0.06 * H) & (np.abs(V[:, 1]) < 0.2 * H)]
def hand(sign):
    s = mid[mid[:, 0] * sign > 0]
    ext = (s[:, 0] * sign).max()
    tip = s[(s[:, 0] * sign) > ext - 0.05 * H]
    return tip.mean(0)
handL, handR = hand(1), hand(-1)

# torso half width at waist (just above crotch)
waist = V[(V[:, 2] > crotch_z + 0.03 * H) & (V[:, 2] < crotch_z + 0.08 * H)]
torso_hw = np.percentile(np.abs(waist[:, 0]), 90) if len(waist) else 0.12 * H

shoulder_z = P.get("shoulder_z", None)
if shoulder_z is None:
    # highest z where body is still wide (arm root) below the head start ratio
    shoulder_z = crotch_z + (P.get("torso_ratio", 0.55)) * (H - crotch_z) * 0.5
shoulder_z = float(shoulder_z) * (H if shoulder_z < 2 else 1)
neck_z = shoulder_z + P.get("neck_len", 0.04) * H
head_top = H * P.get("head_top", 0.82)

hips = Vector((0, 0, crotch_z + 0.03 * H))
chest = Vector((0, 0, (hips.z + shoulder_z) / 2))
neck = Vector((0, 0, neck_z))
sh_x = P["shoulder_x"] * H if "shoulder_x" in P else torso_hw * P.get("shoulder_width", 1.1)
shL = Vector((sh_x, 0, shoulder_z - 0.02 * H)); shR = Vector((-sh_x, 0, shoulder_z - 0.02 * H))
hL = Vector(handL); hR = Vector(handR)
elbL = shL.lerp(hL, 0.5) + Vector((0, 0.02 * H, 0)); elbR = shR.lerp(hR, 0.5) + Vector((0, 0.02 * H, 0))
thL = Vector((max(0.05 * H, abs(footL[0]) * 0.8), 0, crotch_z)); thR = Vector((-thL.x, 0, crotch_z))
ankL = Vector((footL[0], footL[1] + 0.01 * H, 0.05 * H)); ankR = Vector((footR[0], footR[1] + 0.01 * H, 0.05 * H))
knL = thL.lerp(ankL, 0.5) + Vector((0, -0.015 * H, 0)); knR = thR.lerp(ankR, 0.5) + Vector((0, -0.015 * H, 0))
toeL = ankL + Vector((0, -0.07 * H, -0.04 * H)); toeR = ankR + Vector((0, -0.07 * H, -0.04 * H))
print("[rig] H=%.3f crotch=%.3f shoulder=%.3f handL=%s handR=%s" % (H, crotch_z, shoulder_z, hL, hR))

# ---------- armature ----------
arm = bpy.data.armatures.new("Rig"); rig = bpy.data.objects.new("Rig", arm)
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.edit_bones
def bone(name, head, tail, parent=None, connect=False, roll=0.0, deform=True):
    b = eb.new(name); b.head = head; b.tail = tail; b.roll = roll; b.use_deform = deform
    if parent: b.parent = eb[parent]; b.use_connect = connect
    return b
bone("root", Vector((0, 0, 0)), Vector((0, 0, 0.1 * H)), deform=False)
bone("hips", hips, chest, "root")
bone("spine", chest, Vector((0, 0, shoulder_z)), "hips", True)
bone("neck", Vector((0, 0, shoulder_z)), neck, "spine", True)
bone("head", neck, Vector((0, 0, head_top)), "neck", True)
if P.get("hat", True):
    hat0 = Vector((0, 0.0, head_top)); hat1 = Vector(P.get("hat_tip", (0.18 * H, 0.04 * H, 0.95 * H)))
    bone("hat1", hat0, hat0.lerp(hat1, 0.5), "head")
    bone("hat2", hat0.lerp(hat1, 0.5), hat1, "hat1", True)
for s, sh, el, hd, th, kn, an, to in (("L", shL, elbL, hL, thL, knL, ankL, toeL), ("R", shR, elbR, hR, thR, knR, ankR, toeR)):
    bone(f"clav.{s}", Vector((0, 0, shoulder_z - 0.02 * H)), sh, "spine")
    bone(f"upper_arm.{s}", sh, el, f"clav.{s}", True)
    bone(f"forearm.{s}", el, hd, f"upper_arm.{s}", True)
    hd_tip = hd + (hd - el).normalized() * 0.05 * H
    bone(f"hand.{s}", hd, hd_tip, f"forearm.{s}", True)
    bone(f"prop.{s}", hd, hd + Vector((0, 0, 0.06 * H)), f"hand.{s}", deform=False)
    if not P.get("legless"):  # snowman: no legs, the base is part of the hips
        bone(f"thigh.{s}", th, kn, "hips")
        bone(f"shin.{s}", kn, an, f"thigh.{s}", True)
        bone(f"foot.{s}", an, to, f"shin.{s}", True)
bpy.ops.object.mode_set(mode='OBJECT')

# ---------- skin weights: diffusion ("bone heat") on a voxel proxy, transferred to body ----------
import scipy.sparse as sp, scipy.sparse.linalg as spla
from scipy.spatial import cKDTree
proxy = body.copy(); proxy.data = body.data.copy(); proxy.name = "proxy"
bpy.context.scene.collection.objects.link(proxy)
for m in list(proxy.modifiers): proxy.modifiers.remove(m)
rm = proxy.modifiers.new("vox", 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = P.get("voxel", 0.012) * H
bpy.context.view_layer.objects.active = proxy
bpy.ops.object.select_all(action='DESELECT'); proxy.select_set(True)
bpy.ops.object.modifier_apply(modifier="vox")
pm = proxy.data; PV = np.array([tuple(proxy.matrix_world @ v.co) for v in pm.vertices]); n = len(PV)
E = np.array([tuple(e.vertices) for e in pm.edges])
w = 1.0 / np.maximum(np.linalg.norm(PV[E[:, 0]] - PV[E[:, 1]], axis=1), 1e-6)
A = sp.coo_matrix((np.r_[w, w], (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), shape=(n, n)).tocsr()
Lap = sp.diags(np.asarray(A.sum(1)).ravel()) - A
deform = [b for b in arm.bones if b.use_deform]
def segd(Pts, a, b):
    ab = b - a; t = np.clip(((Pts - a) @ ab) / max(ab @ ab, 1e-12), 0, 1)
    return np.linalg.norm(Pts - (a + t[:, None] * ab), axis=1)
D = np.stack([segd(PV, np.array(b.head_local), np.array(b.tail_local)) for b in deform], 1)
nearest = D.argmin(1); dmin = D.min(1)
# heat equation: (Lap + c*diag(1/d^2)) w_j = c*(nearest==j)/d^2   (Baran & Popovic 2007)
c = 1.0 * (np.median(w) ** 2) * 0.02
hdiag = c / np.maximum(dmin, 0.004 * H) ** 2
M = (Lap + sp.diags(hdiag)).tocsc()
solve = spla.factorized(M)
W = np.zeros((n, len(deform)))
for j in range(len(deform)):
    W[:, j] = solve(hdiag * (nearest == j))
W = np.clip(W, 0, None)
# keep top-4, normalize
idx = np.argsort(-W, 1)[:, 4:]
np.put_along_axis(W, idx, 0, 1)
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
# transfer to render mesh by inverse-distance over 4 nearest proxy verts
tree = cKDTree(PV); dd, ii = tree.query(V, k=4)
iw = 1.0 / np.maximum(dd, 1e-6); iw /= iw.sum(1, keepdims=True)
BW = (W[ii] * iw[:, :, None]).sum(1)
# per-bone spatial masks (e.g. hat bones may only move the floppy hat, never the forehead/hair)
for bname, m in P.get("bone_masks", {}).items():
    j = next((k for k, b in enumerate(deform) if b.name == bname), None)
    if j is None: continue
    ok = np.ones(len(V), bool)
    if "zmin" in m: ok &= V[:, 2] >= m["zmin"] * H
    if "xmin" in m: ok &= V[:, 0] * np.sign(m["xmin"]) >= abs(m["xmin"]) * H
    if "ymax" in m: ok &= V[:, 1] <= m["ymax"] * H
    moved = BW[:, j] * (~ok)
    BW[:, j] *= ok
    # give the removed influence back to the parent region bone (head by default)
    pj = next((k for k, b in enumerate(deform) if b.name == m.get("to", "head")), None)
    if pj is not None: BW[:, pj] += moved
idx = np.argsort(-BW, 1)[:, 4:]; np.put_along_axis(BW, idx, 0, 1)
BW /= np.maximum(BW.sum(1, keepdims=True), 1e-9)
bpy.data.objects.remove(proxy, do_unlink=True)
for vg in list(body.vertex_groups): body.vertex_groups.remove(vg)
for j, b in enumerate(deform):
    g = body.vertex_groups.new(name=b.name)
    nz = np.nonzero(BW[:, j] > 1e-4)[0]
    for k in nz: g.add([int(k)], float(BW[k, j]), 'REPLACE')
print("[rig] weights solved on proxy n=%d; dominant bone counts:" % n,
      {deform[j].name: int((BW.argmax(1) == j).sum()) for j in range(len(deform))})
for m in list(body.modifiers):
    if m.type == 'ARMATURE': body.modifiers.remove(m)
body.parent = rig; body.matrix_parent_inverse = rig.matrix_world.inverted()
am = body.modifiers.new("Armature", 'ARMATURE'); am.object = rig

# ---------- gameplay LODs (decimate after skinning: weights are preserved) ----------
LODS = P.get("lods", [22000, 7000, 2200])
def tri_count(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)
base_tris = tri_count(body)
body.name = "LOD0"; body.data.name = "LOD0"
lod_objs = [body]
for i, target in enumerate(LODS):
    if i == 0:
        o = body
    else:
        prev = lod_objs[-1]
        o = prev.copy(); o.data = prev.data.copy(); o.name = f"LOD{i}"; o.data.name = f"LOD{i}"
        bpy.context.scene.collection.objects.link(o); o.parent = rig
        lod_objs.append(o)
    for _pass in range(4):  # collapse stalls on seam-heavy generated meshes: weld + repeat until near target
        r = min(1.0, target / max(tri_count(o), 1))
        if r >= 0.97: break
        bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = o; o.select_set(True)
        if _pass > 0:
            bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0015); bpy.ops.object.mode_set(mode='OBJECT')
        d = o.modifiers.new("dec", 'DECIMATE'); d.ratio = r; d.use_collapse_triangulate = True
        bpy.ops.object.modifier_move_to_index(modifier="dec", index=0)
        bpy.ops.object.modifier_apply(modifier="dec")
    print(f"[rig] LOD{i}: {tri_count(o)} tris")
# gameplay texture size
TEX = P.get("tex", 1024)
for img in bpy.data.images:
    if img.size[0] > TEX: img.scale(TEX, TEX)

# ---------- animation helpers ----------
pb = rig.pose.bones
for b in pb: b.rotation_mode = 'QUATERNION'
REST = {b.name: b.bone.matrix_local.to_quaternion() for b in pb}
FPS = 30; bpy.context.scene.render.fps = FPS
def q_axis(axis, deg):
    return Quaternion(Vector(axis).normalized(), math.radians(deg))
def set_rot(name, world_axis_angles, frame):
    """world_axis_angles: list of ((x,y,z), deg) in armature space, composed in order."""
    if name not in pb: return
    q = Quaternion()
    for ax, d in world_axis_angles: q = q_axis(ax, d) @ q
    r = REST[name]; ql = r.inverted() @ q @ r
    pb[name].rotation_quaternion = ql
    pb[name].keyframe_insert("rotation_quaternion", frame=frame)
def set_loc(name, off, frame):
    if name not in pb: return
    r = REST[name]; ol = r.inverted() @ Vector(off)
    pb[name].location = ol; pb[name].keyframe_insert("location", frame=frame)
def clear_pose():
    for b in pb:
        b.rotation_quaternion = Quaternion(); b.location = Vector()
X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)

STY = P.get("style", {})
amp = STY.get("amp", 1.0); swagger = STY.get("swagger", 0.0); heavy = STY.get("heavy", 0.0)
ARM_A = P.get("arm_down_deg", 35)  # rotate A-pose arms down toward the body for natural rest

def pose_rest_arms(frame, extra=0, swing=0):
    # arms down from A-pose, slight forward; L arm rotates around +Y, R around -Y
    set_rot("upper_arm.L", [(Y, -(ARM_A + extra)), (X, swing)], frame)
    set_rot("upper_arm.R", [(Y, (ARM_A + extra)), (X, -swing)], frame)
    set_rot("forearm.L", [(X, 12)], frame); set_rot("forearm.R", [(X, 12)], frame)

actions = {}
def new_action(name):
    clear_pose()
    a = bpy.data.actions.new(name); rig.animation_data_create(); rig.animation_data.action = a
    actions[name] = a; return a

def idle():
    new_action("idle"); L = int(2.0 * FPS)
    for f in range(0, L + 1, 5):
        t = f / L * 2 * math.pi
        b = math.sin(t)
        set_loc("hips", (0, 0, -0.006 * H * amp * (1 + b) / 2 * (1 + heavy)), f)
        set_rot("hips", [(Z, 3 * swagger * math.sin(t / 2)), (Y, 1.5 * math.sin(t / 2))], f)
        set_rot("spine", [(X, 2.0 * b * amp), (Y, -1.0 * math.sin(t / 2))], f)
        set_rot("head", [(X, -1.5 * b), (Z, 4 * math.sin(t / 2) * amp)], f)
        set_rot("hat1", [(X, 4 * math.sin(t - 0.6)), (Y, 3 * math.sin(t / 2 - 0.8))], f)
        set_rot("hat2", [(X, 6 * math.sin(t - 1.2)), (Y, 5 * math.sin(t / 2 - 1.4))], f)
        pose_rest_arms(f, extra=-2 * b, swing=3 * b)
        for s in "LR":
            set_rot(f"thigh.{s}", [(X, 2 * b * (1 + heavy))], f); set_rot(f"shin.{s}", [(X, -4 * b * (1 + heavy))], f)
            set_rot(f"foot.{s}", [(X, 2 * b * (1 + heavy))], f)

def walk(name="walk", L_s=0.6, stride=28, bounce=0.02, lean=6):
    L_s *= STY.get("tempo", 1.0); stride *= STY.get("stride", 1.0); lean *= STY.get("lean", 1.0)
    march = STY.get("march", 0.0)
    if P.get("legless"): bounce *= 3.0; lean *= 0.5   # hop/slide instead of steps
    new_action(name); L = int(L_s * FPS)
    for f in range(0, L + 1, 2):
        t = f / L * 2 * math.pi
        s = math.sin(t); c = math.cos(t)
        set_loc("hips", (0, 0, bounce * H * abs(math.cos(t)) * (1 - 0.5 * heavy) - 0.01 * H), f)
        set_rot("hips", [(Z, 6 * s * amp), (Y, 3 * c)], f)
        set_rot("spine", [(X, lean + 2 * abs(s)), (Z, -8 * s * amp)], f)
        set_rot("head", [(X, -lean * 0.6), (Z, 3 * s)], f)
        set_rot("hat1", [(X, -10 - 6 * abs(c)), (Y, 6 * s)], f)
        set_rot("hat2", [(X, -14 - 8 * abs(math.cos(t - 0.5))), (Y, 9 * math.sin(t - 0.6))], f)
        set_rot("thigh.L", [(X, stride * s)], f); set_rot("thigh.R", [(X, -stride * s)], f)
        set_rot("shin.L", [(X, -max(0, -stride * 1.3 * (1 - 0.6 * march) * math.sin(t + 0.9)))], f)
        set_rot("shin.R", [(X, -max(0, stride * 1.3 * (1 - 0.6 * march) * math.sin(t + 0.9)))], f)
        set_rot("foot.L", [(X, 10 * math.sin(t + 1.6))], f); set_rot("foot.R", [(X, -10 * math.sin(t + 1.6))], f)
        set_rot("upper_arm.L", [(Y, -ARM_A), (X, -stride * 0.8 * s)], f)
        set_rot("upper_arm.R", [(Y, ARM_A), (X, stride * 0.8 * s)], f)
        set_rot("forearm.L", [(X, (20 + 10 * s) * (1 - 0.8 * march))], f); set_rot("forearm.R", [(X, (20 - 10 * s) * (1 - 0.8 * march))], f)

def attack_slash():
    new_action("attack")
    # 0 ready | 6 anticipation (sword high & back, weight back) | 10 strike (overhead diagonal chop) | 13 impact hold | 22 recover
    T = [0, 6, 10, 13, 22]
    pose = {
        "upper_arm.R": [[(Y, ARM_A)], [(X, -165), (Y, 10)], [(X, -20), (Y, 30)], [(X, 15), (Y, 35)], [(Y, ARM_A)]],
        "forearm.R":   [[(X, 12)], [(X, 75)], [(X, 15)], [(X, 10)], [(X, 12)]],
        "hand.R":      [[(X, 0)], [(X, 30)], [(X, -25)], [(X, -30)], [(X, 0)]],
        "upper_arm.L": [[(Y, -ARM_A)], [(X, -35), (Y, -25)], [(X, -50), (Y, -20)], [(X, -45), (Y, -20)], [(Y, -ARM_A)]],
        "forearm.L":   [[(X, 12)], [(X, 70)], [(X, 65)], [(X, 60)], [(X, 12)]],
        "spine":       [[(X, 0)], [(X, -12), (Z, 18)], [(X, 18), (Z, -16)], [(X, 22), (Z, -20)], [(X, 0)]],
        "hips":        [[(Z, 0)], [(Z, 10)], [(Z, -10)], [(Z, -12)], [(Z, 0)]],
        "head":        [[(X, 0)], [(X, 8), (Z, -8)], [(X, -10), (Z, 8)], [(X, -12), (Z, 10)], [(X, 0)]],
        "thigh.L":     [[(X, 0)], [(X, 8)], [(X, -30)], [(X, -32)], [(X, 0)]],
        "shin.L":      [[(X, 0)], [(X, -6)], [(X, -25)], [(X, -22)], [(X, 0)]],
        "thigh.R":     [[(X, 0)], [(X, -12)], [(X, 20)], [(X, 22)], [(X, 0)]],
        "hat1":        [[(X, 0)], [(X, 14)], [(X, -16)], [(X, -22)], [(X, 0)]],
        "hat2":        [[(X, 0)], [(X, 20)], [(X, -10)], [(X, -32)], [(X, 0)]],
    }
    for bn, seq in pose.items():
        for f, k in zip(T, seq): set_rot(bn, k, f)
    for f, dz, dy in zip(T, [0, 0.01, -0.03, -0.035, 0], [0, 0.02, -0.06, -0.065, 0]):
        set_loc("hips", (0, dy * H * amp, dz * H), f)

def _keys(pose, T):
    for bn, seq in pose.items():
        for f, k in zip(T, seq): set_rot(bn, k, f)

def attack_slam():
    """two-handed overhead slam: squash crouch (anticipation), arms rise overhead and hang, heavy impact with deep
    crouch and a settle (follow-through)"""
    new_action("attack"); T = [0, 5, 12, 16, 19, 23, 36]
    _keys({
        "upper_arm.R": [[(Y, ARM_A)], [(X, -30), (Y, 30)], [(X, -172), (Y, 15)], [(X, -178), (Y, 10)], [(X, -40), (Y, 20)], [(X, -25), (Y, 25)], [(Y, ARM_A)]],
        "upper_arm.L": [[(Y, -ARM_A)], [(X, -30), (Y, -30)], [(X, -172), (Y, -15)], [(X, -178), (Y, -10)], [(X, -40), (Y, -20)], [(X, -25), (Y, -25)], [(Y, -ARM_A)]],
        "forearm.R": [[(X, 12)], [(X, 30)], [(X, 45)], [(X, 55)], [(X, 10)], [(X, 8)], [(X, 12)]],
        "forearm.L": [[(X, 12)], [(X, 30)], [(X, 45)], [(X, 55)], [(X, 10)], [(X, 8)], [(X, 12)]],
        "spine": [[(X, 0)], [(X, 14)], [(X, -18)], [(X, -24)], [(X, 32)], [(X, 36)], [(X, 0)]],
        "head": [[(X, 0)], [(X, -8)], [(X, 12)], [(X, 14)], [(X, -18)], [(X, -20)], [(X, 0)]],
        "thigh.L": [[(X, 0)], [(X, -28)], [(X, 6)], [(X, 8)], [(X, -36)], [(X, -40)], [(X, 0)]],
        "shin.L": [[(X, 0)], [(X, 40)], [(X, -6)], [(X, -8)], [(X, 52)], [(X, 58)], [(X, 0)]],
        "thigh.R": [[(X, 0)], [(X, -28)], [(X, 6)], [(X, 8)], [(X, -36)], [(X, -40)], [(X, 0)]],
        "shin.R": [[(X, 0)], [(X, 40)], [(X, -6)], [(X, -8)], [(X, 52)], [(X, 58)], [(X, 0)]],
    }, T)
    for f, dz in zip(T, [0, -0.05, 0.03, 0.04, -0.08, -0.09, 0]): set_loc("hips", (0, 0, dz * H), f)

def attack_cast():
    """mage: raise the staff, gather, thrust it forward to release the spell, settle"""
    new_action("attack"); T = [0, 7, 12, 15, 26]
    _keys({
        "upper_arm.R": [[(Y, ARM_A)], [(X, -120), (Y, 20)], [(X, -130), (Y, 15)], [(X, -75), (Y, 10)], [(Y, ARM_A)]],
        "forearm.R": [[(X, 12)], [(X, 40)], [(X, 30)], [(X, 5)], [(X, 12)]],
        "upper_arm.L": [[(Y, -ARM_A)], [(X, -40), (Y, -50)], [(X, -50), (Y, -55)], [(X, -80), (Y, -10)], [(Y, -ARM_A)]],
        "forearm.L": [[(X, 12)], [(X, 30)], [(X, 35)], [(X, 10)], [(X, 12)]],
        "spine": [[(X, 0)], [(X, -10), (Z, 6)], [(X, -14), (Z, 8)], [(X, 12), (Z, -4)], [(X, 0)]],
        "head": [[(X, 0)], [(X, -10)], [(X, -12)], [(X, 4)], [(X, 0)]],
    }, T)
    for f, dz in zip(T, [0, 0.015, 0.02, -0.02, 0]): set_loc("hips", (0, 0, dz * H), f)

def attack_shoot():
    """archer: raise bow arm forward, draw string hand to the cheek, release with recoil"""
    new_action("attack"); T = [0, 6, 13, 15, 24]
    _keys({
        "upper_arm.L": [[(Y, -ARM_A)], [(X, -85), (Y, -5)], [(X, -88), (Y, -5)], [(X, -84), (Y, -8)], [(Y, -ARM_A)]],
        "forearm.L": [[(X, 12)], [(X, 4)], [(X, 2)], [(X, 6)], [(X, 12)]],
        "upper_arm.R": [[(Y, ARM_A)], [(X, -80), (Y, 5)], [(X, -85), (Y, -30)], [(X, -70), (Y, 10)], [(Y, ARM_A)]],
        "forearm.R": [[(X, 12)], [(X, 60)], [(X, 120)], [(X, 40)], [(X, 12)]],
        "spine": [[(Z, 0)], [(Z, -20)], [(Z, -26), (X, -4)], [(Z, -18), (X, 6)], [(Z, 0)]],
        "head": [[(Z, 0)], [(Z, 18)], [(Z, 22)], [(Z, 16)], [(Z, 0)]],
    }, T)
    for f, dy in zip(T, [0, 0, 0.01, 0.03, 0]): set_loc("hips", (0, dy * H, 0), f)

def attack_throw():
    """overhand throw (snowballs): wind back low, whip over the shoulder, follow through"""
    new_action("attack"); T = [0, 7, 11, 13, 22]
    _keys({
        "upper_arm.R": [[(Y, ARM_A)], [(X, 50), (Y, 30)], [(X, -160), (Y, 10)], [(X, -60), (Y, 20)], [(Y, ARM_A)]],
        "forearm.R": [[(X, 12)], [(X, 50)], [(X, 60)], [(X, 10)], [(X, 12)]],
        "upper_arm.L": [[(Y, -ARM_A)], [(X, -60), (Y, -20)], [(X, -40), (Y, -30)], [(X, 10), (Y, -40)], [(Y, -ARM_A)]],
        "spine": [[(X, 0)], [(X, -14), (Z, 22)], [(X, 6), (Z, -10)], [(X, 18), (Z, -22)], [(X, 0)]],
        "head": [[(X, 0)], [(X, 6), (Z, -10)], [(X, -6), (Z, 6)], [(X, -8), (Z, 12)], [(X, 0)]],
        "thigh.L": [[(X, 0)], [(X, -10)], [(X, -25)], [(X, -28)], [(X, 0)]],
        "shin.L": [[(X, 0)], [(X, 10)], [(X, 20)], [(X, 22)], [(X, 0)]],
    }, T)

def attack_thrust():
    """disciplined lunge: chamber (weight back, blade drawn to the hip), full-stride lunge, hold, snap back to attention"""
    new_action("attack"); T = [0, 8, 11, 14, 24]
    _keys({
        "upper_arm.R": [[(Y, ARM_A)], [(X, -15), (Y, 70)], [(X, -88), (Y, 5)], [(X, -92), (Y, 0)], [(Y, ARM_A)]],
        "forearm.R": [[(X, 12)], [(X, 100)], [(X, 4)], [(X, 0)], [(X, 12)]],
        "upper_arm.L": [[(Y, -ARM_A)], [(X, -55), (Y, -30)], [(X, -30), (Y, -45)], [(X, -30), (Y, -45)], [(Y, -ARM_A)]],
        "forearm.L": [[(X, 12)], [(X, 65)], [(X, 50)], [(X, 50)], [(X, 12)]],
        "spine": [[(X, 0)], [(X, -12), (Z, 22)], [(X, 16), (Z, -12)], [(X, 18), (Z, -14)], [(X, 0)]],
        "head": [[(X, 0)], [(X, 6), (Z, -14)], [(X, -6), (Z, 8)], [(X, -6), (Z, 8)], [(X, 0)]],
        "thigh.L": [[(X, 0)], [(X, 6)], [(X, -55)], [(X, -58)], [(X, 0)]],
        "shin.L": [[(X, 0)], [(X, -4)], [(X, 40)], [(X, 42)], [(X, 0)]],
        "thigh.R": [[(X, 0)], [(X, -14)], [(X, 30)], [(X, 32)], [(X, 0)]],
        "shin.R": [[(X, 0)], [(X, 10)], [(X, 6)], [(X, 6)], [(X, 0)]],
    }, T)
    for f, dy, dz in zip(T, [0, 0.04, -0.12, -0.125, 0], [0, -0.01, -0.04, -0.045, 0]): set_loc("hips", (0, dy * H, dz * H), f)

def attack_dual():
    """twin daggers: both blades cross high in front (anticipation), scissor outward and down (strike), recover"""
    new_action("attack"); T = [0, 7, 10, 13, 22]
    _keys({
        "upper_arm.R": [[(Y, ARM_A)], [(X, -120), (Y, -25)], [(X, -40), (Y, 60)], [(X, -30), (Y, 65)], [(Y, ARM_A)]],
        "upper_arm.L": [[(Y, -ARM_A)], [(X, -120), (Y, 25)], [(X, -40), (Y, -60)], [(X, -30), (Y, -65)], [(Y, -ARM_A)]],
        "forearm.R": [[(X, 12)], [(X, 80)], [(X, 10)], [(X, 5)], [(X, 12)]],
        "forearm.L": [[(X, 12)], [(X, 80)], [(X, 10)], [(X, 5)], [(X, 12)]],
        "spine": [[(X, 0)], [(X, -14)], [(X, 20)], [(X, 24)], [(X, 0)]],
        "head": [[(X, 0)], [(X, 10)], [(X, -10)], [(X, -12)], [(X, 0)]],
        "thigh.L": [[(X, 0)], [(X, 6)], [(X, -30)], [(X, -32)], [(X, 0)]],
        "shin.L": [[(X, 0)], [(X, -4)], [(X, 24)], [(X, 26)], [(X, 0)]],
    }, T)
    for f, dz, dy in zip(T, [0, 0.02, -0.04, -0.045, 0], [0, 0.03, -0.07, -0.075, 0]): set_loc("hips", (0, dy * H, dz * H), f)

def attack():
    {"slam": attack_slam, "cast": attack_cast, "shoot": attack_shoot, "throw": attack_throw, "thrust": attack_thrust, "dual": attack_dual}.get(STY.get("attack", "slash"), attack_slash)()

def hit():
    new_action("hit"); T = [0, 3, 6, 12]
    for bn, seq in {
        "spine": [[(X, 0)], [(X, -18)], [(X, -10)], [(X, 0)]],
        "head": [[(X, 0)], [(X, -22), (Z, 10)], [(X, -6)], [(X, 0)]],
        "upper_arm.L": [[(Y, -ARM_A)], [(Y, -ARM_A - 25)], [(Y, -ARM_A - 10)], [(Y, -ARM_A)]],
        "upper_arm.R": [[(Y, ARM_A)], [(Y, ARM_A + 25)], [(Y, ARM_A + 10)], [(Y, ARM_A)]],
        "hat2": [[(X, 0)], [(X, 25)], [(X, -12)], [(X, 0)]],
    }.items():
        for f, k in zip(T, seq): set_rot(bn, k, f)
    for f, dy, dz in zip(T, [0, 0.04, 0.02, 0], [0, -0.01, -0.005, 0]): set_loc("hips", (0, dy * H, dz * H), f)

def death():
    new_action("death"); T = [0, 6, 14, 22, 30, 40]
    for bn, seq in {
        "spine": [[(X, 0)], [(X, -20)], [(X, 15)], [(X, 25)], [(X, -10)], [(X, -12)]],
        "head": [[(X, 0)], [(X, -25)], [(X, 15)], [(X, 10)], [(X, -20)], [(X, -15)]],
        "thigh.L": [[(X, 0)], [(X, 5)], [(X, -70)], [(X, -80)], [(X, -10)], [(X, -8)]],
        "shin.L": [[(X, 0)], [(X, 0)], [(X, 110)], [(X, 120)], [(X, 15)], [(X, 12)]],
        "thigh.R": [[(X, 0)], [(X, -5)], [(X, -40)], [(X, -60)], [(X, -5)], [(X, -4)]],
        "shin.R": [[(X, 0)], [(X, 0)], [(X, 70)], [(X, 100)], [(X, 10)], [(X, 8)]],
        "upper_arm.L": [[(Y, -ARM_A)], [(Y, -ARM_A - 30)], [(Y, -ARM_A - 10)], [(Y, -ARM_A - 40)], [(Y, -80)], [(Y, -85)]],
        "upper_arm.R": [[(Y, ARM_A)], [(Y, ARM_A + 30)], [(Y, ARM_A + 10)], [(Y, ARM_A + 40)], [(Y, 80)], [(Y, 85)]],
        "hat2": [[(X, 0)], [(X, 20)], [(X, -20)], [(X, -10)], [(X, 30)], [(X, 25)]],
    }.items():
        for f, k in zip(T, seq): set_rot(bn, k, f)
    # body tips backward and lands on the ground
    # stagger, buckle to the knees, topple backwards onto the snow (root pivots at the heels, body ends lying on the ground)
    for f, rx, dz, dy in zip(T, [0, -4, 0, 6, -84, -86], [0, 0, -0.1, -0.16, -0.02, -0.02], [0, 0.03, 0.02, 0.0, 0.0, 0.0]):
        set_rot("root", [(X, rx)], f); set_loc("hips", (0, dy * H, dz * H), f)

def victory():
    new_action("victory"); T = [0, 6, 12, 18, 30, 48]
    for bn, seq in {
        "upper_arm.R": [[(Y, ARM_A)], [(Y, 20), (X, -20)], [(Y, -5), (X, -150)], [(Y, -5), (X, -160)], [(Y, -5), (X, -150)], [(Y, ARM_A)]],
        "forearm.R": [[(X, 12)], [(X, 40)], [(X, 10)], [(X, 5)], [(X, 10)], [(X, 12)]],
        "upper_arm.L": [[(Y, -ARM_A)], [(Y, -ARM_A - 10)], [(Y, -60)], [(Y, -55)], [(Y, -60)], [(Y, -ARM_A)]],
        "spine": [[(X, 0)], [(X, 10)], [(X, -10)], [(X, -12)], [(X, -8)], [(X, 0)]],
        "head": [[(X, 0)], [(X, 5)], [(X, -15)], [(X, -18), (Z, 8)], [(X, -12), (Z, -8)], [(X, 0)]],
        "thigh.L": [[(X, 0)], [(X, -30)], [(X, 10)], [(X, 0)], [(X, 0)], [(X, 0)]],
        "shin.L": [[(X, 0)], [(X, 50)], [(X, 0)], [(X, 0)], [(X, 0)], [(X, 0)]],
        "thigh.R": [[(X, 0)], [(X, -30)], [(X, 10)], [(X, 0)], [(X, 0)], [(X, 0)]],
        "shin.R": [[(X, 0)], [(X, 50)], [(X, 0)], [(X, 0)], [(X, 0)], [(X, 0)]],
        "hat2": [[(X, 0)], [(X, -15)], [(X, 30)], [(X, -20)], [(X, 10)], [(X, 0)]],
    }.items():
        for f, k in zip(T, seq): set_rot(bn, k, f)
    for f, dz in zip(T, [0, -0.04, 0.1, 0.02, 0, 0]): set_loc("hips", (0, 0, dz * H), f)

def run():
    walk("run", L_s=0.42, stride=42, bounce=0.04, lean=14)

for fn in (idle, walk, run, attack, hit, death, victory): fn()
# smooth interpolation, push actions to NLA so glTF exports all
for a in actions.values():
    tr = rig.animation_data.nla_tracks.new(); tr.name = a.name
    st = tr.strips.new(a.name, 0, a); st.name = a.name
    a.use_fake_user = True
rig.animation_data.action = None
clear_pose()
bpy.ops.wm.save_as_mainfile(filepath=out_blend)
bpy.ops.object.select_all(action='DESELECT'); rig.select_set(True)
for o in lod_objs: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', use_selection=True, export_animations=True,
                          export_animation_mode='NLA_TRACKS', export_skins=True, export_apply=False,
                          export_image_format='WEBP', export_draco_mesh_compression_enable=False)
print("[rig] exported", out_glb, list(actions))
