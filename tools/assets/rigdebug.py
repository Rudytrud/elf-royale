"""Render a rigged blend (from rig_biped.py) front + side with bones drawn as red sticks.
usage: python3 rigdebug.py rig.blend out_prefix"""
import bpy, sys, math
from mathutils import Vector
src, out = sys.argv[-2:]
bpy.ops.wm.open_mainfile(filepath=src)
sc = bpy.context.scene
rig = bpy.data.objects['Rig']
if rig.animation_data:
    for t in rig.animation_data.nla_tracks: t.mute = True
    rig.animation_data.action = None
for pb in rig.pose.bones: pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0)
for o in sc.objects:
    if o.type == 'MESH' and o.name not in ('LOD0',): o.hide_render = True
lod0 = bpy.data.objects.get('LOD0')
if lod0:
    for m in lod0.data.materials:
        if m and m.node_tree:
            bsdf = m.node_tree.nodes.get('Principled BSDF')
            if bsdf: bsdf.inputs['Alpha'].default_value = 0.45
        m.blend_method = 'BLEND' if hasattr(m, 'blend_method') else None
mat = bpy.data.materials.new('bone'); mat.use_nodes = True
em = mat.node_tree.nodes.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (1, 0.05, 0.05, 1); em.inputs['Strength'].default_value = 4
mat.node_tree.links.new(em.outputs[0], mat.node_tree.nodes['Material Output'].inputs[0])
for b in rig.data.bones:
    h = rig.matrix_world @ b.head_local; t = rig.matrix_world @ b.tail_local
    d = t - h; L = d.length
    if L < 1e-4: continue
    bpy.ops.mesh.primitive_cylinder_add(radius=0.006, depth=L, location=(h + t) / 2)
    c = bpy.context.object; c.rotation_mode = 'QUATERNION'; c.rotation_quaternion = d.to_track_quat('Z', 'Y'); c.data.materials.append(mat)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.012, location=h); bpy.context.object.data.materials.append(mat)
sc.render.engine = 'CYCLES'; sc.cycles.samples = 12; sc.cycles.use_denoising = False
sc.render.resolution_x = 512; sc.render.resolution_y = 640
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.85, 0.87, 0.9, 1)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.type = 'ORTHO'; cam.data.ortho_scale = 1.25
sc.collection.objects.link(cam); sc.camera = cam
for name, loc in (('front', (0, -3, 0.5)), ('side', (3, 0, 0.5))):
    cam.location = loc; cam.rotation_euler = (Vector((0, 0, 0.5)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'{out}_{name}.png'; bpy.ops.render.render(write_still=True)
