import bpy, math, os, sys
from mathutils import Vector, Matrix, Quaternion
scene=bpy.context.scene
rig=next(o for o in scene.objects if o.type=='ARMATURE')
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
def arm(side,wrist,handdir):
 sign=1 if side=='L' else -1
 a,b,c=[rig.pose.bones[n+'.'+side] for n in ('upper_arm','forearm','hand')]
 ik(a,b,c,wrist,(sign*.7,.1,-.12))
 turn_world(c,c.head+Vector(handdir))
def foot(side,target,tilt=0):
 a,b,c=[rig.pose.bones[n+'.'+side] for n in ('thigh','shin','foot')]
 sign=1 if side=='L' else -1
 ik(a,b,c,target,(sign*.10,-1,0),Quaternion((1,0,0),tilt)@neutral[c.name].to_quaternion())
def mix(a,b,t):return tuple(x+(y-x)*t for x,y in zip(a,b))
def ease(t):return t*t*(3-2*t)
def relax(p=0):
 for s,sign in [('L',1),('R',-1)]:
  arm(s,(sign*(.210+.004*math.sin(p+sign)),.012+.006*math.cos(p+sign),.404+.005*math.sin(p+sign)),(sign*.04,-.10,-1))
def head(yaw=0,tilt=0):
 b=rig.pose.bones['head'];rotate_world(b,Quaternion((0,0,1),yaw)@Quaternion((0,1,0),tilt))
def stand(p=0):
 reset();relax(p)
def seat(u=1,p=0,move=''):
 reset()
 u=ease(u)
 move_world(rig.pose.bones['root'],(0,0,-.238*u))
 for s,sign in [('L',1),('R',-1)]:
  phase=p+sign*.8
  # The thigh lies forward above the seat, lower leg swings freely below its edge.
  ankle=(sign*.104,-.185+.018*math.sin(phase),-.074+.009*math.cos(phase))
  target=mix(tuple(neutral['foot.'+s].translation),ankle,u)
  foot(s,target,.16*math.sin(phase)*u)
 for s,sign in [('L',1),('R',-1)]:
  target=mix((sign*.210,.012,.404),(sign*.151,-.128,.074+.16),u)
  arm(s,target,mix((sign*.04,-.10,-1),(sign*.08,-.83,-.35),u))
 if move=='wave':
  amt=math.sin(math.pi*p)**.65
  target=mix((-.151,-.128,.234),(-.273,-.080,.385+.015*math.sin(p*math.pi*6)),amt)
  arm('R',target,mix((-.04,-.83,-.35),(-.05,-.10,.99),amt))
 if move=='belly':
  amt=math.sin(math.pi*p)**.65
  arm('L',mix((.151,-.128,.234),(.065,-.169,.245+.015*math.sin(p*math.pi*6)),amt),mix((.08,-.83,-.35),(-.98,-.1,-.08),amt))
 head(.10*math.sin(p)*u,.02*math.sin(p*.7)*u)
def lean(u=1,p=0,move=''):
 stand(p);u=ease(u)
 # Wrist and palm point down slightly onto the stable crest. Opposite arm rests.
 arm('R',mix((-.210,.012,.404),(-.301,-.013,.650),u),mix((-.04,-.10,-1),(-.89,-.06,-.44),u))
 head(-.07*u,.035*u)
 if move=='wave':
  amt=math.sin(math.pi*p)**.65
  arm('L',mix((.210,.012,.404),(.269,-.063,.685+.012*math.sin(p*math.pi*7)),amt),mix((.04,-.10,-1),(.12,-.05,1),amt))
def walk(p):
 reset();move_world(rig.pose.bones['root'],(0,0,-.025+.008*math.cos(4*math.pi*p)))
 for side,offset in [('L',0),('R',.5)]:
  sg=1 if side=='L' else -1;ph=(p+offset)%1
  if ph<.5:t=ph*2;y=-.070+.140*t;lift=0;tilt=0
  else:t=(ph-.5)*2;y=.070-.140*ease(t);lift=.040*math.sin(math.pi*t)**2;tilt=.12*math.sin(math.pi*t)
  foot(side,(sg*.102,neutral['foot.'+side].translation.y+y,.083+lift),tilt)
  # Counter-swing is small but visible, both hands point down naturally.
  arm(side,(sg*.210,.012-.055*math.cos(2*math.pi*(p+offset)),.405-.006*math.sin(2*math.pi*(p+offset))),(sg*.04,-.12-.10*math.cos(2*math.pi*(p+offset)),-1))
