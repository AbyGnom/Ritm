const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn}=require('node:child_process'),assert=require('node:assert/strict');
const out=path.join(__dirname,'..','..','qa-home-design'),profile=fs.mkdtempSync(path.join(os.tmpdir(),'ritm-workspace-qa-'));
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const server=spawn(process.execPath,['serve.mjs'],{cwd:path.join(__dirname,'..'),windowsHide:true,stdio:'ignore'});
const child=spawn(edge,['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-extensions','--disable-background-networking','--mute-audio',...(process.env.RITM_QA_SOFTWARE?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]),'about:blank'],{windowsHide:true,stdio:'ignore'});
let ws;
(async()=>{
 let port;for(let i=0;i<100;i++){try{port=Number(fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]);if(port)break}catch{}await sleep(100)}assert(port);
 let target=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((ok,no)=>{ws.addEventListener('open',ok,{once:true});ws.addEventListener('error',no,{once:true})});
 let seq=0;const inflight=new Map(),errors=[];ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id){const p=inflight.get(m.id);if(p){inflight.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}}else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text)}};
 const c=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;inflight.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(inflight.delete(id))reject(Error('CDP timeout '+method))},30000).unref()});
 const ev=async expression=>{const r=await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
 const until=async (expr,ms=20000)=>{const end=Date.now()+ms;while(Date.now()<end){const val=await ev(expr);if(val)return val;await sleep(80)}throw Error('Timeout: '+expr)};
 const snap=async name=>{if(!name.includes('hook')&&!name.includes('notice')){await until("!document.documentElement.dataset.routeTransition");await sleep(550)}const image=await c('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,fromSurface:true});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(image.data,'base64'))};
 await c('Page.enable');await c('Runtime.enable');await c('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await c('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});


 await c('Page.navigate',{url:'http://127.0.0.1:8000/#groups'});
 const camp="document.querySelector('[data-workspace-boss]')";
 await until(camp+"?.dataset.mascotRenderer==='webgl-rig' && "+camp+"?.dataset.pudgeReady==='true'");
 await ev("RitmMotion.set('on'); document.documentElement.dataset.theme='light';const e=document.querySelector('[data-workspace-boss]');e.style.maxWidth='850px'; e.parentElement.style.gridTemplateColumns='1fr 850px';e.querySelector('button').style.height='650px'");
 await until('Number('+camp+'.dataset.campSip)<.001');await snap('camp-closeup');
 await until("Number("+camp+".dataset.campSip)>.999");const peak=await ev('({amount:'+camp+'.dataset.campSip,lip:'+camp+'.dataset.campLipError,wrist:'+camp+'.dataset.campWristError,clearance:'+camp+'.dataset.campArmClearance})');console.log('peak',peak);assert(Number(peak.lip)<.006);const image=await c('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,fromSurface:true});fs.writeFileSync(path.join(out,'camp-closeup-sip.png'),Buffer.from(image.data,'base64'));
 console.log('errors',errors);assert(!errors.length);
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{try{ws?.close()}catch{}child.kill();server.kill()});
