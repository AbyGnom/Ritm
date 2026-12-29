const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID,randomBytes}=require('node:crypto');
if(process.env.RITM_ALLOW_E2E!=='1')throw Error('Use a disposable local test database.');
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:3100';
if(!['127.0.0.1','localhost','::1'].includes(new URL(base).hostname))throw Error('Local test server only.');
const key=()=>randomBytes(32).toString('hex');
async function req(path,{method='GET',body,cookie,guest,share,k}={}){
 const headers={Accept:'application/json'};if(body!==undefined)headers['Content-Type']='application/json';if(cookie)headers.Cookie=cookie;if(guest)headers.Authorization='Guest '+guest;if(share){headers.Authorization='Share '+share;if(k)headers['X-Ritm-Claim']=k}
 const r=await fetch(base+'/api/v1'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
 return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}
}
function ok(r,status=200){assert.equal(r.status,status,JSON.stringify(r.data));return r.data}
async function account(name){const email=randomUUID()+'@example.test',r=await req('/auth/register',{method:'POST',body:{email,password:'Disposable-password-42',name}});ok(r,201);return {cookie:r.cookie,id:r.data.user.id,email}}
const date=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
function plan(group,guests=['EEE','Kate']){return {title:'Account invitation QA',group,guests,zone:'UTC',slots:[{date,start:'19:30',end:'21:00'},{date,start:'21:30',end:'22:30'}]}}
const ws=async user=>ok(await req('/workspace',{cookie:user.cookie}));
const view=(m,u,k)=>req('/share',{share:m.shareToken,cookie:u?.cookie,k});
const request=(m,u)=>req('/share/account-request',{method:'POST',share:m.shareToken,cookie:u.cookie,body:{}});
const decide=(m,q,owner,approve)=>req('/meetings/'+m.id+'/access/'+q.id,{method:'POST',cookie:owner.cookie,body:{approve}});
test('named account requires owner approval, binds old anonymous vote, future company meetings, chat and standalone access',async()=>{
 const owner=await account('Owner QA'),eee=await account('EEE'),same=await account('EEE'),outsider=await account('Not invited'),kate=await account('Kate');
 const group='Group '+randomUUID().slice(0,8),m=ok(await req('/meetings',{method:'POST',cookie:owner.cookie,body:plan(group)}),201),person=m.participants.find(p=>p.name==='EEE');
 const eeeInvite=m.invites.find(i=>i.participantId===person.id),kateInvite=m.invites.find(i=>i.name==='Kate');
 const browser=key();
 // Original browser-bound vote exists before the account fix.
 const claimed=ok(await req('/share/claim',{method:'POST',share:m.shareToken,k:browser,body:{participantId:person.id}}),201);
 ok(await req('/guest/vote',{method:'PUT',guest:claimed.guestToken,body:{choices:[m.slots[0].id]}}));
 assert.equal((await ws(eee)).meetings.length,0);
 const old=ok(await view(m,eee,browser));assert.equal(old.kind,'account-match');assert.equal(old.participantName,'EEE');assert(!old.guestToken&&!old.participants);
 const denied=ok(await view(m,outsider,browser));assert.deepEqual(denied,{kind:'not-invited',accountName:'Not invited'});
 assert.equal((await request(m,outsider)).status,403);
 assert.equal((await req('/share/claim',{method:'POST',share:m.shareToken,k:key(),cookie:eee.cookie,body:{participantId:kateInvite.participantId}})).status,403);
 assert.equal((await req('/guest/vote',{method:'PUT',guest:eeeInvite.token,cookie:eee.cookie,body:{choices:[]}})).status,403);
 assert.equal(ok(await req('/guest',{guest:kateInvite.token,cookie:eee.cookie})).kind,'not-invited');
 assert.equal((await req('/guest/account-request',{method:'POST',guest:kateInvite.token,cookie:eee.cookie,body:{}})).status,403);
 const first=await Promise.all([request(m,eee),request(m,eee)]);first.forEach(r=>assert.equal(ok(r,201).decision,'pending'));
 assert.equal(ok(await request(m,same),201).decision,'pending');
 const pending=(await ws(owner)).meetings.find(x=>x.id===m.id).accessRequests;assert.equal(pending.length,2);
 const real=pending.find(q=>q.email===eee.email),fake=pending.find(q=>q.email===same.email);
 assert(real&&fake);assert.equal((await decide(m,real,outsider,true)).status,404);
 assert.equal((await ws(eee)).groups.length,0);
 assert.equal((await req('/companies/'+m.groupId+'/chat',{cookie:eee.cookie})).status,404);
 assert.equal(ok(await view(m,eee)).decision,'pending');
 ok(await decide(m,fake,owner,false),201);assert.equal(ok(await view(m,same)).decision,'declined');
 ok(await decide(m,real,owner,true),201);assert.equal((await decide(m,real,owner,true)).status,404);
 assert.equal(ok(await view(m,eee)).kind,'account');assert.equal(ok(await view(m,eee)).meetingId,m.id);
 assert.equal(ok(await view(m,same)).kind,'not-invited');
 const ews=await ws(eee),joined=ews.meetings.find(x=>x.id===m.id);assert.equal(ews.groups.length,1);assert.equal(joined.myParticipantId,person.id);assert.deepEqual(joined.choices,[m.slots[0].id]);assert(joined.answered);assert(!joined.invites&&!joined.votes&&!joined.accessRequests);
 assert.equal((await ws(same)).meetings.length,0);assert.equal((await req('/guest',{guest:eeeInvite.token})).status,404);
 assert.equal(ok(await req('/guest',{guest:eeeInvite.token,cookie:eee.cookie})).kind,'account');
 assert.equal((await req('/member-meetings/'+m.id+'/vote',{method:'PUT',cookie:same.cookie,body:{choices:[]}})).status,404);
 ok(await req('/member-meetings/'+m.id+'/vote',{method:'PUT',cookie:eee.cookie,body:{choices:[m.slots[1].id]}}));
 ok(await req('/companies/'+m.groupId+'/chat',{method:'POST',cookie:eee.cookie,body:{clientId:randomUUID(),kind:'text',text:'Hi'} }),201);
 assert.equal(ok(await req('/companies/'+m.groupId+'/chat',{cookie:owner.cookie})).messages[0].author,'EEE');
 const next=ok(await req('/meetings',{method:'POST',cookie:owner.cookie,body:{...plan('', ['EEE']),groupId:m.groupId}}),201);assert.equal(next.invites.length,0);assert.equal(ok(await view(next,eee)).kind,'account');assert.equal((await view(next,null,key())).status,404);
 // A standalone meeting must also enter the signed-in guest's personal workspace, without granting a company.
 const solo=ok(await req('/meetings',{method:'POST',cookie:owner.cookie,body:plan('', ['Kate'])}),201);
 assert.equal(ok(await req('/guest',{guest:solo.invites[0].token,cookie:kate.cookie})).kind,'account-match');
 ok(await req('/guest/account-request',{method:'POST',guest:solo.invites[0].token,cookie:kate.cookie,body:{}}),201);
 const q=(await ws(owner)).meetings.find(x=>x.id===solo.id).accessRequests[0];ok(await decide(solo,q,owner,false),201);
 assert.equal(ok(await view(solo,kate)).decision,'declined');
 assert(ok(await req('/notifications',{cookie:kate.cookie})).items.some(n=>n.kind==='meeting.access-declined'));
 const reissued=ok(await req('/meetings/'+solo.id+'/invites/'+solo.invites[0].participantId+'/rotate',{method:'POST',cookie:owner.cookie,body:{}}),201);
 assert.equal((await req('/guest',{guest:solo.invites[0].token,cookie:kate.cookie})).status,404);
 assert.equal(ok(await req('/guest',{guest:reissued.invites[0].token,cookie:kate.cookie})).decision,null);
 ok(await req('/guest/account-request',{method:'POST',guest:reissued.invites[0].token,cookie:kate.cookie,body:{}}),201);
 const q2=(await ws(owner)).meetings.find(x=>x.id===solo.id).accessRequests[0];ok(await decide(solo,q2,owner,true),201);
 const k=await ws(kate);assert.equal(k.groups.length,0);assert(k.meetings.some(x=>x.id===solo.id&&x.myParticipantId));
 assert.equal(ok(await view(solo,kate)).kind,'account');ok(await req('/member-meetings/'+solo.id+'/vote',{method:'PUT',cookie:kate.cookie,body:{choices:[solo.slots[0].id]}}));
 assert.equal((await ws(kate)).meetings[0].answered,true);
});
