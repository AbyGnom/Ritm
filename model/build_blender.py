import bpy, math, json, os, struct
from mathutils import Vector
from math import sin,cos,pi,exp,sqrt
OUT=os.path.dirname(os.path.abspath(__file__))
ROOT=os.path.dirname(OUT)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
for mat in list(bpy.data.materials): bpy.data.materials.remove(mat)

# Variant 03: Sculpted Rhythm. Based on the actual 0.7 mesh; straight iso-electric segments.
CHAPTER=13.8
START=-16;END=3*CHAPTER+16
RINGS=1601
import bisect
control=[]
beat=[(-3.45,0),(-2.95,0),(-2.66,.08),(-2.40,.45),(-2.12,.24),(-1.84,0),(-1.38,0),(-.97,-.50),(-.34,2.55),(.62,-1.50),(1.30,0),(1.67,0),(2.02,.21),(2.39,.81),(2.67,.43),(2.97,0),(3.45,0)]
for step in range(-4,11):
 a0=(step-.5)*6.9+.43*sin((step-.5)*1.1)
 b0=(step+.5)*6.9+.43*sin((step+.5)*1.1)
 d0=(a0+b0)*.5
 stretch=(b0-a0)/6.9
 amp=.96+0.17*sin(step*1.35+.7)
 for u,v in beat:
  d=d0+u*stretch
  if START<d<END and (not control or d>control[-1].y+.001):
   control.append(Vector((v*amp,d)))
control.insert(0,Vector((0,START)))
control.append(Vector((0,END)))
dense=[control[0]]
for i in range(1,len(control)-1):
 p=control[i];a=control[i-1]-p;b=control[i+1]-p
 la,lb=a.length,b.length;a.normalize();b.normalize()
 theta=math.acos(max(-1,min(1,a.dot(b))))
 if theta>pi-.015 or theta<.025:
  dense.append(p);continue
 tangent=min(.43*la,.43*lb,0.34/math.tan(theta/2))
 radius=tangent*math.tan(theta/2)
 start=p+a*tangent;end=p+b*tangent
 c=p+(a+b).normalized()*(radius/math.sin(theta/2))
 u=(start-c).normalized();v=(end-c).normalized()
 angle=math.acos(max(-1,min(1,u.dot(v))))
 dense.append(start)
 for j in range(1,21):
  q=j/20
  n=(u*(sin((1-q)*angle)/sin(angle))+v*(sin(q*angle)/sin(angle))) if angle>.0001 else u
  dense.append(c+n*radius)
dense.append(control[-1])
ys=[v.y for v in dense]
assert all(a<=b+1e-5 for a,b in zip(ys,ys[1:])), 'nonmonotonic center line'
def center(d):
 i=max(0,min(len(dense)-2,bisect.bisect_right(ys,d)-1))
 a,b=dense[i],dense[i+1];t=0 if b.y==a.y else (d-a.y)/(b.y-a.y)
 x=a.x+(b.x-a.x)*t
 return Vector((d,x-1.6,0.15*x))
centers=[center(START+(END-START)*i/(RINGS-1)) for i in range(RINGS)]
frames=[]
for i,p in enumerate(centers):
 tangent=(centers[min(RINGS-1,i+1)]-centers[max(0,i-1)]).normalized()
 lateral=tangent.cross(Vector((0,0,1))).normalized()
 depth=lateral.cross(tangent).normalized()
 frames.append((tangent,lateral,depth))
def material(name,color,metal,rough):
 m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*color,1)
 p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
 return m
main=material('RITM | polished titanium',(.68,.72,.69),.98,0.205)
accent=material('RITM | copper inlay',(.58,.255,.105),.94,.25)
# Smooth elliptical cross-section, with a rounded rectangular profile for the wide face.
def make_mesh(name,sides,w,h,offset_l,offset_z,profile,mat):
 verts=[];faces=[]
 for p,(_,lateral,depth) in zip(centers,frames):
  for j in range(sides):
   a=2*pi*j/sides
   co=cos(a);si=sin(a)
   u=math.copysign(abs(co)**profile,co);v=math.copysign(abs(si)**profile,si)
   point=p+lateral*(offset_l+w*u)+depth*(offset_z+h*v)
   verts.append(tuple(point))
 for i in range(RINGS-1):
  for j in range(sides):
   a=i*sides+j;b=(i+1)*sides+j;c=(i+1)*sides+(j+1)%sides;d=i*sides+(j+1)%sides
   faces.append((a,b,c,d))
 # End caps are outside every viewport; close them for the production asset.
 faces.append(tuple(reversed(range(sides))));faces.append(tuple((RINGS-1)*sides+j for j in range(sides)))
 me=bpy.data.meshes.new(name);me.from_pydata(verts,[],faces);me.update()
 obj=bpy.data.objects.new(name,me);bpy.context.collection.objects.link(obj);obj.data.materials.append(mat)
 for p in me.polygons:p.use_smooth=True
 return obj
