const assert=require('node:assert/strict');
const {describe,changedVotes}=require('../js/notifications.js');
const m={id:'meeting-1',title:'Вечер Dota 2',hostId:'host',participants:[{id:'host',name:'Я'},{id:'a',name:'Катя'},{id:'b',name:'Дима'}],votes:{host:['slot-1','slot-2']}};
const copy=v=>JSON.parse(JSON.stringify(v));
let before={meetings:[copy(m)]},after=copy(before);
assert.equal(changedVotes({meetings:[]},before).length,0,'new meetings must not simulate votes');
after.meetings[0].votes.a=[];let d=changedVotes(before,after);
assert.equal(d.length,1);assert.equal(d[0].person,'Катя');assert.equal(d[0].answered,2);assert.equal(d[0].updated,false);
assert.equal(changedVotes(after,after).length,0);
let next=copy(after);next.meetings[0].votes.a=['slot-1'];next.meetings[0].votes.b=['slot-1'];d=changedVotes(after,next);
assert.equal(d.length,2);assert.equal(d[0].updated,true);assert.equal(d[1].answered,3);
assert.equal(describe('vote.received',d[1]).meta,'Все участники ответили');
let reorder=copy(next);reorder.meetings[0].votes.host=['slot-2','slot-1'];assert.equal(changedVotes(next,reorder).length,0);
let fake=copy(next);fake.meetings[0].example=true;fake.meetings[0].votes.a=[];assert.equal(changedVotes(next,fake).length,0);
assert.equal(describe('vote.received',{...d[0],href:'javascript:alert(1)'}).href,undefined);
assert.equal(describe('vote.saved',{meeting:'X',local:false}).meta,'Передайте ссылку с ответом организатору');
assert.equal(describe('meeting.created',{meeting:'X',total:3}).title,'Встреча создана');
console.log('PASS notifications: real new/edited/empty ballots, duplicates, completed count, demo suppression and local links');

for(const title of ['Аккаунт подключён','Профиль сохранён','Вы вступили в компанию','Ссылка обновлена']){
 const confirmation=describe('success',{title});
 assert.deepEqual([confirmation.tone,confirmation.icon,confirmation.title],['success','check',title]);
}
assert.deepEqual([describe('info').tone,describe('info').icon],['neutral','info']);
assert.deepEqual([describe('warning').tone,describe('warning').icon],['warning','alert']);
assert.deepEqual([describe('error').tone,describe('error').icon],['error','alert']);
assert.equal(describe('meeting.access-approved').tone,'success');
assert.equal(describe('meeting.access-request').tone,'neutral');
assert.equal(describe('chat.message').tone,'neutral');
const message=describe('meeting.message',{meeting:'Кино',person:'Катя',body:'Иду!',href:'#results/meeting-1/chat'});
assert.equal(message.href,'#results/meeting-1/chat');
assert.equal(message.body,'Катя: Иду!');
assert.equal(message.meta,'Кино');
assert(!describe('meeting.message',{href:'#results/meeting-1/chat/other'}).href);
assert.equal(describe('chat.announcement').tone,'neutral');
assert.equal(describe('meeting.deleted').tone,'success');
console.log('PASS notifications: distinct success, neutral, warning and error semantics');
