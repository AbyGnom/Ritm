import {execFileSync} from 'node:child_process';
import {cp, mkdir, writeFile, stat} from 'node:fs/promises';
import {resolve, join} from 'node:path';
// Git clone contains only release source; never copy .env or local data.
const root=process.cwd();
const out=resolve(process.env.RITM_ONREZA_OUTPUT || 'onreza-out');
const app=join(out,'server');
const backend=join(app,'backend');
await mkdir(backend,{recursive:true});
for(const p of ['index.html','mini.html','logo.svg','version.txt','css','js','assets'])
  await cp(join(root,p),join(app,p),{recursive:true});
for(const p of ['dist','prisma','node_modules','package.json','render-start.mjs','release-check.mjs'])
  await cp(join(root,'backend',p),join(backend,p),{recursive:true,verbatimSymlinks:true});
// Never inherit a stale manual SHA from a preceding deployment.
let revision='';
try {
 const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
 if(/^[a-f0-9]{40}$/.test(head))revision=head;
} catch { /* Source archive without Git metadata. Omit release in health. */ }
await writeFile(join(app,'entry.mjs'),`import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('./backend/',import.meta.url)));
process.env.HOST='0.0.0.0';
delete process.env.RITM_RELEASE_SHA;
if ('${revision}') process.env.RITM_RELEASE_SHA='${revision}';
// Probe only public endpoints; never send API tokens or account data.
void Promise.all([['Telegram','https://api.telegram.org/'],['Discord','https://discord.com/api/v10/gateway']].map(async ([name,url])=>{
 try { const r=await fetch(url,{signal:AbortSignal.timeout(6000),redirect:'manual'}); console.log('Ritm connectivity',name,r.status); }
 catch(e){ console.log('Ritm connectivity',name,'unreachable',e.cause?.code||e.name); }
}));
await import('./backend/render-start.mjs');
`);
await mkdir(join(out,'.onreza'),{recursive:true});
const manifest={version:2,layers:[{name:'server',target:'COMPUTE',directory:'server',entry:'entry.mjs',runtime:{memoryMb:1024,idleTimeoutSeconds:0,allowConcurrentInstances:false,network:{schemaVersion:'COMPUTE_NETWORK_V1',exposure:'PUBLIC',ports:[{name:'http',protocol:'http',port:3100,binding:'primary'}],readiness:{protocol:'http',port:'http',path:'/api/v1/health'},allowFrom:[]}}}],routes:[{pattern:'^/.*$',layer:'server'}]};
await writeFile(join(out,'.onreza','manifest.json'),JSON.stringify(manifest,null,2));
for(const file of ['backend/dist/main.js','backend/node_modules/prisma/build/index.js','js/pulse.bundle.js','backend/prisma/schema.prisma','entry.mjs']) await stat(join(app,file));
console.log('ONREZA release bundle prepared');
