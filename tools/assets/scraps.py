import bpy, sys, bmesh
argv=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[-2:]
src,dst=argv
bpy.ops.wm.open_mainfile(filepath=src)
ob=bpy.data.objects['RoyalElf']
bm=bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table()
mw=ob.matrix_world
hz=max((mw@v.co).z for v in bm.verts)
cands=[f for f in bm.faces if max((mw@v.co).z for v in f.verts)<0.03*hz and f.normal.z>0.6]
print('height',hz,'upward low faces',len(cands))
# grow: connected low faces that are near-horizontal
bmesh.ops.delete(bm, geom=cands, context='FACES')
# remove now-loose tiny islands below 0.03
bm.to_mesh(ob.data); bm.free()
bpy.ops.wm.save_as_mainfile(filepath=dst)
