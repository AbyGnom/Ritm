
const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const base=require('./qa-url.cjs')();
async function req(path,{method='GET',body,cookie,guest}={}){const h={Accept:'application/json'};if(body!==undefined)h['Content-Type']='application/json';if(cookie)h.Cookie=cookie;if(guest)h.Authorization='Guest '+guest;const r=await fetch(base+'/api/v1'+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}}
function ok(r,status=200){assert.equal(r.status,status,JSON.stringify(r.data));return r.data}
async function account(name){const r=await req('/auth/register',{method:'POST',body:{name,email:randomUUID()+'@example.test',password:'Disposable-password-42'}});ok(r,201);return {cookie:r.cookie,id:r.data.user.id}}
const post=(path,cookie,body)=>req(path,{method:'POST',cookie,body}),put=(path,cookie,body)=>req(path,{method:'PUT',cookie,body});
const date=new Date(Date.now()+4*86400000).toISOString().slice(0,10),plan=group=>({title:'Campfire QA',group,guests:['Kate'],zone:'UTC',slots:[{date,start:'19:30',end:'21:00'}]});
test('parallel meetings cannot grow a company beyond 50 guests',async()=>{
 const owner=await account('Owner QA'),group='Capacity '+randomUUID().slice(0,8);
 const guests=Array.from({length:49},(_,i)=>'Friend '+i);
 const m=ok(await post('/meetings',owner.cookie,{...plan(group),guests}),201);
 const attempts=await Promise.all(['Anna','Boris'].map(name=>post('/meetings',owner.cookie,{
   ...plan(group),groupId:m.groupId,guests:[guests[0],name]
 })));
 assert.deepEqual(attempts.map(r=>r.status).sort(),[201,400]);
 const ws=ok(await req('/workspace',{cookie:owner.cookie}));
 assert.equal(ws.groups[0].guests.length,50);
 assert.equal(ws.meetings.length,2);
 ok(await post('/meetings',owner.cookie,{...plan(group),guests:['friend 0']}),201);
});
test('company seat adds exactly one guest and a vote participant, keeps old votes and secures personal invitation',async()=>{
 const o=await account('Owner QA'),newcomer=await account('New QA'),stranger=await account('Stranger QA');
 const m=ok(await post('/meetings',o.cookie,plan('Campfire '+randomUUID().slice(0,8))),201),other=ok(await post('/meetings',o.cookie,plan('Other '+randomUUID().slice(0,8))),201);
 const path='/companies/'+m.groupId+'/members',slot=m.slots[0].id;
 ok(await req('/guest/vote',{method:'PUT',guest:m.invites[0].token,body:{choices:[slot]}}));
 assert.equal((await post(path,stranger.cookie,{name:'Alien',meetingId:m.id})).status,404);
 assert.equal((await post(path,o.cookie,{name:'Kate',meetingId:m.id})).status,409);
 assert.equal((await post(path,o.cookie,{name:'Wrong meeting',meetingId:other.id})).status,404);
 const race=await Promise.all([post(path,o.cookie,{name:'New friend',meetingId:m.id}),post(path,o.cookie,{name:'new friend',meetingId:m.id})]);
 assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);const link=race.find(r=>r.status===201).data;
 let ws=ok(await req('/workspace',{cookie:o.cookie})),updated=ws.meetings.find(x=>x.id===m.id),g=ws.groups.find(x=>x.id===m.groupId);
 assert.equal(g.members.length,3);assert.equal(updated.participants.length,3);assert.equal(Object.keys(updated.votes).length,2);
 assert.deepEqual(updated.votes[m.participants.find(p=>p.name==='Kate').id],[slot]);assert.equal(ws.meetings.find(x=>x.id===other.id).participants.length,2);
 assert.equal(ok(await post('/companies/join/preview',null,{token:link.token}),201).name,link.name);
 const anonymous=updated.invites.find(i=>i.name===link.name);assert(anonymous);
 ok(await post('/companies/join',newcomer.cookie,{token:link.token}),201);
 assert.equal((await req('/guest',{guest:anonymous.token})).status,404);
 const guestWs=ok(await req('/workspace',{cookie:newcomer.cookie}));const visible=guestWs.meetings.find(x=>x.id===m.id);assert(visible?.myParticipantId);assert.equal(visible.aggregate.total,3);assert.equal(guestWs.groups.length,1);
 assert.equal((await post(path,newcomer.cookie,{name:'Other person',meetingId:m.id})).status,404);
 ok(await put('/member-meetings/'+m.id+'/vote',newcomer.cookie,{choices:[slot]}));
 ok(await post('/meetings/'+m.id+'/confirm',o.cookie,{slotId:slot}),201);
 assert.equal((await post(path,o.cookie,{name:'Too late',meetingId:m.id})).status,409);
 ok(await post(path,o.cookie,{name:'Future guest',meetingId:null}),201);
 ws=ok(await req('/workspace',{cookie:o.cookie}));updated=ws.meetings.find(x=>x.id===m.id);g=ws.groups.find(x=>x.id===m.groupId);
 assert.equal(g.members.length,4);assert.equal(updated.participants.length,3);assert(updated.confirmed);assert.equal(Object.keys(updated.votes).length,3);assert(!g.members.some(p=>p.name==='Too late'));
 const next=ok(await post('/meetings',o.cookie,{...plan(''),groupId:m.groupId,guests:g.guests}),201);assert(next.participants.some(p=>p.name==='Future guest'));
});
