const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
if(process.env.RITM_ALLOW_E2E!=='1'||!/^\/ritm_qa_[a-f0-9]{8}$/.test(new URL(process.env.DATABASE_URL).pathname))throw Error('Use an isolated QA DB.');
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:3101';if(!['127.0.0.1','localhost','::1'].includes(new URL(base).hostname))throw Error('Local QA API only.');
async function req(path,{method='GET',body,cookie,share}={}){const h={Accept:'application/json'};if(body!==undefined)h['Content-Type']='application/json';if(cookie)h.Cookie=cookie;if(share)h.Authorization='Share '+share;const r=await fetch(base+'/api/v1'+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}}
function ok(r,status=200){assert.equal(r.status,status,JSON.stringify(r.data));return r.data}
async function account(name){const r=await req('/auth/register',{method:'POST',body:{name,email:randomUUID()+'@example.test',password:'Disposable-password-42'}});ok(r,201);return {cookie:r.cookie,id:r.data.user.id}}
const date=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
test('owner can delete company and chat, existing meetings and votes survive, disconnected identities do not gain access',async()=>{
 const owner=await account('Owner QA'),guest=await account('Kate QA'),disconnected=await account('Dima QA'),stranger=await account('Stranger QA');
 const plan={title:'Deletion QA',group:'Delete '+randomUUID(),guests:['Kate QA','Dima QA'],zone:'UTC',slots:[{date,start:'19:30',end:'21:00'},{date,start:'21:30',end:'22:30'}]};
 const m=ok(await req('/meetings',{method:'POST',cookie:owner.cookie,body:plan}),201);
 for(const u of [guest,disconnected])ok(await req('/share/account-request',{method:'POST',cookie:u.cookie,share:m.shareToken,body:{}}),201);
 const qs=ok(await req('/workspace',{cookie:owner.cookie})).meetings.find(x=>x.id===m.id).accessRequests;
 for(const q of qs)ok(await req('/meetings/'+m.id+'/access/'+q.id,{method:'POST',cookie:owner.cookie,body:{approve:true}}),201);
 ok(await req('/member-meetings/'+m.id+'/vote',{method:'PUT',cookie:guest.cookie,body:{choices:[m.slots[0].id],remember:true}}));
 ok(await req('/member-meetings/'+m.id+'/vote',{method:'PUT',cookie:disconnected.cookie,body:{choices:[m.slots[0].id]}}));
 ok(await req('/companies/'+m.groupId+'/chat',{method:'POST',cookie:guest.cookie,body:{clientId:randomUUID(),kind:'text',text:'QA chat'}}),201);
 ok(await req('/companies/'+m.groupId+'/chat',{method:'POST',cookie:owner.cookie,body:{clientId:randomUUID(),kind:'announcement',text:'QA announcement'}}),201);
 ok(await req('/companies/'+m.groupId+'/chat',{method:'POST',cookie:owner.cookie,body:{clientId:randomUUID(),kind:'poll',meetingId:m.id}}),201);
 assert.equal((await req('/companies/'+m.groupId,{method:'DELETE',cookie:guest.cookie})).status,404);assert.equal((await req('/companies/'+m.groupId,{method:'DELETE',cookie:stranger.cookie})).status,404);
 ok(await req('/meetings/'+m.id+'/confirm',{method:'POST',cookie:owner.cookie,body:{slotId:m.slots[0].id,allowPartial:false}}),201);
 const before=ok(await req('/workspace',{cookie:owner.cookie}));const g=before.groups.find(x=>x.id===m.groupId),target=g.members.find(p=>p.name==='Dima QA');
 ok(await req('/companies/'+m.groupId+'/members/'+target.id+'/disconnect',{method:'POST',cookie:owner.cookie,body:{}}),201);
 assert(!(ok(await req('/workspace',{cookie:disconnected.cookie}))).meetings.some(x=>x.id===m.id));
 assert.equal(ok(await req('/companies/'+m.groupId+'/chat',{cookie:owner.cookie})).messages.length,3);
 ok(await req('/companies/'+m.groupId,{method:'DELETE',cookie:owner.cookie}));
 assert.equal((await req('/companies/'+m.groupId+'/chat',{cookie:owner.cookie})).status,404);
 const after=ok(await req('/workspace',{cookie:owner.cookie}));const detached=after.meetings.find(x=>x.id===m.id);assert.equal(after.groups.length,0);assert.equal(detached.groupId,null);assert.equal(detached.confirmed.slotId,m.slots[0].id);assert.deepEqual(detached.votes,before.meetings.find(x=>x.id===m.id).votes);
 const gws=ok(await req('/workspace',{cookie:guest.cookie}));assert.equal(gws.groups.length,0);assert.equal(gws.meetings.find(x=>x.id===m.id).groupId,null);assert(!(ok(await req('/workspace',{cookie:disconnected.cookie}))).meetings.some(x=>x.id===m.id));assert(!(ok(await req('/workspace',{cookie:stranger.cookie}))).meetings.some(x=>x.id===m.id));
 assert.equal((await req('/companies/'+m.groupId,{method:'DELETE',cookie:owner.cookie})).status,404);
 assert.equal((await req('/meetings/'+m.id,{method:'DELETE',cookie:guest.cookie})).status,404);
 ok(await req('/meetings/'+m.id,{method:'DELETE',cookie:owner.cookie}));
 assert(!(ok(await req('/workspace',{cookie:owner.cookie}))).meetings.some(x=>x.id===m.id));
});
