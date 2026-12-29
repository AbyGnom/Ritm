const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
if(process.env.RITM_ALLOW_E2E!=='1')throw Error('Use a disposable test database and explicitly set RITM_ALLOW_E2E=1.');
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:3100';
if(!['127.0.0.1','localhost','::1'].includes(new URL(base).hostname))throw Error('E2E suite only supports a local test server.');
const route=base+'/api/v1';
const stamp=()=>Date.now()+'-'+randomUUID().slice(0,8);
async function request(path,{method='GET',body,cookie,guest,origin}={}){
 const headers={Accept:'application/json'};
 if(body!==undefined)headers['Content-Type']='application/json';
 if(cookie)headers.Cookie=cookie;
 if(guest)headers.Authorization='Guest '+guest;
 if(origin)headers.Origin=origin;
 const res=await fetch(route+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
 const data=await res.json();return {status:res.status,data,cookie:res.headers.get('set-cookie')?.split(';')[0],setCookie:res.headers.get('set-cookie')};
}
function ok(r,status=200){assert.equal(r.status,status,JSON.stringify(r.data));return r.data}
async function account(label){
 const user={name:label,email:stamp()+'@example.test',password:'Disposable-test-password-42'};
 const r=await request('/auth/register',{method:'POST',body:user});ok(r,201);assert.match(r.setCookie,/HttpOnly/i);assert.match(r.setCookie,/SameSite=Strict/i);assert(!('passwordHash'in r.data.user));return {...user,cookie:r.cookie,id:r.data.user.id}
}
const future=(days=2)=>new Date(Date.now()+days*86400000).toISOString().slice(0,10);
function plan(title,group='Тестовая компания',guests=['Катя','Мария']){
 return {title,group,guests,note:'Тестовые данные',zone:'Europe/Moscow',slots:[{date:future(),start:'19:30',end:'21:00'},{date:future(3),start:'20:00',end:'21:30'}]};
}
test('real PostgreSQL ownership, invite capability, concurrent votes, final result and persisted sessions',async()=>{
 const a=await account('Илья'),b=await account('Другой организатор');
 assert.equal((await request('/workspace')).status,401);
 assert.equal((await request('/auth/login',{method:'POST',body:{email:a.email,password:'Incorrect-password-42'}})).status,401);
 const login=await request('/auth/login',{method:'POST',body:{email:a.email,password:a.password}});ok(login,201);assert.equal(login.data.user.id,a.id);
 const cookie=login.cookie;
 assert.equal((await request('/meetings',{method:'POST',body:plan('CSRF'),cookie,origin:'https://example.invalid'})).status,403);
 assert.equal((await request('/meetings',{method:'POST',body:plan('Неверные имена','',['Катя','катя']),cookie})).status,400);
 const m=ok(await request('/meetings',{method:'POST',body:plan('Вечер Dota 2'),cookie}),201);
 assert.equal(m.participants.length,3);assert.equal(Object.keys(m.votes).length,1);assert.equal(m.invites.length,2);
 assert.equal(m.slots[0].startAt.slice(11,16),'16:30');assert(!m.invites.some(i=>i.token.includes(i.name)));
 const workspace=ok(await request('/workspace',{cookie}));assert.equal(workspace.meetings.length,1);assert.equal(workspace.groups.length,1);
 assert.equal(ok(await request('/workspace',{cookie:b.cookie})).meetings.length,0);
 assert.equal((await request('/meetings/'+m.id+'/confirm',{method:'POST',body:{slotId:m.slots[0].id},cookie:b.cookie})).status,404);
 assert.equal((await request('/meetings/'+m.id+'/vote',{method:'PUT',body:{choices:[]},cookie:b.cookie})).status,404);
 assert.equal((await request('/meetings/'+m.id,{method:'DELETE',cookie:b.cookie})).status,404);
 let [first,second]=m.invites;
 const tampered=first.token.slice(0,-2)+(first.token.endsWith('AA')?'BB':'AA');
 assert.equal((await request('/guest',{guest:tampered})).status,404);
 const g=ok(await request('/guest',{guest:first.token}));assert.equal(g.participant.name,first.name);assert.equal(g.answered,false);assert(!g.participants&&!g.votes&&!g.invites);
 assert.equal((await request('/guest/vote',{method:'PUT',guest:first.token,body:{choices:[randomUUID()]}})).status,400);
 assert.equal((await request('/meetings/'+m.id+'/confirm',{method:'POST',cookie,body:{slotId:m.slots[0].id}})).status,409);
 // Distinct guests voting concurrently must not overwrite one another.
 const results=await Promise.all([request('/guest/vote',{method:'PUT',guest:first.token,body:{choices:[m.slots[0].id,m.slots[0].id]}}),request('/guest/vote',{method:'PUT',guest:second.token,body:{choices:[]}})]);
 for(const r of results)ok(r);
 let updated=ok(await request('/workspace',{cookie})).meetings[0];assert.equal(Object.keys(updated.votes).length,3);assert.deepEqual(updated.votes[first.participantId],[m.slots[0].id]);assert.deepEqual(updated.votes[second.participantId],[]);
 const rotated=ok(await request('/meetings/'+m.id+'/invites/'+first.participantId+'/rotate',{method:'POST',cookie,body:{}}),201);
 const replacement=rotated.invites.find(i=>i.participantId===first.participantId);
 assert.notEqual(replacement.token,first.token);assert.equal((await request('/guest',{guest:first.token})).status,404);
 first=replacement;assert.deepEqual(ok(await request('/guest',{guest:first.token})).choices,[m.slots[0].id]);
 assert.equal((await request('/meetings/'+m.id+'/invites/'+second.participantId+'/rotate',{method:'POST',cookie:b.cookie,body:{}})).status,404);
 assert.equal((await request('/meetings/'+m.id+'/confirm',{method:'POST',cookie,body:{slotId:m.slots[0].id}})).status,409);
 const revised=ok(await request('/guest/vote',{method:'PUT',guest:second.token,body:{choices:[m.slots[0].id],remember:true}}));assert(revised.answered);
 updated=ok(await request('/workspace',{cookie})).meetings[0];assert.equal(Object.keys(updated.votes).length,3);assert.equal(updated.recurring[second.participantId],true);
 // Both competing confirmations are serialized. Exactly one wins.
 const conf=await Promise.all([request('/meetings/'+m.id+'/confirm',{method:'POST',cookie,body:{slotId:m.slots[0].id}}),request('/meetings/'+m.id+'/confirm',{method:'POST',cookie,body:{slotId:m.slots[0].id}})]);
 assert.deepEqual(conf.map(r=>r.status).sort(),[201,409]);assert.equal(ok(await request('/guest',{guest:first.token})).confirmed.slotId,m.slots[0].id);
 assert.equal((await request('/guest/vote',{method:'PUT',guest:first.token,body:{choices:[]}})).status,409);
 // Repeat a meeting using the same actual company, rather than a duplicate record.
 const repeated=ok(await request('/meetings',{method:'POST',cookie,body:{...plan('Следующая встреча'),groupId:m.groupId,slots:[{date:future(9),start:'19:30',end:'21:00'},{date:future(10),start:'20:00',end:'21:30'}]}}),201);
 assert.equal(repeated.groupId,m.groupId);
 const nextGuest=ok(await request('/guest',{guest:repeated.invites.find(i=>i.name===second.name).token}));
 assert.equal(nextGuest.suggested,true);assert.equal(nextGuest.answered,false);assert.deepEqual(nextGuest.choices,[repeated.slots[0].id]);
 assert.equal(Object.keys(repeated.votes).length,1);assert.equal(ok(await request('/workspace',{cookie})).groups.length,1);
 assert.equal((await request('/meetings',{method:'POST',cookie:b.cookie,body:{...plan('Чужая компания'),groupId:m.groupId}})).status,404);
 ok(await request('/meetings/'+repeated.id,{method:'DELETE',cookie}));assert.equal((await request('/guest',{guest:repeated.invites[0].token})).status,404);
 const fresh=ok(await request('/workspace',{cookie}));assert.equal(fresh.meetings.length,1);assert.equal(fresh.meetings[0].confirmed.slotId,m.slots[0].id);
 ok(await request('/auth/logout',{method:'POST',cookie,body:{}}),201);assert.equal((await request('/workspace',{cookie})).status,401);
});
