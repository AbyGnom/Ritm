import bpy,math,os,sys
from mathutils import Vector,Matrix,Quaternion
s=bpy.context.scene
rig=next(o for o in s.objects if o.type=='ARMATURE')
tracks=rig.animation_data.nla_tracks
def update():bpy.context.view_layer.update()
def getpose(name,frac):
 for t in tracks:t.mute=t.name!=name
 st=next(t for t in tracks if t.name==name).strips[0]
 f=st.frame_start+(st.frame_end-st.frame_start)*frac;s.frame_set(int(f),subframe=f-int(f));update()
 return {b.name:(b.rotation_quaternion.copy(),b.location.copy(),b.scale.copy(),b.matrix.copy()) for b in rig.pose.bones}
base=getpose('Idle',0)
for t in tracks:t.mute=True
rig.animation_data.action=None
def apply(p):
 for b in rig.pose.bones:b.rotation_quaternion,b.location,b.scale=p[b.name][:3]
 update()
def orient(b,goal):
 q=b.matrix.to_quaternion();axis=q@Vector((0,1,0));direction=(goal-b.head).normalized()
 b.matrix=Matrix.Translation(b.head)@(axis.rotation_difference(direction)@q).to_matrix().to_4x4();update()
def normal(side):return Vector((.55 if side=='L' else -.55,0,-.835)).normalized()
def frame(long,palm):
 y=Vector(long).normalized();z=Vector(palm);z=(z-y*z.dot(y)).normalized();x=y.cross(z).normalized();z=x.cross(y).normalized()
 return Matrix((x,y,z)).transposed()
def arm(side,wrist,handdir,palm,grip=.30):
 sg=1 if side=='L' else -1
 a,b,c=[rig.pose.bones[n+'.'+side] for n in ('upper_arm','forearm','hand')]
 start=a.head.copy();l1=a.bone.length;l2=b.bone.length;axis=Vector(wrist)-start
 ln=min(max(axis.length,abs(l1-l2)+.002),l1+l2-.004);axis.normalize()
 end=start+axis*ln;k=(l1*l1-l2*l2+ln*ln)/(2*ln);h=max(0,l1*l1-k*k)**.5
 pole=Vector((sg*.85,.12,-.38));pole-=axis*pole.dot(axis);pole.normalize()
 mid=start+k*axis+h*pole
 orient(a,mid);orient(b,end)
 q=(frame(handdir,palm)@frame((-sg*.24,1,-.12),normal(side)).inverted()).to_quaternion()
 c.matrix=Matrix.Translation(c.head)@q.to_matrix().to_4x4();update()
 expected=b.matrix.to_quaternion()@(b.bone.matrix_local.to_quaternion().inverted()@c.bone.matrix_local.to_quaternion())
 delta=q@expected.inverted();ax=(b.tail-b.head).normalized();ang=2*math.atan2(Vector((delta.x,delta.y,delta.z)).dot(ax),delta.w)
 while ang>math.pi:ang-=2*math.pi
 while ang<-math.pi:ang+=2*math.pi
 ang=2.75*math.tanh(ang/2.75)
 for n,k in [('twistMid',.46),('twistEnd',.94)]:rig.pose.bones[n+'.'+side].rotation_quaternion=Quaternion((0,1,0),ang*k)
 for digit,coef in [('index',.90),('middle',1),('ring',1.1),('little',1.16),('thumb',.64)]:
  for i,angle in enumerate((.83,1.05,.73)):
   bone=rig.pose.bones[f'{digit}.{i+1}.{side}'];bone.rotation_quaternion=Quaternion((1,0,0),grip*coef*angle)
   if digit=='thumb' and i==0:bone.rotation_quaternion=bone.rotation_quaternion@Quaternion((0,0,1),sg*.36*grip)
 update()
def leg(side,goal,knee_pole,tilt):
 a,b,c=[rig.pose.bones[n+'.'+side] for n in ('thigh','shin','foot')]
 start=a.head.copy();l1=a.bone.length;l2=b.bone.length;axis=Vector(goal)-start
 ln=min(max(axis.length,abs(l1-l2)+.002),l1+l2-.002);axis.normalize();end=start+axis*ln
 k=(l1*l1-l2*l2+ln*ln)/(2*ln);h=max(0,l1*l1-k*k)**.5
 pole=Vector(knee_pole);pole-=axis*pole.dot(axis);pole.normalize()
 orient(a,start+k*axis+h*pole);orient(b,end)
 q=Quaternion((1,0,0),tilt)@base[c.name][3].to_quaternion()
 c.matrix=Matrix.Translation(c.head)@q.to_matrix().to_4x4();update()
def rotate(name,axis,angle):
 b=rig.pose.bones[name];m=b.matrix.copy();b.matrix=Matrix.Translation(m.translation)@(Quaternion(axis,angle)@m.to_quaternion()).to_matrix().to_4x4();update()
def move(name,dz):
 b=rig.pose.bones[name];m=b.matrix.copy();m.translation.z+=dz;b.matrix=m;update()
