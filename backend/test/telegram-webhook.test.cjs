const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
require('reflect-metadata');
const {PrismaClient}=require('@prisma/client');
const {telegramWebhookConfig,TelegramWebhookService}=require('../dist/telegram-webhook');
const enabled=process.env.RITM_ALLOW_E2E==='1'&&process.env.TELEGRAM_BOT_MODE==='webhook';
const base=enabled?require('./qa-url.cjs')():null;
test('webhook mode is conservative and mutually exclusive with polling',async()=>{
 const secret='abc123'.repeat(7),invite='d'.repeat(32),env={TELEGRAM_BOT_MODE:'webhook',TELEGRAM_WEBHOOK_SECRET:secret,TELEGRAM_BOT_USERNAME:'ExampleTestBot',INVITE_SECRET:invite};
 assert.equal(telegramWebhookConfig({}),null);
 assert.equal(telegramWebhookConfig(env).username,'ExampleTestBot');
 for(const change of [{TELEGRAM_BOT_MODE:'x'},{TELEGRAM_WEBHOOK_SECRET:'short'},{TELEGRAM_WEBHOOK_SECRET:invite},{TELEGRAM_BOT_USERNAME:'notabot!'},{TELEGRAM_BOT_TOKEN:'test-token'},{TELEGRAM_BOT_MODE:'polling'}])assert.throws(()=>telegramWebhookConfig({...env,...change}));
 const {validateRelease}=await import('../release-check.mjs');
 const release={NODE_ENV:'production',RITM_PUBLIC_BETA:'1',BETA_SIGNUP_CODE:'disposable-qa',DATABASE_URL:'postgresql://test@db.invalid/ritm_beta',PUBLIC_ORIGIN:'https://test.invalid',...env};
 assert.doesNotThrow(()=>validateRelease(release));
 for(const change of [{TELEGRAM_BOT_MODE:'bad'},{TELEGRAM_WEBHOOK_SECRET:'abc'},{TELEGRAM_WEBHOOK_SECRET:invite},{TELEGRAM_BOT_USERNAME:''},{TELEGRAM_BOT_TOKEN:'123456789:abcdefghijklmnopqrstuvwxyz'}])assert.throws(()=>validateRelease({...release,...change}));
});
test('Telegram webhook HTTP: private sender, secret, beta gate, accounts, shared voting and persistent replay shield',{skip:!enabled},async()=>{
 const db=new PrismaClient();
 const endpoint='/integrations/telegram/webhook',secret=process.env.TELEGRAM_WEBHOOK_SECRET;
 let uid=91000;
 const friend={id:12345671,is_bot:false,first_name:'Friend',username:'friendqa'};
 const stranger={id:12345672,is_bot:false,first_name:'Stranger'};
 const chat={type:'private',id:friend.id};
 const message=(text,from=friend,c=chat)=>({update_id:++uid,message:{message_id:uid,from,chat:c,text}});
 const callback=(data,from=friend,c=chat)=>({update_id:++uid,callback_query:{id:'qa'+uid,from,message:{message_id:99,chat:c},data}});
 async function req(path,{method='GET',body,cookie,account,headers={}}={}){
  const h={Accept:'application/json',...headers};if(body!==undefined)h['Content-Type']='application/json';if(cookie)h.Cookie=cookie;if(account)h['X-Ritm-Account']=account;
  const r=await fetch(base+'/api/v1'+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)});
  return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}
 }
 const post=(body,header=secret)=>req(endpoint,{method:'POST',body,headers:header===null?{}:{'X-Telegram-Bot-Api-Secret-Token':header}});
 const ok=(r,code=200)=>{assert.equal(r.status,code);return r.data};
 const buttons=r=>(r.reply_markup?.inline_keyboard||[]).flat();
 const find=(r,text)=>buttons(r).find(b=>b.text===text)?.callback_data;
 const account=async(name)=>{const a=await req('/auth/register',{method:'POST',body:{email:randomUUID()+'@example.test',password:'Disposable-beta-password-42',name,betaCode:process.env.BETA_SIGNUP_CODE},headers:{Origin:process.env.PUBLIC_ORIGIN}});return {cookie:a.cookie,id:ok(a,201).user.id}};
 const auth=(u)=>({cookie:u.cookie,account:u.id});
 const api=(path,u,body)=>req(path,{...auth(u),...(body===undefined?{}:{method:'POST',body})});
 try{
  const userCount=await db.user.count();
  const initial=ok(await req('/integrations')).telegram;assert.equal(initial.configured,true);assert.equal(initial.ready,true);assert.equal(initial.transport,'webhook');assert.equal(initial.deliveryVerified,false);
  const a=message('/guest');
  assert.equal((await post(a,null)).status,403);
  assert.equal((await post(a,'x'.repeat(32))).status,403);
  assert.equal((await post(a,secret+', '+secret)).status,403);
  // Only authenticated structurally valid events set deliveryVerified.
  assert.deepEqual(ok(await post({update_id:'invalid',message:a.message})),{});
  assert.equal(ok(await req('/integrations')).telegram.deliveryVerified,false);
  assert.deepEqual(ok(await post(message('/guest',friend,{type:'group',id:-123}))),{});
  assert.deepEqual(ok(await post(message('/guest',friend,{type:'private',id:stranger.id}))),{});
  assert.deepEqual(ok(await post(message('/guest',{...friend,is_bot:true}))),{});
  const rejected=ok(await post(callback('guest',stranger)));assert.equal(rejected.method,'answerCallbackQuery');assert(!('chat_id' in rejected));
  const betaBlock=ok(await post(a));assert.equal(betaBlock.method,'sendMessage');assert.match(betaBlock.text,/закрытом тесте/);
  assert.match(ok(await post(callback('guest'))).text,/зарегистрируйтесь/);
  assert.equal(await db.user.count(),userCount);
  assert.equal(ok(await req('/integrations')).telegram.deliveryVerified,true);
  const owner=await account('Owner QA'),guest=await account('Friend');
  const link=ok(await api('/integrations/telegram/link',guest,{}),201);
  assert.match(link.link,/^https:\/\/t\.me\/[^?]+\?start=l_/);
  const linkUpdate=message('/start '+link.code);
  const linked=ok(await post(linkUpdate));assert.equal(linked.method,'sendMessage');assert.match(linked.text,/Подключено!/);
  assert.deepEqual(ok(await post(linkUpdate)),{});
  assert.deepEqual(ok(await api('/auth/me',guest)).user.verifiedPlatforms,['telegram']);
  // Restarting the handler does not forget a previously claimed update.
  let calls=0;
  const restarted=new TelegramWebhookService(db,{command:async()=>{calls++;return {text:'bad'}}});
  assert.deepEqual(await restarted.process(secret,linkUpdate),{});assert.equal(calls,0);
  const loginUpdate=message('/login');
  const simultaneous=await Promise.all([post(loginUpdate),post(loginUpdate)]);
  assert.equal(simultaneous.filter(r=>r.status===200&&r.data.method==='sendMessage').length,1);
  assert.equal(simultaneous.filter(r=>r.status===200&&!r.data.method).length,1);
  const date=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
  const meeting=ok(await api('/meetings',owner,{title:'Webhook QA',group:'QA',guests:['Friend','Another guest'],identityRequired:true,zone:'UTC',slots:[{date,start:'19:30',end:'21:00'},{date,start:'21:30',end:'22:30'}]}),201);
  const join=ok(await post(message('/join '+meeting.botInvite)));const seat=find(join,'Friend');assert(seat);
  const reject=ok(await post(callback(seat,stranger,{type:'private',id:stranger.id})));assert.doesNotMatch(reject.text,/Запрос отправлен/);
  const request=ok(await post(callback(seat)));assert.equal(request.method,'editMessageText');assert.match(request.text,/Запрос отправлен/);
  const workspace=ok(await api('/workspace',owner));const access=workspace.meetings.find(x=>x.id===meeting.id).accessRequests;assert.equal(access.length,1);
  ok(await api('/meetings/'+meeting.id+'/access/'+access[0].id,owner,{approve:true}),201);
  const list=ok(await post(message('/meetings')));const ballot=ok(await post(callback(find(list,meeting.title))));assert.equal(ballot.method,'editMessageText');
  const choice=buttons(ballot).find(b=>b.callback_data.startsWith('v:')).callback_data;
  const selected=ok(await post(callback(choice)));assert(buttons(selected).some(b=>b.text.startsWith('✓')));
  const saveUpdate=callback(find(selected,'Сохранить ответ'));const saved=ok(await post(saveUpdate));assert.match(saved.text,/Ответ сохранён/);
  assert.deepEqual(ok(await post(saveUpdate)),{});
  const after=ok(await api('/workspace',owner)).meetings.find(x=>x.id===meeting.id);
  assert.deepEqual(after.votes[meeting.participants.find(p=>p.name==='Friend').id],[meeting.slots[0].id]);
 }finally{await db.$disconnect()}
});

