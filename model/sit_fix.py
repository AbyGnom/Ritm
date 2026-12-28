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
def apply(p):
 for b in rig.pose.bones:
  b.rotation_quaternion,b.location,b.scale=p[b.name][:3]
 update()
def orient(b,goal):
 q=b.matrix.to_quaternion();axis=q@Vector((0,1,0)); direction=(goal-b.head).normalized()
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
 delta=q@expected.inverted(); ax=(b.tail-b.head).normalized();ang=2*math.atan2(Vector((delta.x,delta.y,delta.z)).dot(ax),delta.w)
 while ang>math.pi:ang-=2*math.pi
 while ang<-math.pi:ang+=2*math.pi
 ang=2.75*math.tanh(ang/2.75)
 for n,k in [('twistMid',.46),('twistEnd',.94)]:rig.pose.bones[n+'.'+side].rotation_quaternion=Quaternion((0,1,0),ang*k)
 for digit,coef in [('index',.90),('middle',1),('ring',1.1),('little',1.16),('thumb',.64)]:
  for i,angle in enumerate((.83,1.05,.73)):
   bone=rig.pose.bones[f'{digit}.{i+1}.{side}'];bone.rotation_quaternion=Quaternion((1,0,0),grip*coef*angle)
   if digit=='thumb' and i==0:bone.rotation_quaternion=bone.rotation_quaternion@Quaternion((0,0,1),sg*.36*grip)
 update()
def seated(side,w,z,dy,dirz=-.75):
 sg=1 if side=='L' else -1
 arm(side,(sg*w,dy,z),(sg*(-.04),-.70,dirz),(0,.48,-1),.29)
def render_setup():
 s.render.engine='CYCLES';s.cycles.samples=10;s.cycles.use_denoising=False;s.render.resolution_x=370;s.render.resolution_y=440;s.render.resolution_percentage=100;s.render.film_transparent=True;s.render.image_settings.file_format='PNG';s.render.image_settings.color_mode='RGBA';s.camera.data.type='ORTHO';s.camera.data.ortho_scale=1.30
def render(label,cam=(.15,-2,.35)):
 s.camera.location=cam;s.camera.rotation_euler=(Vector((0,0,.35))-s.camera.location).to_track_quat('-Z','Y').to_euler()
 s.render.filepath=os.path.abspath('hero-hands/v094/'+label+'.png');bpy.ops.render.render(write_still=True)
if '--preview' in sys.argv:
 base=getpose('Sit',0)
 for t in tracks:t.mute=True
 rig.animation_data.action=None
 render_setup()
 print('POSE OLD',[(b.name,tuple(b.head),tuple(b.tail)) for b in rig.pose.bones if b.name in ['upper_arm.L','forearm.L','hand.L','thigh.L','shin.L']],flush=True)
 for i,(w,z,dy,tilt) in enumerate([(.164,.181,-.145,.20),(.165,.191,-.15,.22),(.176,.190,-.145,.18),(.183,.199,-.145,.16)],10):
  apply(base)
  b=rig.pose.bones['spine'];mat=b.matrix.copy();b.matrix=Matrix.Translation(mat.translation)@(Quaternion((1,0,0),tilt)@mat.to_quaternion()).to_matrix().to_4x4();update()
  head=rig.pose.bones['head'];mat=head.matrix.copy();head.matrix=Matrix.Translation(mat.translation)@(Quaternion((1,0,0),-tilt*.75)@mat.to_quaternion()).to_matrix().to_4x4();update()
  for side in ('L','R'):
   sg=1 if side=='L' else -1
   arm(side,(sg*w,dy,z),(-sg*.22,-.30,-.95),(0,.55,-1),.34)
  render('sit-'+str(i));render('sit-side-'+str(i),(1.6,-1.7,.35))
