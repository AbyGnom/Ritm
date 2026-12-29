import * as T from 'three';
import {CHAIR_X,CHAIR_Z,CHAIR_YAW} from './lounge-motion.js';

import {createPudgeAvatar} from './pudge-avatar.js';
import {createPlayerAvatar,validAvatar} from './player-avatar.js';
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const matte=color=>new T.MeshStandardMaterial({color,roughness:.96,flatShading:true});
const bark=0x705038;
const STUMP_X=-.96,STUMP_Z=.26,STUMP_TOP=-.38;
export const CAMP_CUP=v(STUMP_X,STUMP_TOP+.048,STUMP_Z);
function cylinder(parent,r1,r2,length,m,a,b,sides=12){
 const mesh=new T.Mesh(new T.CylinderGeometry(r1,r2,length,sides),m);
 mesh.position.copy(a).lerp(b,.5);mesh.quaternion.setFromUnitVectors(v(0,1,0),b.clone().sub(a).normalize());parent.add(mesh);return mesh
}
function line(parent,a,b,r,m){return cylinder(parent,r,r,a.distanceTo(b),m,a,b,8)}
function log(parent,length,r,x,y,z,yaw=0){
 const group=new T.Group();group.position.set(x,y,z);group.rotation.y=yaw;parent.add(group);
 const shape=new T.CylinderGeometry(r,r*1.03,length,15,4,true);
 const p=shape.attributes.position;
 for(let i=0;i<p.count;i++){const a=Math.atan2(p.getZ(i),p.getX(i)),q=1+.06*Math.sin(5*a+.6)+.035*Math.cos(9*a);p.setX(i,p.getX(i)*q);p.setZ(i,p.getZ(i)*q)}shape.computeVertexNormals();
 const trunk=new T.Mesh(shape,matte(bark));trunk.rotation.z=Math.PI/2;group.add(trunk);
 for(const sign of [-1,1]){
  const face=new T.Mesh(new T.CircleGeometry(r*.96,24),matte(0xc49360));face.position.x=sign*(length/2+.001);face.rotation.y=sign*Math.PI/2;group.add(face);
  for(const s of [.29,.50,.72,.90]){const ring=new T.Mesh(new T.RingGeometry(r*s-.003,r*s+.003,28),new T.MeshBasicMaterial({color:0x80502e,side:T.DoubleSide}));ring.position.set(sign*(length/2+.002),.012*(1-s),-.009*(1-s));ring.rotation.y=sign*Math.PI/2;group.add(ring)}
 }
 for(let i=0;i<12;i++){
  const a=i/12*Math.PI*2,c=Math.cos(a),s=Math.sin(a),m=matte(i%3===0?0x3e291c:0x876044);
  line(group,v(-length*.47,r*c,r*s),v(length*.47,r*c*.98,r*s*.98),r*.025,m)
 }
 return group
}
function stump(parent){
 const g=new T.Group();g.position.set(STUMP_X,0,STUMP_Z);parent.add(g);
 const radius=.135,base=STUMP_TOP-.35;
 cylinder(g,radius*.98,radius*1.12,.35,matte(0x684731),v(0,base,0),v(0,STUMP_TOP,0),14);
 const top=new T.Mesh(new T.CircleGeometry(radius*.96,24),matte(0xc49360));top.rotation.x=-Math.PI/2;top.position.y=STUMP_TOP+.001;g.add(top);
 for(const s of [.3,.55,.80]){const ring=new T.Mesh(new T.RingGeometry(radius*s-.003,radius*s+.003,24),new T.MeshBasicMaterial({color:0x936338,side:T.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.y=STUMP_TOP+.002;g.add(ring)}
 for(let i=0;i<10;i++){let a=i*Math.PI/5;line(g,v(Math.cos(a)*radius*.99,base+.02,Math.sin(a)*radius*.99),v(Math.cos(a)*radius*.98,STUMP_TOP-.008,Math.sin(a)*radius*.98),.006,matte(i%2?0x906b48:0x4b3224))}
}
function flameGeometry(){
 const segments=12,levels=10,vertices=[],indices=[];
 for(let j=0;j<=levels;j++){const h=j/levels,r=Math.pow(Math.sin(Math.PI*h),.7)*(1-.55*h),cx=.19*Math.sin(Math.PI*h)*h;
  for(let i=0;i<=segments;i++){const a=i/segments*2*Math.PI;vertices.push(cx+Math.cos(a)*r,h,Math.sin(a)*r)}
 }
 for(let j=0;j<levels;j++)for(let i=0;i<segments;i++){const a=j*(segments+1)+i,b=a+segments+1;indices.push(a,b,a+1,b,b+1,a+1)}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setIndex(indices);g.computeVertexNormals();return g
}
// A small open miniature, without a background panel or ground shadow.
// Both seats belong to the same scene; the right seat is reserved for a future avatar.
export function createCampfire(parent,onReady,room=false){
 const group=new T.Group();parent.add(group);
 log(group,.66,.126,CHAIR_X-.065*Math.sin(CHAIR_YAW),-.626,CHAIR_Z-.065*Math.cos(CHAIR_YAW),CHAIR_YAW);
 stump(group);
 log(group,.76,.13,.99,-.665,-.045,-.70);
 const pudge=createPudgeAvatar(group,onReady);
 // Extra seats exist only in the individual company view, never on the list.
 const seats=room?[
  {x:-1.82,z:-.44,yaw:.55},
  {x:.10,z:-1.10,yaw:0},
  {x:1.92,z:-.42,yaw:-.58}
 ]:[];
 for(const seat of seats){log(group,.58,.13,seat.x,-.67,seat.z,seat.yaw);seat.anchor=v(seat.x,-.075,seat.z)}
 const occupants=[];function setOccupants(next=[]){for(let i=0;i<seats.length;i++){const value=next[i],old=occupants[i];if(old&&old.memberId===value?.memberId&&old.id===value?.avatarId)continue;old?.avatar?.destroy();occupants[i]=null;if(value&&validAvatar(value.avatarId)){const avatar=createPlayerAvatar(group,value.avatarId,{seat:seats[i],onReady:()=>onReady?.()});occupants[i]={memberId:value.memberId,id:value.avatarId,avatar}}}}

 const fire=new T.Group();fire.position.set(.21,-.69,.28);group.add(fire);
 const rockColors=[0x6a6d61,0x93917d,0x7d8171,0x5c625b];
 for(let i=0;i<11;i++){const a=i*2*Math.PI/11,rock=new T.Mesh(new T.DodecahedronGeometry(.073,0),matte(rockColors[i%4]));rock.position.set(Math.cos(a)*.249,.027,Math.sin(a)*.249);rock.scale.set(1+.15*Math.sin(i),.66+(.12*Math.cos(i*2)),.83);rock.rotation.set(i*.3,a,.12*Math.sin(i));fire.add(rock)}
 for(let i=0;i<5;i++){const a=i*2*Math.PI/5;const burning=log(fire,.33,.041,Math.cos(a)*.059,.063+(i%2)*.018,Math.sin(a)*.059,a);burning.traverse(o=>{if(o.isMesh&&o.material.isMeshStandardMaterial)o.material.color.multiplyScalar(.47)})}
 const coals=new T.Mesh(new T.SphereGeometry(.14,12,6),new T.MeshBasicMaterial({color:0xc84918}));coals.scale.y=.12;coals.position.y=.045;fire.add(coals);
 const flames=[],geometry=flameGeometry();
 const colors=[0xf67727,0xff962e,0xffb53f,0xffd96e];
 for(let i=0;i<9;i++){
  const a=i*2.399963,dist=i===0?0:(i<5?.07:.105),height=i===0?.46:i<5?.32+.08*Math.sin(i*2):.19+.065*Math.cos(i);
  const color=colors[i===0?0:i<5?1:i<8?2:3],flameGeo=geometry.clone();const attr=flameGeo.attributes.position,cs=[];for(let j=0;j<attr.count;j++){const h=attr.getY(j),a=new T.Color(h<.32?0xffe6a0:0xffba57),b=new T.Color(color);const col=a.lerp(b,Math.min(1,h*1.4));cs.push(col.r,col.g,col.b)}flameGeo.setAttribute('color',new T.Float32BufferAttribute(cs,3));const flame=new T.Mesh(flameGeo,new T.MeshStandardMaterial({vertexColors:true,emissive:color,emissiveIntensity:.31,roughness:.7,side:T.DoubleSide}));
  flame.position.set(Math.cos(a)*dist,.075,Math.sin(a)*dist);flame.rotation.y=a;fire.add(flame);flames.push({flame,height,width:i===0?.15:i<5?.10:.073,phase:i*1.72})
 }
 // A real warm point light that gently illuminates the nearby character.
 const glow=new T.PointLight(0xff9f4d,1.8,5,2);fire.add(glow);glow.position.set(0,.35,0);
 const embers=[];
 for(let i=0;i<8;i++){const e=new T.Mesh(new T.IcosahedronGeometry(.009+(i%3)*.002,0),new T.MeshBasicMaterial({color:i%2?0xffd26c:0xff9358,transparent:true,opacity:.8,depthWrite:false}));fire.add(e);embers.push(e)}
 return {group,pudge,seats,occupants,setOccupants,destroy(){for(const o of occupants)o?.avatar?.destroy();pudge.destroy()},update(t,motion=true){
  for(const o of occupants)o?.avatar?.update(t,motion);
  pudge.update(t,motion);
  const time=motion?t:0;
  for(const {flame,height,width,phase} of flames){flame.scale.set(width*(1+.10*Math.sin(time*5+phase)),height*(1+.14*Math.sin(time*4.1+phase)),width);flame.rotation.z=.14*Math.sin(time*3.1+phase);flame.rotation.x=.1*Math.cos(time*3.9+phase)}
  glow.intensity=1.8+.28*Math.sin(time*5.2)+.18*Math.cos(time*8.4);
  embers.forEach((e,i)=>{const a=((time*.57+i*.127)%1+1)%1;e.visible=motion;e.position.set(.09*Math.sin(i*2+a*3),.20+a*.61,.075*Math.cos(i*2+a*4));e.material.opacity=Math.sin(Math.PI*a)*.85;e.scale.setScalar(1-.55*a)})
 }}
}
export function sipAmount(seconds){
 const t=((seconds%8)+8)%8,ease=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
 return ease((t-1.6)/.9)*(1-ease((t-3.1)/.9));
}
