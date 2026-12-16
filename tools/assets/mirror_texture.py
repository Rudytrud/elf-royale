"""Repair a texture region by mirroring the opposite side of a (near-symmetric) model.
For every texel covered by faces inside the box, find the 3D point, mirror it across x=0,
find the nearest surface point there and copy that texel colour.
usage: python3 mirror_texture.py in.blend out.blend OBJ xmin xmax zmin zmax [ymax]"""
import bpy, sys, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[-8:]
src, dst, objn = a[0], a[1], a[2]; xmin, xmax, zmin, zmax = map(float, a[3:7]); ymax = float(a[7]) if len(a) > 7 else 0.0
bpy.ops.wm.open_mainfile(filepath=src)
ob = bpy.data.objects[objn]; me = ob.data; mw = ob.matrix_world
img = next(n.image for m in me.materials for n in m.node_tree.nodes if n.type == 'TEX_IMAGE')
W, H = img.size; px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4); out = px.copy()
uv = me.uv_layers.active.data
bvh = BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get())
n = 0
for poly in me.polygons:
    c = mw @ poly.center
    if not (xmin <= c.x <= xmax and zmin <= c.z <= zmax and c.y <= ymax): continue
    li = list(poly.loop_indices)
    for k in range(1, len(li) - 1):
        tri = [li[0], li[k], li[k + 1]]
        P = [mw @ me.vertices[me.loops[t].vertex_index].co for t in tri]
        U = np.array([[uv[t].uv.x * W, uv[t].uv.y * H] for t in tri])
        x0, y0 = np.floor(U.min(0)).astype(int); x1, y1 = np.ceil(U.max(0)).astype(int)
        T = np.array([[U[1, 0] - U[0, 0], U[2, 0] - U[0, 0]], [U[1, 1] - U[0, 1], U[2, 1] - U[0, 1]]])
        if abs(np.linalg.det(T)) < 1e-9: continue
        Ti = np.linalg.inv(T)
        for yy in range(max(0, y0), min(H, y1 + 1)):
            for xx in range(max(0, x0), min(W, x1 + 1)):
                l1, l2 = Ti @ (np.array([xx + 0.5, yy + 0.5]) - U[0])
                if l1 < -0.02 or l2 < -0.02 or l1 + l2 > 1.02: continue
                p3 = P[0] + (P[1] - P[0]) * l1 + (P[2] - P[0]) * l2
                q = Vector((-p3.x, p3.y, p3.z))
                hit, nrm, fi, d = bvh.find_nearest(mw.inverted() @ q)
                if hit is None: continue
                sp = me.polygons[fi]; sl = list(sp.loop_indices)
                # barycentric on the source polygon's first triangle fan that contains the point
                best = None
                for kk in range(1, len(sl) - 1):
                    t3 = [sl[0], sl[kk], sl[kk + 1]]
                    A = [me.vertices[me.loops[t].vertex_index].co for t in t3]
                    v0, v1, v2 = A[1] - A[0], A[2] - A[0], hit - A[0]
                    d00, d01, d11, d20, d21 = v0.dot(v0), v0.dot(v1), v1.dot(v1), v2.dot(v0), v2.dot(v1)
                    den = d00 * d11 - d01 * d01
                    if abs(den) < 1e-12: continue
                    bv = (d11 * d20 - d01 * d21) / den; bw = (d00 * d21 - d01 * d20) / den; bu = 1 - bv - bw
                    err = max(0, -bu) + max(0, -bv) + max(0, -bw)
                    if best is None or err < best[0]: best = (err, t3, bu, bv, bw)
                if not best: continue
                _, t3, bu, bv, bw = best
                su = bu * uv[t3[0]].uv.x + bv * uv[t3[1]].uv.x + bw * uv[t3[2]].uv.x
                sv = bu * uv[t3[0]].uv.y + bv * uv[t3[1]].uv.y + bw * uv[t3[2]].uv.y
                sx = min(W - 1, max(0, int(su * W))); sy = min(H - 1, max(0, int(sv * H)))
                out[yy, xx] = px[sy, sx]; n += 1
img.pixels.foreach_set(out.ravel())
img.pack()
print('[mirror] texels repaired:', n)
bpy.ops.wm.save_as_mainfile(filepath=dst)
