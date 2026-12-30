const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const enabled=process.env.RITM_ALLOW_E2E==='1'&&process.env.RITM_PUBLIC_BETA==='1';
const base=enabled?require('./qa-url.cjs')():null,origin=process.env.PUBLIC_ORIGIN;
async function req(path,{method='GET',body,cookie,account,share,guest,from=origin}={}){
 const h={Accept:'application/json'};if(body!==undefined){h['Content-Type']='application/json';h.Origin=from}if(cookie)h.Cookie=cookie;if(account)h['X-Ritm-Account']=account;if(share){h.Authorization='Share '+share;h['X-Ritm-Claim']='a'.repeat(64)}if(guest)h.Authorization='Guest '+guest;
 const r=await fetch(base+'/api/v1'+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)});
 return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0],setCookie:r.headers.get('set-cookie')}
}
function ok(r,status=200){assert.equal(r.status,status,JSON.stringify(r.data));return r.data}
test('public beta startup, private signup gate, HTTPS cookies, shared database across accounts',{skip:!enabled},async()=>{
 const logo=await fetch(base+'/logo.svg');assert.equal(logo.status,200);assert.match(logo.headers.get('content-type'),/^image\/svg\+xml/);
 const html=await fetch(base+'/');assert.equal(html.status,200);assert.equal(html.headers.get('x-robots-tag'),'noindex, nofollow');const body=await html.text();assert(body.includes('name="ritm-beta" content="closed"'));assert(!body.includes(process.env.BETA_SIGNUP_CODE));assert(!body.includes(process.env.INVITE_SECRET));
 for(const path of ['/backend/.env','/backend/src/main.ts','/render.yaml','/compose.yaml'])assert.equal((await fetch(base+path)).status,404);
 // Preparing Mini App code must not accidentally enable it on the website beta.
 assert.equal((await fetch(base+'/mini')).status,404);
 for(const [path,body] of [['/auth/telegram-mini',{initData:'fixture',createAccount:true}],['/mini/invite',{code:'fixture'}],['/mini/request',{code:'fixture',participantId:randomUUID()}]])assert.equal((await req(path,{method:'POST',body})).status,400);

 const user={email:randomUUID()+'@example.test',password:'Disposable-beta-password-42',name:'Owner QA'};
 assert.equal((await req('/auth/register',{method:'POST',body:user})).status,403);
 assert.equal((await req('/auth/register',{method:'POST',body:{...user,betaCode:'wrong-code'}})).status,403);
 assert.equal((await req('/auth/register',{method:'POST',body:{...user,betaCode:process.env.BETA_SIGNUP_CODE},from:'https://wrong.example'})).status,403);
 const a=await req('/auth/register',{method:'POST',body:{...user,betaCode:process.env.BETA_SIGNUP_CODE}}),owner=ok(a,201).user;
 for(const flag of ['Secure','HttpOnly','SameSite=Strict'])assert(a.setCookie.includes(flag),flag);
 const b=await req('/auth/register',{method:'POST',body:{email:randomUUID()+'@example.test',password:user.password,name:'Friend',betaCode:process.env.BETA_SIGNUP_CODE}}),friend=ok(b,201).user;
 const date=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
 const meeting=ok(await req('/meetings',{method:'POST',cookie:a.cookie,account:owner.id,body:{title:'Friends beta',group:'Beta friends',guests:['Friend','Guest'],zone:'UTC',slots:[{date,start:'19:30',end:'21:00'}]}}),201);
 const match=ok(await req('/share',{cookie:b.cookie,account:friend.id,share:meeting.shareToken}));assert.equal(match.kind,'account-match');
 ok(await req('/share/account-request',{method:'POST',cookie:b.cookie,account:friend.id,share:meeting.shareToken,body:{}}),201);
 const q=ok(await req('/workspace',{cookie:a.cookie,account:owner.id})).meetings[0].accessRequests[0];
 ok(await req('/meetings/'+meeting.id+'/access/'+q.id,{method:'POST',cookie:a.cookie,account:owner.id,body:{approve:true}}),201);
 const guest=ok(await req('/share/claim',{method:'POST',account:'guest',share:meeting.shareToken,body:{participantId:meeting.participants.find(p=>p.name==='Guest').id}}),201);
 ok(await req('/guest/vote',{method:'PUT',guest:guest.guestToken,account:'guest',body:{choices:[meeting.slots[0].id]}}));
 ok(await req('/member-meetings/'+meeting.id+'/vote',{method:'PUT',cookie:b.cookie,account:friend.id,body:{choices:[meeting.slots[0].id]}}));
 const updated=ok(await req('/workspace',{cookie:a.cookie,account:owner.id})).meetings[0];assert.equal(Object.keys(updated.votes).length,3);
 ok(await req('/companies/'+meeting.groupId+'/chat',{method:'POST',cookie:b.cookie,account:friend.id,body:{clientId:randomUUID(),kind:'text',text:'Hi from another account'}}),201);
 const chat=ok(await req('/companies/'+meeting.groupId+'/chat',{cookie:a.cookie,account:owner.id}));assert.equal(chat.messages[0].text,'Hi from another account');
 ok(await req('/meetings/'+meeting.id+'/confirm',{method:'POST',cookie:a.cookie,account:owner.id,body:{slotId:meeting.slots[0].id}}),201);
 assert.equal(ok(await req('/notifications',{cookie:b.cookie,account:friend.id})).items[0].kind,'meeting.confirmed');
});
