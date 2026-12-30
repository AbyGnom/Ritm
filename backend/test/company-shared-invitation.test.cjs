const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const base=require('./qa-url.cjs')();
async function request(path,{method='GET',body,cookie}={}){
 const headers={Accept:'application/json'};if(body!==undefined)headers['Content-Type']='application/json';if(cookie)headers.Cookie=cookie;
 const response=await fetch(base+'/api/v1'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
 return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
}
const ok=(r,status=200)=>{assert.equal(r.status,status,JSON.stringify(r.data));return r.data};
const post=(path,cookie,body)=>request(path,{method:'POST',cookie,body});
async function account(name){const r=await post('/auth/register',null,{name,email:randomUUID()+'@example.test',password:'Disposable-password-42'});ok(r,201);return r.cookie;}
const date=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
const plan=(group,guests=[])=>({title:'No roster QA',group,guests,zone:'UTC',slots:[{date,start:'19:30',end:'21:00'}]});
test('a company starts without names, shared invitation registers separate accounts and joins only open polls',async()=>{
 const owner=await account('Organizer'),other=await account('Other'),friend=await account('Organizer'),friend2=await account('Guest two');
 assert.equal((await post('/meetings',owner,plan(''))).status,400);
 const m=ok(await post('/meetings',owner,plan('Company '+randomUUID())),201);
 assert.equal(m.participants.length,1);assert.equal(m.invites.length,0);
 assert.equal((await post('/meetings/'+m.id+'/confirm',owner,{slotId:m.slots[0].id})).status,409);
 const path='/companies/'+m.groupId+'/share';
 assert.equal((await post(path,other,{})).status,404);
 const first=ok(await post(path,owner,{}),201);
 assert.equal(ok(await post(path,owner,{}),201).token,first.token);
 assert.equal(ok(await post('/companies/join/preview',null,{token:first.token}),201).shared,true);
 assert.equal((await post('/companies/join',null,{token:first.token})).status,401);
 const bad=first.token.slice(0,-1)+(first.token.endsWith('A')?'B':'A');
 assert.equal((await post('/companies/join',other,{token:bad})).status,404);
 const joins=await Promise.all([post('/companies/join',friend,{token:first.token}),post('/companies/join',friend,{token:first.token}),post('/companies/join',friend2,{token:first.token})]);
 for(const j of joins)assert.equal(ok(j,201).companyId,m.groupId);
 let ws=ok(await request('/workspace',{cookie:owner})),group=ws.groups.find(g=>g.id===m.groupId),meeting=ws.meetings.find(meeting=>meeting.id===m.id);
 assert.equal(group.members.length,3);assert.equal(meeting.participants.length,3);
 assert(meeting.participants.some(p=>p.name==='Organizer (2)'));
 const friendWs=ok(await request('/workspace',{cookie:friend})),friendMeeting=friendWs.meetings.find(item=>item.id===m.id);
 assert(friendMeeting.myParticipantId);assert.equal(friendMeeting.aggregate.total,3);
 assert.equal((await request('/member-meetings/'+m.id+'/vote',{method:'PUT',cookie:other,body:{choices:[m.slots[0].id]}})).status,404);
 ok(await request('/member-meetings/'+m.id+'/vote',{method:'PUT',cookie:friend,body:{choices:[m.slots[0].id]}}));
 ok(await request('/member-meetings/'+m.id+'/vote',{method:'PUT',cookie:friend2,body:{choices:[m.slots[0].id]}}));
 ok(await post('/meetings/'+m.id+'/confirm',owner,{slotId:m.slots[0].id}),201);
 const next=ok(await post('/meetings',owner,{...plan(''),groupId:m.groupId}),201);assert.equal(next.participants.length,3);
 const second=ok(await post(path,owner,{rotate:true}),201);assert.notEqual(first.token,second.token);
 assert.equal((await post('/companies/join',other,{token:first.token})).status,404);
 ok(await post('/companies/join',other,{token:second.token}),201);
 ws=ok(await request('/workspace',{cookie:owner}));assert.equal(ws.meetings.find(x=>x.id===m.id).participants.length,3);
 assert.equal(ws.meetings.find(x=>x.id===next.id).participants.length,4);
});
test('shared link handles 30 friends together, applies the 50-guest cap, and revokes on disconnect',async()=>{
 const owner=await account('Crowd QA');const m=ok(await post('/meetings',owner,plan('Crowd '+randomUUID())),201);
 const path='/companies/'+m.groupId+'/share',link=ok(await post(path,owner,{}),201);
 const {PrismaClient}=require('@prisma/client'),{createHash,randomBytes}=require('node:crypto'),db=new PrismaClient();
 const fixtures=Array.from({length:51},(_,i)=>({id:randomUUID(),name:'Friend '+i,token:randomBytes(32).toString('base64url')}));
 try{
  await db.user.createMany({data:fixtures.map(f=>({id:f.id,name:f.name,email:randomUUID()+'@example.test'}))});
  await db.session.createMany({data:fixtures.map(f=>({userId:f.id,tokenHash:createHash('sha256').update(f.token).digest('hex'),expiresAt:new Date(Date.now()+3600000)}))});
  const join=f=>post('/companies/join','ritm_session='+f.token,{token:link.token});
  const first=await Promise.all(fixtures.slice(0,30).map(join));assert(first.every(r=>r.status===201),JSON.stringify(first.map(r=>r.status)));
  let ws=ok(await request('/workspace',{cookie:owner}));assert.equal(ws.meetings.find(x=>x.id===m.id).participants.length,31);
  const rest=await Promise.all(fixtures.slice(30).map(join));assert.equal(rest.filter(r=>r.status===201).length,20);assert.equal(rest.filter(r=>r.status===400).length,1);
  ws=ok(await request('/workspace',{cookie:owner}));assert.equal(ws.groups.find(g=>g.id===m.groupId).members.length,51);
  const member=await db.companyMember.findUnique({where:{companyId_userId:{companyId:m.groupId,userId:fixtures[0].id}}});
  ok(await post('/companies/'+m.groupId+'/members/'+member.id+'/disconnect',owner,{}),201);
  assert.equal((await join(fixtures[0])).status,404);
 }finally{await db.$disconnect();}
});
