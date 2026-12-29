const fs=require('node:fs');
const src=process.argv[2],dest=process.argv[3];
const b=fs.readFileSync(src),len=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+len)),bin=b.subarray(28+len),p=j.meshes[0].primitives[0];
function view(i){const a=j.accessors[i],q=j.bufferViews[a.bufferView];let C=a.componentType===5126?Float32Array:a.componentType===5125?Uint32Array:Uint16Array;return new C(bin.buffer,bin.byteOffset+(q.byteOffset||0)+(a.byteOffset||0),a.count*({VEC3:3,SCALAR:1}[a.type]))}
const pos=view(p.attributes.POSITION),norm=view(p.attributes.NORMAL),ind=view(p.indices),map=new Map(),vertices=[],remap=new Uint32Array(pos.length/3),grid=.012;
for(let i=0;i<remap.length;i++){const a=i*3,x=pos[a],y=pos[a+1],z=pos[a+2],key=[Math.floor(x/grid),Math.floor(y/grid),Math.floor(z/grid)].join(',');let k=map.get(key);if(k===undefined){k=vertices.length;map.set(key,k);vertices.push([0,0,0,0,0,0,0])}remap[i]=k;const q=vertices[k];q[0]+=x;q[1]+=y;q[2]+=z;q[3]+=norm[a];q[4]+=norm[a+1];q[5]+=norm[a+2];q[6]++}
const faces=[],seen=new Set();for(let i=0;i<ind.length;i+=3){const a=remap[ind[i]],b=remap[ind[i+1]],c=remap[ind[i+2]];if(a===b||b===c||a===c)continue;const key=[a,b,c].sort((a,b)=>a-b).join(',');if(seen.has(key))continue;seen.add(key);faces.push(a,b,c)}
const newPos=[],newNorm=[],colors=[];
const linear=x=>Math.round(255*Math.pow(x/255,2.2));
function tint(x,y,z,n){
 const radial=Math.hypot(x+.1,z+.02),trunkCenter=-.11-.025*Math.sin(Math.PI*y),trunk=Math.hypot(x-trunkCenter,z+.014);
 let col;
 if(y<.075&&radial>.085)col=[127,126,108];
 else if(y<.18&&trunk>.095)col=[104,128,64];
 else if(y<.48||y<.66&&trunk<.108){
  const ring=(y*15.4)%1,colored=ring<.16;col=colored?[124,84,48]:[188,139,82];
 }else if(y>.62&&y<.78&&trunk<.075)col=[146,157,72];
 else{const shade=.5+.5*Math.sin(x*11+z*13+y*9);col=[100+shade*59,133+shade*55,55+shade*37]}
 const f=.94+.09*Math.sin(x*47+y*21+z*37);
 return col.map(c=>linear(Math.max(0,Math.min(255,c*f))))
}
for(const a of vertices){const v=a.slice(0,3).map(x=>x/a[6]),l=Math.hypot(...a.slice(3,6))||1,n=a.slice(3,6).map(x=>x/l);newPos.push(...v);newNorm.push(...n);colors.push(...tint(...v,n))}
const arrays=[new Float32Array(newPos),new Float32Array(newNorm),new Uint8Array(colors),vertices.length<65536?new Uint16Array(faces):new Uint32Array(faces)],views=[],blocks=[];let offset=0;
for(let i=0;i<arrays.length;i++){const a=arrays[i],buf=Buffer.from(a.buffer);views.push({buffer:0,byteOffset:offset,byteLength:buf.length,target:i===3?34963:34962});blocks.push(buf);offset+=buf.length;const pad=(4-offset%4)%4;if(pad){blocks.push(Buffer.alloc(pad));offset+=pad}}
const gltf={asset:{version:'2.0',generator:'Ritm palm asset optimization'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'Palm',mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1,COLOR_0:2},indices:3,material:0}]}],materials:[{name:'Painted palm',pbrMetallicRoughness:{baseColorFactor:[1,1,1,1],metallicFactor:0,roughnessFactor:.94}}],buffers:[{byteLength:offset}],bufferViews:views,accessors:[{bufferView:0,componentType:5126,count:vertices.length,type:'VEC3',min:[-.353,0,-.362],max:[.353,1,.362]},{bufferView:1,componentType:5126,count:vertices.length,type:'VEC3'},{bufferView:2,componentType:5121,normalized:true,count:vertices.length,type:'VEC3'},{bufferView:3,componentType:vertices.length<65536?5123:5125,count:faces.length,type:'SCALAR'}]};
let json=Buffer.from(JSON.stringify(gltf));const pad=(4-json.length%4)%4;json=Buffer.concat([json,Buffer.alloc(pad,32)]);
const header=Buffer.alloc(20);header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(20+json.length+8+offset,8);header.writeUInt32LE(json.length,12);header.write('JSON',16);
const chunk=Buffer.alloc(8);chunk.writeUInt32LE(offset);chunk.write('BIN\0',4);fs.writeFileSync(dest,Buffer.concat([header,json,chunk,...blocks]));console.log({original:pos.length/3,vertices:vertices.length,triangles:faces.length/3,bytes:fs.statSync(dest).size});
