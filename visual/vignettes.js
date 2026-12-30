import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

const coral=0xf4582e, gold=0xffb52b, teal=0x187564, navy=0x192f3b, cream=0xffebbd, mint=0x79f6bf, wood=0x99512e;
const tau=Math.PI*2;
const ease=x=>{x=T.MathUtils.clamp(x,0,1);return x*x*(3-2*x)};
const kinds=new Set(['alarm','portrait','arcade','trail','ballot','prize']);


// Shared dimensions are in Boss heights. Props stay in the scene during a hook.
export function makeVignette(scene,kind){
 if(!kinds.has(kind))return null;
 const colors=new Map();
 function add(parent,obj,x,y,z){parent.add(obj);obj.position.set(x,y,z);return obj}
 const group=(parent,x=0,y=0,z=0)=>add(parent,new T.Group(),x,y,z);
 function mesh(parent,geo,color,x,y,z){
  if(!colors.has(color))colors.set(color,new T.MeshStandardMaterial({color,roughness:.65}));
  return add(parent,new T.Mesh(geo,colors.get(color)),x,y,z);
 }
 const box=(p,c,x,y,z,w,h,d,r=.012)=>mesh(p,new RoundedBoxGeometry(w,h,d,2,r),c,x,y,z);
 const drum=(p,c,x,y,z,r,h,top=r)=>mesh(p,new T.CylinderGeometry(top,r,h,24),c,x,y,z);
 const disk=(...args)=>{const o=drum(...args);o.rotation.x=Math.PI/2;return o};
 const ball=(p,c,x,y,z,r)=>mesh(p,new T.SphereGeometry(r,16,10),c,x,y,z);
 const ring=(p,c,x,y,z,r,t)=>mesh(p,new T.TorusGeometry(r,t,8,24),c,x,y,z);
 const root=group(scene),stage=group(root,.344,-.5,.04);
 stage.rotation.y=-.1;
 const base=kind==='trail'?0x567b39:kind==='arcade'?0x483673:kind==='prize'?0x8c3629:teal;
 // Two bevelled tiers, with a soft contact shadow under the figure.
 box(root,base,0,-.56,0,1.48,.076,.57,.038);
 box(root,kind==='trail'?0xa5bc54:cream,0,-.52,0,1.54,.04,.62,.019);
 const shadow=drum(root,kind==='trail'?0x739045:0xc9a575,-.224,-.499,0,.196,.003);
 shadow.scale.z=.66;
 let animate,anchor,hold;
 function contact(parent,x,y,z,duration){
  anchor=group(parent,x,y,z);hold=duration;
 }
 if(kind==='alarm'){
  const clock=group(stage,0,.34);
  disk(clock,coral,0,0,0,.292,.19);
  disk(clock,cream,0,0,.103,.25,.03);
  ring(clock,gold,0,0,.113,.253,.012);
  for(let i=0;i<12;i++){
   const a=tau*i/12;
   box(clock,navy,.212*Math.sin(a),.212*Math.cos(a),.121,.014,i%3?.025:.046,.009).rotation.z=-a;
  }
  for(const s of [-1,1]){
   box(clock,navy,s*.17,-.265,0,.047,.16,.09).rotation.z=s*.48;
   box(clock,navy,s*.16,.238,0,.03,.13,.04).rotation.z=-s*.56;
   const bell=group(clock,s*.193,.3);bell.rotation.z=-s*.56;
   if(s===-1)contact(bell,0,.131,.03,.24);
   mesh(bell,new T.SphereGeometry(.119,20,10,0,tau,0,Math.PI/2),gold,0,0,0);
   drum(bell,coral,0,0,0,.125,.025);
  }
  const hammer=group(clock,0,.267),hour=group(clock,0,0,.136),minute=group(clock,0,0,.152);
  box(hammer,navy,0,.045,0,.018,.1,.02);ball(hammer,navy,0,.103,0,.033);
  box(hour,navy,0,.061,0,.033,.15,.014);box(minute,coral,0,.083,0,.024,.195,.014);
  disk(clock,navy,0,0,.17,.029,.022);
  animate=(t,u)=>{
   const wind=ease(u/1.26),buzz=Math.sin(t*35)*Math.sin(Math.PI*ease(u/1.65));
   minute.rotation.z=-.94-tau*wind;hour.rotation.z=1.04-tau*wind;
   hammer.rotation.z=.81*buzz;clock.rotation.z=.082*buzz;
   clock.position.y=.34+.023*Math.abs(buzz)-.022*Math.sin(Math.PI*ease(u/.24));
  };
 }else if(kind==='portrait'){
  for(const s of [-1,1])box(stage,wood,s*.107,.202,0,.043,.444,.045).rotation.z=s*.45;
  box(stage,navy,0,.22,-.12,.04,.462,.04).rotation.x=.45;
  const camera=group(stage,0,.535);
  box(camera,coral,0,0,0,.574,.38,.31,.05);
  box(camera,cream,0,.06,.12,.566,.24,.086,.036);
  box(camera,navy,0,.185,0,.37,.025,.098);
  box(camera,navy,.19,.09,.17,.107,.076,.02);
  const shutter=drum(camera,gold,-.231,.205,.056,.046,.048);
  contact(shutter,0,.036,0,.34);
  const flash=box(camera,0xfffcdd,.19,.09,.184,.078,.05,.01);
  disk(camera,navy,0,-.012,.186,.139,.11);
  ring(camera,gold,0,-.012,.242,.112,.009);
  disk(camera,0x236483,0,-.012,.247,.086,.02);
  ball(camera,cream,-.036,.022,.256,.018);
  const photo=group(camera,0,.18);
  box(photo,cream,0,.14,0,.29,.28,.018);
  box(photo,teal,0,.154,.011,.249,.207,.01);
  disk(photo,0xffaf68,0,.148,.023,.078,.012);
  for(let i=-1;i<=1;i++)disk(photo,0x9e3b18,i*.051,.211-Math.abs(i)*.012,.034,.04,.01);
  box(photo,navy,0,.153,.039,.159,.036,.012);
  animate=(t,u)=>{
   const shoot=ease(u/.21)*(1-ease((u-.21)/.21));
   shutter.position.y=.205-.024*shoot;
   flash.material.emissive.setRGB(shoot,shoot*.83,shoot*.5);
   camera.rotation.z=.073*shoot;camera.rotation.y=.15*Math.sin(t*1.6);
   photo.scale.y=.035+.965*ease((u-.21)/.72)*(1-ease((u-2.45)/.72));
  };
 }else if(kind==='arcade'){
  const purple=0x7645c4;
  stage.position.z=-.022;
  box(stage,purple,0,.415,0,.537,.83,.365,.035);
  box(stage,navy,0,.538,.173,.476,.385,.066);
  box(stage,coral,0,.814,.05,.574,.109,.46);
  box(stage,cream,0,.819,.283,.349,.031,.01);
  box(stage,purple,-.039,.325,.215,.628,.072,.237);
  drum(stage,navy,-.283,.365,.235,.047,.016);
  box(stage,navy,0,.177,.19,.139,.146,.02);
  box(stage,gold,0,.187,.209,.029,.083,.01);
  const stick=group(stage,-.283,.36,.235);
  contact(stick,-.023,.119,.022,2.1);
  drum(stick,navy,0,.05,0,.014,.1);ball(stick,coral,0,.103,0,.039);
  for(const x of [.083,.167])drum(stage,gold,x,.37,.254,.03,.026);
  const player=box(stage,mint,0,.415,.213,.12,.032,.01);
  const orb=disk(stage,cream,0,.5,.215,.022,.012);
  for(let i=0;i<5;i++)box(stage,i%2?coral:gold,(i-2)*.081,.68,.216,.072,.036,.014);
  animate=(t,u)=>{
   const phase=t*2.35+tau*ease(u/1.5);
   stick.rotation.z=.38*Math.sin(u*7)*Math.sin(Math.PI*ease(u/2.1));player.position.x=-.34*stick.rotation.z;
   const bounce=Math.abs(Math.sin(phase*1.5));
   orb.position.set(player.position.x*(1-bounce)+.135*Math.sin(phase)*bounce,.455+.18*bounce,.215);
  };
 }else if(kind==='trail'){
  drum(stage,wood,0,.455,0,.047,.91);
  ball(stage,gold,0,.937,0,.059);
  const signs=[];
  for(const s of [-1,1]){
   const sign=group(stage,0,.605+s*.13);
   signs.push(sign);
   if(s===1)contact(sign,-.22,0,.123,.135);
   box(sign,s===1?coral:teal,0,0,.064,.466,.18,.065);
   const arrow=new T.Shape();arrow.moveTo(.22,-.127);arrow.lineTo(.35,0);arrow.lineTo(.22,.127);arrow.closePath();
   mesh(sign,new T.ExtrudeGeometry(arrow,{depth:.062,bevelEnabled:false}),s===1?coral:teal,0,0,.033).rotation.z=s===1?0:Math.PI;
   for(let i=-1;i<=1;i++){
    disk(sign,cream,i*.1,.024,.105,.032,.012);
    box(sign,cream,i*.1,-.037,.105,.077,.041,.013);
   }
   for(let i=0;i<3;i++){
    const leaf=ball(stage,i%2?teal:0x578727,s*(.16+.048*i),.086,0,.05);
    leaf.scale.y=2.7-i*.48;leaf.rotation.z=-s*(i+.5)*.37;
   }
  }
  animate=(t,u)=>signs.forEach((sign,i)=>sign.rotation.y=(i?-1:1)*tau*ease((u-(i?0:.19))/1.28));
 }else if(kind==='ballot'){
  box(stage,teal,0,.255,0,.52,.496,.398,.045);
  box(stage,gold,0,.5,0,.57,.074,.44);
  box(stage,navy,0,.54,0,.408,.013,.077);
  disk(stage,cream,0,.268,.206,.138,.015);
  const paper=group(stage,0,.54);
  contact(paper,-.15,.151,.034,.48);
  box(paper,cream,0,.153,0,.319,.307,.021);
  for(const p of [stage,paper]){
   const mark=group(p,0,p===stage?.26:.158,p===stage?.226:.017);
   box(mark,teal,-.058,-.017,0,.042,.113,.016).rotation.z=.76;
   box(mark,teal,.03,.014,0,.042,.194,.016).rotation.z=-.74;
  }
  animate=(t,u)=>{
   const drop=ease((u-.28)/.55);
   paper.position.y=.55+.058*Math.sin(Math.PI*ease(u/.48))-.39*drop;
   paper.rotation.z=.12*Math.sin(Math.PI*ease(u/.42));
   paper.visible=drop<1||u>1.6;
   anchor.position.y=.151+Math.max(0,.518-paper.position.y);
   paper.position.y+=.39*ease((u-1.6)/.55);
   stage.rotation.z=.04*Math.sin(18*u)*Math.sin(Math.PI*ease((u-.7)/.5));
  };
 }else{
  box(stage,navy,0,.082,0,.416,.164,.342);
  box(stage,gold,0,.082,.177,.222,.074,.017);
  const cup=group(stage,0,.164);
  contact(cup,-.314,.47,.029,1.98);
  drum(cup,gold,0,.057,0,.171,.114,.065);
  drum(cup,gold,0,.182,0,.043,.18);
  drum(cup,gold,0,.425,0,.092,.331,.222);
  drum(cup,0xbd6120,0,.592,0,.203,.01);
  for(const s of [-1,1])ring(cup,gold,s*.202,.47,0,.112,.022);
  const confetti=Array.from({length:15},(_,i)=>box(stage,[coral,gold,teal][i%3],0,0,0,.03,.064,.018));
  animate=(t,u)=>{
   const lift=ease(u/.62)*(1-ease((u-1.3)/.68));
   cup.position.y=.164+.134*lift;
   cup.rotation.z=-.065*lift;
   confetti.forEach((o,i)=>{
    const f=T.MathUtils.clamp((u-.035*i)/1.35,0,1),a=i*2.4;
    o.visible=f>0&&f<1;o.rotation.set(a+f*10,f*8,a);
    o.position.set(.39*f*Math.sin(a),.71+f*(1.55+.28*Math.sin(a))-2.56*f*f,.29*f*Math.cos(a));
    o.scale.setScalar(1-f*f);
   });
  };
 }
 let start=0,playing=false,queued=false;
 const reach={kind,anchor,weight:0,grip:0};
 const duration=Math.max(hold+1.5,kind==='portrait'?3.92:3.1);
 return {group:root,reach,
  trigger(t){
   if(playing)queued=true;
   else start=t;
  },
  update(t,moving){
   if(!moving){start=t;playing=queued=false}
   let age=t-start;
   if(age>7.8||(queued&&age>duration)){
    start=t;age=0;queued=false;
   }
   playing=moving&&age<duration;
   const u=moving?Math.max(0,age-.72):kind==='portrait'?1.5:0;
   reach.weight=moving?ease((age-.08)/.64)*(1-ease((u-hold)/.63)):0;
   reach.grip=moving?ease((age-.53)/.19)*(1-ease((u-hold)/.135)):0;
   animate(moving?t:0,u);
   return .07+.105*reach.weight;
  }
 };
}
