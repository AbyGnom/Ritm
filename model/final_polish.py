import bpy,math,os
from mathutils import Vector,Matrix,Quaternion
scene=bpy.context.scene
rig=next(o for o in scene.objects if o.type=='ARMATURE')
tracks=rig.animation_data.nla_tracks
def getpose(name,frac):
 for t in tracks:t.mute=t.name!=name
 st=next(t for t in tracks if t.name==name).strips[0]
 f=st.frame_start+(st.frame_end-st.frame_start)*frac;scene.frame_set(int(f),subframe=f-int(f));bpy.context.view_layer.update()
 return {b.name:(b.rotation_quaternion.copy(),b.location.copy(),b.scale.copy(),b.matrix.copy()) for b in rig.pose.bones}
neutral=getpose('Idle',0);air=getpose('Jump',.5)
def update():bpy.context.view_layer.update()
def move_world(b,z):
 p=b.matrix.copy();p.translation.z+=z;b.matrix=p;update()
def turn_world(b,target):
 ref=neutral[b.name][3].to_quaternion()
 direction=Vector(target)-b.head
 q=(ref@Vector((0,1,0))).rotation_difference(direction.normalized())@ref
 b.matrix=Matrix.Translation(b.head)@q.to_matrix().to_4x4();update()
def leg(side,target,tilt):
 a,b,c=[rig.pose.bones[n+'.'+side] for n in ('thigh','shin','foot')]
 start=a.head.copy();l1=a.bone.length;l2=b.bone.length;goal=Vector(target)
 d=goal-start;ln=min(max(d.length,abs(l1-l2)+.001),l1+l2-.0015);d.normalize();end=start+d*ln
 k=(l1*l1-l2*l2+ln*ln)/(2*ln);h=max(0,l1*l1-k*k)**.5
 pole=Vector((.12 if side=='L' else -.12,-1,0));pole-=d*pole.dot(d);pole.normalize()
 mid=start+k*d+h*pole;turn_world(a,mid);turn_world(b,end)
 q=Quaternion((1,0,0),tilt)@neutral[c.name][3].to_quaternion();c.matrix=Matrix.Translation(c.head)@q.to_matrix().to_4x4();update()
def ease(t):return t*t*(3-2*t)
def smooth_piece(t,keys):
 for i in range(len(keys)-1):
  a,x=keys[i];b,y=keys[i+1]
  if t<=b:return x+(y-x)*ease(max(0,min(1,(t-a)/(b-a))))
 return keys[-1][1]
# Improve the jump with physical anticipation and a landing, instead of a
# rigid whole-character rise. The new legs bend independently.
old=next(t for t in tracks if t.name=='Jump');a=old.strips[0].action;tracks.remove(old);a.name='Legacy '+a.name;a.use_fake_user=False
for t in tracks:t.mute=True
act=bpy.data.actions.new('Jump');rig.animation_data.action=act;n=33
for i in range(n+1):
 t=i/n
 root=smooth_piece(t,[(0,0),(.16,-.036),(.25,-.016),(.48,.092),(.60,.071),(.76,-.028),(.89,-.013),(1,0)])
 arm=smooth_piece(t,[(0,0),(.18,.12),(.42,1),(.62,.85),(.83,.20),(1,0)])
 lift=smooth_piece(t,[(0,0),(.24,0),(.44,.031),(.61,.018),(.76,0),(1,0)])
 for b in rig.pose.bones:
  q0,l0,sc0,_=neutral[b.name];q1,l1,sc1,_=air[b.name]
  if b.name.startswith(('thigh','shin','foot')) or b.name=='root':b.rotation_quaternion=q0;b.location=l0;b.scale=sc0
  else:b.rotation_quaternion=q0.slerp(q1,arm);b.location=l0.lerp(l1,arm);b.scale=sc0.lerp(sc1,arm)
 update();move_world(rig.pose.bones['root'],root)
 for side in ('L','R'):
  base=neutral['foot.'+side][3].translation.copy();base.z+=max(0,root)+lift;base.y-=.02*min(1,lift/.03)
  leg(side,base,-.12*min(1,lift/.03))
 for b in rig.pose.bones:
  for p in ('rotation_quaternion','location','scale'):b.keyframe_insert(data_path=p,frame=i+1,group=b.name)
for fc in act.fcurves:
 for k in fc.keyframe_points:k.interpolation='LINEAR'
rig.animation_data.action=None;act.use_fake_user=True
tr=tracks.new();tr.name='Jump';tr.strips.new('Jump',1,act);tr.mute=True
# Ease isolated excessive local angular changes in the waving arm, while
# leaving the contact hand untouched. No new poses or assets.
def smooth_arm(name,side):
 tr=next(t for t in tracks if t.name==name);ac=tr.strips[0].action
 for prefix in ('upper_arm','forearm','hand','twistMid','twistEnd'):
  p=f'pose.bones["{prefix}.{side}"].rotation_quaternion'
  fcs=[next((fc for fc in ac.fcurves if fc.data_path==p and fc.array_index==k),None) for k in range(4)]
  if any(fc is None for fc in fcs):continue
  count=len(fcs[0].keyframe_points)
  qs=[Quaternion(tuple(fc.keyframe_points[i].co.y for fc in fcs)).normalized() for i in range(count)]
  for i in range(1,len(qs)):
   if qs[i-1].dot(qs[i])<0:qs[i].negate()
  maxa=max((qs[i-1].rotation_difference(qs[i]).angle for i in range(1,len(qs))),default=0)
  if maxa<math.radians(14):continue
  for _ in range(3):
   qs=[qs[0]]+[qs[i].slerp(qs[i-1].slerp(qs[i+1],.5),.48) for i in range(1,count-1)]+[qs[-1]]
  for i,q in enumerate(qs):
   for j,fc in enumerate(fcs):fc.keyframe_points[i].co.y=q[j]
  for fc in fcs:fc.update()
  print('SMOOTH',name,p,flush=True)
for name,side in [('Wave','R'),('LeanWave','L'),('RubBelly','L')]:smooth_arm(name,side)
for t in tracks:t.mute=t.name!='Idle'
scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath('hero-hands/final/ritm-mascot-hands-polished.blend'),compress=True)
for t in tracks:t.mute=False
scene.frame_set(1);bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);bpy.context.view_layer.objects.active=rig
for o in scene.objects:
 if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers):o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.abspath('hero-hands/final/mascot-polished.glb'),export_format='GLB',use_selection=True,export_yup=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_apply=False,export_normals=True,export_skins=True)
scene.render.engine='CYCLES';scene.cycles.samples=14;scene.cycles.use_denoising=False;scene.render.resolution_x=220;scene.render.resolution_y=270;scene.render.resolution_percentage=100;scene.render.film_transparent=True;scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA';scene.camera.data.type='ORTHO';scene.camera.data.ortho_scale=1.50
scene.camera.location=(.15,-2,.46);scene.camera.rotation_euler=(Vector((0,0,.46))-scene.camera.location).to_track_quat('-Z','Y').to_euler()
for name,count in [('Jump',18),('Wave',24),('LeanWave',22),('RubBelly',28)]:
 for t in tracks:t.mute=t.name!=name
 st=next(t for t in tracks if t.name==name).strips[0]
 for i in range(count):
  f=st.frame_start+(st.frame_end-st.frame_start)*i/(count-1);scene.frame_set(int(f),subframe=f-int(f));scene.render.filepath=os.path.abspath('hero-hands/final/frames/%s-%02d.png'%(name,i));bpy.ops.render.render(write_still=True)
print('COMPLETE',flush=True)
