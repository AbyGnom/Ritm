import bpy, os
root=os.path.dirname(bpy.data.filepath)
s=bpy.context.scene
camd=bpy.data.cameras.new('Pulse full width');cam=bpy.data.objects.new('Pulse full width',camd);s.collection.objects.link(cam);cam.location=(20.7,-1.4,65);cam.rotation_euler=(0,0,0);camd.type='ORTHO';camd.ortho_scale=77;s.camera=cam
s.render.resolution_x=2300;s.render.resolution_y=370;s.cycles.samples=56;s.cycles.use_denoising=False
s.render.filepath=os.path.join(root,'pulse-overview.png')
bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=bpy.data.filepath)
