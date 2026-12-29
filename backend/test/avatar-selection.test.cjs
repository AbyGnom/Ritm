
const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
if(process.env.RITM_ALLOW_E2E!=='1'||!/^\/ritm_qa_[a-f0-9]{8}$/.test(new URL(process.env.DATABASE_URL).pathname))throw Error('Use an isolated QA DB.');
const base=process.env.TEST_BASE_URL||'http://127.0.0.1:3101';if(!['127.0.0.1','localhost','::1'].includes(new URL(base).hostname))throw Error('Local QA API only.');
async function req(path,{method='GET',body,cookie}={}){const h={Accept:'application/json'};if(body!==undefined)h['Content-Type']='application/json';if(cookie)h.Cookie=cookie;const r=await fetch(base+'/api/v1'+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}}
function ok(r,status=200){assert.equal(r.status,status,JSON.stringify(r.data));return r.data}
async function account(name){const r=await req('/auth/register',{method:'POST',body:{name,email:randomUUID()+'@example.test',password:'Disposable-password-42'}});ok(r,201);return {cookie:r.cookie,id:r.data.user.id}}
const post=(path,cookie,body)=>req(path,{method:'POST',cookie,body}),put=(path,cookie,body)=>req(path,{method:'PUT',cookie,body});
test('four allowed avatar IDs, account persistence and company membership visibility',async()=>{
 const owner=await account('Avatar owner'),friend=await account('Avatar friend'),stranger=await account('Avatar stranger');
 assert.equal(ok(await req('/auth/me',{cookie:owner.cookie})).user.avatarId,null);
 assert.equal((await put('/profile/avatar',null,{avatarId:'01'})).status,401);
 assert.equal((await put('/profile/avatar',owner.cookie,{avatarId:'99'})).status,400);
 assert.equal((await put('/profile/avatar',owner.cookie,{avatarId:'01',id:friend.id})).status,400);
 for(const id of ['01','02','03','04'])assert.equal(ok(await put('/profile/avatar',owner.cookie,{avatarId:id})).user.avatarId,id);
 const updated=ok(await put('/profile',owner.cookie,{bio:'QA',platforms:['discord']}));assert.equal(updated.user.avatarId,'04');
 const date=new Date(Date.now()+4*86400000).toISOString().slice(0,10),m=ok(await post('/meetings',owner.cookie,{title:'Avatar QA',group:'Avatar '+randomUUID().slice(0,8),guests:['Friend'],zone:'UTC',slots:[{date,start:'19:30',end:'21:00'}]}),201);
 let ws=ok(await req('/workspace',{cookie:owner.cookie})),g=ws.groups.find(g=>g.id===m.groupId);assert.equal(g.members.find(p=>p.role==='owner').avatarId,'04');assert.equal(g.members.find(p=>p.name==='Friend').avatarId,null);
 const member=g.members.find(p=>p.name==='Friend');const link=ok(await post('/companies/'+g.id+'/members/'+member.id+'/invite',owner.cookie,{}),201);
 ok(await post('/companies/join',friend.cookie,{token:link.token}),201);ok(await put('/profile/avatar',friend.cookie,{avatarId:'03'}));
 ws=ok(await req('/workspace',{cookie:owner.cookie}));g=ws.groups.find(g=>g.id===m.groupId);assert.equal(g.members.find(p=>p.name==='Friend').avatarId,'03');
 assert.equal(ok(await req('/workspace',{cookie:stranger.cookie})).groups.length,0);
 assert.equal(ok(await put('/profile/avatar',owner.cookie,{avatarId:null})).user.avatarId,null);
 assert.equal(ok(await req('/auth/me',{cookie:friend.cookie})).user.avatarId,'03');
});
