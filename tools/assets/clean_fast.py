"""Faster clean for meshes with many loose scraps: import GLB, drop small islands (union-find in numpy), normalize to height 1.
usage: python3 clean_fast.py in.glb out.blend [min_faces]"""
import bpy, sys, numpy as np, mathutils, bmesh
src, dst = sys.argv[-3], sys.argv[-2]
minf = int(sys.argv[-1])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
obs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
for o in bpy.context.scene.objects: o.select_set(o.type == 'MESH')
bpy.context.view_layer.objects.active = obs[0]
if len(obs) > 1: bpy.ops.object.join()
ob = bpy.context.view_layer.objects.active; ob.name = 'RoyalElf'
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM'); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
me = ob.data
# weld first: some generated meshes come out as thousands of unwelded fragments
_co = [v.co.z for v in me.vertices]; _H = max(_co) - min(_co)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0008 * _H); bpy.ops.object.mode_set(mode='OBJECT')
me = ob.data
nv = len(me.vertices); nf = len(me.polygons)
loops = np.zeros(len(me.loops), np.int64); me.loops.foreach_get('vertex_index', loops)
ls = np.zeros(nf, np.int64); me.polygons.foreach_get('loop_start', ls)
lt = np.zeros(nf, np.int64); me.polygons.foreach_get('loop_total', lt)
# union-find over vertices of each face
par = np.arange(nv)
def find(a):
    while par[a] != a:
        par[a] = par[par[a]]; a = par[a]
    return a
for i in range(nf):
    vs = loops[ls[i]:ls[i] + lt[i]]
    r0 = find(vs[0])
    for v in vs[1:]:
        r = find(v)
        if r != r0: par[r] = r0
roots = np.array([find(v) for v in range(nv)])
face_root = roots[loops[ls]]
uniq, cnt = np.unique(face_root, return_counts=True)
big = set(uniq[cnt >= minf].tolist())
kill = [i for i in range(nf) if face_root[i] not in big]
print('islands', len(uniq), 'kept', len(big), 'faces removed', len(kill))
bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
bmesh.ops.delete(bm, geom=[bm.faces[i] for i in kill], context='FACES')
loose = [v for v in bm.verts if not v.link_faces]; bmesh.ops.delete(bm, geom=loose, context='VERTS')
bm.to_mesh(me); bm.free()
co = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
zmin, zmax = co[:, 2].min(), co[:, 2].max(); cx, cy = co[:, 0].mean(), co[:, 1].mean(); s = 1.0 / (zmax - zmin)
co = np.c_[(co[:, 0] - cx) * s, (co[:, 1] - cy) * s, (co[:, 2] - zmin) * s]
me.vertices.foreach_set('co', co.ravel()); me.update()
print('tris', len(me.polygons))
bpy.ops.wm.save_as_mainfile(filepath=dst)
