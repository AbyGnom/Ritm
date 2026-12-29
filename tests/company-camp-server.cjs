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
 let seq=0;const inflight=new Map(),errors=[];ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id){const p=inflight.get(m.id);if(p){inflight.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text)}};
 const c=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;inflight.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(inflight.delete(id))reject(Error('CDP timeout '+method))},60000).unref()});
 const ev=async expression=>{const r=await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
 const until=async (expr,ms=45000)=>{const end=Date.now()+ms;while(Date.now()<end){const val=await ev(expr);if(val)return val;await sleep(80)}throw Error('Timeout: '+expr)};
 const snap=async name=>{if(!name.includes('hook')&&!name.includes('notice')){await until("!document.documentElement.dataset.routeTransition");await sleep(550)}const image=await c('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,fromSurface:true});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(image.data,'base64'))};
 await c('Page.enable');await c('Runtime.enable');await c('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await c('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:process.env.RITM_QA_SOFTWARE?.length?0.75:1,mobile:false});



 const randomUUID=require('crypto').randomUUID;
 if(process.env.RITM_ALLOW_E2E!=='1'||!/^\/ritm_qa_[a-f0-9]{8}$/.test(new URL(process.env.DATABASE_URL).pathname))throw Error('Use an isolated QA DB.');
 const post=async(path,body,cookie)=>{const r=await fetch(base+'/api/v1'+path,{method:'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});assert.equal(r.status,201);return {data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
 const owner=await post('/auth/register',{name:'Seat owner',email:randomUUID()+'@example.test',password:'Disposable-password-42'});
 const date=new Date(Date.now()+4*86400000).toISOString().slice(0,10),meeting=(await post('/meetings',{title:'Seat vote QA',group:'Campfire server QA',guests:['First friend'],zone:'UTC',slots:[{date,start:'19:30',end:'21:00'}]},owner.cookie)).data;
 await c('Network.enable');const [cookieName,cookieValue]=owner.cookie.split('=');await c('Network.setCookie',{name:cookieName,value:cookieValue,url:base,httpOnly:true,sameSite:'Strict'});
 await c('Page.navigate',{url:base+'/#group/'+meeting.groupId});
 await until("document.body.dataset.view==='group' && document.querySelectorAll('.camp-seat-controls [data-camp-seat]').length===3");
 await until("document.querySelector('[data-workspace-boss=campfire-room]')?.dataset.pudgeReady==='true'");
 assert.equal(await ev("document.querySelectorAll('.company-sidebar [data-action=company-add-person]').length"),1);
 await snap('company-server-room');
 await ev("document.querySelector('.camp-seat-controls [data-camp-seat]:nth-child(2)').click()");await until("document.querySelector('#camp-invite-dialog')?.open");
 await ev("document.querySelector('#camp-invite-name').value='Second friend';document.querySelector('#camp-invite-dialog form').requestSubmit()");
 await until("document.querySelector('#camp-invite-link')");await snap('company-server-invite');
 const link=await ev("document.querySelector('#camp-invite-link').value");assert(link.includes('#company-join/'));
 await ev("document.querySelector('[data-seat-close]').click()");
 await until("document.body.textContent.includes('Second friend') && document.querySelector('.chat-hud')?.textContent.includes('1 / 3')");await snap('company-server-added');
 const serverState=await (await fetch(base+'/api/v1/workspace',{headers:{Cookie:owner.cookie}})).json();assert.equal(serverState.meetings.find(m=>m.id===meeting.id).participants.length,3);assert.equal(serverState.groups.find(g=>g.id===meeting.groupId).members.length,3);
 const guest=await post('/auth/register',{name:'Second friend',email:randomUUID()+'@example.test',password:'Disposable-password-42'});
 await post('/companies/join',{token:link.split('#company-join/')[1]},guest.cookie);
 await c('Network.setCookie',{name:cookieName,value:guest.cookie.split('=')[1],url:base,httpOnly:true,sameSite:'Strict'});
 await c('Page.navigate',{url:base+'/?qaMember=1#group/'+meeting.groupId});await until("document.body.dataset.view==='group' && document.querySelector('.server-account-text')?.textContent==='Second friend'");
 assert.equal(await ev("document.querySelectorAll('[data-camp-seat]').length"),0);await snap('company-server-member');
 console.log('errors',errors);assert(!errors.length);process.exitCode=0;
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{try{ws?.close()}catch{}child.kill();server.kill()});
