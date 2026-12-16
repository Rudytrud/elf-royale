"""Rebuild a messy generated mesh: voxel remesh (watertight, consistent winding) -> decimate -> smart UVs ->
bake the original texture colour onto it (Cycles selected-to-active). Output object is 'RoyalElf' again.
usage: python3 rebake.py in.blend out.blend [voxel=0.006] [tris=30000] [tex=1024]"""
import bpy, sys, os
a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[-5:]
src, dst, voxel, tris, tex = a[0], a[1], float(a[2]), int(a[3]), int(a[4])
bpy.ops.wm.open_mainfile(filepath=src)
hi = bpy.data.objects['RoyalElf']; hi.name = 'HI'
lo = hi.copy(); lo.data = hi.data.copy(); lo.name = 'RoyalElf'; bpy.context.scene.collection.objects.link(lo)
for m in list(lo.modifiers): lo.modifiers.remove(m)
bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = lo; lo.select_set(True)
rm = lo.modifiers.new('r', 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = voxel; rm.use_smooth_shade = True
bpy.ops.object.modifier_apply(modifier='r')
n = sum(len(p.vertices) - 2 for p in lo.data.polygons)
if n > tris:
    d = lo.modifiers.new('d', 'DECIMATE'); d.ratio = tris / n; bpy.ops.object.modifier_apply(modifier='d')
print('[rebake] lo tris', sum(len(p.vertices) - 2 for p in lo.data.polygons))
lo.data.materials.clear()
for uv in list(lo.data.uv_layers): lo.data.uv_layers.remove(uv)
lo.data.uv_layers.new(name='UVMap')
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.004)
bpy.ops.object.mode_set(mode='OBJECT')
img = bpy.data.images.new('baked', tex, tex)
mat = bpy.data.materials.new('baked'); mat.use_nodes = True
nt = mat.node_tree; bsdf = nt.nodes['Principled BSDF']; bsdf.inputs['Roughness'].default_value = 0.6
tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img; nt.links.new(tn.outputs['Color'], bsdf.inputs['Base Color'])
nt.nodes.active = tn
lo.data.materials.append(mat)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 1
bk = sc.render.bake; bk.use_selected_to_active = True; bk.cage_extrusion = voxel * 3; bk.max_ray_distance = voxel * 8; bk.margin = 4
bpy.ops.object.select_all(action='DESELECT'); hi.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active = lo
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'})
img.filepath_raw = os.path.splitext(dst)[0] + '_tex.png'; img.file_format = 'PNG'; img.save(); img.pack()
bpy.data.objects.remove(hi, do_unlink=True)
bpy.ops.wm.save_as_mainfile(filepath=dst)
print('[rebake] done', dst)
