const {test}=require('node:test'),assert=require('node:assert/strict'),{randomBytes,randomUUID}=require('node:crypto');
const base=require('./qa-url.cjs')();
const key=()=>randomBytes(32).toString('hex');
async function req(path,{method='GET',body,cookie,guest,share,k}={}){const headers={Accept:'application/json'};if(body!==undefined)headers['Content-Type']='application/json';if(cookie)headers.Cookie=cookie;if(guest)headers.Authorization='Guest '+guest;if(share){headers.Authorization='Share '+share;if(k)headers['X-Ritm-Claim']=k}const r=await fetch(base+'/api/v1'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}}
function ok(r,status=200){assert.equal(r.status,status,JSON.stringify(r.data));return r.data}
async function account(n){let r=await req('/auth/register',{method:'POST',body:{email:randomUUID()+'@example.test',password:'Disposable-password-42',name:n}});ok(r,201);return r.cookie}
const date=new Date(Date.now()+4*86400000).toISOString().slice(0,10);
function plan(n,title='Shared link test'){return {title,group:'Company '+randomUUID().slice(0,8),note:'',zone:'Europe/Moscow',guests:Array.from({length:n},(_,i)=>'Гость '+(i+1)),slots:[{date,start:'19:30',end:'21:00'},{date,start:'21:30',end:'22:30'}]}}
const claim=(share,k,participantId)=>req('/share/claim',{method:'POST',share,k,body:{participantId}});
const view=(share,k)=>req('/share',{share,k});
const ballot=(guest,choices)=>req('/guest/vote',{method:'PUT',guest,body:{choices}});
test('one link, 30 guests, no impersonation by an already claimed name, aggregate results, reset and rotation',async()=>{
 const cookie=await account('Организатор'),foreign=await account('Другой человек');
 const m=ok(await req('/meetings',{method:'POST',cookie,body:plan(30)}),201);assert.equal(m.participants.length,31);assert.equal(m.invites.length,30);assert(m.shareToken);assert(!JSON.stringify(m).includes('claimHash'));let share=m.shareToken;
 const keys=Array.from({length:30},key),people=m.participants.filter(p=>p.id!==m.hostId),first=people[0],second=people[1];
 const fresh=ok(await view(share,keys[0]));assert.equal(fresh.participants.length,30);assert.equal(fresh.kind,'choose');assert.equal(fresh.answered,1);assert(!('votes' in fresh)&&!('invites' in fresh)&&!('guestToken' in fresh));assert(!JSON.stringify(fresh).includes(m.invites[0].token));
 assert.equal((await view(share,'bad')).status,400);assert.equal((await view(share.slice(0,-2)+'xx',key())).status,404);assert.equal((await view(m.invites[0].token,keys[0])).status,404);assert.equal((await req('/guest',{guest:share})).status,404);
 assert.equal((await claim(share,key(),m.hostId)).status,404);
 // Simultaneous claims of one name: exactly one succeeds, loser gets a useful conflict.
 const race=await Promise.all([claim(share,keys[0],first.id),claim(share,keys[1],first.id)]);assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);const winner=race.findIndex(r=>r.status===201),loser=1-winner;const firstToken=race[winner].data.guestToken;
 assert.equal(ok(await claim(share,keys[winner],first.id),201).guestToken,firstToken);assert.equal((await claim(share,keys[winner],second.id)).status,409);assert.equal(ok(await view(share,keys[winner])).guestToken,firstToken);assert.equal(ok(await view(share,key())).participants.find(p=>p.id===first.id).available,false);
 const secondToken=ok(await claim(share,keys[loser],second.id),201).guestToken;
 // A personal invite that previously answered cannot be claimed from shared link.
 const old=m.invites.find(i=>i.participantId===people[2].id);ok(await ballot(old.token,[m.slots[0].id]));assert.equal((await claim(share,keys[2],people[2].id)).status,409);
 assert.equal(ok(await req('/guest',{guest:firstToken})).results,null);
 const saved=ok(await ballot(firstToken,[m.slots[0].id]));assert.deepEqual(saved.results,{answered:3,total:31,complete:false,slots:[{id:m.slots[0].id,count:3},{id:m.slots[1].id,count:1}]});assert(!saved.votes&&!saved.participants&&!saved.invites);assert(!JSON.stringify(saved).includes(second.name));
 // Foreign organizer cannot rotate, clear the response or modify the meeting.
 assert.equal((await req('/meetings/'+m.id+'/share/rotate',{method:'POST',cookie:foreign,body:{}})).status,404);assert.equal((await req('/meetings/'+m.id+'/invites/'+first.id+'/reset',{method:'POST',cookie:foreign,body:{clearResponse:true}})).status,404);
 const update=ok(await req('/meetings/'+m.id+'/share/rotate',{method:'POST',cookie,body:{}}),201);assert.notEqual(update.shareToken,share);assert.equal((await view(share,keys[winner])).status,404);share=update.shareToken;assert.equal(ok(await view(share,keys[winner])).guestToken,firstToken);assert.deepEqual(ok(await req('/guest',{guest:firstToken})).choices,[m.slots[0].id]);
 assert.equal((await req('/meetings/'+m.id+'/invites/'+first.id+'/reset',{method:'POST',cookie,body:{}})).status,400);
 const reset=ok(await req('/meetings/'+m.id+'/invites/'+first.id+'/reset',{method:'POST',cookie,body:{clearResponse:true}}),201);assert.equal(Object.hasOwn(reset.votes,first.id),false);assert.equal((await req('/guest',{guest:firstToken})).status,404);assert.equal(ok(await view(share,keys[winner])).kind,'choose');const replacement=ok(await claim(share,keys[winner],first.id),201).guestToken;assert.notEqual(replacement,firstToken);
 // Claim and vote through the one shared URL for every other free participant.
 const results=await Promise.all(people.slice(3).map((p,i)=>claim(share,keys[i+3],p.id)));const tokens=results.map(r=>ok(r,201).guestToken);const all=[replacement,secondToken,...tokens];assert.equal(all.length,29);
 const answers=await Promise.all(all.map(t=>ballot(t,[m.slots[0].id])));answers.forEach(r=>ok(r));const done=ok(await req('/workspace',{cookie})).meetings.find(x=>x.id===m.id);assert.equal(Object.keys(done.votes).length,31);
 const final=ok(await req('/meetings/'+m.id+'/confirm',{method:'POST',cookie,body:{slotId:m.slots[0].id}}),201);assert.equal(final.confirmed.slotId,m.slots[0].id);const guest=ok(await req('/guest',{guest:replacement}));assert.equal(guest.results.answered,31);assert.equal(guest.results.slots[0].count,31);assert.equal(guest.confirmed.slotId,m.slots[0].id);assert.equal((await ballot(replacement,[])).status,409);assert.equal(ok(await view(share,key())).confirmed.id,m.slots[0].id);
 assert.equal((await req('/meetings/'+m.id+'/invites/'+first.id+'/reset',{method:'POST',cookie,body:{clearResponse:true}})).status,409);
 ok(await req('/meetings/'+m.id,{method:'DELETE',cookie}));assert.equal((await view(share,key())).status,404);assert.equal((await req('/guest',{guest:replacement})).status,404);
 const large=ok(await req('/meetings',{method:'POST',cookie,body:plan(50,'50 guests')}),201);assert.equal(large.participants.length,51);assert.equal(ok(await view(large.shareToken,key())).participants.length,50);assert.equal((await req('/meetings',{method:'POST',cookie,body:plan(51)})).status,400);
});