def gesture(name,t):
 stand(2*math.pi*t)
 amt=math.sin(math.pi*t)**.7
 if name=='Wave':
  arm('R',mix((-.210,.012,.404),(-.285,-.062,.690+.014*math.sin(t*math.pi*8)),amt),mix((-.04,-.10,-1),(-.14+.15*math.sin(t*math.pi*8),-.03,1),amt))
 elif name=='RubBelly':
  arm('L',mix((.210,.012,.404),(.064,-.174,.467+.023*math.sin(t*math.pi*6)),amt),mix((.04,-.10,-1),(-.96,-.24,-.05),amt));head(.06*amt,.04*amt)
 elif name=='ScratchHead':
  arm('R',mix((-.210,.012,.404),(-.183,-.058,.813+.011*math.sin(t*math.pi*9)),amt),mix((-.04,-.10,-1),(.28,-.04,.96),amt));head(.11*amt,.07*amt)
 elif name=='LookAround':head(.34*math.sin(t*math.pi*2),.045*math.sin(t*math.pi*2))
 elif name=='Sway':
  head(.05*math.sin(t*math.pi*2),.055*math.sin(t*math.pi*2))
  for s,sg in [('L',1),('R',-1)]:
   arm(s,(sg*.211,.012+.025*math.sin(t*math.pi*2+sg),.405),(sg*.04,-.10,-1))
 elif name=='Celebrate':
  for s,sg in [('L',1),('R',-1)]:
   arm(s,mix((sg*.210,.012,.404),(sg*.252,-.12,.644+.025*math.sin(t*math.pi*8+sg)),amt),mix((sg*.04,-.10,-1),(sg*.65,-.10,.74),amt))
 elif name=='Jump':
  move_world(rig.pose.bones['root'],(0,0,.085*amt))
  for s,sg in [('L',1),('R',-1)]:
   arm(s,mix((sg*.210,.012,.404),(sg*.292,-.12,.603),amt),mix((sg*.04,-.10,-1),(sg*.6,-.12,.72),amt))
def action(name,seconds,fn):
 act=bpy.data.actions.new(name);rig.animation_data.action=act;n=round(seconds*30)
 for i in range(n+1):
  fn(i/n)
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
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath('hero-choreo/ritm-mascot-choreo.blend'),compress=True)
for t in tracks:t.mute=False
scene.frame_set(1)
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True)
for o in scene.objects:
 if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers):o.select_set(True)
bpy.context.view_layer.objects.active=rig
bpy.ops.export_scene.gltf(filepath=os.path.abspath('hero-choreo/mascot.glb'),export_format='GLB',use_selection=True,export_yup=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_apply=False,export_normals=True,export_skins=True)
# Transparent atlases use one framing for standing and seated positions. Keep
# dangling feet in frame. A right-facing side camera is used for the gait.
scene.render.engine='CYCLES';scene.cycles.samples=14;scene.cycles.use_denoising=False
scene.render.resolution_x=220;scene.render.resolution_y=270;scene.render.resolution_percentage=100
scene.render.film_transparent=True;scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA'
scene.camera.data.type='ORTHO';scene.camera.data.ortho_scale=1.50
os.makedirs('hero-choreo/frames',exist_ok=True)
counts={'Idle':40,'Walk':32,'Sit':40,'SitDown':16,'StandUp':16,'SitWave':22,'SitBelly':26,'Lean':36,'LeanIn':12,'LeanOut':12,'LeanWave':22,'Wave':24,'RubBelly':28,'ScratchHead':28,'LookAround':36,'Sway':36,'Celebrate':28,'Jump':18}
loop={'Idle','Walk','Sit','Lean','Sway'}
# Render critical poses first, then all frames. Source is the real rig.
for name in ['Idle','Sit','Lean','SitDown','StandUp','Walk','RubBelly','SitWave','LeanWave','Celebrate','SitBelly','LeanIn','LeanOut','Wave','ScratchHead','LookAround','Sway','Jump']:
 tr=next(t for t in tracks if t.name==name)
 for other in tracks:other.mute=other!=tr
 cam=scene.camera;cam.location=(-1.8,-1.35,.46) if name=='Walk' else (.15,-2,.46);cam.rotation_euler=(Vector((0,0,.46))-cam.location).to_track_quat('-Z','Y').to_euler()
 count=counts[name];strip=tr.strips[0]
 for i in range(count):
  f=strip.frame_start+(strip.frame_end-strip.frame_start)*i/(count if name in loop else count-1)
  scene.frame_set(int(f),subframe=f-int(f));scene.render.filepath=os.path.abspath('hero-choreo/frames/%s-%02d.png'%(name,i));bpy.ops.render.render(write_still=True)
 print('RENDERED',name,flush=True)
print('COMPLETE',flush=True)
