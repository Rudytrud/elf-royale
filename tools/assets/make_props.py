"""Hand-built weapon props for the generated cast (candy-cane bow, snowflake staff, snowball), exported as GLB.
Props are separate meshes attached to the rig's prop.L / prop.R sockets in the game, so they stay swappable.
usage: python3 make_props.py <outdir>"""
import bpy, bmesh, sys, math, os
from mathutils import Vector
out = sys.argv[-1]
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(name, color, rough=0.45, metal=0.0, emit=None, img=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if emit: b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = 1.5
    if img:
        t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = img
        m.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color'])
    return m
def stripe_img(n=8):
    im = bpy.data.images.new('stripes', 64, 64)
    px = []
    for y in range(64):
        for x in range(64):
            red = ((x + y) // (64 // n)) % 2 == 0
            px += [0.85, 0.08, 0.1, 1] if red else [0.97, 0.95, 0.93, 1]
    im.pixels = px; im.pack(); return im
def export(path):
    for o in bpy.context.scene.objects: o.select_set(o.type == 'MESH')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_image_format='WEBP')
def tube_along(points, r, seg=10, name='tube'):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 3
    sp = cu.splines.new('POLY'); sp.points.add(len(points) - 1)
    for i, p in enumerate(points): sp.points[i].co = (*p, 1)
    ob = bpy.data.objects.new(name, cu); bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.convert(target='MESH'); ob.select_set(False)
    return ob
def uv_cyl(ob, rep=6):
    me = ob.data; bm = bmesh.new(); bm.from_mesh(me)
    uvl = bm.loops.layers.uv.new()
    zs = [v.co.z for v in bm.verts]; zmin, zmax = min(zs), max(zs)
    for f in bm.faces:
        for l in f.loops:
            c = l.vert.co; l[uvl].uv = (math.atan2(c.y, c.x) / (2 * math.pi), (c.z - zmin) / max(1e-6, zmax - zmin) * rep)
    bm.to_mesh(me); bm.free()

# ---------- candy-cane bow (held in prop.L; grip at origin, limbs along +/-Z, string toward +Y) ----------
reset()
im = stripe_img(6)
red = mat('candy', (1, 1, 1), 0.3, img=im)
pts = [(0, -0.12 * math.cos(a), 0.38 * math.sin(a)) for a in [math.radians(t) for t in range(-80, 81, 8)]]
bow = tube_along(pts, 0.022, name='bow'); bow.data.materials.append(red)
bpy.context.view_layer.objects.active = bow; bow.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.cylinder_project(direction='ALIGN_TO_OBJECT', scale_to_bounds=True); bpy.ops.object.mode_set(mode='OBJECT'); bow.select_set(False)
tip = pts[-1]; bot = pts[0]
s = tube_along([bot, (0, 0.06, 0), tip], 0.004, name='string'); s.data.materials.append(mat('string', (0.95, 0.92, 0.85), 0.8))
g = tube_along([(0, -0.12, -0.05), (0, -0.12, 0.05)], 0.03, name='grip'); g.data.materials.append(mat('grip', (0.12, 0.45, 0.2), 0.6))
export(os.path.join(out, 'candy_bow.glb'))

# ---------- snowflake staff (held in prop.R; shaft along +Z) ----------
reset()
gold = mat('gold', (1.0, 0.76, 0.3), 0.3, 0.9)
wood = mat('wood', (0.42, 0.25, 0.14), 0.7)
ice = mat('ice', (0.75, 0.92, 1.0), 0.1, 0.0, emit=(0.45, 0.8, 1.0))
sh = tube_along([(0, 0, -0.45), (0, 0, 0.55)], 0.022, name='shaft'); sh.data.materials.append(wood)
for z in (-0.45, 0.0, 0.5):
    rg = tube_along([(0, 0, z - 0.015), (0, 0, z + 0.015)], 0.03, name='ring'); rg.data.materials.append(gold)
c = Vector((0, 0, 0.66))
for k in range(6):
    a = k * math.pi / 3; d = Vector((math.cos(a), 0, math.sin(a)))
    arm = tube_along([tuple(c), tuple(c + d * 0.13)], 0.012, name='arm'); arm.data.materials.append(ice)
    for f in (0.55, 0.8):
        base = c + d * 0.13 * f
        for sgn in (-1, 1):
            b2 = Vector((math.cos(a + sgn * 0.8), 0, math.sin(a + sgn * 0.8)))
            br = tube_along([tuple(base), tuple(base + b2 * 0.045)], 0.008, name='br'); br.data.materials.append(ice)
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.035, location=tuple(c)); bpy.context.active_object.data.materials.append(ice)
export(os.path.join(out, 'snowflake_staff.glb'))

# ---------- snowball (held in prop.R) ----------
reset()
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=0.07, location=(0, 0, 0))
bpy.context.active_object.data.materials.append(mat('snow', (0.95, 0.97, 1.0), 0.6))
export(os.path.join(out, 'snowball.glb'))
# ---------- candy lance (held in prop.R; shaft along +Z) ----------
reset()
im = stripe_img(10)
lance = tube_along([(0, 0, -0.55), (0, 0, 0.6)], 0.024, name='lance'); lance.data.materials.append(mat('candy', (1, 1, 1), 0.3, img=im))
bpy.context.view_layer.objects.active = lance; lance.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.cylinder_project(direction='ALIGN_TO_OBJECT', scale_to_bounds=True); bpy.ops.object.mode_set(mode='OBJECT'); lance.select_set(False)
bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=0.05, depth=0.2, location=(0, 0, 0.7)); bpy.context.active_object.data.materials.append(mat('steel', (0.85, 0.87, 0.92), 0.25, 0.9))
bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=0.075, radius2=0.03, depth=0.12, location=(0, 0, 0.12)); bpy.context.active_object.data.materials.append(mat('gold', (1.0, 0.76, 0.3), 0.3, 0.9))
export(os.path.join(out, 'candy_lance.glb'))
# ---------- rough iron dagger (Grump), blade along +Z ----------
reset()
iron = mat('iron', (0.22, 0.22, 0.25), 0.45, 0.8); wrap = mat('wrap', (0.45, 0.12, 0.12), 0.8)
bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.035, radius2=0.004, depth=0.26, location=(0, 0, 0.17)); b = bpy.context.active_object; b.scale = (1, 0.3, 1); b.data.materials.append(iron)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.035)); g = bpy.context.active_object; g.scale = (0.09, 0.025, 0.018); g.data.materials.append(iron)
h = tube_along([(0, 0, -0.08), (0, 0, 0.03)], 0.016, name='hilt'); h.data.materials.append(wrap)
export(os.path.join(out, 'iron_dagger.glb'))
print('props ok')