# time, pelvis lowering, ankle forward displacement, ankle height, knee pole-up,
# foot pitch, wrist x/y/z, fingertip direction x/y/z, palm direction x/y/z,
# torso pitch, chin tilt. Ground contacts keep original ankle height.
K=[
 (0.00,0,0,0,0,0, (.225,.016,.393),(.05,-.28,-.96),(-.86,-.2,0),0,0),
 (.13,-.055,0,0,0,0, (.245,.085,.425),(.04,.44,-.90),(-.75,-.12,0),.14,.03),
 (.22,-.077,0,0,0,0, (.266,.095,.46),(.10,.52,-.85),(-.70,-.12,.05),.19,.02),
 (.34,0,0,.005,0,-.12, (.245,-.065,.805),(.14,-.12,.98),(0,-1,0),-.04,-.13),
 (.43,0,-.065,.105,.40,-.30, (.185,-.15,.59),(.04,-.66,-.74),(0,.80,-.60),-.06,-.12),
 (.57,0,-.145,.187,.63,-.43, (.192,-.155,.442),(-.18,-.34,-.92),(0,.52,-.85),.17,.13),
 (.68,0,-.15,.184,.63,-.39, (.188,-.16,.445),(-.18,-.35,-.91),(0,.52,-.85),.17,.12),
 (.80,0,-.04,.052,.20,-.15, (.255,-.12,.525),(.47,-.42,-.75),(0,.85,-.35),.06,.04),
 (.88,0,0,0,0,0, (.275,-.075,.51),(.65,-.10,-.75),(0,.9,-.15),0,0),
 (.94,-.062,0,0,0,0, (.275,-.10,.44),(.51,-.28,-.82),(0,.85,-.3),.15,.04),
 (1.0,0,0,0,0,0, (.226,.016,.394),(.05,-.28,-.96),(-.86,-.2,0),0,0)]
def sample(t):
 for a,b in zip(K,K[1:]):
  if a[0]<=t<=b[0]:
   u=(t-a[0])/(b[0]-a[0]);u=u*u*(3-2*u)
   return tuple(tuple(x+(y-x)*u for x,y in zip(v,w)) if isinstance(v,tuple) else v+(w-v)*u for v,w in zip(a[1:],b[1:]))
 return K[-1][1:]
def pose(t):
 apply(base);dz,dy,az,kp,tilt,w,d,p,torso,head=sample(t)
 move('root',dz);rotate('spine',(1,0,0),torso);rotate('head',(1,0,0),head)
 for side in ['L','R']:
  sg=1 if side=='L' else -1
  ankle=base['foot.'+side][3].translation
  leg(side,(ankle.x,ankle.y+dy,ankle.z+az),(sg*.16,-1,kp),tilt)
  arm(side,(sg*w[0],w[1],w[2]+dz*.55),(sg*d[0],d[1],d[2]),(sg*p[0],p[1],p[2]),.24+.16*math.sin(math.pi*t)**2)
def render(label,cam=(.15,-2,.42)):
 s.camera.location=cam;s.camera.rotation_euler=(Vector((0,0,.49))-s.camera.location).to_track_quat('-Z','Y').to_euler()
 s.render.filepath=os.path.abspath('flip-work/'+label+'.png');bpy.ops.render.render(write_still=True)
if '--preview' in sys.argv:
 s.render.engine='CYCLES';s.cycles.samples=14;s.cycles.use_denoising=False;s.render.resolution_x=370;s.render.resolution_y=440;s.render.resolution_percentage=100;s.render.film_transparent=True;s.render.image_settings.file_format='PNG';s.render.image_settings.color_mode='RGBA';s.camera.data.type='ORTHO';s.camera.data.ortho_scale=1.28
 for j,t in enumerate([0,.13,.22,.34,.43,.57,.68,.80,.88,.94,1]):
  pose(t);render('pose-'+str(j)+'-front');render('pose-'+str(j)+'-side',(-1.6,-1.7,.42))
else:
 act=bpy.data.actions.new('HookFlipBody');rig.animation_data.action=act;prev={}
 for i in range(37):
  s.frame_set(i+1);pose(i/36)
  for b in rig.pose.bones:
   q=b.rotation_quaternion.copy()
   if b.name in prev and q.dot(prev[b.name])<0:q.negate()
   b.rotation_quaternion=q;prev[b.name]=q.copy()
   for prop in ('rotation_quaternion','location','scale'):b.keyframe_insert(data_path=prop,frame=i+1,group=b.name)
 for fc in act.fcurves:
  for k in fc.keyframe_points:k.interpolation='LINEAR'
 rig.animation_data.action=None;act.use_fake_user=True
 tr=tracks.new();tr.name='HookFlipBody';tr.strips.new('HookFlipBody',1,act)
 for t in tracks:t.mute=t.name!='Idle'
 s.frame_set(1);bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath('flip-work/boss-hook-flip.blend'),compress=True)
 for t in tracks:t.mute=t.name!='HookFlipBody'
 s.frame_set(1);bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);bpy.context.view_layer.objects.active=rig
 for o in s.objects:
  if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers):o.select_set(True)
 bpy.ops.export_scene.gltf(filepath=os.path.abspath('flip-work/flip.glb'),export_format='GLB',use_selection=True,export_yup=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_apply=False,export_normals=True,export_skins=True)
