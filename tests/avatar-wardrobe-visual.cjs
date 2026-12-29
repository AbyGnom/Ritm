const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn}=require('node:child_process'),assert=require('node:assert/strict');
const base=require('../backend/test/qa-url.cjs')();
const out=process.env.RITM_QA_OUTPUT||path.join(__dirname,'..','..','qa-home-design'),profile=fs.mkdtempSync(path.join(os.tmpdir(),'ritm-workspace-qa-'));
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const server={kill(){}};
const child=spawn(edge,['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-extensions','--disable-background-networking','--mute-audio',...(process.env.RITM_QA_SOFTWARE?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]),'about:blank'],{windowsHide:true,stdio:'ignore'});
let ws;
process.exitCode=1; // An unexpected browser exit must not count as a pass.
(async()=>{
 let port;for(let i=0;i<100;i++){try{port=Number(fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]);if(port)break}catch{}await sleep(100)}assert(port);
 let target=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((ok,no)=>{ws.addEventListener('open',ok,{once:true});ws.addEventListener('error',no,{once:true})});
 let seq=0;const inflight=new Map(),errors=[];ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id){const p=inflight.get(m.id);if(p){inflight.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text)}else if(m.method==='Runtime.consoleAPICalled'&&['error','warning'].includes(m.params.type)){console.log('browser',m.params.type,m.params.args.map(a=>a.value||a.description).join(' ').slice(0,1000))}};
 const c=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;inflight.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(inflight.delete(id))reject(Error('CDP timeout '+method))},60000).unref()});
 const ev=async expression=>{const r=await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
 const until=async (expr,ms=45000)=>{const end=Date.now()+ms;while(Date.now()<end){const val=await ev(expr);if(val)return val;await sleep(80)}throw Error('Timeout: '+expr)};
 const snap=async name=>{if(!name.includes('hook')&&!name.includes('notice')){await until("!document.documentElement.dataset.routeTransition");await sleep(550)}const image=await c('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,fromSurface:true});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(image.data,'base64'))};
 await c('Page.enable');await c('Runtime.enable');await c('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await c('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:process.env.RITM_QA_SOFTWARE?.length?0.75:1,mobile:false});




 const randomUUID=require('crypto').randomUUID;
 if(process.env.RITM_ALLOW_E2E!=='1'||!/^\/ritm_qa_[a-f0-9]{8}$/.test(new URL(process.env.DATABASE_URL).pathname))throw Error('Use isolated QA DB');
 const request=async(path,body,cookie,method='POST')=>{const r=await fetch(base+'/api/v1'+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});assert.equal(r.status,method==='POST'?201:200);return {data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
 const owner=await request('/auth/register',{name:'Wardrobe QA',email:randomUUID()+'@example.test',password:'Disposable-password-42'});
 const date=new Date(Date.now()+4*86400000).toISOString().slice(0,10),m=(await request('/meetings',{title:'Wardrobe QA',group:'Wardrobe company QA',guests:['Friend QA'],zone:'UTC',slots:[{date,start:'19:30',end:'21:00'}]},owner.cookie)).data;
 const state=await (await fetch(base+'/api/v1/workspace',{headers:{Cookie:owner.cookie}})).json(),g=state.groups.find(g=>g.id===m.groupId),member=g.members.find(p=>p.name==='Friend QA');
 const link=(await request('/companies/'+g.id+'/members/'+member.id+'/invite',{},owner.cookie)).data;
 const friend=await request('/auth/register',{name:'Friend QA',email:randomUUID()+'@example.test',password:'Disposable-password-42'});await request('/companies/join',{token:link.token},friend.cookie);await request('/profile/avatar',{avatarId:'03'},friend.cookie,'PUT');
 await c('Network.enable');const [cookieName,cookieValue]=owner.cookie.split('=');await c('Network.setCookie',{name:cookieName,value:cookieValue,url:base,httpOnly:true,sameSite:'Strict'});
 await c('Page.navigate',{url:base+'/#account'});
 await until("document.querySelector('[data-avatar-wardrobe]')?.dataset.avatarRenderer==='webgl-rig'");await snap('avatar-wardrobe-default');
 for(const id of ['01','02','03','04']){
  await ev("document.querySelector('[data-avatar-id=\""+id+"\"]').click()");
  await until("document.querySelector('[data-avatar-id=\""+id+"\"]').getAttribute('aria-pressed')==='true' && document.querySelector('[data-avatar-wardrobe]').dataset.avatarRenderer==='webgl-rig'");
  await snap('avatar-wardrobe-'+id);const debug=await ev("JSON.parse(document.querySelector('[data-avatar-wardrobe]').dataset.avatarDebug||'[]')");assert(debug.length>=2&&debug.every(v=>v.vertex.every(Number.isFinite)&&v.project.every(Number.isFinite)));console.log('Visible rig',id);
  const rect=await ev("(()=>{const r=document.querySelector('[data-avatar-canvas]').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()");
  // Use real drag gestures to inspect opposite sides and rear, not only the front.
  const dragQuarter=async sign=>{
   const x=rect.x+rect.w/2-sign*56,y=rect.y+rect.h/2;
   await c('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});
   await c('Input.dispatchMouseEvent',{type:'mouseMoved',x:x+sign*112,y,button:'left',buttons:1});
   await c('Input.dispatchMouseEvent',{type:'mouseReleased',x:x+sign*112,y,button:'left',buttons:0,clickCount:1});
  };
  for(const [n,target] of [['side',1.568],['rear',3.136],['other-side',4.704]]){
   await dragQuarter(1);
   await until("Math.abs(Number(document.querySelector('[data-avatar-wardrobe]').dataset.avatarAngle)-"+target+")<.04");
   await snap('avatar-wardrobe-'+id+'-'+n);
  }
  await dragQuarter(1);
 }
 const box=await ev("(()=>{const r=document.querySelector('[data-avatar-canvas]').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()");
 await c('Input.dispatchMouseEvent',{type:'mousePressed',x:box.x+20,y:box.y+box.h/2,button:'left',buttons:1,clickCount:1});
 await c('Input.dispatchMouseEvent',{type:'mouseMoved',x:box.x+box.w-20,y:box.y+box.h/2,button:'left',buttons:1});
 await c('Input.dispatchMouseEvent',{type:'mouseReleased',x:box.x+box.w-20,y:box.y+box.h/2,button:'left',buttons:0,clickCount:1});
 await until("Math.abs(Number(document.querySelector('[data-avatar-wardrobe]').dataset.avatarAngle))>1.0");await snap('avatar-wardrobe-04-turned');
 await ev("document.querySelector('[data-avatar-id=\"01\"]').click()");
 await until("document.querySelector('[data-avatar-id=\"01\"]').getAttribute('aria-pressed')==='true' && document.querySelector('[data-avatar-wardrobe]').dataset.avatarRenderer==='webgl-rig'");
 await ev("location.hash='#group/"+g.id+"'");
 await until("document.body.dataset.view==='group' && document.querySelector('[data-workspace-boss=campfire-room]')?.dataset.pudgeReady==='true'");await until("document.querySelector('[data-workspace-boss=campfire-room]')?.dataset.avatarLoaded==='2'");await sleep(1500);await snap('avatar-company-desktop');
 assert.equal(await ev("document.querySelectorAll('.camp-member-label').length"),2);assert.equal(await ev("document.querySelectorAll('.camp-seat-invite').length"),1);
 const selectedState=await (await fetch(base+'/api/v1/workspace',{headers:{Cookie:owner.cookie}})).json();assert.equal(selectedState.groups.find(g=>g.id===m.groupId).members.find(p=>p.role==='owner').avatarId,'01');
 for(const other of ['02','04']){
  await request('/profile/avatar',{avatarId:other},friend.cookie,'PUT');
  await c('Page.reload',{ignoreCache:false});await sleep(700);
  await until("document.body.dataset.view==='group' && document.querySelector('[data-workspace-boss=campfire-room]')?.dataset.avatarLoaded==='2'",30000);
  await sleep(1450);await snap('avatar-company-with-'+other);
  console.log('Camp verified with 01 and '+other);
 }
 await ev("document.querySelector('[data-action=\"theme\"]').click()");
 await until("document.documentElement.dataset.theme==='dark'");
 await until("document.querySelector('[data-workspace-boss=campfire-room]')?.dataset.avatarLoaded==='2'",30000);
 await sleep(1300);await snap('avatar-company-dark');
 await c('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await snap('avatar-company-mobile');
 await ev("location.hash='#account'");await until("document.querySelector('[data-avatar-wardrobe]')?.dataset.avatarRenderer==='webgl-rig'");await snap('avatar-wardrobe-mobile');assert(await ev('document.documentElement.scrollWidth<=innerWidth'));
 console.log('errors',errors);assert(!errors.length);process.exitCode=0;
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{try{ws?.close()}catch{}child.kill();server.kill()});
