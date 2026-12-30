const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID,randomBytes}=require('node:crypto');
const base=require('./qa-url.cjs')();
async function req(path,{method='GET',body,cookie,guest,share,k}={}){
 const h={Accept:'application/json'};if(body!==undefined)h['Content-Type']='application/json';if(cookie)h.Cookie=cookie;if(guest)h.Authorization='Guest '+guest;if(share){h.Authorization='Share '+share;h['X-Ritm-Claim']=k}
 const r=await fetch(base+'/api/v1'+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)});
 return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}
}
function ok(r,status=200){assert.equal(r.status,status,JSON.stringify(r.data));return r.data}
async function account(name){const r=await req('/auth/register',{method:'POST',body:{email:randomUUID()+'@example.test',password:'Disposable-password-42',name}});ok(r,201);return {cookie:r.cookie,id:r.data.user.id}}
const date=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
function plan(guest='Kate'){return {title:'Company QA',group:'Company '+randomUUID().slice(0,8),guests:[guest],zone:'UTC',slots:[{date,start:'19:30',end:'21:00'},{date,start:'21:30',end:'22:30'}]}}
const post=(path,cookie,body={})=>req(path,{method:'POST',cookie,body});
const put=(path,cookie,body)=>req(path,{method:'PUT',cookie,body});
test('real company membership, immutable chat authors, poll and announcement permissions, durable notifications',async()=>{
 const o=await account('Owner QA'),a=await account('Member QA'),b=await account('Outsider QA'),x=await account('Replacement QA');
 const m=ok(await post('/meetings',o.cookie,plan()),201),g=m.groupId,path='/companies/'+g;
 const ws=ok(await req('/workspace',{cookie:o.cookie})),member=ws.groups[0].members.find(p=>p.name==='Kate');
 assert.equal(ws.groups[0].role,'owner');assert.equal(member.joined,false);
 assert.equal((await req(path+'/chat')).status,401);assert.equal((await req(path+'/chat',{cookie:b.cookie})).status,404);
 assert.equal((await post(path+'/chat',b.cookie,{clientId:randomUUID(),kind:'text',text:'not allowed'})).status,404);
 assert.equal((await post(path+'/members/'+member.id+'/invite',b.cookie)).status,404);
 // A guest previously answered; accepted company invitation keeps the vote but disables anonymous credentials.
 const inv=m.invites[0];ok(await req('/guest/vote',{method:'PUT',guest:inv.token,body:{choices:[m.slots[0].id],remember:true}}));
 const first=ok(await post(path+'/members/'+member.id+'/invite',o.cookie),201);
 const link=ok(await post(path+'/members/'+member.id+'/invite',o.cookie),201);assert.notEqual(first.token,link.token);
 assert.equal((await post('/companies/join/preview',null,{token:first.token})).status,404);
 assert.equal((await post('/companies/join/preview',null,{token:m.shareToken})).status,404);
 assert.equal(ok(await post('/companies/join/preview',null,{token:link.token}),201).name,'Kate');
 assert.equal((await post('/companies/join',null,{token:link.token})).status,401);
 const race=await Promise.all([post('/companies/join',a.cookie,{token:link.token}),post('/companies/join',b.cookie,{token:link.token})]);
 assert.deepEqual(race.map(r=>r.status).sort(),[201,404]);const joined=race[0].status===201?a:b,foreign=joined===a?b:a;
 assert.equal((await req('/guest',{guest:inv.token})).status,404);
 assert.equal((await req('/guest/vote',{method:'PUT',guest:inv.token,body:{choices:[]}})).status,404);
 assert.equal((await req('/share',{share:m.shareToken,k:randomBytes(32).toString('hex')})).status,404);
 assert.equal((await post(path+'/members/'+member.id+'/invite',o.cookie)).status,409);
 const jw=ok(await req('/workspace',{cookie:joined.cookie}));
 assert.equal(jw.groups[0].role,'member');assert.equal(jw.meetings[0].memberOnly,true);assert.equal(jw.meetings[0].answered,true);assert.deepEqual(jw.meetings[0].choices,[m.slots[0].id]);assert(!jw.meetings[0].votes&&!jw.meetings[0].invites&&!jw.meetings[0].participants);
 assert(!JSON.stringify(jw).includes(inv.token));assert.equal(ok(await req('/workspace',{cookie:foreign.cookie})).groups.length,0);
 assert.equal((await put('/member-meetings/'+m.id+'/vote',foreign.cookie,{choices:[]})).status,404);
 assert.equal((await put('/meetings/'+m.id+'/vote',joined.cookie,{choices:[]})).status,404);
 ok(await put('/profile',joined.cookie,{bio:'QA profile',platforms:['steam','discord']}));assert.equal(ok(await req('/auth/me',{cookie:joined.cookie})).user.bio,'QA profile');
 const roster=ok(await req('/workspace',{cookie:o.cookie})).groups[0].members.find(p=>p.id===member.id);assert.deepEqual(roster.platforms,['steam','discord']);assert(!('email'in roster));
 const clientId=randomUUID(),msg={clientId,kind:'text',text:'Hello <scr'+'ipt>test</script>',author:'Forged'};
 const sent=ok(await post(path+'/chat',joined.cookie,msg),201);assert.equal(sent.author,'Kate');assert.equal(sent.own,true);
 assert.equal(ok(await post(path+'/chat',joined.cookie,msg),201).id,sent.id);
 const read=ok(await req(path+'/chat',{cookie:o.cookie}));assert.equal(read.messages.length,1);assert.equal(read.messages[0].own,false);assert.equal(read.messages[0].text,msg.text);
 assert.equal((await post(path+'/chat',joined.cookie,{clientId:randomUUID(),kind:'announcement',text:'Not owner'})).status,400);
 ok(await post(path+'/chat',o.cookie,{clientId:randomUUID(),kind:'announcement',text:'Announcement'}),201);
 const poll=ok(await post(path+'/chat',joined.cookie,{clientId:randomUUID(),kind:'poll',meetingId:m.id}),201);assert.equal(poll.meetingId,m.id);
 const foreignMeeting=ok(await post('/meetings',foreign.cookie,plan('Other')),201);
 assert.equal((await post(path+'/chat',joined.cookie,{clientId:randomUUID(),kind:'poll',meetingId:foreignMeeting.id})).status,404);
 assert.equal((await req(path+'/chat',{cookie:foreign.cookie})).status,404);
 const memberNotices=ok(await req('/notifications',{cookie:joined.cookie}));assert(memberNotices.items.some(n=>n.kind==='chat.announcement'));assert(!JSON.stringify(memberNotices).includes(inv.token));
 const ownerNotices=ok(await req('/notifications',{cookie:o.cookie}));assert(ownerNotices.items.some(n=>n.kind==='chat.message'));assert.equal(ownerNotices.items.filter(n=>n.kind==='chat.message').length,1);assert(ownerNotices.items.some(n=>n.kind==='company.joined'));
 const noticeId=ownerNotices.items.find(n=>n.kind==='chat.message').id;
 ok(await post('/notifications/read',foreign.cookie,{ids:[noticeId]}),201);
 assert.equal(ok(await req('/notifications',{cookie:o.cookie})).items.find(n=>n.id===noticeId).read,false);
 ok(await post('/notifications/read',o.cookie,{ids:[noticeId]}),201);
 assert.equal(ok(await req('/notifications',{cookie:o.cookie})).items.find(n=>n.id===noticeId).read,true);
 ok(await put('/member-meetings/'+m.id+'/vote',joined.cookie,{choices:[m.slots[1].id],remember:true}));
 const refreshed=ok(await req('/workspace',{cookie:o.cookie})).meetings.find(y=>y.id===m.id);assert.deepEqual(refreshed.votes[inv.participantId],[m.slots[1].id]);
 ok(await post('/meetings/'+m.id+'/confirm',o.cookie,{slotId:m.slots[1].id}),201);
 assert(ok(await req('/notifications',{cookie:joined.cookie})).items.some(n=>n.kind==='meeting.confirmed'));
 assert.equal((await put('/member-meetings/'+m.id+'/vote',joined.cookie,{choices:[]})).status,409);
 assert.equal((await post(path+'/members/'+member.id+'/disconnect',joined.cookie)).status,404);
 ok(await post(path+'/members/'+member.id+'/disconnect',o.cookie),201);
 assert.equal((await req(path+'/chat',{cookie:joined.cookie})).status,404);
 assert.equal(ok(await req('/workspace',{cookie:joined.cookie})).groups.length,0);
 const freshLink=ok(await post(path+'/members/'+member.id+'/invite',o.cookie),201);
 ok(await post('/companies/join',x.cookie,{token:freshLink.token}),201);
 const past=ok(await req(path+'/chat',{cookie:x.cookie})).messages.find(v=>v.id===sent.id);assert.equal(past.own,false);assert.equal(past.currentAuthor,false);
 assert.equal(ok(await req('/workspace',{cookie:x.cookie})).meetings[0].confirmed.slotId,m.slots[1].id);
 const repeated=ok(await post('/meetings',o.cookie,{...plan(),groupId:g,title:'Next company meeting'}),201);
 assert.equal(repeated.invites.length,0);assert(repeated.shareToken);
 const next=ok(await req('/workspace',{cookie:x.cookie})).meetings.find(y=>y.id===repeated.id);assert(next.myParticipantId);assert.equal(next.answered,false);assert.equal(next.suggested,false);
 assert.equal((await put('/member-meetings/'+repeated.id+'/vote',joined.cookie,{choices:[]})).status,404);
 ok(await put('/member-meetings/'+repeated.id+'/vote',x.cookie,{choices:[repeated.slots[0].id]}));
 // A pagination fixture must be isolated explicitly; no bulk writes in a normal developer database.
 if(process.env.RITM_TEST_EXPIRE_FIXTURE==='1'&&/^\/ritm_qa_[a-f0-9]{8}$/.test(new URL(process.env.DATABASE_URL).pathname)){
  const {PrismaClient}=require('@prisma/client'),db=new PrismaClient();
  try{
   const actor=ws.groups[0].members.find(p=>p.role==='owner');
   await db.companyMessage.createMany({data:Array.from({length:65},(_,i)=>({companyId:g,authorId:actor.id,authorUserId:o.id,authorName:'Owner QA',clientId:randomUUID(),kind:'TEXT',text:'History '+i,createdAt:new Date(Date.now()-3600000)}))});
   const newest=ok(await req(path+'/chat',{cookie:o.cookie}));assert.equal(newest.messages.length,60);assert.equal(newest.hasMore,true);
   const older=ok(await req(path+'/chat?before='+newest.messages[0].id,{cookie:o.cookie}));assert.equal(older.hasMore,false);
   const all=[...older.messages,...newest.messages];assert.equal(all.length,68);assert.equal(new Set(all.map(v=>v.id)).size,68);
   assert.equal((await req(path+'/chat?before='+randomUUID(),{cookie:o.cookie})).status,400);
  }finally{await db.$disconnect()}
 }
});

test('company membership alone does not grant access to meeting discussions',async()=>{
 const owner=await account('Owner'),member=await account('Kate');
 const input=plan(),meeting=ok(await post('/meetings',owner.cookie,input),201);
 const company='/companies/'+meeting.groupId;
 const person=ok(await req('/workspace',{cookie:owner.cookie})).groups[0].members.find(p=>p.name==='Kate');
 const link=ok(await post(company+'/members/'+person.id+'/invite',owner.cookie),201);
 ok(await post('/companies/join',member.cookie,{token:link.token}),201);
 const room='/meetings/'+meeting.id+'/chat';
 ok(await post(room,member.cookie,{body:'Meeting only'}),201);
 const history=ok(await req(room,{cookie:owner.cookie}));
 assert.equal(history.messages[0].name,'Kate');
 assert(!JSON.stringify(ok(await req(company+'/chat',{cookie:owner.cookie}))).includes('Meeting only'));
 const other=ok(await post('/meetings',owner.cookie,{...input,groupId:meeting.groupId,guests:['John']}),201);
 assert.equal((await req('/meetings/'+other.id+'/chat',{cookie:member.cookie})).status,404);
});
