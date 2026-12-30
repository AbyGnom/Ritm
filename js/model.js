/* Чистая модель: её можно заменить HTTP-адаптером, не переписывая интерфейс. */
(function(root){
  'use strict';
  const KEY='ritm.mvp.v1';
  const id=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  const isId=v=>typeof v==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(v);
  const clean=(v,n=100)=>String(v??'').trim().slice(0,n);
  const dayString=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  const datePlus=(date,n)=>{let d=new Date(date+'T12:00:00'); d.setDate(d.getDate()+n);return dayString(d)};
  const today=()=>dayString(new Date());
  const zone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
  const goodDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00'))&&dayString(new Date(d+'T12:00:00'))===d;
  const goodTime=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  const pattern=s=>new Date(s.date+'T12:00:00').getDay()+'|'+s.start+'|'+s.end;
  const sortSlots=a=>a.slice().sort((x,y)=>(x.date+x.start+x.end).localeCompare(y.date+y.start+y.end));
  const encode=data=>{const bytes=new TextEncoder().encode(JSON.stringify(data));return btoa(Array.from(bytes,b=>String.fromCharCode(b)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
  function decode(token){
    if(typeof token!=='string'||token.length>24000||!/^[A-Za-z0-9_-]+$/.test(token))throw Error('Ссылка повреждена.');
    try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(token.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))))}
    catch(e){throw Error('Не удалось прочитать ссылку. Проверьте её целиком.')}
  }
  function validateSlots(raw){
    if(!Array.isArray(raw)||raw.length<1||raw.length>12)throw Error('Добавьте от 1 до 12 вариантов времени.');
    const seen=new Set(), ids=new Set();
    return sortSlots(raw.map(s=>{
      if(!s||!goodDate(s.date)||!goodTime(s.start)||!goodTime(s.end)||s.start>=s.end)throw Error('Укажите корректные даты и время окончания позже начала.');
      const key=s.date+' '+s.start+' '+s.end;if(seen.has(key))throw Error('Одинаковые варианты времени не нужны.');seen.add(key);
      const sid=s.id||id();if(!isId(sid)||ids.has(sid))throw Error('Некорректный вариант времени.');ids.add(sid);
      return {id:sid,date:s.date,start:s.start,end:s.end}
    }))
  }
  function names(raw){const list=(Array.isArray(raw)?raw:[]).map(x=>clean(x,40)).filter(Boolean);if(list.length<1||list.length>15)throw Error('Укажите от 1 до 15 гостей.');if(new Set(list.map(x=>x.toLowerCase())).size!==list.length)throw Error('Имена гостей должны отличаться.');return list}
  const upcoming=(s,now=Date.now())=>Date.parse(s.startAt||s.date+'T'+s.start)>now;
  const expired=m=>!m.confirmed&&(m.expired===true||!m.slots.some(s=>upcoming(s)));
  function quickSlots(period,now=new Date()){
    const day=dayString(now),weekend=period==='weekend';
    const offset=weekend?(now.getDay()===0?-1:6-now.getDay()):0;
    const schedule=weekend?[[0,18],[0,20],[1,17],[7,18],[7,20],[8,17]]:[[0,20],[1,20],[2,20],[3,20]];
    const slots=[];
    for(const [delta,hour] of schedule){
      if(weekend&&delta===7&&slots.length)break;
      const slot={date:datePlus(day,offset+delta),start:hour+':00',end:(hour+1)+':30'};
      if(upcoming(slot,+now))slots.push(slot);
      if(slots.length===3)break;
    }
    return slots;
  }
  function weekendSlots(slots,from=today()){
    const sat=datePlus(from,(6-new Date(from+'T12:00:00').getDay()+7)%7||7);
    const candidates=[{date:sat,start:'18:00',end:'19:30'},{date:sat,start:'20:00',end:'21:30'},{date:datePlus(sat,1),start:'19:30',end:'21:00'}];
    const additions=candidates.filter(c=>!slots.some(s=>s.date===c.date&&s.start===c.start&&s.end===c.end));
    if(slots.length+additions.length>12)throw Error('Для выходных нужно ещё мест: '+additions.length+'. Всего можно добавить 12 вариантов.');
    return slots.concat(additions)
  }
  function makeMeeting(data){
    const title=clean(data.title,100), host=clean(data.host,40), group=clean(data.group,60), note=clean(data.note,300);
    if(!title||!host)throw Error('Введите название встречи и своё имя.');
    const guests=names(data.guests);if(guests.some(g=>g.toLowerCase()===host.toLowerCase()))throw Error('Не добавляйте себя в список гостей.');
    const slots=validateSlots(data.slots);if(slots.some(s=>!upcoming(s)))throw Error('Выберите время начала в будущем.');
    const hostId=id();
    return {id:id(),title,host,hostId,group,note,zone:zone(),groupId:data.groupId||null,participants:[{id:hostId,name:host},...guests.map(name=>({id:id(),name}))],slots,createdAt:new Date().toISOString(),votes:{[hostId]:slots.map(s=>s.id)},recurring:{},suggestions:{},confirmed:null}
  }
  function publicMeeting(m){return {v:1,id:m.id,title:m.title,host:m.host,hostId:m.hostId,group:m.group,note:m.note,zone:m.zone,participants:m.participants,slots:m.slots,suggestions:m.suggestions||{}}}
  function validateInvite(raw) {
    if(!raw||raw.v!==1||!isId(raw.id)||!isId(raw.hostId)||!Array.isArray(raw.participants)||raw.participants.length<2||raw.participants.length>16)throw Error('Приглашение недействительно.');
    const people=raw.participants.map(p=>{if(!p||!isId(p.id)||!clean(p.name,40))throw Error('Некорректный участник.');return {id:p.id,name:clean(p.name,40)}});
    if(new Set(people.map(p=>p.id)).size!==people.length||!people.some(p=>p.id===raw.hostId))throw Error('Некорректный список участников.');
    const title=clean(raw.title,100),host=clean(raw.host,40);if(!title||!host)throw Error('Приглашение повреждено.');
    if(!Array.isArray(raw.slots)||raw.slots.some(s=>!s||!isId(s.id)))throw Error('Приглашение повреждено.');
    const slots=validateSlots(raw.slots),suggestions={};
    for(const p of people){
      const ids=raw.suggestions?.[p.id];
      if(Array.isArray(ids))suggestions[p.id]=ids.filter(id=>slots.some(s=>s.id===id))
    }
    return {id:raw.id,title,host,hostId:raw.hostId,group:clean(raw.group,60),note:clean(raw.note,300),zone:clean(raw.zone,70)||'UTC',participants:people,slots,suggestions,votes:{},confirmed:null}
  }
  const empty=()=>({meetings:[],groups:[],guestVotes:{},readOnly:false});
  function read(storage){
    try{const saved=JSON.parse(storage.getItem(KEY)||'null');return saved&&Array.isArray(saved.meetings)&&Array.isArray(saved.groups)&&saved.guestVotes&&typeof saved.guestVotes==='object'?saved:empty()}
    catch(e){return empty()}
  }
  function write(storage,state){storage.setItem(KEY,JSON.stringify(state))}
  function respond(m,participantId,slotIds,rememberPreference){
    if(!m.participants.some(p=>p.id===participantId)||!Array.isArray(slotIds)||slotIds.some(s=>!m.slots.some(t=>t.id===s)))throw Error('Ответ не соответствует приглашению.');
    if(m.confirmed)throw Error('Встреча уже подтверждена.');
    if(expired(m))throw Error('Все варианты времени прошли.');
    m.votes[participantId]=[...new Set(slotIds)];
    if(typeof rememberPreference==='boolean'){
      m.recurring ||= {};
      m.recurring[participantId]=rememberPreference
    }
    return m
  }
  function rank(m){
    const total=m.participants.length;
    const answered=m.participants.filter(p=>Object.hasOwn(m.votes,p.id)).length;
    const slots=m.slots.map(s=>{
      const yes=m.participants.filter(p=>m.votes[p.id]?.includes(s.id));
      const no=m.participants.filter(p=>Object.hasOwn(m.votes,p.id)&&!m.votes[p.id].includes(s.id));
      const waiting=m.participants.filter(p=>!Object.hasOwn(m.votes,p.id));
      return {...s,yes,no,waiting,count:yes.length,total,unanimous:yes.length===total}
    }).sort((a,b)=>b.count-a.count||(a.date+a.start).localeCompare(b.date+b.start));
    return {slots,total,answered,complete:answered===total,best:slots[0]}
  }
  function ballot(m,participantId,choices,rememberPreference=false){return {v:1,meetingId:m.id,participantId,choices:[...new Set(choices)],remember:!!rememberPreference}}
  function importBallot(m,b){
    if(!b||b.v!==1||b.meetingId!==m.id||b.participantId===m.hostId)throw Error('Это не ответ гостя на данную встречу.');
    return respond(m,b.participantId,b.choices,!!b.remember)
  }
  function confirm(m,slotId,allowPartial=false){
    if(m.confirmed)throw Error('Встреча уже подтверждена.');
    const result=rank(m),slot=result.slots.find(s=>s.id===slotId);
    if(!result.complete)throw Error('Сначала дождитесь всех ответов.');
    if(!slot||!slot.count)throw Error('Этот вариант никому не подходит.');
    if(!upcoming(slot))throw Error('Время начала уже прошло. Выберите другой вариант.');
    if(!slot.unanimous&&!allowPartial)throw Error('Не все участники свободны.');
    m.confirmed={slotId,at:new Date().toISOString()};return m
  }
  function remember(state,m){
    if(!m.group)return;
    const guestNames=m.participants.filter(p=>p.id!==m.hostId).map(p=>p.name);
    let g=state.groups.find(x=>x.id===m.groupId) || state.groups.find(x=>x.name.toLowerCase()===m.group.toLowerCase());
    if(!g){g={id:id(),name:m.group,host:m.host,guests:guestNames,meetingIds:[],template:[],preferences:{}};state.groups.push(g)}
    Object.assign(g,{name:m.group,host:m.host,guests:[...new Map([...g.guests,...guestNames].map(n=>[n.normalize('NFC').trim().toLowerCase(),n])).values()]});m.groupId=g.id;
    if(!g.meetingIds.includes(m.id))g.meetingIds.push(m.id);
    // Расписание запоминается как шаблон, но не превращается в голос гостя.
    if(!g.template.length||m.confirmed)g.template=m.slots.map(({date,start,end,id})=>({date,start,end,preferred:id===m.confirmed?.slotId}));
    if(m.confirmed)g.lastTitle=m.title;
    return g
  }
  function addCompanyGuest(state,groupId,rawName,meetingId=null){
    const g=state.groups.find(x=>x.id===groupId),name=String(rawName??'').trim(),key=v=>String(v).normalize('NFC').trim().toLowerCase();
    if(!g)throw Error('Компания не найдена.');
    if(!name||name.length>40)throw Error('Укажите имя до 40 символов.');
    if([g.host,...g.guests].some(n=>key(n)===key(name)))throw Error('Участник с таким именем уже есть в компании.');
    if(g.guests.length>=15)throw Error('В демонстрационной компании уже 15 гостей.');
    const m=meetingId?state.meetings.find(x=>x.id===meetingId&&x.groupId===g.id):null;
    if(meetingId&&(!m||m.confirmed||expired(m)))throw Error('Голосование уже закрыто. Обновите страницу.');
    if(m&&(m.participants.length>=16||m.participants.some(p=>key(p.name)===key(name))))throw Error('Нельзя добавить этого участника к встрече.');
    g.guests.push(name);
    if(m)m.participants.push({id:id(),name});
    return {name,meetingId:m?.id||null};
  }
  function updatePreference(state,m,participantId){
    const g=state.groups.find(x=>x.id===m.groupId);
    const p=m.participants.find(x=>x.id===participantId);
    if(!g||!p||!Object.hasOwn(m.recurring||{},participantId))return;
    g.preferences ||= Object.create(null);
    const key='name:'+p.name.toLowerCase();
    // Отказ сохраняется как отсутствие подсказки, а не как постоянное «занят».
    if(!m.recurring[participantId])delete g.preferences[key];
    else g.preferences[key]=m.slots.filter(s=>m.votes[participantId]?.includes(s.id)).map(pattern)
  }
  function applyPreferences(m,g){
    if(!g)return m;
    for(const p of m.participants){
      if(p.id===m.hostId)continue;
      const prefs=g.preferences&&Object.hasOwn(g.preferences,'name:'+p.name.toLowerCase())?g.preferences['name:'+p.name.toLowerCase()]:null;
      if(prefs)m.suggestions[p.id]=m.slots.filter(s=>prefs.includes(pattern(s))).map(s=>s.id)
    }
    return m
  }
  function repeat(g){
    let slots=g.template||[];
    if(!slots.length)return [];
    const start=sortSlots(slots)[0].date;
    let delta=7;while(datePlus(start,delta)<=today())delta+=7;
    return slots.map(s=>({date:datePlus(s.date,delta),start:s.start,end:s.end,preferred:!!s.preferred}))
  }
  function seed(state){
    if(state.meetings.some(m=>m.example))return state;
    let tomorrow=datePlus(today(),1);while(new Date(tomorrow+'T12:00:00').getDay()!==5)tomorrow=datePlus(tomorrow,1);const next=datePlus(tomorrow,1);
    const m=makeMeeting({title:'Вечер Dota 2',host:'Артём',group:'Пати на вечер',guests:['Катя','Мария','Дима'],slots:[{date:tomorrow,start:'18:00',end:'19:30'},{date:tomorrow,start:'19:30',end:'21:00'},{date:next,start:'20:00',end:'21:30'}]});
    m.example=true;
    const [a,b,c]=m.slots;
    respond(m,m.participants[1].id,[a.id,b.id]);respond(m,m.participants[2].id,[b.id,c.id]);respond(m,m.participants[3].id,[b.id]);
    state.meetings.unshift(m);remember(state,m);return state
  }
  root.RitmModel={upcoming,expired,quickSlots,weekendSlots,KEY,id,clean,today,datePlus,zone,encode,decode,sortSlots,validateSlots,makeMeeting,publicMeeting,validateInvite,read,write,respond,rank,ballot,importBallot,confirm,remember,addCompanyGuest,updatePreference,applyPreferences,repeat,seed,empty};
  if(typeof module!=='undefined')module.exports=root.RitmModel;
})(globalThis);
