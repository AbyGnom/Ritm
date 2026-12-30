const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID,randomBytes}=require('node:crypto');
const base=require('./qa-url.cjs')();
const date=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
const plan={title:'Open poll QA',guests:[],openJoin:true,zone:'UTC',slots:[{date,start:'19:30',end:'21:00'}]};
const key=()=>randomBytes(32).toString('hex');
async function req(path,{method='GET',body,cookie,share,claim,guest}={}){
 const h={Accept:'application/json'};if(body!==undefined)h['Content-Type']='application/json';if(cookie)h.Cookie=cookie;if(share)h.Authorization='Share '+share;if(claim)h['X-Ritm-Claim']=claim;if(guest)h.Authorization='Guest '+guest;
 const r=await fetch(base+'/api/v1'+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)});
 return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
}
const ok=(r,status=200)=>{assert.equal(r.status,status,JSON.stringify(r.data));return r.data};
const post=(path,o)=>req(path,{method:'POST',...o});
async function account(name){const r=await post('/auth/register',{body:{name,email:randomUUID()+'@example.test',password:'Disposable-password-42'}});return {cookie:r.cookie,id:ok(r,201).user.id}};
test('empty standalone meeting is shareable, guests create only their own seats, accounts join and see one shared result',async()=>{
 const owner=await account('Host'),friend=await account('Friend'),outsider=await account('Outsider');
 const m=ok(await post('/meetings',{cookie:owner.cookie,body:plan}),201);
 assert(m.openJoin);assert(m.shareToken);assert.equal(m.participants.length,1);assert.equal(m.groupId,null);
 const share=m.shareToken,a=key(),b=key();
 assert.equal(ok(await req('/share',{share,claim:a})).kind,'open');
 assert.equal(ok(await req('/share',{share,cookie:friend.cookie})).kind,'open-account');
 assert.equal((await post('/meetings/'+m.id+'/confirm',{cookie:owner.cookie,body:{slotId:m.slots[0].id}})).status,409);
 const first=ok(await post('/share/enroll',{share,claim:a,body:{name:'First guest'}}),201);
 assert.equal(first.kind,'claimed');assert.equal(ok(await post('/share/enroll',{share,claim:a,body:{name:'Second name'}}),201).guestToken,first.guestToken);
 assert.equal((await post('/share/enroll',{share,claim:b,body:{name:'first guest'}})).status,409);
 const anon=ok(await req('/guest',{guest:first.guestToken}));
 assert.equal((await post('/share/claim',{share,claim:b,body:{participantId:m.participants[0].id}})).status,403);
 assert.equal(ok(await post('/share/enroll',{share,cookie:friend.cookie,body:{name:'Ignored supplied name'}}),201).meetingId,m.id);
 assert.equal(ok(await post('/share/enroll',{share,cookie:friend.cookie,body:{}}),201).meetingId,m.id);
 assert.equal((await req('/member-meetings/'+m.id+'/vote',{method:'PUT',cookie:outsider.cookie,body:{choices:[m.slots[0].id]}})).status,404);
 ok(await req('/guest/vote',{method:'PUT',guest:first.guestToken,body:{choices:[m.slots[0].id]}}));
 ok(await req('/member-meetings/'+m.id+'/vote',{method:'PUT',cookie:friend.cookie,body:{choices:[m.slots[0].id]}}));
 const ws=ok(await req('/workspace',{cookie:owner.cookie})),ownerView=ws.meetings.find(x=>x.id===m.id);
 assert.equal(ownerView.participants.length,3);assert(ownerView.participants.some(p=>p.name==='Friend'));assert.equal(Object.keys(ownerView.votes).length,3);
 const newLink=ok(await post('/meetings/'+m.id+'/share/rotate',{cookie:owner.cookie,body:{}}),201);
 assert.notEqual(newLink.shareToken,share);assert.equal((await post('/share/enroll',{share,claim:b,body:{name:'Another'}})).status,404);
 ok(await post('/meetings/'+m.id+'/confirm',{cookie:owner.cookie,body:{slotId:m.slots[0].id}}),201);
 assert.equal((await post('/share/enroll',{share:newLink.shareToken,claim:b,body:{name:'Another'}})).status,409);
 assert(ok(await req('/share',{share:newLink.shareToken,claim:b})).confirmed);
});
test('protected open link requires verified account; legacy meetings cannot gain random participants',async()=>{
 const owner=await account('Host 2'),friend=await account('Verified'),guest=await account('Unverified'),db=new (require('@prisma/client').PrismaClient)();
 try{
  const open=ok(await post('/meetings',{cookie:owner.cookie,body:{...plan,identityRequired:true}}),201);
  assert.equal((await post('/share/enroll',{share:open.shareToken,claim:key(),body:{name:'Anonymous'}})).status,403);
  assert.equal((await post('/share/enroll',{share:open.shareToken,cookie:guest.cookie,body:{}})).status,403);
  await db.externalIdentity.create({data:{userId:friend.id,provider:'discord',externalUserId:String(Date.now()),verifiedAt:new Date()}});
  assert.equal(ok(await post('/share/enroll',{share:open.shareToken,cookie:friend.cookie,body:{}}),201).meetingId,open.id);
  const old=ok(await post('/meetings',{cookie:owner.cookie,body:{...plan,openJoin:false,guests:['Invited']}}),201);
  assert.equal((await post('/share/enroll',{share:old.shareToken,claim:key(),body:{name:'Random'}})).status,404);
  assert.equal(ok(await req('/share',{share:old.shareToken,claim:key()})).kind,'choose');
 }finally{await db.$disconnect();}
});
test('30 simultaneous anonymous joiners receive separate credentials and cap is enforced',async()=>{
 const owner=await account('Crowd host'),m=ok(await post('/meetings',{cookie:owner.cookie,body:plan}),201);
 const join=(i)=>post('/share/enroll',{share:m.shareToken,claim:key(),body:{name:'Guest '+i}});
 const first=await Promise.all(Array.from({length:30},(_,i)=>join(i)));assert(first.every(r=>r.status===201));assert.equal(new Set(first.map(r=>r.data.guestToken)).size,30);
 const second=await Promise.all(Array.from({length:21},(_,i)=>join(30+i)));assert.equal(second.filter(r=>r.status===201).length,20);assert.equal(second.filter(r=>r.status===400).length,1);
 let ws=ok(await req('/workspace',{cookie:owner.cookie}));assert.equal(ws.meetings.find(x=>x.id===m.id).participants.length,51);
});
