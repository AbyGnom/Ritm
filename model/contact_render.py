import bpy, json, struct, os, math
from mathutils import Vector
s=bpy.context.scene
rig=next(o for o in s.objects if o.type=='ARMATURE')
data=json.load(open('ritm-0.9/visual/blender-mesh.json'))
raw=open('ritm-0.9/visual/blender-mesh.bin','rb').read()
def array(desc):return struct.unpack_from('<'+'f'*desc['count'],raw,desc['offset'])
c=array(data['centers']);R=data['rings']
def nearest(x):return min(range(R),key=lambda i:abs(c[i*3]-x))
def mat(name,col,metal,rough):
 m=bpy.data.materials.new(name);m.diffuse_color=(*col,1);m.use_nodes=True;p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*col,1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough;return m
silver=mat('silver',(.54,.60,.59),.95,.22);copper=mat('copper',(.65,.27,.11),.8,.26);stepmat=mat('step',(.07,.12,.08),.5,.4)
def build(center):
 objs=[]
 lo=nearest(center-4);hi=nearest(center+4)
 for mi,md in enumerate(data['meshes']):
  v=array(md['positions']);n=md['sides'];verts=[];faces=[]
  for i in range(lo,hi+1):
   for j in range(n):
    k=(i*n+j)*3;verts.append((v[k]-center,-v[k+2],v[k+1]))
  for i in range(hi-lo):
   for j in range(n):
    a=i*n+j;b=(i+1)*n+j;cc=(i+1)*n+(j+1)%n;dd=i*n+(j+1)%n;faces.append((a,b,cc,dd))
  me=bpy.data.meshes.new('actual ECG');me.from_pydata(verts,[],faces);me.update();o=bpy.data.objects.new('actual ECG',me);s.collection.objects.link(o);o.data.materials.append(silver if mi==0 else copper)
  for p in me.polygons:p.use_smooth=True
  objs.append(o)
 return objs
scale=2.72
s.render.engine='CYCLES';s.cycles.samples=36;s.cycles.use_denoising=False;s.render.resolution_x=720;s.render.resolution_y=480;s.render.resolution_percentage=100;s.render.image_settings.file_format='PNG';s.render.film_transparent=False;s.camera.data.type='ORTHO';s.camera.data.ortho_scale=6
# Studio camera centered on actor, actual pulse geometry and exact runtime transforms.
for name,center in [('Sit',-3.60),('Lean',13.78)]:
 for t in rig.animation_data.nla_tracks:t.mute=t.name!=name
 j=nearest(center);actual=c[j*3];cx,cy,cz=c[j*3:j*3+3]
 if name=='Sit':x=0;y=cy+.183-.045*scale;z=cz+.025
 else:x=.353*scale;y=cy+.183-.625*scale;z=cz-.023*scale
 rig.location=(x,-z,y);rig.scale=(scale,scale,scale);s.frame_set(22)
 obs=build(actual)
 if name=='Lean':
  bpy.ops.mesh.primitive_cube_add(size=1,location=(x,-z-.08,y-.0675))
  o=bpy.context.object;o.scale=(scale*.44,.78,.135);o.data.materials.append(stepmat);obs.append(o)
 # avoid modifying originals; adjust preview only
 for angle,loc in [('front',(x,-11,.5)),('side',(x+5.0,-8,2.4))]:
  target=Vector((x,0,y+1.0));cam=s.camera;cam.location=loc;cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
  for light in [o for o in s.objects if o.type=='LIGHT']:
   # scale original studio lights to the larger scene
   light.data.energy=1500;light.location=(light.location.x*2.7,light.location.y*2.7,light.location.z*2.7);light.rotation_euler=(target-light.location).to_track_quat('-Z','Y').to_euler()
  s.render.filepath=os.path.abspath('hero-choreo/%s-%s-contact.png'%(name,angle));bpy.ops.render.render(write_still=True)
  for light in [o for o in s.objects if o.type=='LIGHT']:light.location/=2.7
 for o in obs:bpy.data.objects.remove(o,do_unlink=True)
