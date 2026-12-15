import bpy, sys, bmesh, numpy as np
src,dst,zmax=sys.argv[-3],sys.argv[-2],float(sys.argv[-1])
bpy.ops.wm.open_mainfile(filepath=src)
ob=bpy.data.objects['RoyalElf']; me=ob.data
img=None
for m in me.materials:
    for n in m.node_tree.nodes:
        if n.type=='TEX_IMAGE' and img is None: img=n.image
W,H=img.size; px=np.array(img.pixels[:]).reshape(H,W,4)
bm=bmesh.new(); bm.from_mesh(me); uv=bm.loops.layers.uv.active
kill=[]
for f in bm.faces:
    c=f.calc_center_median()
    if c.z>zmax: continue
    u=sum(l[uv].uv.x for l in f.loops)/len(f.loops); v=sum(l[uv].uv.y for l in f.loops)/len(f.loops)
    r,g,b,_=px[min(H-1,int(v*H))%H, min(W-1,int(u*W))%W]
    if b>r+0.08 and b>g+0.02: kill.append(f)
print('blue faces removed',len(kill))
bmesh.ops.delete(bm,geom=kill,context='FACES')
bm.to_mesh(me); bm.free()
bpy.ops.wm.save_as_mainfile(filepath=dst)
