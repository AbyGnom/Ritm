import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
const source=window.RitmMascotGLB,bytes=Uint8Array.from(atob(source),c=>c.charCodeAt(0));
const gltf=await new Promise((ok,err)=>new GLTFLoader().parse(bytes.buffer,'',ok,err));
const canvas=document.querySelector('canvas'),renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true,alpha:false});
renderer.setSize(1500,1200,false);renderer.setPixelRatio(1);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1;renderer.setClearColor(0x1b201c);
const scene=new T.Scene();scene.add(new T.HemisphereLight(0xe9efe9,0x44443e,.65));
const light=new T.DirectionalLight(0xfff3dd,1.7);light.position.set(-5,5,8);scene.add(light);
const fill=new T.DirectionalLight(0xd8efff,1.2);fill.position.set(6,-2,7);scene.add(fill);
const body=clone(gltf.scene);scene.add(body);body.traverse(o=>{if(o.isMesh){o.frustumCulled=false;o.material.envMapIntensity=.45}});
const mixer=new T.AnimationMixer(body);
const clips=Object.fromEntries(gltf.animations.map(c=>[c.name,c]));
const camera=new T.PerspectiveCamera(33,300/300,.1,10);
window.qaRenderSheet=(names,view='front')=>{
 renderer.setScissorTest(false);renderer.clear();renderer.setScissorTest(true);
 const t=[0,.18,.38,.58,.82,.99];
 const CELL=250,H=300;
 for(let row=0;row<names.length;row++){
  const name=names[row],clip=clips[name];
  for(let col=0;col<t.length;col++){
   mixer.stopAllAction();const a=mixer.clipAction(clip);a.reset().setLoop(T.LoopOnce,1).play();a.clampWhenFinished=true;a.time=clip.duration*t[col];mixer.update(0);scene.updateMatrixWorld(true);
   const cx=col*CELL,cy=1200-(row+1)*H;
   renderer.setViewport(cx,cy,CELL,H);renderer.setScissor(cx,cy,CELL,H);
   camera.aspect=CELL/H;camera.updateProjectionMatrix();camera.position.set(view==='side'?1.65:0, .47,view==='side'?1.8:2.55);camera.lookAt(0,.45,0);
   renderer.render(scene,camera);
  }
 }
 renderer.setScissorTest(false);renderer.setViewport(0,0,1500,1200);
 document.querySelector('#labels').innerHTML=names.map((n,i)=>'<div style="position:absolute;left:8px;top:'+(i*300+8)+'px;font-size:19px;color:#dedfd6;font-family:Arial;z-index:2">'+n+'</div>').join('');
 return names.map(n=>[n,clips[n].duration])
};
window.qaClips=Object.keys(clips);document.body.dataset.ready='true';