if '--build' in sys.argv:
 def smooth(x):return x*x*(3-2*x)
 defs={'Sit':3.2,'SitDown':.9,'StandUp':.9,'SitWave':1.8,'SitBelly':2.2}
 samples={name:[getpose(name,i/round(sec*30)) for i in range(round(sec*30)+1)] for name,sec in defs.items()}
 for name,poses in samples.items():
  tr=next(t for t in tracks if t.name==name);ac=tr.strips[0].action;tracks.remove(tr);ac.name='Legacy '+ac.name;ac.use_fake_user=False
  for t in tracks:t.mute=True
  act=bpy.data.actions.new(name);rig.animation_data.action=act;prev={}
  for i,base in enumerate(poses):
   t=i/(len(poses)-1);sit=smooth(t) if name=='SitDown' else 1-smooth(t) if name=='StandUp' else 1
   gest=math.sin(math.pi*t)**2 if name in ('SitWave','SitBelly') else 0
   s.frame_set(i+1);apply(base)
   # Subtle forward lean shortens the reach; the hands rest forward of shirt hems.
   # The head counter-rotates so the mascot still looks straight at the visitor.
   theta=.18*sit*(1-.55*gest)
   for bone,angle in [('spine',theta),('head',-theta*.75)]:
    b=rig.pose.bones[bone];mat=b.matrix.copy();b.matrix=Matrix.Translation(mat.translation)@(Quaternion((1,0,0),angle)@mat.to_quaternion()).to_matrix().to_4x4();update()
   for side in ('L','R'):
    sg=1 if side=='L' else -1
    active=(name=='SitWave' and side=='R') or (name=='SitBelly' and side=='L')
    weight=sit*(1-gest if active else 1)
    if weight<.00001:continue
    shift=.003*math.sin(2*math.pi*t) if name=='Sit' else 0
    arm(side,(sg*.190,-.158+shift,.195+.238*(1-sit)),(-sg*.18,-.34,-.92),(0,.55,-1),.29)
    for b in rig.pose.bones:
     if b.name.endswith('.'+side) and b.name.startswith(('upper_arm','forearm','hand','twist','index','middle','ring','little','thumb')):
      b.rotation_quaternion=base[b.name][0].slerp(b.rotation_quaternion,weight)
    update()
   for b in rig.pose.bones:
    q=b.rotation_quaternion.copy()
    if b.name in prev and q.dot(prev[b.name])<0:q.negate()
    b.rotation_quaternion=q;prev[b.name]=q.copy()
    for prop in ('rotation_quaternion','location','scale'):b.keyframe_insert(data_path=prop,frame=i+1,group=b.name)
  for fc in act.fcurves:
   for k in fc.keyframe_points:k.interpolation='LINEAR'
  rig.animation_data.action=None;act.use_fake_user=True
  tr=tracks.new();tr.name=name;tr.strips.new(name,1,act);tr.mute=True
  print('REBUILT',name,flush=True)
 # Match the physical surface to the site: skin and fabrics now have a matte sheen.
 for mat in bpy.data.materials:
  if mat.use_nodes:
   for n in mat.node_tree.nodes:
    if n.type=='BSDF_PRINCIPLED':
     n.inputs['Roughness'].default_value=.92
     n.inputs['Specular IOR Level'].default_value=.21
 # Preserve lighting from the original rig for the rendered atlas; soften fill.
 for o in s.objects:
  if o.type=='LIGHT' and o.name=='Fill':o.data.energy*=.78
 for t in tracks:t.mute=t.name!='Idle'
 s.frame_set(1)
 bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath('hero-hands/v094/ritm-mascot-v094.blend'),compress=True)
 for t in tracks:t.mute=False
 s.frame_set(1);bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);bpy.context.view_layer.objects.active=rig
 for o in s.objects:
  if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers):o.select_set(True)
 bpy.ops.export_scene.gltf(filepath=os.path.abspath('hero-hands/v094/mascot-v094.glb'),export_format='GLB',use_selection=True,export_yup=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_apply=False,export_normals=True,export_skins=True)
 # Inspect the new pose families and gestures from front and 3/4 views.
 render_setup()
 for name in defs:
  for i,f in enumerate([0,.25,.5,.75,.99]):
   getpose(name,f);render(name+'-check-'+str(i));render(name+'-side-'+str(i),(1.6,-1.7,.35))
 print('CHECKS READY',flush=True)
 # Update only changed pose family for the Canvas2D fallback.
 s.render.resolution_x=220;s.render.resolution_y=270;s.camera.data.ortho_scale=1.50;s.cycles.samples=14
 s.camera.location=(.15,-2,.46);s.camera.rotation_euler=(Vector((0,0,.46))-s.camera.location).to_track_quat('-Z','Y').to_euler()
 os.makedirs('hero-hands/v094/frames',exist_ok=True)
 counts={'Sit':40,'SitDown':16,'StandUp':16,'SitWave':22,'SitBelly':26}
 for name,count in counts.items():
  for i in range(count):
   getpose(name,i/(count if name=='Sit' else count-1))
   s.render.filepath=os.path.abspath(f'hero-hands/v094/frames/{name}-{i:02d}.png');bpy.ops.render.render(write_still=True)
  print('ATLAS',name,flush=True)
 print('FINISHED',flush=True)
