import bpy, math, os, sys
from mathutils import Vector, Matrix, Quaternion
scene=bpy.context.scene
rig=next(o for o in scene.objects if o.type=='ARMATURE')
exec(compile(open("hero-hands/finger_setup_v2.py").read(),"finger_setup.py","exec"))
tracks=rig.animation_data.nla_tracks
idle=next(t for t in tracks if t.name=='Idle')
for t in tracks:t.mute=t!=idle
scene.frame_set(int(idle.strips[0].frame_start));bpy.context.view_layer.update()
base={b.name:b.matrix_basis.copy() for b in rig.pose.bones}
neutral={b.name:b.matrix.copy() for b in rig.pose.bones}
for t in list(tracks):tracks.remove(t)
rig.animation_data.action=None
for a in bpy.data.actions:a.name='Legacy '+a.name;a.use_fake_user=False
def update():bpy.context.view_layer.update()
def move_world(b,delta):
 p=b.matrix.copy();p.translation+=Vector(delta);b.matrix=p;update()
def turn_world(b,target,base_rotation=None):
 ref=(base_rotation or neutral[b.name].to_quaternion()).copy()
 direction=Vector(target)-b.head
 if direction.length<.00001:return
 axis=ref@Vector((0,1,0));q=axis.rotation_difference(direction.normalized())@ref
 b.matrix=Matrix.Translation(b.head)@q.to_matrix().to_4x4();update()
def rotate_world(b,q):
 p=b.matrix.copy();rot=q@p.to_quaternion();b.matrix=Matrix.Translation(p.translation)@rot.to_matrix().to_4x4();update()
def reset():
 for b in rig.pose.bones:b.matrix_basis=base[b.name].copy()
 update()
def ik(a,b,c,target,pole,orientation=None):
 start=a.head.copy();l1=a.bone.length;l2=b.bone.length;target=Vector(target)
 d=target-start;ln=d.length
 if ln<1e-5:return
 ln=min(max(ln,abs(l1-l2)+.001),l1+l2-.0015);d.normalize();end=start+d*ln
 k=(l1*l1-l2*l2+ln*ln)/(2*ln);h=max(0,l1*l1-k*k)**.5
 pole=Vector(pole);pole-=d*pole.dot(d)
 if pole.length<1e-5:pole=Vector((0,-1,0))
 pole.normalize();mid=start+k*d+h*pole
 turn_world(a,mid);turn_world(b,end)
 if orientation is not None:
  c.matrix=Matrix.Translation(c.head)@orientation.to_matrix().to_4x4();update()
def orthoframe(long,palm):
 y=Vector(long).normalized();z=Vector(palm);z-=y*z.dot(y)
 if z.length<.01:z=Vector((0,-1,0))-y*y.dot(Vector((0,-1,0)))
 if z.length<.01:z=Vector((0,0,1))-y*y.dot(Vector((0,0,1)))
 z.normalize();x=y.cross(z).normalized();z=x.cross(y).normalized()
 return Matrix((x,y,z)).transposed()
def curl(side,amount=.27,spread=0,thumb=None):
 # 30 individually deformable phalanges. Rest vertices remain exactly those
 # of the provided model; individual joints flex toward the real palm plane.
 for digit,coeff in [('index',.90),('middle',1.0),('ring',1.10),('little',1.16),('thumb',.64)]:
  v=amount if digit!='thumb' or thumb is None else thumb
  for i,ang in enumerate((.83,1.05,.73)):
   b=rig.pose.bones[f'{digit}.{i+1}.{side}'];b.rotation_mode='QUATERNION'
   b.rotation_quaternion=Quaternion((1,0,0),v*coeff*ang)
   if i==0 and digit!='thumb':
    off={'index':-.10,'middle':-.025,'ring':.025,'little':.11}[digit]
    b.rotation_quaternion=b.rotation_quaternion@Quaternion((0,0,1),spread*off)
   if i==0 and digit=='thumb':
    # Oppose thumb across the palm in a closed grip, rather than a rigid fan.
    sign=1 if side=='L' else -1
    b.rotation_quaternion=b.rotation_quaternion@Quaternion((0,0,1),sign*.36*v)
 update()
twist_target={}
def hand_orientation(side,handdir,palm):
 sign=1 if side=='L' else -1
 return (orthoframe(handdir,palm)@orthoframe((-sign*.24,1,-.12),palm_normal(side)).inverted()).to_quaternion()
