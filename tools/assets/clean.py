import bpy, bmesh, sys, mathutils
src, dst = sys.argv[-2], sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
ob=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
for o in bpy.context.scene.objects: o.select_set(False)
bpy.context.view_layer.objects.active=ob; ob.select_set(True)
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM'); bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
parts=[o for o in bpy.context.scene.objects if o.type=='MESH']
info=[]
for p in parts:
    vs=[p.matrix_world@v.co for v in p.data.vertices]
    zmin=min(v.z for v in vs); zmax=max(v.z for v in vs)
    info.append((len(p.data.polygons),zmin,zmax,p))
info.sort(key=lambda t:-t[0])
zfloor=min(t[1] for t in info[:1])
keep=[]
for n,zmin,zmax,p in info:
    flat_low = (zmax-zmin)<0.03 and zmax< zfloor+0.04
    if n<60 or flat_low:
        bpy.data.objects.remove(p,do_unlink=True)
    else: keep.append((n,round(zmin,3),round(zmax,3)))
print('kept',len(keep),keep[:12])
for o in bpy.context.scene.objects: o.select_set(o.type=='MESH')
bpy.context.view_layer.objects.active=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
bpy.ops.object.join()
ob=bpy.context.view_layer.objects.active; ob.name='RoyalElf'
# normalize: feet at z=0, centered x/y, height = 1.0
vs=[v.co for v in ob.data.vertices]; zmin=min(v.z for v in vs); zmax=max(v.z for v in vs)
cx=sum(v.x for v in vs)/len(vs); cy=sum(v.y for v in vs)/len(vs)
s=1.0/(zmax-zmin)
for v in ob.data.vertices: v.co=mathutils.Vector(((v.co.x-cx)*s,(v.co.y-cy)*s,(v.co.z-zmin)*s))
print('tris',len(ob.data.polygons),'dims',tuple(round(d,3) for d in ob.dimensions))
bpy.ops.wm.save_as_mainfile(filepath=dst)
