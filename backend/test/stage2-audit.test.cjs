const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),{PrismaClient}=require('@prisma/client');
if(process.env.RITM_ALLOW_E2E!=='1'||process.env.RITM_TEST_EXPIRE_FIXTURE!=='1'||!/^\/ritm_qa_[a-f0-9]{8}$/.test(new URL(process.env.DATABASE_URL).pathname))throw Error('Use an explicitly disposable QA database.');
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:3100';
if(!['127.0.0.1','localhost','::1'].includes(new URL(base).hostname))throw Error('Local test server only.');
async function req(path,{method='GET',body,cookie,account}={}){
 const h={Accept:'application/json'};if(body!==undefined)h['Content-Type']='application/json';if(cookie)h.Cookie=cookie;if(account)h['X-Ritm-Account']=account;
 const r=await fetch(base+'/api/v1'+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)});
 return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}
}
function ok(r,status=200){assert.equal(r.status,status,JSON.stringify(r.data));return r.data}
async function account(name,old){const email=randomUUID()+'@example.test',r=await req('/auth/register',{method:'POST',cookie:old,body:{email,password:'Disposable-password-42',name}});ok(r,201);return {cookie:r.cookie,id:r.data.user.id,email}}
const date=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
const plan=(group,guests)=>({title:'Stage 2 audit',group,guests,zone:'UTC',slots:[{date,start:'19:30',end:'21:00'},{date,start:'21:30',end:'22:30'}]});
const post=(path,u,body={})=>req(path,{method:'POST',cookie:u?.cookie,account:u?.id,body});
const get=(path,u)=>req(path,{cookie:u?.cookie,account:u?.id});
const ws=async u=>ok(await get('/workspace',u));
test('stage 2 audit: session changes, ordered burst history, owner-only announcements, inbox pagination and revoked members',async()=>{
 const db=new PrismaClient();
 try{
  const owner=await account('Audit owner'),member=await account('Audit member'),outsider=await account('Outsider'),previous=await account('Session A'),switched=await account('Session B',previous.cookie);
  assert.equal(ok(await req('/auth/me',{cookie:previous.cookie})).user,null,'register revokes old session');
  let r=await req('/profile',{method:'PUT',cookie:switched.cookie,account:previous.id,body:{bio:'stale write',platforms:['steam']}});assert.equal(r.status,409);assert.equal(r.data.code,'SESSION_CHANGED');assert.equal(ok(await get('/auth/me',switched)).user.bio,'');
  r=await req('/auth/logout',{method:'POST',cookie:switched.cookie,account:previous.id,body:{}});assert.equal(r.status,409);assert.equal(ok(await get('/auth/me',switched)).user.id,switched.id);
  assert.equal((await req('/workspace',{cookie:owner.cookie,account:'guest'})).status,409);
  const title='Audit group '+randomUUID().slice(0,8),m=ok(await post('/meetings',owner,plan(title,['Audit member'])),201),path='/companies/'+m.groupId;
  const seat=(await ws(owner)).groups.find(g=>g.id===m.groupId).members.find(p=>p.name==='Audit member');
  const invite=ok(await post(path+'/members/'+seat.id+'/invite',owner),201);
  ok(await post('/companies/join',member,{token:invite.token}),201);
  const memberTag=(await ws(member)).groups.find(g=>g.id===m.groupId).members.find(p=>p.id===seat.id).identity;assert(memberTag);
  assert.equal((await post(path+'/chat',member,{clientId:randomUUID(),kind:'announcement',text:'Forbidden'})).status,400);
  assert.equal((await post(path+'/chat',outsider,{clientId:randomUUID(),kind:'announcement',text:'Forbidden'})).status,404);
  const announcement=ok(await post(path+'/chat',owner,{clientId:randomUUID(),kind:'announcement',text:'Важный анонс'}),201);
  assert.equal(announcement.kind,'announcement');assert.equal(ok(await get('/notifications',member)).items.filter(n=>n.kind==='chat.announcement').length,1);assert.equal(ok(await get('/notifications',owner)).items.filter(n=>n.kind==='chat.announcement').length,0);
  const payload={clientId:randomUUID(),kind:'text',text:'Original'};
  const first=ok(await post(path+'/chat',member,payload),201);
  assert.equal(first.authorIdentity,memberTag);assert.equal(ok(await post(path+'/chat',member,payload),201).id,first.id);assert.equal((await post(path+'/chat',member,{...payload,text:'Different'})).status,409);
  // A browser that saw first then missed >60 messages must get every new row.
  const future=new Date(Date.parse(first.at)+1000);
  const fixture=Array.from({length:125},(_,i)=>({id:randomUUID(),companyId:m.groupId,authorId:seat.id,authorUserId:member.id,authorName:'Audit member',clientId:randomUUID(),kind:'TEXT',text:'Burst '+i,createdAt:future}));
  await db.companyMessage.createMany({data:fixture});
  let seen=[],cursor=first.id,more=true;
  while(more){const page=ok(await get(path+'/chat?after='+cursor,member));seen.push(...page.messages);more=page.hasMore;cursor=page.messages.at(-1)?.id||cursor}
  assert.equal(seen.length,125);assert.equal(new Set(seen.map(n=>n.id)).size,125);assert.deepEqual(new Set(seen.map(n=>n.id)),new Set(fixture.map(n=>n.id)));
  const last=ok(await post(path+'/chat',owner,{clientId:randomUUID(),kind:'text',text:'After burst'}),201);
  assert(Date.parse(last.at)>future.getTime());assert.equal(ok(await get(path+'/chat?after='+cursor,member)).messages[0].id,last.id);
  assert.equal((await get(path+'/chat?after='+cursor+'&before='+cursor,member)).status,400);
  assert.equal((await get(path+'/chat?after='+cursor,outsider)).status,404);
  // Ordinary notification traffic cannot hide old unread announcements.
  const before=ok(await get('/notifications',member)),ann=before.items.find(n=>n.kind==='chat.announcement');
  await db.notification.update({where:{id:ann.id},data:{createdAt:new Date(Date.now()-10000)}});
  await db.notification.createMany({data:Array.from({length:65},(_,i)=>({recipientId:member.id,kind:'chat.message',payload:{body:'Burst '+i,href:'#group/'+m.groupId},createdAt:new Date(Date.now()-5000)}))});
  const latest=ok(await get('/notifications',member));assert.equal(latest.items.length,60);assert(latest.hasMore);assert(!latest.items.some(n=>n.id===ann.id));assert(latest.important.some(n=>n.id===ann.id));
  const older=ok(await get('/notifications?before='+latest.items.at(-1).id,member));assert(older.items.some(n=>n.id===ann.id));assert.equal(new Set([...latest.items,...older.items].map(n=>n.id)).size,latest.items.length+older.items.length);
  assert.equal((await get('/notifications?before='+ann.id,outsider)).status,400);
  ok(await post('/notifications/read',member,{ids:[ann.id]}),201);
  assert(!ok(await get('/notifications',member)).important.some(n=>n.id===ann.id));
  // Cancellation notifies the linked account; disconnect is explicit and stops all future chat notices.
  ok(await req('/meetings/'+m.id,{method:'DELETE',cookie:owner.cookie,account:owner.id}));
  assert(ok(await get('/notifications',member)).items.some(n=>n.kind==='meeting.cancelled'));
  ok(await post(path+'/members/'+seat.id+'/disconnect',owner),201);
  assert.equal((await get(path+'/chat',member)).status,404);assert.equal((await ws(member)).groups.length,0);
  const afterDisconnect=ok(await get('/notifications',member));assert(afterDisconnect.items.some(n=>n.kind==='company.disconnected'));
  const replacement=ok(await post(path+'/members/'+seat.id+'/invite',owner),201);
  ok(await post('/companies/join',outsider,{token:replacement.token}),201);
  const current=(await ws(outsider)).groups.find(g=>g.id===m.groupId).members.find(p=>p.id===seat.id);assert.notEqual(current.identity,memberTag);
  assert.equal((await post(path+'/chat',outsider,payload)).status,409);
  ok(await post(path+'/chat',owner,{clientId:randomUUID(),kind:'announcement',text:'Only current members'}),201);
  assert.equal(ok(await get('/notifications',member)).unread,afterDisconnect.unread);
  assert(ok(await get('/notifications',outsider)).items.some(n=>n.kind==='chat.announcement'));
 }finally{await db.$disconnect()}
});