def arm(side,wrist,handdir,palm=None,grip=.27,spread=0,orient=None):
 sign=1 if side=='L' else -1
 a,b,c=[rig.pose.bones[n+'.'+side] for n in ('upper_arm','forearm','hand')]
 # Elbows point down and slightly to the side; avoid the exaggerated chicken-wing.
 ik(a,b,c,wrist,(sign*.42,.10,-.62))
 if palm is None:palm=(-sign*.85,-.28,-.02)
 orientation=(orient or hand_orientation(side,handdir,palm)).to_matrix()
 # Forearm roll is distributed across two coaxial twist bones. Otherwise
 # the hand's full pronation collapses the wrist into a fan of skin folds.
 expected=b.matrix.to_quaternion() @ (b.bone.matrix_local.to_quaternion().inverted() @ c.bone.matrix_local.to_quaternion())
 desired_q=orientation.to_quaternion()
 axis=(b.tail-b.head).normalized()
 delta=desired_q@expected.inverted()
 # Swing/twist decomposition around the actual forearm direction.
 vec=Vector((delta.x,delta.y,delta.z));angle=2*math.atan2(vec.dot(axis),delta.w)
 while angle>math.pi:angle-=2*math.pi
 while angle<-math.pi:angle+=2*math.pi
 twist_target[side]=angle
 c.matrix=Matrix.Translation(c.head)@orientation.to_4x4();update()
 curl(side,grip,spread)
def arm_blend(side,w1,w2,d1,d2,p1,p2,amt,grip=.27,spread=0):
 q1=hand_orientation(side,d1,p1);q2=hand_orientation(side,d2,p2)
 arm(side,mix(w1,w2,amt),d1,p1,grip,spread,q1.slerp(q2,amt))
def foot(side,target,tilt=0):
 a,b,c=[rig.pose.bones[n+'.'+side] for n in ('thigh','shin','foot')]
 sign=1 if side=='L' else -1
 ik(a,b,c,target,(sign*.10,-1,0),Quaternion((1,0,0),tilt)@neutral[c.name].to_quaternion())
def mix(a,b,t):return tuple(x+(y-x)*t for x,y in zip(a,b))
def ease(t):return t*t*(3-2*t)
def neutral_hand(s):
 sign=1 if s=='L' else -1
 return ((sign*.224,.012,.391),(sign*.04,-.11,-1),(-sign*.9,-.22,0))
def relax(p=0):
 for s,sign in [('L',1),('R',-1)]:
  arm(s,(sign*(.224+.003*math.sin(p+sign)),.012+.009*math.cos(p+sign),.391+.004*math.sin(p+sign)),(sign*.04,-.11,-1),(-sign*.9,-.22,0),.26+.04*math.sin(p+sign))
def head(yaw=0,tilt=0):
 b=rig.pose.bones['head'];rotate_world(b,Quaternion((0,0,1),yaw)@Quaternion((0,1,0),tilt))
def stand(p=0):
 reset();relax(p)
def seat(u=1,p=0,move=''):
 reset();u=ease(u)
 move_world(rig.pose.bones['root'],(0,0,-.238*u))
 for s,sign in [('L',1),('R',-1)]:
  phase=p+sign*.8;ankle=(sign*.104,-.185+.018*math.sin(phase),-.074+.009*math.cos(phase))
  foot(s,mix(tuple(neutral['foot.'+s].translation),ankle,u),.16*math.sin(phase)*u)
 for s,sign in [('L',1),('R',-1)]:
  w,d,palm=neutral_hand(s)
  arm_blend(s,w,(sign*.143,-.115,.179+.003*math.sin(p+sign)),d,(sign*.12,-.48,-.86),palm,(0,.32,-1),u,.22)
 if move=='wave':
  amt=math.sin(math.pi*p)**2
  arm_blend('R',(-.143,-.115,.179),(-.265,-.080,.405+.014*math.sin(p*math.pi*6)),(-.12,-.48,-.86),(-.10,-.06,1),(0,.32,-1),(0,-1,0),amt,.22-.10*amt,amt)
 if move=='belly':
  amt=math.sin(math.pi*p)**2
  arm_blend('L',(.143,-.115,.179),(.095,-.177,.236+.018*math.sin(p*math.pi*6)),(.12,-.48,-.86),(-.98,-.10,-.12),(0,.32,-1),(0,1,.05),amt,.22+.12*amt)
 head(.10*math.sin(p)*u,.02*math.sin(p*.7)*u)