test('meeting messages stay in one room and require a current participant',async()=>{
 const cookie=await account('Оля'),other=await account('Артём');
 const make=async group=>ok(await req('/meetings',{cookie,method:'POST',body:{...plan(2),group}}),201);
 const m=await make(''),second=await make('Кино'),guest=m.invites[0].token;
 const chat='/meetings/'+m.id+'/chat';
 const send=(who,body)=>req(chat,{...who,method:'POST',body:{body}});
 assert.equal((await send({cookie},'  ')).status,400);
 assert.equal((await send({cookie:other},'Нет')).status,404);
 assert.equal((await req(chat,{guest:second.invites[0].token})).status,404);
 ok(await send({cookie},'Встречаемся у входа'),201);
 ok(await send({guest},'Буду'),201);
 const rows=ok(await req(chat,{cookie})).messages;
 assert.deepEqual(rows.map(m=>m.mine),[true,false]);
 assert.equal(rows[1].name,m.invites[0].name);
 const counts=async()=>ok(await req('/workspace',{cookie})).meetings.find(item=>item.id===m.id).chatUnread;
 const mark=through=>req(chat+'/read',{method:'PUT',cookie,body:{through}});
 const notices=async()=>ok(await req('/notifications',{cookie})).items.filter(n=>n.kind==='meeting.message'&&!n.read);
 assert.equal(await counts(),1);
 assert.equal((await notices()).length,1);
 assert.equal((await notices())[0].payload.href,'#results/'+m.id+'/chat');
 assert.equal(ok(await req(chat+'?summary=1',{guest})).count,1);
 ok(await send({guest},'Второе сообщение'),201);
 ok(await mark(rows[1].id));
 assert.equal(await counts(),1);
 assert.equal((await notices()).length,1);
 const latest=ok(await req(chat,{cookie})).messages.at(-1);
 ok(await mark(latest.id));ok(await mark(rows[0].id));
 assert.equal(await counts(),0);
 assert.equal((await notices()).length,0);
 assert.equal((await mark(2147483647)).status,404);
 assert.equal(ok(await req(chat+'?before='+rows[1].id,{guest})).messages.length,1);
 assert.equal(ok(await req('/meetings/'+second.id+'/chat',{cookie})).messages.length,0);
 ok(await req('/meetings/'+m.id+'/invites/'+m.invites[0].participantId+'/rotate',{cookie,method:'POST',body:{}}),201);
 assert.equal((await req(chat,{guest})).status,404);
});