body=make_mesh('Pulse • continuous titanium ribbon',48,0.183,0.105,0,0,0.67,main)
wire=make_mesh('Pulse • copper inlay',20,.024,.021,.083,.098,1,accent)
objects=[body,wire]
# Export the SAME Blender mesh topology to the browser. Binary layout: float32 positions,
# smooth vertex normals, center line + uint32 quad indexes. No image or pre-render substitute.
geometry=os.path.join(ROOT,'visual','blender-mesh.bin')
desc={'rings':RINGS,'start':START,'end':END,'chapter':CHAPTER,'meshes':[]}
with open(geometry,'wb') as f:
 def array(values,fmt):
  vals=list(values);off=f.tell();f.write(struct.pack('<'+fmt*len(vals),*vals));return {'offset':off,'count':len(vals)}
 desc['centers']=array((q for p in centers for q in p),'f')
 for obj,sides in [(body,48),(wire,20)]:
  me=obj.data
  info={'name':obj.name,'sides':sides}
  info['positions']=array((q for v in me.vertices for q in v.co),'f')
  info['normals']=array((q for v in me.vertices for q in v.normal),'f')
  desc['meshes'].append(info)
with open(os.path.join(ROOT,'visual','blender-mesh.json'),'w') as f:json.dump(desc,f,separators=(',',':'))
bpy.ops.object.select_all(action='DESELECT')
for ob in objects: ob.select_set(True)
bpy.context.view_layer.objects.active=body
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,'pulse-model.glb'),export_format='GLB',use_selection=True,export_yup=False,export_apply=True)
# Studio scene: softboxes + reference camera, kept in editable Blender file.
scene=bpy.context.scene
world=bpy.data.worlds.new('Studio | charcoal');world.use_nodes=True
world.node_tree.nodes['Background'].inputs[0].default_value=(.16,.19,.16,1)
world.node_tree.nodes['Background'].inputs[1].default_value=.32
nodes=world.node_tree.nodes;links=world.node_tree.links
original=nodes.get('Background')
background=nodes.new('ShaderNodeBackground');background.inputs[0].default_value=(.018,.024,.020,1);background.inputs[1].default_value=.65
path=nodes.new('ShaderNodeLightPath');mix=nodes.new('ShaderNodeMixShader')
links.new(path.outputs['Is Camera Ray'],mix.inputs[0]);links.new(original.outputs[0],mix.inputs[1]);links.new(background.outputs[0],mix.inputs[2])
links.new(mix.outputs[0],nodes.get('World Output').inputs[0])
scene.world=world
def area(name,loc,target,energy,color,size,sy=None):
 data=bpy.data.lights.new(name,'AREA');data.energy=energy;data.color=color
 data.shape='RECTANGLE';data.size=size;data.size_y=sy or size
 ob=bpy.data.objects.new(name,data);scene.collection.objects.link(ob);ob.location=loc
 ob.rotation_euler=(Vector(target)-ob.location).to_track_quat('-Z','Y').to_euler()
 return ob
for d in (-10,7,24,41,56):
 area('Key | long white softbox',(d,5,7),(d,-1,0),1900,(1,.96,.89),15,3.8)
 area('Rim | narrow cool strip',(d,-6,4),(d,-1,0),1450,(.82,.94,1),14,1.7)
 area('Fill | warm reflector',(d,1,6),(d,-1,0),350,(1,.78,.62),10,2)
cam_data=bpy.data.cameras.new('Pulse close-up');cam=bpy.data.objects.new('Pulse close-up',cam_data);scene.collection.objects.link(cam);scene.camera=cam
cam.location=(.8,-2.15,17);cam.rotation_euler=(.047,.023,0)
cam_data.type='ORTHO';cam_data.ortho_scale=20.8
scene.render.engine='CYCLES';scene.cycles.samples=128;scene.cycles.use_denoising=False
scene.render.resolution_x=1700;scene.render.resolution_y=510;scene.render.resolution_percentage=100
scene.render.film_transparent=False
scene.view_settings.view_transform='AgX'
scene.render.image_settings.file_format='PNG'
scene.render.filepath=os.path.join(OUT,'pulse-render.png')
# Camera view, model selected on opening the .blend.
for area_ in bpy.context.screen.areas:
 if area_.type=='VIEW_3D':area_.spaces.active.region_3d.view_perspective='CAMERA';area_.spaces.active.shading.type='MATERIAL'
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT,'pulse-model.blend'))
bpy.ops.render.render(write_still=True)
print('BLENDER MODEL COMPLETE',RINGS,sum(len(o.data.vertices) for o in objects),'vertices')