def lean(u=1,p=0,move=''):
 stand(p);u=ease(u)
 w,d,palm=neutral_hand('R')
 arm_blend('R',w,(-.298,-.015,.643),d,(-.98,-.06,-.14),palm,(0,.08,-1),u,.26-.16*u)
 head(-.07*u,.035*u)
 if move=='wave':
  amt=math.sin(math.pi*p)**2;w,d,palm=neutral_hand('L')
  arm_blend('L',w,(.272,-.063,.685+.012*math.sin(p*math.pi*7)),d,(.12,-.05,1),palm,(0,-1,0),amt,.26-.14*amt,amt)
def walk(p):
 reset();move_world(rig.pose.bones['root'],(0,0,-.025+.008*math.cos(4*math.pi*p)))
 for side,offset in [('L',0),('R',.5)]:
  sg=1 if side=='L' else -1;ph=(p+offset)%1
  if ph<.5:t=ph*2;y=-.070+.140*t;lift=0;tilt=0
  else:t=(ph-.5)*2;y=.070-.140*ease(t);lift=.040*math.sin(math.pi*t)**2;tilt=.12*math.sin(math.pi*t)
  foot(side,(sg*.102,neutral['foot.'+side].translation.y+y,.083+lift),tilt)
  arm(side,(sg*.224,.008-.061*math.cos(2*math.pi*(p+offset)),.393-.007*math.sin(2*math.pi*(p+offset))),(sg*.04,-.10-.12*math.cos(2*math.pi*(p+offset)),-1),(-sg*.9,-.22,0),.32+.05*math.sin(2*math.pi*(p+offset)))
def gesture(name,t):
 stand(2*math.pi*t);amt=math.sin(math.pi*t)**2
 if name=='Wave':
  w,d,palm=neutral_hand('R');arm_blend('R',w,(-.285,-.062,.690+.014*math.sin(t*math.pi*8)),d,(-.14+.15*math.sin(t*math.pi*8),-.03,1),palm,(0,-1,0),amt,.26-.16*amt,amt)
 elif name=='RubBelly':
  w,d,palm=neutral_hand('L');arm_blend('L',w,(.09,-.176,.467+.023*math.sin(t*math.pi*6)),d,(-.98,-.24,-.05),palm,(0,1,0),amt,.26+.10*amt);head(.06*amt,.04*amt)
 elif name=='ScratchHead':
  w,d,palm=neutral_hand('R');arm_blend('R',w,(-.183,-.058,.813+.011*math.sin(t*math.pi*9)),d,(.28,-.04,.96),palm,(.9,.05,.1),amt,.26+.23*amt);head(.11*amt,.07*amt)
 elif name=='LookAround':head(.34*math.sin(t*math.pi*2),.045*math.sin(t*math.pi*2))
 elif name=='Sway':
  head(.05*math.sin(t*math.pi*2),.055*math.sin(t*math.pi*2))
  for s,sg in [('L',1),('R',-1)]:arm(s,(sg*.224,.012+.025*math.sin(t*math.pi*2+sg),.391),(sg*.04,-.11,-1),(-sg*.9,-.22,0),.26)
 elif name=='Celebrate':
  for s,sg in [('L',1),('R',-1)]:
   w,d,palm=neutral_hand(s);arm_blend(s,w,(sg*.252,-.12,.644+.025*math.sin(t*math.pi*8+sg)),d,(sg*.65,-.10,.74),palm,(0,-1,0),amt,.26-.14*amt,amt)
 elif name=='Jump':
  move_world(rig.pose.bones['root'],(0,0,.085*amt))
  for s,sg in [('L',1),('R',-1)]:
   w,d,palm=neutral_hand(s);arm_blend(s,w,(sg*.292,-.12,.603),d,(sg*.6,-.12,.72),palm,(0,-1,0),amt,.26-.10*amt)
def action(name,seconds,fn):
 act=bpy.data.actions.new(name);rig.animation_data.action=act;n=round(seconds*30)
 previous={}
 for i in range(n+1):
  fn(i/n)
  for side in ('L','R'):
   angle=twist_target.get(side,0)
   if side in previous:
    while angle-previous[side]>math.pi:angle-=2*math.pi
    while angle-previous[side]<-math.pi:angle+=2*math.pi
   previous[side]=angle
   angle=2.75*math.tanh(angle/2.75)
   for bone,k in [('twistMid',.46),('twistEnd',.94)]:
    twist=rig.pose.bones[bone+'.'+side];twist.rotation_mode='QUATERNION';twist.rotation_quaternion=Quaternion((0,1,0),angle*k)
  update()
  for b in rig.pose.bones:
   for prop in ['rotation_quaternion','location','scale']:b.keyframe_insert(data_path=prop,frame=i+1,group=b.name)
 for fc in act.fcurves:
  for k in fc.keyframe_points:k.interpolation='LINEAR'
 rig.animation_data.action=None;act.use_fake_user=True
 tr=tracks.new();tr.name=name;tr.strips.new(name,1,act);tr.mute=True
 return tr
