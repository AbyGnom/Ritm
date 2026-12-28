import fs from 'node:fs';
const path='visual/mascot-sprites';
const files=fs.readdirSync(path).filter(x=>x.endsWith('.webp'));
const metadata=JSON.parse(fs.readFileSync(path+'/metadata.json','utf8'));
const sprites=Object.fromEntries(files.map(filename=>{
 const name=filename.replace('.webp','');
 return [name,{src:'data:image/webp;base64,'+fs.readFileSync(path+'/'+filename).toString('base64'),count:metadata[name]}]
}));
const asset=fs.readFileSync('visual/mascot.glb').toString('base64');
fs.writeFileSync('js/mascot.assets.js','/* Generated animation atlases. */\nwindow.RitmMascotAssets='+JSON.stringify({sprites})+';\n');
// Keep each generated browser asset comfortably below GitHub's upload limits.
const size=4000000,parts=[];
for(let i=0;i<asset.length;i+=size){
 const part=parts.length,name='mascot.model.part-'+part+'.js';parts.push(name);
 fs.writeFileSync('js/'+name,'window.RitmMascotChunks['+part+']='+JSON.stringify(asset.slice(i,i+size))+';\n');
}
for(const name of fs.readdirSync('js').filter(n=>/^mascot\.model\.part-\d+\.js$/.test(n)&&!parts.includes(n)))fs.unlinkSync('js/'+name);
fs.writeFileSync('js/mascot.model.js','/* Generated offline GLB manifest. */\nwindow.RitmMascotParts='+JSON.stringify(parts)+';\nwindow.RitmMascotChunks=[];\n');
