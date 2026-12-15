import bpy, sys, math
bpy.ops.wm.open_mainfile(filepath=sys.argv[-2])
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=24; sc.cycles.use_denoising=False
sc.render.resolution_x=512; sc.render.resolution_y=512
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(0.6,0.65,0.75,1)
sun=bpy.data.objects.new('sun',bpy.data.lights.new('sun','SUN')); sun.data.energy=3; sun.rotation_euler=(math.radians(50),0,math.radians(20)); sc.collection.objects.link(sun)
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); cam.data.type='ORTHO'; cam.data.ortho_scale=0.45; sc.collection.objects.link(cam); sc.camera=cam
cam.location=(0,-3,0.72); cam.rotation_euler=(math.radians(90),0,0)
sc.render.filepath=sys.argv[-1]; bpy.ops.render.render(write_still=True)
