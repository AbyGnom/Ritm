import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

// Coordinates are in standing mascot heights, with the deck at y = -.50.
export function createPostOffice(scene){
 const group=new T.Group();
 scene.add(group);
 const materials=new Map();
 function mesh(parent,geometry,color,x,y,z){
  if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,roughness:.72}));
  const m=new T.Mesh(geometry,materials.get(color));
  m.position.set(x,y,z);parent.add(m);return m;
 }
 const box=(parent,x,y,z,w,h,d,c,r=.012)=>mesh(parent,new RoundedBoxGeometry(w,h,d,2,r),c,x,y,z);
 const red=0xcc3320,orange=0xff622e,cream=0xffe6ae,brass=0xf6a023,wood=0x8e4828;
 for(let i=-3;i<=3;i++){
  const length=.88-.043*i*i;
  box(group,i*.218,-.54,0,.209,.08,length,[wood,0xb96c39,0xd18c52][(i+3)%3]);
 }
 for(const x of [-.57,.62]){
  for(let i=-2;i<=2;i++){
   const leaf=mesh(group,new T.SphereGeometry(1,8,6),i%2?0x467c46:0x9cb641,x+.055*i,-.41,-.19+.04*i);
   leaf.scale.set(.045,.17-.024*Math.abs(i),.028);leaf.rotation.z=-i*.48;
  }
 }
 const post=new T.Group();group.add(post);post.position.set(.435,-.5,.04);post.rotation.y=-.43;
 box(post,0,.27,0,.104,.54,.11,wood);
 box(post,0,.055,0,.16,.1,.16,0x56372a);
 box(post,0,.44,0,.385,.055,.415,wood);
 box(post,0,.615,0,.356,.305,.38,red,.055);
 box(post,0,.615,.187,.326,.27,.037,orange,.035);
 box(post,0,.661,.21,.25,.043,.012,0x422323);
 box(post,0,.699,.219,.268,.024,.048,cream);
 box(post,0,.533,.215,.08,.04,.018,brass);
 const flag=new T.Group();post.add(flag);flag.position.set(.19,.62,0);
 box(flag,0,.124,0,.026,.26,.03,brass);
 box(flag,0,.224,.066,.032,.093,.132,orange);
 mesh(post,new T.SphereGeometry(.033,12,8),cream,.2,.62,0);
 const letter=new T.Group();group.add(letter);
 box(letter,0,0,0,.34,.22,.022,0xffefd0);
 for(const side of [-1,1]){
  box(letter,side*.08,.05,.014,.194,.009,.006,0xbd734c).rotation.z=side*.57;
  mesh(letter,new T.SphereGeometry(.037,12,8),red,side*.028,.008,.024).scale.z=.45;
 }
 box(letter,0,-.017,.024,.076,.076,.022,red).rotation.z=Math.PI/4;
 const sparks=[0,1,2,3].map(()=>mesh(group,new T.OctahedronGeometry(.023),brass,0,0,0));
 const ease=t=>{t=T.MathUtils.clamp(t,0,1);return t*t*(3-2*t)};
 let start=-.65,turn=0;
 return {
  group,
  send(t){if(t-start>.55)start=t},
  update(t,dt,motion,privateField){
   turn=motion?T.MathUtils.clamp(turn+(privateField?1:-1)*dt*1.65,0,1):Number(privateField);
   const elapsed=motion?(t-start)%8:1;
   const lift=ease(elapsed/.82)*(1-ease((elapsed-2.25)/.8));
   const rise=Math.sin(Math.PI*lift);
   flag.rotation.x=(1-lift)*1.5;
   letter.visible=lift>.01;
   letter.position.set(.34+.05*lift,.16+.3*lift+.04*rise+(motion?.014*Math.sin(t*4)*lift:0),.274+.08*rise);
   letter.rotation.set(-.12,.35*rise,.15*lift+.18*rise);
   letter.scale.set(.64+.36*lift,lift,lift);
   sparks.forEach((s,i)=>{
    const f=T.MathUtils.clamp((elapsed-.56-i*.055)/.83,0,1);
    const a=i*1.55+.67;
    s.position.set(.39+Math.cos(a)*(.16+.18*f),.46+Math.sin(a)*(.11+.12*f),.24);
    s.scale.setScalar(Math.sin(Math.PI*f));s.scale.y*=1.8;s.rotation.z=f*2;
   });
   return -Math.PI*ease(turn);
  }
 };
}
