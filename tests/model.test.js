const assert = require('node:assert/strict');
const M = require('../js/model.js');
const date=M.datePlus(M.today(),5);
const base={title:'Вечер Dota',host:'Илья',group:'Друзья',guests:['Аня','Дима'],slots:[{date,start:'18:00',end:'19:30'},{date,start:'20:00',end:'21:30'},{date:M.datePlus(date,1),start:'20:00',end:'21:30'}]};
let tests=0;
function test(name,fn){fn();tests++;console.log('PASS',name)}
test('initial, unanimous result, confirmation',()=>{
 let m=M.makeMeeting(base);let [a,b,c]=m.slots;let [,p,q]=m.participants;
 assert.equal(M.rank(m).answered,1);assert.throws(()=>M.confirm(m,b.id));
 M.respond(m,p.id,[a.id,b.id]); M.respond(m,q.id,[b.id,c.id]);
 assert.equal(M.rank(m).best.id,b.id);assert.equal(M.rank(m).best.unanimous,true);
 M.confirm(m,b.id);assert.equal(m.confirmed.slotId,b.id);assert.throws(()=>M.respond(m,p.id,[]))
});
test('partial, no false unanimity, explicit confirmation',()=>{
 let m=M.makeMeeting(base);let [a,b]=m.slots;let [,p,q]=m.participants;
 M.respond(m,p.id,[a.id]);M.respond(m,q.id,[b.id]);
 assert.equal(M.rank(m).best.count,2);assert.equal(M.rank(m).best.unanimous,false);
 assert.throws(()=>M.confirm(m,a.id));M.confirm(m,a.id,true)
});
test('none available counts as actual answer and can edit',()=>{
 let m=M.makeMeeting(base);let [,p,q]=m.participants;M.respond(m,p.id,[]);M.respond(m,q.id,[]);
 assert.equal(M.rank(m).answered,3);assert.equal(M.rank(m).best.count,1);
 M.respond(m,p.id,[m.slots[0].id]);assert.equal(M.rank(m).best.count,2)
});
test('invite can be decoded in independent browser, ballot import and validation',()=>{
 let m=M.makeMeeting(base);let m2=M.validateInvite(M.decode(M.encode(M.publicMeeting(m))));
 assert.equal(m2.title,base.title);assert.deepEqual(m2.votes,{});assert.equal(m2.slots.length,3);
 let p=m2.participants[1];let b=M.decode(M.encode(M.ballot(m2,p.id,[m2.slots[1].id],true)));
 M.importBallot(m,b);assert.equal(M.rank(m).answered,2);
 assert.throws(()=>M.importBallot(m,{...b,meetingId:'other'}));assert.throws(()=>M.importBallot(m,{...b,choices:['bad']}));assert.throws(()=>M.importBallot(m,{...b,participantId:m.hostId}));assert.throws(()=>M.decode('bad!'))
});
test('remember recurring preferences without automatically voting',()=>{
 let state=M.empty();let m=M.makeMeeting(base);state.meetings.push(m);let g=M.remember(state,m);
 let [,p,q]=m.participants;let [,b]=m.slots;
 M.respond(m,p.id,[b.id],true);M.updatePreference(state,m,p.id);
 M.respond(m,q.id,[b.id]);M.confirm(m,b.id);M.remember(state,m);
 let repeat=M.repeat(g);assert.equal(repeat[0].date,M.datePlus(date,7));
 let m2=M.makeMeeting({...base,groupId:g.id,slots:repeat});M.applyPreferences(m2,g);
 assert.equal(M.rank(m2).answered,1);assert.deepEqual(m2.suggestions[m2.participants[1].id],[m2.slots[1].id]);assert.equal(m2.suggestions[m2.participants[2].id],undefined);
 const invite=M.validateInvite(M.publicMeeting(m2));assert.deepEqual(invite.suggestions[m2.participants[1].id],[m2.slots[1].id]);
 M.respond(m2,m2.participants[1].id,[],false);M.updatePreference(state,m2,m2.participants[1].id);
 assert.equal(Object.keys(g.preferences).length,0)
});
test('invalid inputs',()=>{
 assert.throws(()=>M.makeMeeting({...base,guests:[]}));assert.throws(()=>M.makeMeeting({...base,guests:['Аня','аня']}));assert.throws(()=>M.makeMeeting({...base,guests:['илья']}));assert.throws(()=>M.makeMeeting({...base,slots:[{date,start:'20:00',end:'19:00'}]})); assert.throws(()=>M.makeMeeting({...base,slots:[base.slots[0],base.slots[0]]}));assert.throws(()=>M.makeMeeting({...base,slots:[{date:'2020-01-01',start:'18:00',end:'19:00'}]}))
});
test('storage, demo is idempotent',()=>{let data={};let storage={setItem:(k,v)=>data[k]=v,getItem:k=>data[k]};let s=M.empty();M.seed(s);M.seed(s);assert.equal(s.meetings.length,1);M.write(storage,s);assert.equal(M.rank(M.read(storage).meetings[0]).best.count,4)});
test('weekend keeps edits, skips duplicates and respects the limit',()=>{
 const original=[{...base.slots[0],preferred:true}],added=M.weekendSlots(original,'2030-01-04');
 assert.equal(added.length,4);assert.deepEqual(added[0],original[0]);assert.equal(added[3].date,'2030-01-06');
 assert.deepEqual(M.weekendSlots(added,'2030-01-04'),added);
 assert.throws(()=>M.weekendSlots(Array(11).fill(original[0]),'2030-01-04'),/12/);
});
test('past choices cannot be confirmed, server timestamps take priority',()=>{
 const m=M.seed(M.empty()).meetings[0];
 m.slots.forEach(s=>s.date='2001-01-01');
 assert(M.expired(m));assert.throws(()=>M.respond(m,m.hostId,[]),/прошли/);assert.throws(()=>M.confirm(m,M.rank(m).best.id),/прошло/);
 m.slots[0].startAt='2099-01-01T00:00:00Z';assert(!M.expired(m));
 assert(!M.upcoming(m.slots[0],Date.parse(m.slots[0].startAt)));
});
test('quick dates include the current weekend only while there is future time',()=>{
 const at=t=>M.quickSlots('weekend',new Date(t));
 assert.deepEqual(at('2030-01-05T19:00').map(s=>s.start),['20:00','17:00']);
 assert.deepEqual(at('2030-01-06T16:00').map(s=>s.date),['2030-01-06']);
 assert.equal(at('2030-01-06T17:00')[0].date,'2030-01-12');
 assert.equal(M.quickSlots('evening',new Date('2030-12-31T20:01'))[0].date,'2031-01-01');
});
console.log(tests+' tests passed');
