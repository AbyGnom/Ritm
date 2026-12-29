const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),{PrismaClient}=require('@prisma/client');
test('expired slot cannot be confirmed even when every guest voted for it',{skip:process.env.RITM_TEST_EXPIRE_FIXTURE!=='1'},async()=>{
 const base=require('./qa-url.cjs')();
 const db=new PrismaClient();
 async function req(path,method='GET',body,cookie,guest){
   const headers={Accept:'application/json'};if(body!==undefined)headers['Content-Type']='application/json';if(cookie)headers.Cookie=cookie;if(guest)headers.Authorization='Guest '+guest;
   const r=await fetch(base+'/api/v1'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
 }
 try{
   const a=await req('/auth/register','POST',{name:'Expiry QA',email:randomUUID()+'@example.test',password:'Disposable-password-42'});assert.equal(a.status,201);
   const date=new Date(Date.now()+3*86400000).toISOString().slice(0,10);
   const v=await req('/meetings','POST',{title:'Expiry fixture',guests:['Guest'],zone:'UTC',slots:[{date,start:'12:00',end:'13:00'},{date,start:'14:00',end:'15:00'}]},a.cookie);
   assert.equal(v.status,201);const m=v.data,[expired,future]=m.slots,p='/meetings/'+m.id;
   assert.equal((await req('/guest/vote','PUT',{choices:[expired.id,future.id]},null,m.invites[0].token)).status,200);
   const past=new Date(Date.now()-86400000);
   // Only the just-created synthetic slot, in a disposable database.
   await db.meetingSlot.update({where:{id:expired.id,meetingId:m.id},data:{startAt:past,endAt:new Date(past.getTime()+3600000),localDate:past.toISOString().slice(0,10)}});
   const edit=await req('/guest/vote','PUT',{choices:[future.id]},null,m.invites[0].token);
   assert.equal(edit.status,200);
   assert.deepEqual(edit.data.choices.sort(),[expired.id,future.id].sort(),'past answers stay in history');
   const r=await req(p+'/confirm','POST',{slotId:expired.id},a.cookie);assert.equal(r.status,409);
   const next=await req(p+'/confirm','POST',{slotId:future.id},a.cookie);assert.equal(next.status,201);assert.equal(next.data.confirmed.slotId,future.id);
   const other=(await req('/meetings','POST',{title:'Closed vote',guests:['Guest'],zone:'UTC',slots:[
     {date,start:'12:00',end:'13:00'},{date,start:'14:00',end:'15:00'}
   ]},a.cookie)).data;
   const expire=slot=>db.meetingSlot.update({where:{id:slot.id,meetingId:other.id},data:{startAt:past}});
   await expire(other.slots[0]);
   const vote=choices=>req('/guest/vote','PUT',{choices},null,other.invites[0].token);
   assert.equal((await vote([other.slots[0].id])).status,409);
   await expire(other.slots[1]);
   assert.equal((await vote([])).status,409);
   assert.equal((await req('/meetings/'+other.id+'/vote','PUT',{choices:[]},a.cookie)).status,409);
   const headers={Authorization:'Share '+other.shareToken,'X-Ritm-Claim':'a'.repeat(64),'Content-Type':'application/json'};
   const share=await (await fetch(base+'/api/v1/share',{headers})).json();
   assert.equal(share.expired,true);assert(!share.participants.some(person=>person.available));
   const claim=await fetch(base+'/api/v1/share/claim',{headers,method:'POST',body:JSON.stringify({participantId:other.invites[0].participantId})});
   assert.equal(claim.status,409);
   assert.equal((await req('/guest','GET',undefined,null,other.invites[0].token)).data.answered,false);
 }finally{await db.$disconnect()}
});
