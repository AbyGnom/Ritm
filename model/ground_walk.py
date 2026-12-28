import bpy, math, os
from mathutils import Vector, Matrix, Quaternion
scene=bpy.context.scene
rig=next(o for o in scene.objects if o.type=='ARMATURE')
tracks=rig.animation_data.nla_tracks
idle=next(t for t in tracks if t.name=='Idle')
for t in tracks:t.mute=t!=idle
scene.frame_set(int(idle.strips[0].frame_start))
bpy.context.view_layer.update()
base={b.name:b.matrix_basis.copy() for b in rig.pose.bones}
neutral={b.name:b.matrix.copy() for b in rig.pose.bones}
for t in tracks:t.mute=True
rig.animation_data.action=None
old=next(t for t in tracks if t.name=='Walk')
old_action=old.strips[0].action
tracks.remove(old)
# Avoid exporting the old skating-in-place walk.
if old_action: old_action.name='Walk legacy';old_action.use_fake_user=False
act=bpy.data.actions.new('Walk')
rig.animation_data.action=act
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
def solve_leg(side,phase):
 upper=rig.pose.bones['thigh.'+side];lower=rig.pose.bones['shin.'+side];foot=rig.pose.bones['foot.'+side]
 a=upper.head.copy();l1=upper.bone.length;l2=lower.bone.length
 side_sign=1 if side=='L' else -1
 # Each stance translates backward exactly 0.14 model units, feet held at a fixed floor height.
 # Swing follows a smooth arch; positions and velocities match the next stance.
 ph=phase%1
 if ph<.5:
  t=ph*2;y=-.070+.140*t;lift=0
 else:
  t=(ph-.5)*2;y=.070-.140*(t*t*(3-2*t));lift=.040*math.sin(math.pi*t)**2
 target=Vector((side_sign*.102,neutral[foot.name].translation.y+y,.083+lift))
 direction=target-a;d=min(direction.length,l1+l2-.0015);direction.normalize();target=a+direction*d
 k=(l1*l1-l2*l2+d*d)/(2*d);h=max(0,l1*l1-k*k)**.5
 pole=Vector((side_sign*.08,-1,0));pole=(pole-direction*pole.dot(direction)).normalized()
 knee=a+k*direction+h*pole
 turn_world(upper,knee);turn_world(lower,target)
 footq=neutral[foot.name].to_quaternion()
 if ph>=.5:footq=Quaternion((1,0,0),.10*math.sin(math.pi*t))*footq
 foot.matrix=Matrix.Translation(foot.head)@footq.to_matrix().to_4x4();update()
def pose(phase):
 for b in rig.pose.bones:b.matrix_basis=base[b.name].copy()
 update()
 # Modest knee flex and vertical body bob, not a hop.
 move_world(rig.pose.bones['root'],(0,0,-.025+.008*math.cos(4*math.pi*phase)))
 solve_leg('L',phase);solve_leg('R',phase+.5)
 for s,off in [('L',0),('R',.5)]:
  angle=.19*math.cos(2*math.pi*(phase+off))
  rotate_world(rig.pose.bones['upper_arm.'+s],Quaternion((1,0,0),angle))
  rotate_world(rig.pose.bones['forearm.'+s],Quaternion((1,0,0),.07*math.sin(2*math.pi*(phase+off))))
 # A little twist in the torso balances the legs without moving the feet.
 # Upper spine only, not hips.
 rotate_world(rig.pose.bones['chest'],Quaternion((0,0,1),.035*math.cos(2*math.pi*phase)))
 for b in rig.pose.bones:
  b.keyframe_insert(data_path='rotation_quaternion',frame=1+round(phase*32),group=b.name)
  b.keyframe_insert(data_path='location',frame=1+round(phase*32),group=b.name)
  b.keyframe_insert(data_path='scale',frame=1+round(phase*32),group=b.name)
for f in range(33):pose(f/32)
for fc in act.fcurves:
 for k in fc.keyframe_points:k.interpolation='LINEAR'
rig.animation_data.action=None
tr=tracks.new();tr.name='Walk';strip=tr.strips.new('Walk',1,act)
# Keep all clips and bake the new gait into a distinct animation.
for t in tracks:t.mute=t!=idle
scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath('hero-fix/ritm-mascot-grounded-rig.blend'),compress=True)
for t in tracks:t.mute=False
scene.frame_set(1)
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
for o in scene.objects:
 if o.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in o.modifiers):o.select_set(True)
bpy.context.view_layer.objects.active=rig
bpy.ops.export_scene.gltf(filepath=os.path.abspath('hero-fix/mascot.glb'),export_format='GLB',use_selection=True,export_yup=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_apply=False,export_normals=True,export_skins=True)
# Render the actual side gait as transparent frames, camera follows the right-facing direction.
for t in tracks:t.mute=t!=tr
scene.render.engine='CYCLES';scene.cycles.samples=18;scene.cycles.use_denoising=False
scene.render.resolution_x=220;scene.render.resolution_y=270;scene.render.resolution_percentage=100
scene.render.film_transparent=True;scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA'
scene.camera.data.type='ORTHO';scene.camera.data.ortho_scale=1.30
scene.camera.location=(-1.8,-1.35,.55);scene.camera.rotation_euler=(Vector((0,0,.55))-scene.camera.location).to_track_quat('-Z','Y').to_euler()
os.makedirs('hero-fix/walk',exist_ok=True)
for f in range(32):
 scene.frame_set(f+1);scene.render.filepath=os.path.abspath('hero-fix/walk/%02d.png'%f);bpy.ops.render.render(write_still=True)
print('GROUND WALK COMPLETE',flush=True)
