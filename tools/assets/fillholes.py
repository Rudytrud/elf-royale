import bpy, bmesh, sys
bpy.ops.wm.open_mainfile(filepath=sys.argv[-2])
ob=bpy.data.objects[sys.argv[-3]]; bpy.context.view_layer.objects.active=ob; ob.select_set(True)
me=ob.data
before=len(me.polygons)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.remove_doubles(threshold=0.002)
bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.mesh.select_non_manifold(extend=False, use_wire=False, use_boundary=True, use_multi_face=False, use_non_contiguous=False, use_verts=False)
bpy.ops.mesh.fill_holes(sides=40)
bpy.ops.object.mode_set(mode='OBJECT')
bm=bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); uvl=bm.loops.layers.uv.active
new=set(f.index for f in bm.faces if f.select)
print('faces',before,'->',len(bm.faces),'new selected',len(new))
# UVs for new faces: copy centroid uv of an old neighbor, iteratively
good={f.index for f in bm.faces if f.index not in new}
for it in range(50):
    ch=0
    for i in list(new):
        f=bm.faces[i]
        nbs=[g for e in f.edges for g in e.link_faces if g.index in good]
        if nbs:
            g=nbs[0]; uvs=[l[uvl].uv.copy() for l in g.loops]
            cu=sum(u.x for u in uvs)/len(uvs); cv=sum(u.y for u in uvs)/len(uvs)
            for l in f.loops: l[uvl].uv=(cu,cv)
            good.add(i); new.discard(i); ch+=1
    if not ch: break
print('unassigned',len(new))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(me); bm.free()
bpy.ops.wm.save_as_mainfile(filepath=sys.argv[-1])
