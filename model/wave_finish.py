import bpy,math,os
from mathutils import Vector,Quaternion
s=bpy.context.scene;rig=next(o for o in s.objects if o.type=='ARMATURE');tracks=rig.animation_data.nla_tracks
def pose(name,frac):
 for t in tracks:t.mute=t.name!=name
 st=next(t for t in tracks if t.name==name).strips[0];f=st.frame_start+(st.frame_end-st.frame_start)*frac;s.frame_set(int(f),subframe=f-int(f));bpy.context.view_layer.update()
 return {b.name:(b.rotation_quaternion.copy(),b.location.copy(),b.scale.copy()) for b in rig.pose.bones}
def smooth(t):return t*t*(3-2*t)
rest=pose('Idle',0);lean=pose('Lean',0);wave=pose('Wave',.5);leanwave=pose('LeanWave',.5)
for name,start,end,n,side in [('Wave',rest,wave,48,'R'),('LeanWave',lean,leanwave,54,'L')]:
 old=next(t for t in tracks if t.name==name);ac=old.strips[0].action;tracks.remove(old);ac.name='Legacy '+ac.name;ac.use_fake_user=False
 for t in tracks:t.mute=True
 act=bpy.data.actions.new(name);rig.animation_data.action=act
 for i in range(n+1):
  t=i/n
  amt=smooth(t/.28) if t<.28 else 1 if t<.72 else 1-smooth((t-.72)/.28)
  envelope=0 if t<.23 or t>.77 else math.sin(math.pi*(t-.23)/.54)**2
  wiggle=.17*math.sin(math.pi*2*3*(t-.23)/.54)*envelope
  for b in rig.pose.bones:
   q0,l0,s0=start[b.name];q1,l1,s1=end[b.name]
   b.rotation_quaternion=q0.slerp(q1,amt);b.location=l0.lerp(l1,amt);b.scale=s0.lerp(s1,amt)
   if b.name=='hand.'+side:b.rotation_quaternion=b.rotation_quaternion@Quaternion((0,0,1),wiggle)
   if b.name.startswith(('index.','middle.','ring.','little.')) and b.name.endswith('.'+side):
    b.rotation_quaternion=b.rotation_quaternion@Quaternion((1,0,0),.05*envelope*math.sin(math.pi*2*3*(t-.23)/.54))
   for prop in ('rotation_quaternion','location','scale'):b.keyframe_insert(data_path=prop,frame=i+1,group=b.name)
 for fc in act.fcurves:
  for k in fc.keyframe_points:k.interpolation='LINEAR'
 rig.animation_data.action=None;act.use_fake_user=True
 tr=tracks.new();tr.name=name;tr.strips.new(name,1,act);tr.mute=True
 print('FINISHED',name,flush=True)
for t in tracks:t.mute=t.name!='Idle'
s.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath('hero-hands/final/ritm-mascot-hands-v093.blend'),compress=True)
for t in tracks:t.mute=False
s.frame_set(1);bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);bpy.context.view_layer.objects.active=rig
for o in s.objects:
 if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers):o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.abspath('hero-hands/final/mascot-v093.glb'),export_format='GLB',use_selection=True,export_yup=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_apply=False,export_normals=True,export_skins=True)
s.render.engine='CYCLES';s.cycles.samples=14;s.cycles.use_denoising=False;s.render.resolution_x=220;s.render.resolution_y=270;s.render.resolution_percentage=100;s.render.film_transparent=True;s.render.image_settings.file_format='PNG';s.render.image_settings.color_mode='RGBA';s.camera.data.type='ORTHO';s.camera.data.ortho_scale=1.50
s.camera.location=(.15,-2,.46);s.camera.rotation_euler=(Vector((0,0,.46))-s.camera.location).to_track_quat('-Z','Y').to_euler()
for name,count in [('Wave',24),('LeanWave',22)]:
 for t in tracks:t.mute=t.name!=name
 st=next(t for t in tracks if t.name==name).strips[0]
 for i in range(count):
  f=st.frame_start+(st.frame_end-st.frame_start)*i/(count-1);s.frame_set(int(f),subframe=f-int(f));s.render.filepath=os.path.abspath('hero-hands/final/frames/%s-%02d.png'%(name,i));bpy.ops.render.render(write_still=True)
print('COMPLETE',flush=True)
