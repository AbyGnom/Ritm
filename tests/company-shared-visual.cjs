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
 const c=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;inflight.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(inflight.delete(id))reject(Error('CDP timeout '+method))},60000).unref()});
 const ev=async expression=>{const r=await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
 const until=async (expr,ms=45000)=>{const end=Date.now()+ms;while(Date.now()<end){const val=await ev(expr);if(val)return val;await sleep(80)}throw Error('Timeout: '+expr)};
 const snap=async name=>{if(!name.startsWith('contact-')&&!name.includes('hook')&&!name.includes('notice')){await until("!document.documentElement.dataset.routeTransition");await sleep(550)}const image=await c('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,fromSurface:true});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(image.data,'base64'))};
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
 await click('[data-action=quick-company]');
 await ev("document.querySelector('#new-company-name').value='Закрытая компания QA'");
 assert(await ev("!document.querySelector('#guest-names-field') && !document.querySelector('#guests')"));
 await snap('company-no-roster-desktop');
 await c('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await snap('company-no-roster-mobile');
 await click('#create-form [type=submit]');
 await until("!!document.querySelector('[data-action=company-shared-link]')");
 assert(await ev("document.querySelector('.result-highlight').textContent.includes('Пригласите друзей') && !document.querySelector('[data-action=confirm]')"));
 await click('[data-action=company-shared-link]');
 await until("document.querySelector('#company-share-url')?.value.includes('#company-join/c_')");
 const url=await ev("document.querySelector('#company-share-url').value");
 await snap('company-share-mobile');
 await click('[data-close-share]');
 const friend=await post('/auth/register',{name:'Друг QA',email:randomUUID()+'@example.test',password:'Disposable-password-42'});
 await c('Network.clearBrowserCookies');const [friendCookie,friendValue]=friend.cookie.split('=');
 await c('Network.setCookie',{name:friendCookie,value:friendValue,url:base,httpOnly:true,sameSite:'Strict'});
 await c('Page.navigate',{url:base+'/?friendQA=1'+new URL(url).hash});
 await until("!!document.querySelector('[data-action=company-join]')");
 assert(await ev("document.querySelector('main').textContent.includes('Друг QA')"));
 await scene('trail');
 await click('[data-action=company-join]');
 await until("location.hash.startsWith('#group/') && document.querySelector('.company-workspace')");
 for(const width of [320,390,1024,1440]){
   await c('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<600});
   for(const theme of ['light','dark']){
     if(await ev("document.documentElement.dataset.theme!=='"+theme+"'"))await click('[data-action=theme]');
     await sleep(250);assert(await ev('document.documentElement.scrollWidth<=innerWidth'),'company '+width+' '+theme);
     if(width===320)await snap('company-'+width+'-'+theme);
   }
 }
 await c('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 const friendWorkspace=await (await fetch(base+'/api/v1/workspace',{headers:{Cookie:friend.cookie}})).json();
 assert.equal(friendWorkspace.groups.length,1);assert(friendWorkspace.meetings[0].myParticipantId);
 await c('Network.clearBrowserCookies');await c('Network.setCookie',{name:cookieName,value:cookieValue,url:base,httpOnly:true,sameSite:'Strict'});
 await c('Page.navigate',{url:base+'/?ownerQA=1#meetings'});
 await until("!!document.querySelector('.notice-inbox-button') && document.querySelector('.notice-number')?.textContent==='1'");
 await click('.notice-inbox-button');await until("document.querySelector('#notice-dropdown')?.hidden===false && document.querySelector('.notice-entry')");
 assert(await ev("location.hash==='#meetings' && document.querySelector('#notice-dropdown').getBoundingClientRect().right<=innerWidth"));
 await snap('company-notice-dropdown-mobile');
 for(const width of [320,390,1024,1440]){
   await c('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<600});
   for(const theme of ['light','dark']){
     if(await ev("document.documentElement.dataset.theme!=='"+theme+"'"))await click('[data-action=theme]');
     if(await ev("document.querySelector('#notice-dropdown').hidden"))await click('.notice-inbox-button');
     await sleep(250);
     assert(await ev("(()=>{const box=document.querySelector('#notice-dropdown').getBoundingClientRect();return box.width>0&&box.left>=0&&box.right<=innerWidth&&document.documentElement.scrollWidth<=innerWidth})()"),'dropdown '+width+' '+theme);
     if(width===320||width===1024)await snap('notice-'+width+'-'+theme);
   }
 }
 await c('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 await snap('company-notice-dropdown-desktop');
 await click('.notice-entry');
 await until("location.hash.startsWith('#group/') && document.querySelector('#notice-dropdown').hidden");
 assert.deepEqual(errors,[]);
 console.log('PASS company creation without roster, shared join, participant binding and notification dropdown 390/1440');
 process.exitCode=0;
})().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>{ws?.close();child.kill();server.kill()});
