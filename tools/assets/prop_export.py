"""Clean a generated prop GLB into a light game prop: normalized (height 1, base at z=0, centered), decimated, small texture.
usage: python3 prop_export.py in.glb out.glb [tris=6000] [tex=512] [up=z|y]"""
import bpy, sys, bmesh
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
src, dst = a[0], a[1]; tris = int(a[2]) if len(a) > 2 else 6000; tex = int(a[3]) if len(a) > 3 else 512
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
ob = bpy.context.view_layer.objects.active; ob.name = 'Prop'
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM'); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
# drop tiny floater islands
bm = bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table(); seen = set(); comps = []
for f in bm.faces:
    if f.index in seen: continue
    st = [f]; c = []; seen.add(f.index)
    while st:
        x = st.pop(); c.append(x)
        for e in x.edges:
            for g in e.link_faces:
                if g.index not in seen: seen.add(g.index); st.append(g)
    comps.append(c)
big = max(len(c) for c in comps)
bmesh.ops.delete(bm, geom=[f for c in comps if len(c) < max(40, big * 0.01) for f in c], context='FACES')
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0015)
bm.to_mesh(ob.data); bm.free()
# normalize
vs = [ob.matrix_world @ v.co for v in ob.data.vertices]
mn = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs))); mx = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
h = mx.z - mn.z
for v in ob.data.vertices:
    p = v.co; v.co = Vector(((p.x - (mn.x + mx.x) / 2) / h, (p.y - (mn.y + mx.y) / 2) / h, (p.z - mn.z) / h))
n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
if n > tris:
    d = ob.modifiers.new('d', 'DECIMATE'); d.ratio = tris / n; bpy.ops.object.modifier_apply(modifier='d')
bpy.ops.object.shade_smooth()
for img in bpy.data.images:
    if img.size[0] > tex: img.scale(tex, tex)
print('[prop]', src, '->', dst, 'tris', sum(len(p.vertices) - 2 for p in ob.data.polygons), 'aspect w/h', round((mx.x - mn.x) / h, 3), round((mx.y - mn.y) / h, 3))
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', use_selection=False, export_image_format='WEBP')
