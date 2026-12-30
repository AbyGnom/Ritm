// Browser fixture for the isolated Mini App: no Telegram API calls, no live
// account or bot token. The mocked SDK provides disposable signed initData;
// real Telegram WebView behaviour still requires the separate device gate.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {createHmac,randomUUID,randomBytes}=require('node:crypto'),assert=require('node:assert/strict');
const base=require('../backend/test/qa-url.cjs')(),token=process.env.TELEGRAM_BOT_TOKEN;
if(process.env.RITM_ALLOW_E2E!=='1'||!/^\/ritm_qa_[a-f0-9]{8}$/.test(new URL(process.env.DATABASE_URL).pathname)||process.env.TELEGRAM_MINI_APP_ENABLED!=='1'||process.env.TELEGRAM_BOT_POLLING!=='off'||!token?.startsWith('123456789:DISPOSABLE_'))throw Error('Use isolated Mini App fixtures.');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'ritm-mini-qa-')),out=process.env.RITM_QA_OUTPUT||profile;
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const mockUser={id:Number(BigInt('0x'+randomBytes(6).toString('hex'))),first_name:'Илья QA',username:'mini_qa'};
function signed(user){
 const fields={auth_date:String(Math.floor(Date.now()/1000)),query_id:randomUUID(),user:JSON.stringify(user),signature:'fixture_signature'};
 const data=Object.entries(fields).sort(([a],[b])=>a<b?-1:1).map(([k,v])=>k+'='+v).join('\n');
 fields.hash=createHmac('sha256',createHmac('sha256','WebAppData').update(token).digest()).update(data).digest('hex');
 return new URLSearchParams(fields).toString();
}
const blocked=['https://telegram.org/js/telegram-web-app.js*'];
const child=spawn(edge,['--headless=new','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-extensions','--disable-background-networking','--mute-audio','--disable-gpu','about:blank'],{windowsHide:true,stdio:'ignore'});
let ws;
process.exitCode=1;
(async()=>{
 let port;
 for(let i=0;i<100;i++){try{port=Number(fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]);if(port)break}catch{}await sleep(100)}
 assert(port,'Edge CDP did not start');
 const target=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page');
 ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((ok,no)=>{ws.addEventListener('open',ok,{once:true});ws.addEventListener('error',no,{once:true})});
 let seq=0;const inflight=new Map(),errors=[];
 ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id){const p=inflight.get(m.id);if(p){inflight.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text)};
 const c=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;inflight.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(inflight.delete(id))reject(Error('CDP timeout '+method))},30000).unref()});
 const ev=async expression=>{const r=await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
 const until=async(expr,ms=20000)=>{const end=Date.now()+ms;while(Date.now()<end){const x=await ev(expr);if(x)return x;await sleep(100)}throw Error('Timeout: '+expr)};
 const click=async selector=>{await until('!!document.querySelector('+JSON.stringify(selector)+')');await ev('document.querySelector('+JSON.stringify(selector)+').click()')};
 const field=(selector,value)=>ev('(()=>{const e=document.querySelector('+JSON.stringify(selector)+');e.value='+JSON.stringify(value)+';e.dispatchEvent(new Event("input",{bubbles:true}));})()');
 const text=t=>'document.querySelector("#mini-app")?.innerText.includes('+JSON.stringify(t)+')';
 const snapshot=async name=>{await sleep(400);assert(await ev('document.documentElement.scrollWidth<=innerWidth'),name+' overflows');const x=await c('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,fromSurface:true});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(x.data,'base64'))};
 await c('Page.enable');await c('Runtime.enable');await c('Network.enable');
 await c('Network.setBlockedURLs',{urls:blocked});
 await c('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await c('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 // SDK unavailable or ordinary browser: no infinite boot screen.
 await c('Page.navigate',{url:base+'/mini?qa=outside'});
 await until(text('Откройте в Telegram'));assert(await ev(text('Полная версия Ритма')));
 await snapshot('mini-ordinary-fallback');
 let script;
 async function installSdk(launch){
  if(script)await c('Page.removeScriptToEvaluateOnNewDocument',{identifier:script});
  const source='window.__miniEvents={};window.Telegram={WebApp:{initData:'+JSON.stringify(launch)+',colorScheme:"dark",isActive:true,ready(){},expand(){},BackButton:{onClick(cb){window.__miniBack=cb},show(){},hide(){}},onEvent(name,cb){window.__miniEvents[name]=cb},setHeaderColor(){},setBackgroundColor(){},setBottomBarColor(){},HapticFeedback:{notificationOccurred(){}},close(){window.__miniClosed=true}}};';
  script=(await c('Page.addScriptToEvaluateOnNewDocument',{source})).identifier;
 }
 const launch=signed(mockUser);
 await installSdk(launch);
 await c('Page.navigate',{url:base+'/mini?qa=consent'});
 await until(text('Продолжить с Telegram'));
 assert(await ev(text('Илья QA')));await snapshot('mini-native-consent');
 await click('[data-action=create-account]');
 await until('!!document.querySelector(".bottom [data-view=meetings]")');
 const cookies=await c('Network.getCookies',{urls:[base]});
 assert(cookies.cookies.some(x=>x.name==='ritm_session'&&x.httpOnly&&x.sameSite==='Strict'));
 assert(!await ev('JSON.stringify(localStorage).includes("auth_date")'));
 await click('.bottom [data-view=create]');
 await until('!!document.querySelector("#mini-create")');
 await field('#mini-title','Вечер QA');
 await field('#mini-guests','Илья QA, Катя QA');
 assert(await ev('document.querySelector("#mini-guests-error").hidden===false'));
 await click('[data-action=remove-self]');
 assert.equal(await ev('document.querySelector("#mini-guests").value'),'Катя QA');
 await field('#mini-group','Компания Mini QA');
 // Native back saves the draft, instead of silently clearing typed values.
 await ev('window.__miniBack()');await until(text('Ваш круг')+'||'+text('Найдите общий час')+'||!!document.querySelector(".bottom [data-view=meetings][aria-current]")');
 await click('.bottom [data-view=create]');assert.equal(await ev('document.querySelector("#mini-title").value'),'Вечер QA');
 await c('Emulation.setDeviceMetricsOverride',{width:320,height:640,deviceScaleFactor:1,mobile:true});
 await ev('document.documentElement.style.setProperty("--tg-content-safe-area-inset-left","8px")');
 assert(await ev('parseFloat(getComputedStyle(document.querySelector(".shell")).paddingLeft)>=24'));
 await snapshot('mini-narrow-create');
 await click('#mini-create [type=submit]');
 await until('!!document.querySelector("#mini-vote")');assert(await ev(text('Вечер QA')));
 await c('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await click('#mini-vote [name=choice]');await click('#mini-vote [type=submit]');
 await until('document.querySelector("#mini-notice")?.innerText.includes("Ответ сохранён")');
 await snapshot('mini-mobile-vote');
 // Force offline workspace polling, preserve current page, then restore.
 await c('Network.setBlockedURLs',{urls:[...blocked,base+'/api/v1/workspace*']});
 await until('document.querySelector("#mini-connection").hidden===false',15000);
 assert(await ev(text('Вечер QA')));
 await c('Network.setBlockedURLs',{urls:blocked});
 await until('document.querySelector("#mini-connection").hidden===true',15000);
 await click('.bottom [data-view=companies]');
 await click('[data-action=open-company]');
 await until('!!document.querySelector("#mini-chat-text")');
 await field('#mini-chat-text','Сообщение из Mini QA');
 await click('#mini-chat-form [type=submit]');
 await until('document.querySelector("#mini-chat-history").innerText.includes("Сообщение из Mini QA")');
 await ev('window.Telegram.WebApp.colorScheme="light";window.__miniEvents.themeChanged()');
 assert.equal(await ev('document.documentElement.dataset.theme'),'light');
 await snapshot('mini-company-chat-light');
 // Browser cookies disappearing invalidates the displayed account. Never
 // continue showing stale drafts, messages, or a retry button for old proof.
 await field('#mini-chat-text','Приватный черновик QA');
 await c('Network.clearBrowserCookies');
 await until(text('Откройте приложение заново'),15000);
 assert(await ev('!document.querySelector(".bottom")&&!document.querySelector("[data-action=retry-auth]")'));
 assert(!await ev(text('Приватный черновик QA')+'||'+text('Сообщение из Mini QA')));
 await snapshot('mini-session-reopen');
 await click('[data-action=close-app]');assert(await ev('window.__miniClosed'));
 // A consumed proof fails without its original WebView cookie.
 await c('Page.navigate',{url:base+'/mini?qa=replay'});
 await until(text('Откройте приложение заново'));assert(!await ev('!!document.querySelector(".bottom")'));
 // A fresh signed launch logs into the same account and keeps real API data.
 await installSdk(signed(mockUser));
 await c('Page.navigate',{url:base+'/mini?qa=fresh'});
 await until('!!document.querySelector(".bottom [data-view=meetings]")');
 assert(await ev(text('Вечер QA')));
 assert.equal(errors.length,0,errors.join('\n'));
 console.log('PASS Mini App browser: outside fallback, consent, mobile/narrow layout, vote, chat, theme, offline recovery, session revocation and relaunch');process.exitCode=0;
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(async()=>{try{ws?.close()}catch{}if(child.exitCode===null){child.kill();await once(child,'exit').catch(()=>{})}if(process.env.RITM_QA_OUTPUT)fs.rmSync(profile,{recursive:true,force:true,maxRetries:4})});
