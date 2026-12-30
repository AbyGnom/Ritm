const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID,randomBytes}=require('node:crypto');
const base=require('./qa-url.cjs')();
require('reflect-metadata');
const {PrismaClient}=require('@prisma/client'),{BotEngine}=require('../dist/bot-engine'),{MeetingsService}=require('../dist/meetings.module'),{issueLinkCode,redeemLinkCode}=require('../dist/verified-identity');
const {TelegramRunner}=require('../dist/telegram-runner');
async function req(path,{method='GET',body,cookie,guest,share,k}={}){
 const headers={Accept:'application/json'};if(body!==undefined)headers['Content-Type']='application/json';if(cookie)headers.Cookie=cookie;if(guest)headers.Authorization='Guest '+guest;if(share){headers.Authorization='Share '+share;if(k)headers['X-Ritm-Claim']=k}
 const r=await fetch(base+'/api/v1'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
 return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}
}
function ok(r,status=200){assert.equal(r.status,status,JSON.stringify(r.data));return r.data}
async function account(name){const email=randomUUID()+'@example.test',r=await req('/auth/register',{method:'POST',body:{email,password:'Disposable-password-42',name}});ok(r,201);return {cookie:r.cookie,id:r.data.user.id,email}}
const actor=(provider,name)=>({provider,name,id:String(BigInt('0x'+randomBytes(7).toString('hex'))),username:name.toLowerCase()});
const date=new Date(Date.now()+4*86400000).toISOString().slice(0,10),plan={title:'Verified QA',group:'QA '+randomUUID().slice(0,8),guests:['Kate','Dima'],zone:'UTC',identityRequired:true,slots:[{date,start:'19:30',end:'21:00'},{date,start:'21:30',end:'22:30'}]};
const buttons=r=>(r.rows||[]).flat(),find=(r,label)=>buttons(r).find(b=>b.label===label).data;
test('verified platform identity, protected invitations, native ballots, ownership and replay protection',async()=>{
 const db=new PrismaClient(),engine=new BotEngine(db,new MeetingsService(db));try{
 const owner=await account('Owner QA'),kate=await account('Kate'),outsider=await account('Outsider'),tg=actor('telegram','Kate'),dc=actor('discord','Dima'),other=actor('telegram','Other');
 const status=ok(await req('/integrations',{cookie:owner.cookie}));assert.equal(status.telegram.configured,false);assert.equal(status.discord.configured,false);
 assert.equal((await req('/integrations/telegram/link',{method:'POST',cookie:owner.cookie,body:{}})).status,503);
 const link=await issueLinkCode(db,kate.id,'telegram');
 assert.doesNotMatch((await engine.command(dc,'link',link.code)).text,/Подключено!/);
 assert.match((await engine.command(tg,'link',link.code)).text,/Подключено!/);
 assert.doesNotMatch((await engine.command(tg,'link',link.code)).text,/Подключено!/);
 const otherLink=await issueLinkCode(db,outsider.id,'telegram');
 assert.doesNotMatch((await engine.command(tg,'link',otherLink.code)).text,/Подключено!/);
 assert.deepEqual(ok(await req('/auth/me',{cookie:kate.cookie})).user.verifiedPlatforms,['telegram']);
 const second=ok(await req('/meetings',{method:'POST',cookie:owner.cookie,body:{...plan,title:'Two channels QA',group:''}}),201);
 const places=await engine.command(tg,'join',second.botInvite);
 assert.match((await engine.action(tg,find(places,'Dima'))).text,/Запрос отправлен/);
 const duplicate=await req('/share/account-request',{method:'POST',share:second.shareToken,cookie:kate.cookie,body:{}});
 assert.equal(duplicate.status,409,'one account can have only one pending seat per meeting across web and bot');
 assert.equal(ok(await req('/workspace',{cookie:owner.cookie})).meetings.find(x=>x.id===second.id).accessRequests.length,1);
 const m=ok(await req('/meetings',{method:'POST',cookie:owner.cookie,body:plan}),201);assert(m.identityRequired&&m.botInvite.length<=64);assert.equal(m.invites.length,0);
 const share=ok(await req('/share',{share:m.shareToken,k:randomBytes(32).toString('hex')}));assert.equal(share.kind,'protected');assert(!share.participants&&!share.guestToken);
 assert.equal(ok(await req('/share',{share:m.shareToken,cookie:outsider.cookie})).kind,'verification-required');
 assert.equal((await req('/share/claim',{method:'POST',share:m.shareToken,k:randomBytes(32).toString('hex'),body:{participantId:m.participants.find(p=>p.name==='Kate').id}})).status,403);
 assert.equal((await req('/share/account-request',{method:'POST',share:m.shareToken,cookie:outsider.cookie,body:{}})).status,403);
 assert.equal((await req('/member-meetings/'+m.id+'/vote',{method:'PUT',cookie:kate.cookie,body:{choices:[]}})).status,404);
 const choose=await engine.command(tg,'join',m.botInvite),seat=find(choose,'Kate');
 assert.doesNotMatch((await engine.action(other,seat)).text,/Запрос отправлен/);
 assert.match((await engine.action(tg,seat)).text,/Запрос отправлен/);
 const guest=await engine.command(dc,'join',m.botInvite),signup=find(guest,'Продолжить без пароля');
 const dima=await engine.action(dc,signup);
 assert.match((await engine.action(dc,find(dima,'Dima'))).text,/Запрос отправлен/);
 const login=await engine.command(dc,'login'),code=login.text.match(/w_[A-Za-z0-9_-]{32}/)[0];
 const auth=await req('/auth/external',{method:'POST',body:{code}}),user=ok(auth,201).user;
 assert.equal(user.email,null);assert.deepEqual(user.verifiedPlatforms,['discord']);
 assert.equal((await req('/auth/external',{method:'POST',body:{code}})).status,404);
 assert.equal((await req('/integrations/discord/unlink',{method:'POST',cookie:auth.cookie,body:{}})).status,409);
 const pending=ok(await req('/workspace',{cookie:owner.cookie})).meetings.find(x=>x.id===m.id).accessRequests;assert.equal(pending.length,2);
 assert.equal(pending.find(q=>q.participantName==='Dima').identities[0].provider,'discord');
 for(const q of pending)ok(await req('/meetings/'+m.id+'/access/'+q.id,{method:'POST',cookie:owner.cookie,body:{approve:true}}),201);
 const ballot=await engine.action(tg,find(await engine.command(tg,'meetings'),m.title));
 const chooseSlot=buttons(ballot).find(b=>b.data.startsWith('v:')).data;
 await engine.action(tg,chooseSlot);const save=find(ballot,'Сохранить ответ');
 assert.doesNotMatch((await engine.action(dc,save)).text,/Ответ сохранён/);
 assert.match((await engine.action(tg,save)).text,/Ответ сохранён/);
 const ballot2=await engine.action(dc,find(await engine.command(dc,'meetings'),m.title));
 await engine.action(dc,buttons(ballot2).filter(b=>b.data.startsWith('v:'))[1].data);assert.match((await engine.action(dc,find(ballot2,'Сохранить ответ'))).text,/Ответ сохранён/);
 const after=ok(await req('/workspace',{cookie:owner.cookie})).meetings.find(x=>x.id===m.id);
 assert.deepEqual(after.votes[m.participants.find(p=>p.name==='Kate').id],[m.slots[0].id]);assert.deepEqual(after.votes[m.participants.find(p=>p.name==='Dima').id],[m.slots[1].id]);
 assert.equal(ok(await req('/workspace',{cookie:auth.cookie})).groups.length,1);
 const findMeeting=find(await engine.command(tg,'meetings'),m.title);
 const openBallot=()=>engine.action(tg,findMeeting);
 const expire=slot=>db.meetingSlot.update({where:{id:slot.id,meetingId:m.id},data:{startAt:new Date(Date.now()-86400000)}});
 await expire(m.slots[0]);
 assert.equal(buttons(await openBallot()).filter(b=>b.data.startsWith('v:')).length,m.slots.length-1);
 for(const slot of m.slots.slice(1))await expire(slot);
 assert.match((await openBallot()).text,/Голосование закрыто/);
 assert.equal((await req('/member-meetings/'+m.id+'/vote',{method:'PUT',cookie:kate.cookie,body:{choices:[]}})).status,409);
 ok(await req('/integrations/telegram/unlink',{method:'POST',cookie:kate.cookie,body:{}}),201);
 assert.equal((await req('/member-meetings/'+m.id+'/vote',{method:'PUT',cookie:kate.cookie,body:{choices:[]}})).status,403);
 const expired=await issueLinkCode(db,kate.id,'telegram');await db.identityCode.updateMany({where:{userId:kate.id,purpose:'link'},data:{expiresAt:new Date(0)}});
 await assert.rejects(redeemLinkCode(db,tg,expired.code));
 }finally{await db.$disconnect()}
});
test('Telegram adapter rejects group/foreign callback, uses actual private sender',async()=>{
 const sent=[],actions=[],oldFetch=global.fetch;
 global.fetch=async(url,opts)=>{sent.push({method:url.split('/').pop(),body:JSON.parse(opts.body)});return {ok:true,json:async()=>({ok:true,result:{}})}};
 try{
 const engine={command:async(a,c,arg)=>{actions.push({a,c,arg});return {text:'ok'}},action:async(a,data)=>{actions.push({a,data});return {text:'ok'}}},runner=new TelegramRunner('fake-token-for-offline-test',engine);
 const from={id:123,is_bot:false,first_name:'Test'},msg={message_id:1,from,chat:{id:123,type:'private'},text:'/link test'};
 await runner.handle({update_id:1,message:{...msg,chat:{id:-10,type:'group'}}});assert.equal(actions.length,0);
 await runner.handle({update_id:2,message:msg});assert.equal(actions[0].a.id,'123');assert.equal(actions[0].arg,'test');
 await runner.handle({update_id:3,callback_query:{id:'q',from:{...from,id:999},message:msg,data:'list'}});assert.equal(actions.length,1);
 await runner.handle({update_id:4,callback_query:{id:'q2',from,message:msg,data:'list'}});assert.equal(actions[1].data,'list');assert(sent.some(x=>x.method==='editMessageText'));
 runner.stop();
 }finally{global.fetch=oldFetch}
});
test('verified bot accounts join open standalone meetings and vote without selecting another name',async()=>{
 const db=new PrismaClient(),engine=new BotEngine(db,new MeetingsService(db));try{
 const owner=await account('Open host'),friend=await account('Open bot friend'),dc=actor('discord','Distinct native name');
 const link=await issueLinkCode(db,friend.id,'discord');assert.match((await engine.command(dc,'link',link.code)).text,/Подключено!/);
 const m=ok(await req('/meetings',{method:'POST',cookie:owner.cookie,body:{...plan,title:'Open bot poll',group:'',guests:[],openJoin:true}}),201);
 const ballot=await engine.command(dc,'join',m.botInvite);
 assert(buttons(ballot).some(b=>b.data.startsWith('v:')));
 await engine.action(dc,buttons(ballot).find(b=>b.data.startsWith('v:')).data);
 assert.match((await engine.action(dc,find(ballot,'Сохранить ответ'))).text,/Ответ сохранён/);
 const view=ok(await req('/workspace',{cookie:owner.cookie})).meetings.find(x=>x.id===m.id);
 assert.equal(view.participants.length,2);assert.equal(view.participants[1].name,'Open bot friend');
 assert.deepEqual(view.votes[view.participants[1].id],[m.slots[0].id]);
 }finally{await db.$disconnect()}
});
