"""Compress only the depth (+Y, behind the character) of a region of a rigged GLB toward y=ymin, keep skin + clips (e.g. a cape that sticks out like a slab).
(derived from shrink_region.py)
Coordinates are fractions of character height in Blender space (Z up, character faces -Y, back is +Y).
usage: python3 shrink_region.py in.glb out.glb ymin zmin zmax ax ay az factor"""
import bpy, sys
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[-9:]
src, dst = a[0], a[1]; ymin, zmin, zmax, ax, ay, az, k = map(float, a[2:9])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for o in [o for o in bpy.context.scene.objects if o.type == 'MESH' and not o.name.startswith('LOD')]:
    bpy.data.objects.remove(o, do_unlink=True)  # stray helper meshes (e.g. an Icosphere) never belong in the game file
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
# height from the largest LOD in world space
zs = [(o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices]
z0, H = min(zs), max(zs) - min(zs)
anchor = Vector((ax * H, ay * H, z0 + az * H))
moved = 0
for o in meshes:
    mw = o.matrix_world; mi = mw.inverted()
    for v in o.data.vertices:
        w = mw @ v.co
        y, zr = w.y / H, (w.z - z0) / H
        if y > ymin and zmin < zr < zmax:
            t = min(1.0, (y - ymin) / 0.06)          # feather the first 6% so the join stays smooth
            f = 1.0 - (1.0 - k) * t
            w2 = w.copy(); w2.y = ymin * H + (w.y - ymin * H) * f  # depth only: no pinching in x or z
            v.co = mi @ w2; moved += 1
    o.data.update()
print('[shrink] moved', moved, 'verts on', len(meshes), 'meshes, H', round(H, 3))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', use_selection=True, export_animations=True, export_animation_mode='ACTIONS', export_skins=True, export_image_format='WEBP')
