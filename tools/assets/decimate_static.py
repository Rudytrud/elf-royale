"""Decimate a static (unrigged) GLB to a triangle target, keep its material/texture. Blender collapse first,
falling back to MeshLab texture-preserving quadric (mldecimate) if collapse stalls.
usage: python3 decimate_static.py in.glb out.glb target"""
import bpy, sys
sys.path.insert(0, __file__.rsplit('/', 1)[0])
src, dst, target = sys.argv[-3], sys.argv[-2], int(sys.argv[-1])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
    n0 = tri(o)
    if n0 <= target: continue
    bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = o; o.select_set(True)
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = target / n0; d.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='d')
    if tri(o) > target * 1.5:
        from mldecimate import ml_decimate_object
        me = ml_decimate_object(o, target)
        if me: o.data = me
    print('[dec]', o.name, n0, '->', tri(o))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', use_selection=True, export_image_format='WEBP')
