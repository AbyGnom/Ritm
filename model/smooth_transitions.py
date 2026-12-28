import bpy,math,os
from mathutils import Vector,Quaternion
s=bpy.context.scene;rig=next(o for o in s.objects if o.type=='ARMATURE')
tracks=rig.animation_data.nla_tracks
def getpose(name,frac):
 for t in tracks:t.mute=t.name!=name
 t=next(t for t in tracks if t.name==name);st=t.strips[0]
 f=st.frame_start+(st.frame_end-st.frame_start)*frac;s.frame_set(int(f),subframe=f-int(f));bpy.context.view_layer.update()
 return {b.name:(b.rotation_quaternion.copy(),b.location.copy(),b.scale.copy()) for b in rig.pose.bones}
neutral=getpose('Idle',0);lean=getpose('Lean',0);scratch=getpose('ScratchHead',.50)
for name,start,end,n in [('LeanIn',neutral,lean,20),('LeanOut',lean,neutral,20),('ScratchHead',neutral,scratch,63)]:
 old=next(t for t in tracks if t.name==name);a=old.strips[0].action;tracks.remove(old);a.name='Legacy '+a.name;a.use_fake_user=False
 for t in tracks:t.mute=True
 act=bpy.data.actions.new(name);rig.animation_data.action=act
 for i in range(n+1):
  t=i/n
  amt=t*t*(3-2*t) if name!='ScratchHead' else math.sin(math.pi*t)**2
  for b in rig.pose.bones:
   q0,l0,s0=start[b.name];q1,l1,s1=end[b.name]
   b.rotation_mode='QUATERNION';b.rotation_quaternion=q0.slerp(q1,amt);b.location=l0.lerp(l1,amt);b.scale=s0.lerp(s1,amt)
   if name=='ScratchHead' and b.name=='hand.R':
    # Small repeated scratching motions once the arm reaches the head.
    strength=math.sin(math.pi*t)**8
    b.rotation_quaternion=b.rotation_quaternion@Quaternion((1,0,0),.09*math.sin(12*math.pi*t)*strength)
   if name=='ScratchHead' and b.name.startswith(('index.','middle.','ring.','little.')) and b.name.endswith('.R'):
    strength=math.sin(math.pi*t)**8
    b.rotation_quaternion=b.rotation_quaternion@Quaternion((1,0,0),.12*math.sin(12*math.pi*t+.2*int(b.name.split('.')[1]))*strength)
   for p in ('rotation_quaternion','location','scale'):b.keyframe_insert(data_path=p,frame=i+1,group=b.name)
 for fc in act.fcurves:
  for k in fc.keyframe_points:k.interpolation='LINEAR'
 rig.animation_data.action=None;act.use_fake_user=True
 tr=tracks.new();tr.name=name;tr.strips.new(name,1,act);tr.mute=True
 print('SMOOTHED',name,flush=True)
for t in tracks:t.mute=t.name!='Idle'
s.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath('hero-hands/final/ritm-mascot-hands-final.blend'),compress=True)
for t in tracks:t.mute=False
s.frame_set(1);bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);bpy.context.view_layer.objects.active=rig
for o in s.objects:
 if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers):o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.abspath('hero-hands/final/mascot-final.glb'),export_format='GLB',use_selection=True,export_yup=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_apply=False,export_normals=True,export_skins=True)
s.render.engine='CYCLES';s.cycles.samples=14;s.cycles.use_denoising=False;s.render.resolution_x=220;s.render.resolution_y=270;s.render.resolution_percentage=100;s.render.film_transparent=True;s.render.image_settings.file_format='PNG';s.render.image_settings.color_mode='RGBA';s.camera.data.type='ORTHO';s.camera.data.ortho_scale=1.50
s.camera.location=(.15,-2,.46);s.camera.rotation_euler=(Vector((0,0,.46))-s.camera.location).to_track_quat('-Z','Y').to_euler()
for name,count in [('ScratchHead',28),('LeanIn',12),('LeanOut',12)]:
 for t in tracks:t.mute=t.name!=name
 st=next(t for t in tracks if t.name==name).strips[0]
 for i in range(count):
  f=st.frame_start+(st.frame_end-st.frame_start)*i/(count-1);s.frame_set(int(f),subframe=f-int(f));s.render.filepath=os.path.abspath('hero-hands/final/frames/%s-%02d.png'%(name,i));bpy.ops.render.render(write_still=True)
print('COMPLETE',flush=True)
