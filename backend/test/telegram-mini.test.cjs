const {test}=require('node:test'),assert=require('node:assert/strict'),{createHmac,randomUUID,randomBytes}=require('node:crypto');
if(process.env.RITM_ALLOW_E2E!=='1'||!/^\/ritm_qa_[a-f0-9]{8}$/.test(new URL(process.env.DATABASE_URL).pathname)||process.env.TELEGRAM_BOT_POLLING!=='off'||process.env.TELEGRAM_MINI_APP_ENABLED!=='1'||!process.env.TELEGRAM_BOT_TOKEN?.includes('DISPOSABLE'))throw Error('Use an isolated QA DB and disposable bot token with polling off.');
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:3101';if(!['127.0.0.1','localhost','::1'].includes(new URL(base).hostname))throw Error('Local QA API only.');
require('reflect-metadata');const {PrismaClient}=require('@prisma/client');const {issueLinkCode,redeemLinkCode}=require('../dist/verified-identity');
const {validateMiniInitData}=require('../dist/telegram-mini');
const token=process.env.TELEGRAM_BOT_TOKEN;
const id=()=>Number(BigInt('0x'+randomBytes(6).toString('hex')));
const actor=(name)=>({id:id(),first_name:name,username:'mini_qa_'+id()});
function signed(user,{age=0,startParam=null,signature=true,query=randomUUID()}={}){
 const fields={auth_date:String(Math.floor(Date.now()/1000)-age),query_id:query,user:JSON.stringify(user)};
 if(signature)fields.signature='example_telegram_signature';
 if(startParam)fields.start_param=startParam;
 const data=Object.entries(fields).sort(([a],[b])=>a<b?-1:1).map(([k,v])=>k+'='+v).join('\n');
 fields.hash=createHmac('sha256',createHmac('sha256','WebAppData').update(token).digest()).update(data).digest('hex');
 return new URLSearchParams(fields).toString();
}
async function req(path,{method='GET',body,cookie,account,headers={}}={}){
 const h={Accept:'application/json',...headers};if(body!==undefined)h['Content-Type']='application/json';if(cookie)h.Cookie=cookie;if(account)h['X-Ritm-Account']=account;
 const r=await fetch(base+'/api/v1'+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}
}
function ok(r,status=200){assert.equal(r.status,status,JSON.stringify(r.data));return r.data}
const login=(initData,createAccount=false,cookie)=>req('/auth/telegram-mini',{method:'POST',body:{initData,createAccount},cookie});
test('Telegram signature validation, account safety, replay and native shared vote',async()=>{
 const db=new PrismaClient();try{
 const owner=actor('Owner QA'),guest=actor('Kate QA'),alien=actor('Alien QA'),launch=signed(owner);
 assert.equal(validateMiniInitData(launch,token).actor.id,String(owner.id));
 assert.throws(()=>validateMiniInitData(launch+'&user='+encodeURIComponent('{}'),token));
 assert.throws(()=>validateMiniInitData(signed(owner,{age:400}),token));
 assert.throws(()=>validateMiniInitData(signed(owner,{age:-120}),token));
 const tampered=new URLSearchParams(launch);tampered.set('user',JSON.stringify(alien));
 assert.equal((await login(tampered.toString(),true)).status,401);
 const noAccount=ok(await login(launch),201);assert.equal(noAccount.kind,'needs-account');assert.equal(await db.externalIdentity.count({where:{externalUserId:String(owner.id)}}),0);
 // Existing web account already linked via BotEngine must be reused, never duplicated.
 const web=await req('/auth/register',{method:'POST',body:{name:'Owner QA',email:randomUUID()+'@example.test',password:'Disposable-password-42'}});ok(web,201);
 const code=await issueLinkCode(db,web.data.user.id,'telegram');await redeemLinkCode(db,{provider:'telegram',id:String(owner.id),name:owner.first_name,username:owner.username},code.code);
 const a=await login(launch);assert.equal(ok(a,201).user.id,web.data.user.id);
 assert.equal((await login(launch)).status,401);assert.equal(ok(await login(launch,false,a.cookie),201).user.id,web.data.user.id);
 const cross=await req('/auth/telegram-mini',{method:'POST',headers:{Origin:'https://example.test'},body:{initData:signed(alien),createAccount:true}});assert.equal(cross.status,403);
 const date=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
 const m=ok(await req('/meetings',{method:'POST',cookie:a.cookie,body:{title:'Mini native QA',guests:['Kate QA','Other QA'],group:'Mini QA',zone:'UTC',identityRequired:true,slots:[{date,start:'19:30',end:'21:00'},{date,start:'21:30',end:'22:30'}]}}),201);
 const gLaunch=signed(guest,{startParam:m.botInvite}),g=await login(gLaunch,true);assert.equal(ok(g,201).startParam,m.botInvite);assert.equal(g.data.user.email,null);
 const choice=ok(await req('/mini/invite',{method:'POST',cookie:g.cookie,body:{code:m.botInvite}}),201);assert.equal(choice.kind,'choose');const seat=choice.people.find(p=>p.name==='Kate QA');
 assert.equal((await req('/member-meetings/'+m.id+'/vote',{method:'PUT',cookie:g.cookie,body:{choices:[m.slots[0].id]}})).status,404);
 ok(await req('/mini/request',{method:'POST',cookie:g.cookie,body:{code:m.botInvite,participantId:seat.id}}),201);
 assert.equal(ok(await req('/mini/invite',{method:'POST',cookie:g.cookie,body:{code:m.botInvite}}),201).kind,'pending');
 const q=ok(await req('/workspace',{cookie:a.cookie})).meetings.find(x=>x.id===m.id).accessRequests[0];
 assert.equal(q.identities[0].provider,'telegram');assert.equal((await req('/meetings/'+m.id+'/access/'+q.id,{method:'POST',cookie:g.cookie,body:{approve:true}})).status,404);
 ok(await req('/meetings/'+m.id+'/access/'+q.id,{method:'POST',cookie:a.cookie,body:{approve:true}}),201);
 assert.equal(ok(await req('/mini/invite',{method:'POST',cookie:g.cookie,body:{code:m.botInvite}}),201).meetingId,m.id);
 ok(await req('/member-meetings/'+m.id+'/vote',{method:'PUT',cookie:g.cookie,body:{choices:[m.slots[1].id]}}));
 const updated=ok(await req('/workspace',{cookie:web.cookie})).meetings.find(x=>x.id===m.id);assert.deepEqual(updated.votes[seat.id],[m.slots[1].id]);
 assert.equal((await req('/mini/invite',{method:'POST',cookie:g.cookie,body:{code:m.botInvite.slice(0,-1)+'!'}})).status,404);
 assert.equal((await login(signed(guest,{age:600}),true)).status,401);
 }finally{await db.$disconnect()}
});
