import fs from 'node:fs';
import vm from 'node:vm';
const ctx={window:{}};vm.runInNewContext(fs.readFileSync('js/mascot.assets.js','utf8'),ctx);
vm.runInNewContext(fs.readFileSync('js/mascot.model.js','utf8'),ctx);
if(ctx.window.RitmMascotParts){for(const name of ctx.window.RitmMascotParts)vm.runInNewContext(fs.readFileSync('js/'+name,'utf8'),ctx);ctx.window.RitmMascotGLB=ctx.window.RitmMascotChunks.join('')}
const {sprites}=ctx.window.RitmMascotAssets;const glb=ctx.window.RitmMascotGLB;
fs.mkdirSync('visual/mascot-sprites',{recursive:true});
fs.writeFileSync('visual/mascot.glb',Buffer.from(glb,'base64'));
const counts={};
for(const [name,info] of Object.entries(sprites)){
 fs.writeFileSync('visual/mascot-sprites/'+name+'.webp',Buffer.from(info.src.split(',')[1],'base64'));counts[name]=info.count
}
fs.writeFileSync('visual/mascot-sprites/metadata.json',JSON.stringify(counts,null,2));
console.log('Assets extracted.');
