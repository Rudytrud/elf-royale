import bpy, sys, bmesh
src,dst,minf=sys.argv[-3],sys.argv[-2],int(sys.argv[-1])
bpy.ops.wm.open_mainfile(filepath=src)
ob=bpy.data.objects['RoyalElf']; bm=bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table()
seen=set(); kill=[]; sizes=[]
for f in bm.faces:
    if f.index in seen: continue
    comp=[];st=[f];seen.add(f.index)
    while st:
        x=st.pop();comp.append(x)
        for e in x.edges:
            for g in e.link_faces:
                if g.index not in seen: seen.add(g.index);st.append(g)
    sizes.append(len(comp))
    if len(comp)<minf: kill+=comp
print('islands',len(sizes),'largest',sorted(sizes)[-5:],'removed faces',len(kill))
bmesh.ops.delete(bm,geom=kill,context='FACES'); bm.to_mesh(ob.data); bm.free()
bpy.ops.wm.save_as_mainfile(filepath=dst)
