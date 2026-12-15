import bpy, sys, math, mathutils
blend, out, views = sys.argv[-3], sys.argv[-2], sys.argv[-1].split(',')
bpy.ops.wm.open_mainfile(filepath=blend)
sc=bpy.context.scene
sc.render.engine='CYCLES'; sc.cycles.samples=24; sc.cycles.device='CPU'; sc.cycles.use_denoising=False
sc.render.resolution_x=512; sc.render.resolution_y=512; sc.render.film_transparent=False
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(0.55,0.6,0.7,1); w.node_tree.nodes['Background'].inputs[1].default_value=1.0
sun=bpy.data.objects.new('sun',bpy.data.lights.new('sun','SUN')); sun.data.energy=3; sun.rotation_euler=(math.radians(50),0,math.radians(30)); sc.collection.objects.link(sun)
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); cam.data.type='ORTHO'; cam.data.ortho_scale=1.15; sc.collection.objects.link(cam); sc.camera=cam
import os
for v in views:
    a=float(v); r=3.0
    cam.location=(r*math.sin(math.radians(a)), -r*math.cos(math.radians(a)), 0.5)
    cam.rotation_euler=(math.radians(90),0,math.radians(a))
    sc.render.filepath=f'{out}_{int(a)}.png'; bpy.ops.render.render(write_still=True)
