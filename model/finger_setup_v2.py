# Called in the character's existing Blender scene, before pose/clip rebuild.
import bpy, math
from mathutils import Vector, Matrix, Quaternion
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
mesh=next(o for o in bpy.context.scene.objects if o.type=='MESH')
# Digit paths traced on the original textured mesh in the left hand bone frame.
DIGITS={
 'index':[(-.008,.047,.001),(-.003,.069,.005),(0,.086,.007),(.001,.101,.008)],
 'middle':[(-.025,.045,-.012),(-.028,.069,-.010),(-.031,.087,-.007),(-.032,.103,-.007)],
 'ring':[(-.042,.040,-.024),(-.047,.062,-.026),(-.051,.077,-.024),(-.052,.093,-.024)],
 'little':[(-.055,.031,-.032),(-.057,.050,-.033),(-.060,.064,-.037),(-.060,.078,-.041)],
 'thumb':[(.014,.011,-.008),(.032,.030,-.006),(.046,.047,.000),(.054,.060,.002)]
}
def mirror(v,side):return Vector((v[0]*(1 if side=='L' else -1),v[1],v[2]))
def palm_normal(side):return Vector((.55 if side=='L' else -.55,0,-.835)).normalized()
def setup_fingers():
 # Snapshot original weights and coordinates before adding groups.
 data={}
 for side in ('L','R'):
  hand=rig.data.bones['hand.'+side];m=hand.matrix_local.copy();inv=m.inverted();group=mesh.vertex_groups['hand.'+side]
  data[side]={'m':m,'inv':inv,'index':group.index,'verts':[(v.index,inv@v.co,next((x.weight for x in v.groups if x.group==group.index),0)) for v in mesh.data.vertices if any(x.group==group.index and x.weight>.05 for x in v.groups)]}
 bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for side in ('L','R'):
  m=data[side]['m'];parent=rig.data.edit_bones['hand.'+side];normal=m.to_3x3()@palm_normal(side)
  for digit,coords in DIGITS.items():
   prev=parent
   for i in range(3):
    b=rig.data.edit_bones.new(f'{digit}.{i+1}.{side}');b.head=m@mirror(coords[i],side);b.tail=m@mirror(coords[i+1],side);b.parent=prev;b.use_connect=i>0;b.align_roll(normal);prev=b
 bpy.ops.object.mode_set(mode='OBJECT')
 def smooth(t):return max(0,min(1,t))**2*(3-2*max(0,min(1,t)))
 for side in ('L','R'):
  hand=mesh.vertex_groups['hand.'+side];groups={n:[mesh.vertex_groups.new(name=f'{n}.{i+1}.{side}') for i in range(3)] for n in DIGITS}
  paths={n:[mirror(x,side) for x in coords] for n,coords in DIGITS.items()}
  for idx,v,hweight in data[side]['verts']:
   if hweight<.15:continue
   if v.y<.006:continue
   candidates=[]
   for name,points in paths.items():
    total=0.;best=None
    lens=[(points[i+1]-points[i]).length for i in range(3)]
    for i in range(3):
     a,b=points[i],points[i+1];delta=b-a;u=(v-a).dot(delta)/delta.length_squared;uc=max(0,min(1,u));p=a+delta*uc
     dist=(v-p).length
     along=total+uc*lens[i]
     if i==0 and u<0:along=u*lens[i]
     if i==2 and u>1:along=total+u*lens[i]
     if best is None or dist<best[0]:best=(dist,along,i,lens)
     total+=lens[i]
    candidates.append((best[0],name,best[1],best[2],best[3]))
   dist,name,along,seg,lens=min(candidates)
   # Do not let palm and wrist verts curl with the fingers. The root joint
   # falls exactly on the crease of the provided mesh; smoothly blend there.
   join=smooth((along+.003)/(.015 if name!='thumb' else .020))
   if name=='thumb' and (v.x*(1 if side=='L' else -1)<.01):join*=.25
   if dist>.025:join*=smooth((.038-dist)/.013)
   if join<.006:continue
   take=hweight*join
   weights=[0.,0.,0.]
   if along<lens[0]-.005:weights[0]=1
   elif along<lens[0]+.005:
    t=smooth((along-lens[0]+.005)/.010);weights[0]=1-t;weights[1]=t
   elif along<lens[0]+lens[1]-.004:weights[1]=1
   elif along<lens[0]+lens[1]+.004:
    t=smooth((along-lens[0]-lens[1]+.004)/.008);weights[1]=1-t;weights[2]=t
   else:weights[2]=1
   hand.add([idx],max(0,hweight-take),'REPLACE')
   for k,w in enumerate(weights):
    if w>.00001:groups[name][k].add([idx],take*w,'REPLACE')
  print('RIGGED',side,[(n,[sum(1 for v in mesh.data.vertices if any(x.group==g.index and x.weight>.12 for x in v.groups)) for g in gs]) for n,gs in groups.items()],flush=True)
def setup_twist():
 data={}
 for side in ('L','R'):
  f=rig.data.bones['forearm.'+side];h=rig.data.bones['hand.'+side];a=f.head_local.copy();b=f.tail_local.copy();axis=(b-a).normalized();normal=f.matrix_local.to_3x3()@Vector((0,0,1))
  data[side]=(a,b,axis,normal,h.matrix_local.inverted())
 bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for side in ('L','R'):
  a,b,axis,normal,inv=data[side];parent=rig.data.edit_bones['forearm.'+side]
  for name,k in [('twistMid',.30),('twistEnd',.68)]:
   bone=rig.data.edit_bones.new(name+'.'+side);bone.head=a.lerp(b,k);bone.tail=b;bone.parent=parent;bone.use_connect=False;bone.align_roll(normal)
 bpy.ops.object.mode_set(mode='OBJECT')
 def ease(t):
  t=max(0,min(1,t));return t*t*(3-2*t)
 for side in ('L','R'):
  a,b,axis,normal,inv=data[side];length=(b-a).length
  fg=mesh.vertex_groups['forearm.'+side];hg=mesh.vertex_groups['hand.'+side]
  mg=mesh.vertex_groups.new(name='twistMid.'+side);eg=mesh.vertex_groups.new(name='twistEnd.'+side)
  for v in mesh.data.vertices:
   old={x.group:x.weight for x in v.groups};f=old.get(fg.index,0);h=old.get(hg.index,0);total=f+h
   if total<.09:continue
   t=(v.co-a).dot(axis)/length;local=inv@v.co
   if t<.14:continue
   # Wrist weighting follows continuous axial coordinates, not arbitrary
   # nearest bone boundaries. All four weights interpolate through the wrist.
   hmix=ease((t-.77)/.44)
   hmix=max(hmix,ease((local.y+.008)/.038))
   if local.y>.028:hmix=1
   distal=ease((t-.48)/.45);mid=ease((t-.16)/.40)
   fw=total*(1-hmix)*(1-mid);mw=total*(1-hmix)*mid*(1-distal);ew=total*(1-hmix)*mid*distal;hw=total*hmix
   for group,w in ((fg,fw),(hg,hw),(mg,mw),(eg,ew)):
    if w>.000001:group.add([v.index],w,'REPLACE')
    elif group.index in old:group.remove([v.index])
  print('TWIST',side,flush=True)
setup_twist()
setup_fingers()
# Keep Blender and GLTF linear skinning comparable.
for mod in mesh.modifiers:
 if mod.type=='ARMATURE':mod.use_deform_preserve_volume=False
