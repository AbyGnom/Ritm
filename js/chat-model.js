/* Local-only adapter. Each message has its own key, so parallel sends in two
   same-origin tabs cannot overwrite one another or the meeting state. */
(function(root){
 'use strict';
 const PREFIX='ritm.chat.v1:',MAX_LENGTH=2000;
 const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(id);
 const memberKey=name=>'name:'+String(name).normalize('NFC').trim().toLocaleLowerCase('ru');
 function members(group){return [group.host,...group.guests].map((name,index)=>({key:memberKey(name),name,index}))}
 function prefix(groupId){if(!validId(groupId))throw Error('Компания не найдена.');return PREFIX+groupId+':'}
 function uniqueId(){return globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2)}
 function read(storage,groupId){
  const base=prefix(groupId),messages=[];
  for(let i=0;i<storage.length;i++){
   const k=storage.key(i);if(!k?.startsWith(base))continue;
   try{
    const m=JSON.parse(storage.getItem(k));
    if(m?.v===1&&m.groupId===groupId&&validId(m.id)&&k===base+m.id&&typeof m.author==='string'&&m.author.length<=40&&m.authorKey===memberKey(m.author)&&((!m.kind||m.kind==='text'||m.kind==='announcement')&&typeof m.text==='string'&&m.text.trim()&&m.text.length<=MAX_LENGTH||m.kind==='poll'&&validId(m.meetingId)&&typeof m.title==='string'&&m.title.trim()&&m.title.length<=100)&&Number.isFinite(m.at)&&Math.abs(m.at)<=8640000000000000)messages.push(m);
   }catch{}
  }
  return messages.sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
 }
 function create(storage,group,authorKey,content){
  const base=prefix(group.id),author=members(group).find(m=>m.key===authorKey);
  if(!author)throw Error('Выберите участника компании.');
  const m={v:1,id:uniqueId(),groupId:group.id,author:author.name,authorKey:author.key,at:Date.now(),...content};
  storage.setItem(base+m.id,JSON.stringify(m));
  return m;
 }
 function send(storage,group,authorKey,raw,kind='text'){
  if(kind!=='text'&&kind!=='announcement')throw Error('Неизвестный тип сообщения.');
  const text=String(raw??'').trim();
  if(!text)throw Error('Введите сообщение.');
  if(text.length>MAX_LENGTH)throw Error('Сообщение не должно быть длиннее '+MAX_LENGTH+' символов.');
  return create(storage,group,authorKey,{kind,text});
 }
 function sharePoll(storage,group,authorKey,meeting){
  if(!meeting||!validId(meeting.id)||meeting.groupId!==group.id||!group.meetingIds.includes(meeting.id))throw Error('Эта встреча не относится к компании.');
  const title=String(meeting.title??'').trim().slice(0,100);
  if(!title)throw Error('Встреча не найдена.');
  return create(storage,group,authorKey,{kind:'poll',meetingId:meeting.id,title});
 }
 const api={PREFIX,MAX_LENGTH,members,memberKey,prefix,read,send,sharePoll};
 root.RitmChatModel=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
