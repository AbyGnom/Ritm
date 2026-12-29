
/* Builds four closed, textured, articulated meshes from the approved lineup.
 * The visible surface is reference-projected; unseen rear surfaces are approximate.
 * Usage: node visual/build-avatars.cjs path/to/Ritm-avatar-concepts.png
 */
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process'),zlib=require('node:zlib');
const source=process.argv[2];if(!source)throw Error('Provide the approved lineup PNG');
const out=path.resolve(__dirname,'../assets/avatars');fs.mkdirSync(out,{recursive:true});
const W=1536,H=1024,raw=spawnSync('ffmpeg',['-v','error','-i',source,'-f','rawvideo','-pix_fmt','rgb24','-'],{maxBuffer:W*H*4,windowsHide:true});
if(raw.status!==0||raw.stdout.length!==W*H*3)throw Error('Expected the 1536x1024 approved concept sheet');
const rgb=raw.stdout;
const defs=[
 {id:'01',box:[24,77,398,922],center:211,head:[208,239],neck:[211,307],hip:[211,558],chest:[211,379],shoulders:[[131,337],[285,337]],elbows:[[91,457],[322,454]],wrists:[[72,550],[346,550]],hips:[[157,560],[262,560]],knees:[[143,718],[274,718]],ankles:[[131,840],[282,840]],hair:[61,39,26],skin:[201,143,100],shirt:[56,71,44],pants:[90,82,72],shoe:[199,177,142]},
 {id:'02',box:[409,79,774,922],center:592,head:[588,239],neck:[592,309],hip:[592,565],chest:[592,379],shoulders:[[520,338],[661,338]],elbows:[[480,459],[705,455]],wrists:[[451,551],[730,551]],hips:[[538,565],[645,565]],knees:[[518,718],[663,718]],ankles:[[501,842],[677,842]],hair:[150,105,63],skin:[219,158,112],shirt:[154,72,35],pants:[65,59,50],shoe:[208,185,151]},
 {id:'03',box:[790,99,1144,922],center:964,head:[965,264],neck:[974,328],hip:[967,550],chest:[967,381],shoulders:[[898,350],[1041,351]],elbows:[[862,456],[1085,457]],wrists:[[834,548],[1109,548]],hips:[[911,550],[1022,550]],knees:[[899,726],[1046,726]],ankles:[[884,844],[1065,844]],hair:[81,46,26],skin:[216,152,108],shirt:[151,103,54],pants:[52,69,67],shoe:[196,174,132]},
 {id:'04',box:[1165,114,1514,922],center:1341,head:[1344,264],neck:[1347,336],hip:[1340,555],chest:[1340,386],shoulders:[[1274,353],[1412,353]],elbows:[[1231,460],[1458,460]],wrists:[[1204,550],[1480,550]],hips:[[1283,555],[1401,555]],knees:[[1270,723],[1418,723]],ankles:[[1258,842],[1430,842]],hair:[172,129,83],skin:[215,155,111],shirt:[54,73,49],pants:[155,125,83],shoe:[180,160,119]}
];
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)},linear=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
function writePng(name,w,h,rgba){
 const crcTable=Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
 function chunk(type,data){const header=Buffer.alloc(8);header.writeUInt32BE(data.length);header.write(type,4);let crc=0xffffffff;for(const b of Buffer.concat([header.subarray(4),data]))crc=crcTable[(crc^b)&255]^(crc>>>8);const end=Buffer.alloc(4);end.writeUInt32BE((crc^0xffffffff)>>>0);return Buffer.concat([header,data,end])}
 const ih=Buffer.alloc(13);ih.writeUInt32BE(w);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=6;let scan=Buffer.alloc((w*4+1)*h);for(let y=0;y<h;y++)rgba.copy(scan,y*(w*4+1)+1,y*w*4,(y+1)*w*4);
 fs.writeFileSync(name,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(scan)),chunk('IEND',Buffer.alloc(0))]));
}
function build(d){
 const [x0,y0,x1,y1]=d.box,w=x1-x0,h=y1-y0,pix=Buffer.alloc(w*h*4),mask=new Uint8Array(w*h),bgCandidate=new Uint8Array(mask.length),outside=new Uint8Array(mask.length),queue=new Int32Array(mask.length);
 for(let y=0;y<h;y++){
  // Background sampled at both sides of each figure; no generative alteration
  // of the approved front art, only a technical alpha silhouette.
  const lx=(y0+y)*W+x0,rx=(y0+y)*W+x1-1,bg=[0,1,2].map(c=>(rgb[lx*3+c]+rgb[rx*3+c])/2);
  for(let x=0;x<w;x++){
   const k=y*w+x,i=((y0+y)*W+x0+x)*3,dist=Math.hypot(rgb[i]-bg[0],rgb[i+1]-bg[1],rgb[i+2]-bg[2]);
   bgCandidate[k]=dist<27?1:0;for(let c=0;c<3;c++)pix[k*4+c]=rgb[i+c];
  }
 }
 let head=0,tail=0;function floodAdd(x,y){if(x<0||x>=w||y<0||y>=h)return;const i=y*w+x;if(bgCandidate[i]&&!outside[i]){outside[i]=1;queue[tail++]=i}}
 for(let x=0;x<w;x++){floodAdd(x,0);floodAdd(x,h-1)}for(let y=0;y<h;y++){floodAdd(0,y);floodAdd(w-1,y)}
 while(head<tail){const k=queue[head++],x=k%w,y=(k-x)/w;floodAdd(x-1,y);floodAdd(x+1,y);floodAdd(x,y-1);floodAdd(x,y+1)}
 // Explicitly reopen the trouser gap: a soft studio shadow can otherwise
 // connect both feet and trap background pixels inside the silhouette.
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=y*w+x,px=x0+x,py=y0+y;if(py>d.hip[1]+35&&Math.abs(px-d.center)<w*.23&&bgCandidate[k])outside[k]=1;
  if(py>({'01':909,'02':909,'03':908,'04':901}[d.id]))outside[k]=1;
  if(py>875&&Math.abs(px-d.center)<w*.18){const r=pix[k*4],g=pix[k*4+1],b=pix[k*4+2];if(r>190&&g>180&&b>158&&Math.max(r,g,b)-Math.min(r,g,b)<65)outside[k]=1}}
 // Remove detached noise and the studio ground shadow with largest component.
 const seen=new Uint8Array(mask.length);let largest=[];
 for(let k=0;k<mask.length;k++){if(outside[k]||seen[k]||k%w<2||k%w>w-3||k/w<2||k/w>h-3)continue;
  const component=[];head=0;tail=0;queue[tail++]=k;seen[k]=1;
  while(head<tail){const i=queue[head++];component.push(i);const x=i%w,y=(i-x)/w;for(const [a,b] of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]])if(a>1&&a<w-2&&b>1&&b<h-2){const n=b*w+a;if(!outside[n]&&!seen[n]){seen[n]=1;queue[tail++]=n}}}
  if(component.length>largest.length)largest=component
 }
 let top=h,bottom=0;for(const k of largest){mask[k]=1;const y=Math.floor(k/w);top=Math.min(top,y);bottom=Math.max(bottom,y)}
 if(largest.length<w*h*.26||largest.length>w*h*.9)throw Error('Unexpected silhouette '+d.id);
 // Make alpha fade just at contour, preserving shoes, clothing, and fingers.
 for(let k=0;k<mask.length;k++)pix[k*4+3]=mask[k]?255:0;
 const png=path.join(out,d.id+'.png');writePng(png,w,h,pix);
 const thumb=path.join(out,d.id+'.webp');let r=spawnSync('ffmpeg',['-y','-loglevel','error','-i',png,'-vf','scale=-1:420','-c:v','libwebp','-quality','90',thumb],{windowsHide:true});if(r.status!==0)throw Error('Thumbnail encode');
 const jpg=path.join(out,d.id+'.jpg');r=spawnSync('ffmpeg',['-y','-loglevel','error','-i',source,'-vf','crop='+w+':'+h+':'+x0+':'+y0,'-q:v','3',jpg],{windowsHide:true});if(r.status!==0)throw Error('Texture encode');
 const tex=fs.readFileSync(jpg);fs.unlinkSync(jpg);fs.unlinkSync(png);
 const height=bottom-top,center=d.center-x0,unit=(x,y)=>[(x-center)/height,(bottom-y)/height];
 const pt=([x,y])=>[...unit(x-x0,y-y0),0];
 // Anatomical 16-joint skeleton in the actual silhouette's proportions.
 const bones=[
 ['Pelvis',-1,pt(d.hip)],['Spine',0,pt([d.center,(d.hip[1]+d.chest[1])/2])],['Chest',1,pt(d.chest)],['Head',2,pt(d.neck)],
 ['UpperArmR',2,pt(d.shoulders[0])],['ForearmR',4,pt(d.elbows[0])],['HandR',5,pt(d.wrists[0])],
 ['UpperArmL',2,pt(d.shoulders[1])],['ForearmL',7,pt(d.elbows[1])],['HandL',8,pt(d.wrists[1])],
 ['ThighR',0,pt(d.hips[0])],['ShinR',10,pt(d.knees[0])],['FootR',11,pt(d.ankles[0])],
 ['ThighL',0,pt(d.hips[1])],['ShinL',13,pt(d.knees[1])],['FootL',14,pt(d.ankles[1])]
 ];
 const hipY=bones[0][2][1],chestY=bones[2][2][1],headY=bones[3][2][1];
 // Row intervals retain real spaces between legs and arms, rather than a rectangular card.
 const left=new Int16Array(mask.length),right=new Int16Array(mask.length);
 for(let y=0;y<h;y++){let x=0;while(x<w){if(!mask[y*w+x]){x++;continue}const a=x;while(x<w&&mask[y*w+x])x++;const b=x-1;for(let u=a;u<=b;u++){left[y*w+u]=a;right[y*w+u]=b}}}
 const dist=new Float32Array(mask.length);for(let i=0;i<mask.length;i++)dist[i]=mask[i]?1e4:0;
 for(let y=1;y<h;y++)for(let x=1;x<w;x++){const i=y*w+x;dist[i]=Math.min(dist[i],dist[i-1]+1,dist[i-w]+1,dist[i-w-1]+1.414)}
 for(let y=h-2;y>=0;y--)for(let x=w-2;x>=0;x--){const i=y*w+x;dist[i]=Math.min(dist[i],dist[i+1]+1,dist[i+w]+1,dist[i+w+1]+1.414)}
 function weights(x,y){
  const a=Math.abs(x),right=x<0,upper=right?4:7,lower=right?5:8,hand=right?6:9,thigh=right?10:13,shin=right?11:14,foot=right?12:15,m=new Map(),add=(i,f)=>{if(f>1e-5)m.set(i,(m.get(i)||0)+f)};
  // Hands and sleeves are articulated; blend at shoulders and elbow.
  const arm=smooth((a-(.105-.025*smooth((y-.42)/.24)))/.055)*smooth((y-.29)/.075)*(1-smooth((y-headY+.015)/.055));
  const eY=bones[lower][2][1],wY=bones[hand][2][1],fore=smooth((eY+.045-y)/.09),grip=smooth((wY+.028-y)/.056);
  add(upper,arm*(1-fore));add(lower,arm*fore*(1-grip));add(hand,arm*fore*grip);let rem=1-arm;
  const head=smooth((y-headY+.02)/.05);add(3,rem*head);rem*=1-head;
  const leg=smooth((hipY+.065-y)/.12)*smooth((a-.004)/.037),kneeY=bones[shin][2][1],ankleY=bones[foot][2][1],k=smooth((kneeY+.043-y)/.086),f=smooth((ankleY+.028-y)/.056);
  add(thigh,rem*leg*(1-k));add(shin,rem*leg*k*(1-f));add(foot,rem*leg*k*f);rem*=1-leg;
  const chest=smooth((y-(chestY-.08))/.13),spine=smooth((y-hipY)/.13);add(0,rem*(1-spine));add(1,rem*spine*(1-chest));add(2,rem*spine*chest);
  let ws=[...m].sort((a,b)=>b[1]-a[1]).slice(0,4);const sum=ws.reduce((a,b)=>a+b[1],0)||1;while(ws.length<4)ws.push([0,0]);return ws.map(([i,f])=>[i,f/sum]);
 }
 function backColor(x,y){
  const a=Math.abs(x),mix=(a,b,t)=>a.map((v,i)=>v*(1-t)+b[i]*t);
  let c=y<headY?d.shirt:d.hair;
  if(y<hipY+.035)c=mix(d.pants,d.shirt,smooth((y-hipY+.025)/.06));
  if(y<headY&&a>.14&&y>.31&&y<.49)c=d.skin;
  if(y<headY+.02&&y>headY-.045&&a<.047)c=mix(c,d.skin,.6);
  if(y<.075)c=mix(d.shoe,d.pants,smooth((y-.052)/.032));
  const z=1+.025*Math.sin(x*92+y*61)+.014*Math.cos(x*147-y*113);
  return c.map(v=>Math.max(0,Math.min(1,linear(v*z/255))));
 }
 const step=4,nx=Math.floor((w-1)/step)+1,ny=Math.floor((h-1)/step)+1,verts=[],ids=new Int32Array(nx*ny).fill(-1);
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
  const px=i*step,py=j*step,k=py*w+px;if(!mask[k])continue;
  const [x,y]=unit(px,py),a=left[k],b=right[k],mid=(a+b)/2,half=Math.max(1,(b-a+1)/2),across=Math.min(1,Math.abs((px-mid)/half));
  const cap=y>headY+.025?.108:y<hipY?.060:.079;
  const armFactor=smooth((Math.abs(x)-.105)/.07)*(1-smooth((y-headY+.005)/.06))*smooth((y-.29)/.08);
  const maxDepth=Math.min(half/height*.92,cap*(1-armFactor)+.037*armFactor),edge=Math.min(1,Math.sqrt(dist[k]/9));
  let z=Math.sqrt(Math.max(0,1-across*across))*maxDepth*edge;
  // Facial relief follows approximate nose/cheek position, never a flat card.
  if(y>headY+.035){const noseY=headY+.112;z+=.019*Math.exp(-((x/.030)**2+((y-noseY)/.026)**2))*edge}
  const sole=y<.075?.025*(1-smooth(y/.075)):0;
  ids[j*nx+i]=verts.length;verts.push({x,y,z,back:-z*.88,px,py,sole,weights:weights(x,y),color:backColor(x,y)})
 }
 const front=[],edges=new Map();
 function tri(a,b,c){if(a<0||b<0||c<0||a===b||b===c||a===c)return;front.push(a,b,c);for(const [u,v] of [[a,b],[b,c],[c,a]]){const key=u<v?u+','+v:v+','+u;if(edges.has(key))edges.delete(key);else edges.set(key,[u,v])}}
 for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){const a=ids[j*nx+i],b=ids[j*nx+i+1],c=ids[(j+1)*nx+i],d=ids[(j+1)*nx+i+1];if(a>=0&&d>=0){tri(a,c,d);tri(a,d,b)}else{tri(a,c,b);tri(b,c,d)}}
 const count=verts.length,total=count*2,positions=new Float32Array(total*3),uvs=new Float32Array(total*2),colors=new Uint8Array(total*3),joints=new Uint8Array(total*4),skin=new Uint8Array(total*4);
 for(let i=0;i<count;i++){const x=verts[i];for(let back=0;back<2;back++){const k=i+back*count;positions.set([x.x,x.y,(back?x.back:x.z)+x.sole],k*3);uvs.set([x.px/w,x.py/h],k*2);colors.set(back?x.color.map(v=>Math.round(v*255)):[255,255,255],k*3);let left=255;for(let z=0;z<4;z++){joints[k*4+z]=x.weights[z][0];skin[k*4+z]=z===3?left:Math.min(left,Math.round(x.weights[z][1]*255));left-=skin[k*4+z]}}}
 const back=[];for(let i=0;i<front.length;i+=3)back.push(front[i]+count,front[i+2]+count,front[i+1]+count);
 for(const [a,b] of edges.values())back.push(b,a,a+count,b,a+count,b+count);
 // Smooth normals from the actual closed triangle surface.
 const normals=new Float32Array(positions.length);for(const faces of [front,back])for(let i=0;i<faces.length;i+=3){const a=faces[i]*3,b=faces[i+1]*3,c=faces[i+2]*3,ux=positions[b]-positions[a],uy=positions[b+1]-positions[a+1],uz=positions[b+2]-positions[a+2],vx=positions[c]-positions[a],vy=positions[c+1]-positions[a+1],vz=positions[c+2]-positions[a+2],x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;for(const k of [a,b,c]){normals[k]+=x;normals[k+1]+=y;normals[k+2]+=z}}for(let i=0;i<normals.length;i+=3){const len=Math.hypot(normals[i],normals[i+1],normals[i+2])||1;for(let k=0;k<3;k++)normals[i+k]/=len}
 const ibm=new Float32Array(bones.length*16);for(let i=0;i<bones.length;i++){const p=bones[i][2],k=i*16;ibm[k]=ibm[k+5]=ibm[k+10]=ibm[k+15]=1;ibm[k+12]=-p[0];ibm[k+13]=-p[1];ibm[k+14]=-p[2]}
 let offset=0;const buffers=[],views=[],accessors=[];
 function buffer(data,target){const raw=Buffer.isBuffer(data)?data:Buffer.from(data.buffer,data.byteOffset,data.byteLength),padding=(4-raw.length%4)%4,id=views.length;views.push({buffer:0,byteOffset:offset,byteLength:raw.length,...(target?{target}:{})});buffers.push(Buffer.concat([raw,Buffer.alloc(padding)]));offset+=raw.length+padding;return id}
 function add(data,type,comp,normalized=false,min,max,target){const bv=buffer(data,target),id=accessors.length;accessors.push({bufferView:bv,componentType:comp,count:data.length/({SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[type]),type,...(normalized?{normalized:true}:{}),...(min?{min,max}:{})});return id}
 const mn=[Infinity,Infinity,Infinity],mx=[-Infinity,-Infinity,-Infinity];for(let i=0;i<positions.length;i++){const c=i%3;mn[c]=Math.min(mn[c],positions[i]);mx[c]=Math.max(mx[c],positions[i])}
 const P=add(positions,'VEC3',5126,false,mn,mx,34962),N=add(normals,'VEC3',5126,false,undefined,undefined,34962),UV=add(uvs,'VEC2',5126,false,undefined,undefined,34962),C=add(colors,'VEC3',5121,true,undefined,undefined,34962),J=add(joints,'VEC4',5121,false,undefined,undefined,34962),S=add(skin,'VEC4',5121,true,undefined,undefined,34962);
 const IT=total<65536?Uint16Array:Uint32Array,comp=total<65536?5123:5125,I=add(IT.from(front),'SCALAR',comp,false,undefined,undefined,34963),B=add(IT.from(back),'SCALAR',comp,false,undefined,undefined,34963),IB=add(ibm,'MAT4',5126),TEX=buffer(tex);
 const nn=bones.map(([name,parent,v],i)=>{const pp=parent<0?[0,0,0]:bones[parent][2],children=bones.flatMap((b,j)=>b[1]===i?[j+1]:[]);return {name,translation:v.map((a,k)=>a-pp[k]),...(children.length?{children}:{})}});
 const attrs={POSITION:P,NORMAL:N,TEXCOORD_0:UV,COLOR_0:C,JOINTS_0:J,WEIGHTS_0:S};
 const json={asset:{version:'2.0',generator:'Ritm approved avatar silhouette and articulated volumetric reconstruction'},scene:0,scenes:[{nodes:[0,1]}],nodes:[{name:'Avatar'+d.id,mesh:0,skin:0},...nn],skins:[{joints:bones.map((_,i)=>i+1),skeleton:1,inverseBindMatrices:IB}],meshes:[{primitives:[{attributes:attrs,indices:I,material:0},{attributes:attrs,indices:B,material:1}]}],materials:[{name:'Reference front',doubleSided:true,pbrMetallicRoughness:{baseColorTexture:{index:0},metallicFactor:0,roughnessFactor:1}},{name:'Approximate rear',doubleSided:true,pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:1}}],textures:[{source:0}],images:[{bufferView:TEX,mimeType:'image/jpeg'}],buffers:[{byteLength:offset}],bufferViews:views,accessors};
 let js=Buffer.from(JSON.stringify(json)),pad=(4-js.length%4)%4;js=Buffer.concat([js,Buffer.alloc(pad,32)]);const header=Buffer.alloc(12),jh=Buffer.alloc(8),bh=Buffer.alloc(8);header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(12+8+js.length+8+offset,8);jh.writeUInt32LE(js.length);jh.write('JSON',4);bh.writeUInt32LE(offset);bh.write('BIN\0',4);const file=Buffer.concat([header,jh,js,bh,...buffers]);fs.writeFileSync(path.join(out,d.id+'.glb'),file);
 console.log(d.id,'vertices',total,'triangles',(front.length+back.length)/3,'GLB',file.length,'mask',Math.round(largest.length/w/h*100)+'%')
}
for(const d of defs)build(d);
