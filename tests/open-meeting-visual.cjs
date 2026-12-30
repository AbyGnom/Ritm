const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn}=require('node:child_process'),assert=require('node:assert/strict');
const base=require('../backend/test/qa-url.cjs')();
const out=process.env.RITM_QA_OUTPUT||path.join(__dirname,'..','..','qa-home-design'),profile=fs.mkdtempSync(path.join(os.tmpdir(),'ritm-workspace-qa-'));
const edge=process.env.RITM_BROWSER_EXE||(process.platform==='win32'?'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe':'/usr/bin/chromium');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const server={kill(){}};
const child=spawn(edge,['--headless=new',...(process.platform==='win32'?[]:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']),'--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-extensions','--disable-background-networking','--mute-audio',...(process.env.RITM_QA_SOFTWARE?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]),'about:blank'],{windowsHide:true,stdio:'ignore'});
let ws;
process.exitCode=1; // An unexpected browser exit must not count as a pass.
(async()=>{
 let port;for(let i=0;i<100;i++){try{port=Number(fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]);if(port)break}catch{}await sleep(100)}assert(port);
 let target=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((ok,no)=>{ws.addEventListener('open',ok,{once:true});ws.addEventListener('error',no,{once:true})});
 let seq=0;const inflight=new Map(),errors=[];ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id){const p=inflight.get(m.id);if(p){inflight.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text)}};
 ws.addEventListener('close',event=>{for(const pending of inflight.values())pending.reject(Error('Browser connection closed '+event.code));inflight.clear()});
 const c=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;inflight.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(inflight.delete(id))reject(Error('CDP timeout '+method))},60000).unref()});
 const ev=async expression=>{const r=await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
 const until=async (expr,ms=45000)=>{const end=Date.now()+ms;while(Date.now()<end){const val=await ev(expr);if(val)return val;await sleep(80)}throw Error('Timeout: '+expr)};
 const snap=async name=>{if(!name.startsWith('contact-')&&!name.includes('hook')&&!name.includes('notice')){await until("!document.documentElement.dataset.routeTransition");await sleep(280)}const image=await c('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,fromSurface:true});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(image.data,'base64'))};
 await c('Page.enable');await c('Runtime.enable');await c('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await c('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:process.env.RITM_QA_SOFTWARE?.length?0.75:1,mobile:false});



 const randomUUID=require('crypto').randomUUID;
 if(process.env.RITM_ALLOW_E2E!=='1'||!/^\/ritm_qa_[a-f0-9]{8}$/.test(new URL(process.env.DATABASE_URL).pathname))throw Error('Use an isolated QA DB.');
 const post=async(path,body,cookie)=>{const r=await fetch(base+'/api/v1'+path,{method:'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});assert.equal(r.status,201);return {data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
 const owner=await post('/auth/register',{name:'Seat owner',email:randomUUID()+'@example.test',password:'Disposable-password-42'});
 await c('Network.enable');const [cookieName,cookieValue]=owner.cookie.split('=');await c('Network.setCookie',{name:cookieName,value:cookieValue,url:base,httpOnly:true,sameSite:'Strict'});
 await c('Page.navigate',{url:base+'/#create'});
 const click=selector=>ev('document.querySelector('+JSON.stringify(selector)+').click()');


 const scene=require('./check-boss-scene.cjs')({c,ev,until,snap,click});
 await until("document.querySelector('[data-quick]')!==null");
 assert(await ev("!document.querySelector('#guest-names-field') && !document.querySelector('#guests')"));
 const measure=()=>ev("(()=>{const a=document.querySelector('#quick-group').getBoundingClientRect(),b=document.querySelector('[data-action=quick-company]').getBoundingClientRect(),cta=document.querySelector('.quick-submit').getBoundingClientRect(),box=document.querySelector('.quick-summary').getBoundingClientRect();return {heightA:a.height,heightB:b.height,baseline:Math.abs(a.bottom-b.bottom),ctaWidth:cta.width,ctaHeight:cta.height,boxWidth:box.width,overflow:document.documentElement.scrollWidth>innerWidth}})()");
 const layouts=async name=>{
   for(const width of [320,390,1024,1440]){
     await c('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<600});
     for(const theme of ['light','dark']){
       if(await ev("document.documentElement.dataset.theme!=='"+theme+"'"))await click('[data-action=theme]');
       await sleep(160);
       assert(await ev("document.documentElement.scrollWidth<=innerWidth"),name+' overflow '+width+' '+theme);
       if(name==='quick'){
         const size=await measure();assert.equal(size.heightA,size.heightB);assert(size.ctaHeight<=50);
         await ev("document.querySelector('.quick-form').scrollIntoView({block:'center',behavior:'instant'})");
       }
       if(width===320||width===1024)await snap(name+'-'+width+'-'+theme);
     }
   }
   await click('[data-action=theme]');
 };
 await scene('alarm');
 await layouts('quick');
 let sizes=await measure();console.log('desktop sizes',sizes);assert.equal(sizes.heightA,sizes.heightB);assert(sizes.baseline<1);assert(sizes.ctaHeight<=50&&sizes.ctaWidth<sizes.boxWidth*.6);
 await ev("document.querySelector('.quick-form').scrollIntoView({block:'center',behavior:'instant'})");
 await snap('quick-standalone-light');
 if(await ev("document.documentElement.dataset.theme!=='dark'"))await click('[data-action=theme]');
 await snap('quick-standalone-dark');
 await c('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 sizes=await measure();assert(sizes.ctaHeight<=50&&!sizes.overflow);await snap('quick-standalone-mobile');
 await click('[data-action=quick-details]');
 assert(await ev("!document.querySelector('#guest-names-field') && !document.querySelector('#guests')"));
 await layouts('details');
 await click('#create-form [type=submit]');
 await until("!!document.querySelector('#shared-link')?.value");
 const url=await ev("document.querySelector('#shared-link').value");
 assert(await ev("document.querySelector('.result-highlight').textContent.includes('Пригласите друзей') && !document.querySelector('[data-action=confirm]')"));
 await layouts('results');
 await ev("location.hash='#account'");await until("!!document.querySelector('#integration-panel')");
 await scene('portrait');
 await layouts('profile');
 await ev("location.hash='#example'");await scene('arcade');
 await ev("location.hash='#home'");await until("!!document.querySelector('.home-service')");
 await layouts('home');
 await c('Network.clearBrowserCookies');
 await c('Page.navigate',{url:base+'/?anonymousQA=1'+new URL(url).hash});
 await until("!!document.querySelector('#open-join-name')");
 await ev("document.querySelector('#open-join-name').value='Первый друг'");
 await click('#open-join-form [type=submit]');
 await until("!!document.querySelector('#server-guest-form')");
 await scene('ballot');
 await click('#server-guest-form [name=choice]');
 await click('#server-guest-form [type=submit]');
 await until("!!document.querySelector('.server-guest-status')");
 await scene('prize');
 await c('Page.reload',{ignoreCache:true});await until("!!document.querySelector('#server-guest-form') || !!document.querySelector('.server-guest-status')");
 const friend=await post('/auth/register',{name:'Друг с аккаунтом',email:randomUUID()+'@example.test',password:'Disposable-password-42'});
 const [cookieFriend,friendValue]=friend.cookie.split('=');await c('Network.setCookie',{name:cookieFriend,value:friendValue,url:base,httpOnly:true,sameSite:'Strict'});
 await c('Page.navigate',{url:base+'/?registeredQA=1'+new URL(url).hash});
 await until("!!document.querySelector('#open-join-form') && document.querySelector('#open-join-form').textContent.includes('Друг с аккаунтом')");
 await click('#open-join-form [type=submit]');
 await until("location.hash.startsWith('#results/') && document.querySelector('#member-vote-form')");
 const workspace=await(await fetch(base+'/api/v1/workspace',{headers:{Cookie:owner.cookie}})).json(),m=workspace.meetings[0];
 assert.equal(m.participants.length,3);assert.equal(Object.keys(m.votes).length,2);
 assert(await ev("!!document.querySelector('[data-workspace-boss=ballot]')"));
 await click('#member-vote-form [name=choice]');
 await click('#member-vote-form [type=submit]');
 await until("!!document.querySelector('[data-workspace-boss=prize]')");
 assert.deepEqual(errors,[]);
 console.log('PASS desktop and mobile layout, equal control heights, compact button, anonymous and account join');
 process.exitCode=0;
})().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>{ws?.close();child.kill();server.kill()});