defs=[
 ('Idle',3.2,lambda t:stand(t*math.pi*2)),
 ('Walk',32/30,walk),
 ('Sit',3.2,lambda t:seat(1,t*math.pi*2)),
 ('SitDown',.90,lambda t:seat(t,0)),
 ('StandUp',.90,lambda t:seat(1-t,0)),
 ('SitWave',1.8,lambda t:seat(1,t,'wave')),
 ('SitBelly',2.2,lambda t:seat(1,t,'belly')),
 ('Lean',3.2,lambda t:lean(1,t*math.pi*2)),
 ('LeanIn',.65,lambda t:lean(t,0)),
 ('LeanOut',.65,lambda t:lean(1-t,0)),
 ('LeanWave',1.8,lambda t:lean(1,t,'wave')),
 
 *[(n,d,lambda t,n=n:gesture(n,t)) for n,d in [('Wave',1.6),('RubBelly',2.2),('ScratchHead',2.1),('LookAround',3),('Sway',3.2),('Celebrate',2.2),('Jump',1.1)]]
]
for name,d,fn in defs:
 action(name,d,fn);print('BUILT',name,flush=True)
idle=next(t for t in tracks if t.name=='Idle')
for t in tracks:t.mute=t!=idle
scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath('hero-hands/final/ritm-mascot-hands.blend'),compress=True)
for t in tracks:t.mute=False
scene.frame_set(1)
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True)
for o in scene.objects:
 if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers):o.select_set(True)
bpy.context.view_layer.objects.active=rig
bpy.ops.export_scene.gltf(filepath=os.path.abspath('hero-hands/final/mascot.glb'),export_format='GLB',use_selection=True,export_yup=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_apply=False,export_normals=True,export_skins=True)
# Transparent atlases use one framing for standing and seated positions. Keep
# dangling feet in frame. A right-facing side camera is used for the gait.
scene.render.engine='CYCLES';scene.cycles.samples=14;scene.cycles.use_denoising=False
scene.render.resolution_x=220;scene.render.resolution_y=270;scene.render.resolution_percentage=100
scene.render.film_transparent=True;scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA'
scene.camera.data.type='ORTHO';scene.camera.data.ortho_scale=1.50
os.makedirs('hero-hands/final/frames',exist_ok=True)
counts={'Idle':40,'Walk':32,'Sit':40,'SitDown':16,'StandUp':16,'SitWave':22,'SitBelly':26,'Lean':36,'LeanIn':12,'LeanOut':12,'LeanWave':22,'Wave':24,'RubBelly':28,'ScratchHead':28,'LookAround':36,'Sway':36,'Celebrate':28,'Jump':18}
loop={'Idle','Walk','Sit','Lean','Sway'}
# Render critical poses first, then all frames. Source is the real rig.
for name in ['Idle','Sit','Wave','RubBelly','Lean','Walk','SitDown','StandUp','SitWave','LeanWave','Celebrate','SitBelly','LeanIn','LeanOut','ScratchHead','LookAround','Sway','Jump']:
 tr=next(t for t in tracks if t.name==name)
 for other in tracks:other.mute=other!=tr
 cam=scene.camera;cam.location=(-1.8,-1.35,.46) if name=='Walk' else (.15,-2,.46);cam.rotation_euler=(Vector((0,0,.46))-cam.location).to_track_quat('-Z','Y').to_euler()
 count=counts[name];strip=tr.strips[0]
 for i in range(count):
  f=strip.frame_start+(strip.frame_end-strip.frame_start)*i/(count if name in loop else count-1)
  scene.frame_set(int(f),subframe=f-int(f));scene.render.filepath=os.path.abspath('hero-hands/final/frames/%s-%02d.png'%(name,i));bpy.ops.render.render(write_still=True)
 print('RENDERED',name,flush=True)
print('COMPLETE',flush=True)
