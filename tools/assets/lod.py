import bpy, sys
src, dst, target = sys.argv[-3], sys.argv[-2], int(sys.argv[-1])
bpy.ops.wm.open_mainfile(filepath=src)
ob=[o for o in bpy.data.objects if o.type=='MESH'][0]
bpy.context.view_layer.objects.active=ob; ob.select_set(True)
n=len(ob.data.polygons); m=ob.modifiers.new('dec','DECIMATE'); m.ratio=min(1,target/n); m.use_collapse_triangulate=True
bpy.ops.object.modifier_apply(modifier='dec')
# remove tiny floor scraps (blue) near z<0.02 that are flat & detached
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
parts=[o for o in bpy.data.objects if o.type=='MESH']
for p in parts:
    zs=[v.co.z for v in p.data.vertices]
    if max(zs)<0.03 or len(p.data.polygons)<8: bpy.data.objects.remove(p,do_unlink=True)
parts=[o for o in bpy.data.objects if o.type=='MESH']
for o in parts: o.select_set(True)
bpy.context.view_layer.objects.active=parts[0]; bpy.ops.object.join()
ob=bpy.context.view_layer.objects.active; ob.name='RoyalElf'
bpy.ops.object.shade_smooth()
print('tris',len(ob.data.polygons))
bpy.ops.wm.save_as_mainfile(filepath=dst)
