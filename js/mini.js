/* Telegram Mini App. Same meeting API, no second database and no WebGL. */
(function(){
'use strict';
const app=document.querySelector('#mini-app'),notice=document.querySelector('#mini-notice'),connection=document.querySelector('#mini-connection');
let tg=null,initData='',sdkUnavailable=false,relaunchRequired=false,sessionEpoch=0,workspaceRequest=0,lastWorkspaceRequest=0;
const bot=document.querySelector('meta[name=ritm-mini-bot]')?.content||'',pilot=document.querySelector('meta[name=ritm-mini-pilot]')?.content==='1';
let user=null,workspace={meetings:[],groups:[]},view='meetings',meetingId=null,invite=null,inviteCode='',pendingStart=null,draft=null,choices=new Set(),remember=false,busy=false,noticeTimer,scene='Idle',renderVersion=0,authNeeds=null,dirtyVote=false,polling=false,groupId=null,chatRefreshing=false;const chats=new Map(),chatDrafts=new Map();
const motionQuery=matchMedia('(prefers-reduced-motion: reduce)');
let reduce=motionQuery.matches;
motionQuery.addEventListener?.('change',()=>{
 reduce=motionQuery.matches;
 if(reduce)app.querySelector('.page')?.getAnimations?.().forEach(animation=>animation.cancel());
 playMascot(++renderVersion);
});
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const allowedCode=s=>/^j_[a-f0-9]{32}_[A-Za-z0-9_-]{22}$/.test(s||'');
const paths={calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h3m3 0h3"/>',plus:'<path d="M12 5v14M5 12h14"/>',user:'<circle cx="12" cy="8" r="3.4"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',people:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m5 9v-2a5 5 0 0 0-3-4.6"/>'};
const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+paths[k]+'</svg>';
const brand='<span class="brand"><svg viewBox="0 0 48 36" fill="none" aria-hidden="true"><path d="M2 19h11l6-14 8 26 7-12h12" stroke="currentColor" stroke-width="3.5" stroke-linecap="square" stroke-linejoin="miter"/></svg>РИТМ</span>';
const pulse='<svg class="pulse" viewBox="0 0 340 30" preserveAspectRatio="none" aria-hidden="true"><path d="M0 17H36l9-5 10 5h27l7 6 13-21 13 27 16-12h54l12-6 10 6h26l7 5 12-20 12 27 18-12h58" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
const boss='<div class="boss" aria-hidden="true"><canvas id="mini-boss" width="220" height="270"></canvas></div>';
const button=(label,action,kind='',extra='')=>'<button type="button" class="btn '+kind+'" data-action="'+action+'" '+extra+'>'+label+'</button>';
const tag=(label,kind='')=>'<span class="tag '+kind+'">'+esc(label)+'</span>';
const titleDate=s=>{try{return new Intl.DateTimeFormat('ru-RU',{weekday:'short',day:'numeric',month:'long'}).format(new Date(s.date+'T12:00:00'))}catch{return s.date}};
const time=s=>s.start+'–'+s.end;
const findMeeting=()=>workspace.meetings.find(m=>m.id===meetingId);
const findGroup=()=>workspace.groups.find(g=>g.id===groupId);
const validZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
const localDate=offset=>{const d=new Date();d.setDate(d.getDate()+offset);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
function toast(text,kind='good'){clearTimeout(noticeTimer);notice.innerHTML='<div class="notice '+kind+'">'+esc(text)+'</div>';noticeTimer=setTimeout(()=>notice.replaceChildren(),3400);try{if(kind==='good')tg?.HapticFeedback?.notificationOccurred('success');else tg?.HapticFeedback?.notificationOccurred('error')}catch{}}
function adaptTheme(){const theme=tg?.colorScheme==='light'?'light':'dark';document.documentElement.dataset.theme=theme;try{tg?.setHeaderColor(theme==='light'?'#efe5d2':'#112019');tg?.setBackgroundColor(theme==='light'?'#efe5d2':'#112019');tg?.setBottomBarColor?.(theme==='light'?'#efe5d2':'#14241b')}catch{}}
function nativeCall(cb){try{cb()}catch{}}
function nativeReady(){
 adaptTheme();
 nativeCall(()=>tg?.ready());
 nativeCall(()=>tg?.expand());
 nativeCall(()=>tg?.onEvent?.('themeChanged',adaptTheme));
 nativeCall(()=>tg?.BackButton?.onClick(()=>go(view==='company'?'companies':'meetings')));
}
async function waitForSDK(){
 if(window.Telegram?.WebApp)return true;
 const script=document.querySelector('[data-telegram-sdk]');
 return new Promise(resolve=>{
  let timer;
  const finish=()=>{clearTimeout(timer);script?.removeEventListener('load',finish);script?.removeEventListener('error',finish);resolve(!!window.Telegram?.WebApp)};
  script?.addEventListener('load',finish,{once:true});script?.addEventListener('error',finish,{once:true});timer=setTimeout(finish,8000);
 });
}
function markConnection(lost){if(connection)connection.hidden=!lost}
function clearAccount(relaunch=false){
 // Never keep another account's draft/message history after a cookie changes.
 sessionEpoch++;workspaceRequest=lastWorkspaceRequest=0;
 user=null;workspace={meetings:[],groups:[]};view='meetings';meetingId=groupId=null;invite=null;inviteCode='';pendingStart=draft=null;
 choices=new Set();remember=dirtyVote=false;authNeeds=null;chats.clear();chatDrafts.clear();scene='Idle';relaunchRequired=relaunch;
 previousView=null;clearTimeout(noticeTimer);notice.replaceChildren();
 nativeCall(()=>tg?.BackButton?.hide());
}
class MiniError extends Error{constructor(message,status=0,stale=false){super(message);this.status=status;this.stale=stale}}
const staleRequest=()=>new MiniError('Запрос устарел.',409,true);
function authFailure(error){
 if(error.stale)return;
 clearAccount(relaunchRequired||error.status===401);renderAuth(error.message);
}
async function request(path,method='GET',body,unbound=false){
 const epoch=sessionEpoch,headers={Accept:'application/json'};
 if(body!==undefined)headers['Content-Type']='application/json';
 if(!unbound)headers['X-Ritm-Account']=user?.id||'guest';
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 let res,data;
 try{
  res=await fetch('/api/v1'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),credentials:'same-origin',cache:'no-store',signal:controller.signal});
  try{data=await res.json()}catch{throw new MiniError('Не удалось получить ответ сервера.',res.status)}
 }catch(e){
  if(epoch!==sessionEpoch)throw staleRequest();
  if(e instanceof MiniError)throw e;
  markConnection(true);
  throw new MiniError(controller.signal.aborted?'Сервер долго отвечает. Проверьте соединение и попробуйте ещё раз.':'Нет связи с Ритмом. Попробуйте ещё раз.');
 }finally{clearTimeout(timer)}
 if(epoch!==sessionEpoch)throw staleRequest();
 markConnection(false);
 if(!res.ok){
  if(!unbound&&(data?.code==='SESSION_CHANGED'||res.status===401)){
   clearAccount(true);renderAuth('Сессия изменена или истекла. Закройте и заново откройте приложение из Telegram.');
   throw staleRequest();
  }
  throw new MiniError(Array.isArray(data?.message)?data.message.join(' '):typeof data?.message==='string'?data.message:'Запрос не выполнен.',res.status);
 }
 return data;
}
async function load(){
 const seq=++workspaceRequest,expected=user?.id;
 const next=await request('/workspace');
 if(next?.accountId!==expected){
  clearAccount(true);renderAuth('Не удалось подтвердить сессию. Закройте и заново откройте приложение из Telegram.');throw staleRequest();
 }
 if(seq>=lastWorkspaceRequest){workspace=next;lastWorkspaceRequest=seq}
}
function go(next,id=null){
 if(busy||!user)return;
 if(view==='company')syncChatDraft();
 if(view==='create')syncDraft();
 if(next==='invite'&&view!=='invite'){invite=null;inviteCode=''}
 const m=id?workspace.meetings.find(x=>x.id===id):null;view=next;meetingId=id;if(next!=='company')groupId=null;
 if(next==='meeting'&&m){dirtyVote=false;choices=new Set(m.memberOnly?m.choices||[]:m.votes?.[m.hostId]||[]);remember=!!m.remember}
 if(next==='create'&&!draft)draft={title:'',note:'',group:'',guests:'',protected:true,slots:[{date:localDate(1),start:'19:30',end:'21:00'},{date:localDate(2),start:'19:30',end:'21:00'}]};
 render();window.scrollTo(0,0)
}
function nav(){return '<nav class="bottom" aria-label="Разделы">'+[['meetings','calendar','Встречи'],['create','plus','Создать'],['companies','people','Компании'],['profile','user','Профиль']].map(([key,ico,label])=>'<button type="button" data-action="nav" data-view="'+key+'" '+((view===key||(key==='meetings'&&['meeting','invite'].includes(view))||(key==='companies'&&view==='company'))?'aria-current="page"':'')+'>'+icon(ico)+esc(label)+'</button>').join('')+'</nav>'}
function layout(content){return '<div class="shell"><header class="top">'+brand+'<span class="tag good verified">'+(pilot?'Тест · Telegram ✓':'Telegram ✓')+'</span></header><div class="page">'+content+'</div></div>'+nav()}
function rank(m){if(m.memberOnly)return m.aggregate||{answered:0,total:0,slots:[]};const votes=m.votes||{},participants=m.participants||[];return {answered:participants.filter(p=>Object.hasOwn(votes,p.id)).length,total:participants.length,slots:m.slots.map(s=>({id:s.id,count:participants.filter(p=>votes[p.id]?.includes(s.id)).length}))}}
function meter(a,b){return '<div class="bar" role="progressbar" aria-label="Ответы" aria-valuemin="0" aria-valuemax="'+Math.max(1,b)+'" aria-valuenow="'+a+'"><span style="width:'+Math.max(0,Math.min(100,b?100*a/b:0))+'%"></span></div>'}
const upcoming=slot=>Date.parse(slot.startAt)>Date.now();
const expired=m=>!m.confirmed&&(m.expired===true||!m.slots.some(upcoming));
function row(m){const r=rank(m);return '<article class="card"><button class="meeting-link stack" data-action="open" data-id="'+esc(m.id)+'"><div class="row"><span class="eyebrow">'+esc(m.group||'Разовая встреча')+'</span>'+tag(m.confirmed?'Согласовано':expired(m)?'Время прошло':m.memberOnly?(m.answered?'Вы ответили':'Ваше приглашение'):'Организатор',m.confirmed||m.answered?'good':'')+'</div><h2>'+esc(m.title)+'</h2><div class="row small"><span>'+esc(m.confirmed?'Время выбрано':'Ответили')+'</span><span class="number">'+r.answered+' / '+r.total+'</span></div>'+meter(r.answered,r.total)+'</button>'+(!m.memberOnly?'<div class="meeting-card-actions">'+button('Удалить','delete-meeting','small meeting-card-delete','data-id="'+esc(m.id)+'" aria-label="Удалить встречу '+esc(m.title)+'"')+'</div>':'')+'</article>'}
function meetings(){const active=workspace.meetings.filter(m=>!m.confirmed&&!expired(m)),past=workspace.meetings.filter(expired),done=workspace.meetings.filter(m=>m.confirmed);return '<section class="hero"><div class="hero-copy"><span class="eyebrow">Ваш круг</span><h1>Поймайте общий ритм.</h1><p class="muted small">Удобное время для всех, прямо в Telegram.</p></div>'+boss+'</section><div class="grid">'+button('+ Создать','nav','primary','data-view="create"')+button('По приглашению','nav','','data-view="invite"')+'</div><div class="row spaced"><h2>В процессе</h2>'+tag(active.length)+'</div><div class="spaced">'+(active.length?active.map(row).join(''):'<div class="card empty stack"><h3>Нет открытых голосований</h3><p class="muted">Создайте первую встречу или откройте приглашение.</p>'+pulse+'</div>')+'</div>'+(done.length?'<div class="row spaced"><h2>Подтверждённые</h2>'+tag(done.length)+'</div><div class="spaced">'+done.map(row).join('')+'</div>':'')+(past.length?'<div class="row spaced"><h2>Время прошло</h2>'+tag(past.length)+'</div><div class="spaced">'+past.map(row).join('')+'</div>':'')}
function invitationLink(m){return !pilot&&allowedCode(m.botInvite)&&/^[A-Za-z0-9_]{5,32}$/.test(bot)?'https://t.me/'+bot+'?startapp='+m.botInvite:''}
function meeting(m){if(!m)return '<div class="card stack"><h2>Встреча не найдена</h2>'+button('К встречам','nav','primary','data-view="meetings"')+'</div>';
 const future=m.slots.filter(upcoming),available=new Set(future.map(s=>s.id));
 const r=rank(m),best=Math.max(0,...r.slots.filter(x=>available.has(x.id)).map(x=>x.count)),owner=!m.memberOnly,confirmed=m.confirmed&&m.slots.find(s=>s.id===m.confirmed.slotId),canVote=!confirmed&&future.length>0&&(owner||m.canVote!==false&&m.myParticipantId);
 const ballot=canVote?'<form id="mini-vote" class="card stack"><div class="row"><h2>Когда удобно?</h2>'+tag('Ваш ответ')+'</div><p class="small">Можно выбрать несколько вариантов или ни одного. Время: '+esc(m.zone)+'</p><fieldset class="tight">'+future.map(s=>'<label class="vote"><input type="checkbox" name="choice" value="'+esc(s.id)+'" '+(choices.has(s.id)?'checked':'')+'><span><strong>'+esc(titleDate(s))+'</strong><br><span class="small">'+esc(time(s))+'</span></span><span class="small number">'+(r.slots.find(x=>x.id===s.id)?.count||0)+' / '+r.total+'</span></label>').join('')+'</fieldset>'+(!owner&&m.groupId?'<label class="check"><input type="checkbox" name="remember" '+(remember?'checked':'')+'> Запомнить удобные окна для компании</label>':'')+'<button class="btn primary full" type="submit">Сохранить ответ</button></form>':'';
 const result='<section class="card stack"><div class="row"><h2>'+ (confirmed?'Итог встречи':'Удобные варианты')+'</h2>'+tag(r.answered+' / '+r.total,'good')+'</div>'+meter(r.answered,r.total)+(confirmed?'<h2>'+esc(titleDate(confirmed))+'<br>'+esc(time(confirmed))+'</h2>':'<p class="small">'+(!future.length?'Голосование закрыто. Все варианты времени прошли.':r.answered<r.total?'Ждём ответов всех участников.':'Итог подтверждает организатор.')+'</p>'+m.slots.map(s=>{const count=r.slots.find(x=>x.id===s.id)?.count||0;return '<div class="tight divider"><div class="row"><strong>'+esc(titleDate(s))+' · '+esc(time(s))+'</strong>'+tag(count+' / '+r.total,available.has(s.id)&&count===best&&best>0?'good':'')+'</div>'+meter(count,r.total)+(!available.has(s.id)?tag('Время прошло'):owner&&r.answered===r.total&&count>0?button('Подтвердить время','confirm','small','data-slot="'+esc(s.id)+'"'):'')+'</div>'}).join(''))+'</section>';
 const link=invitationLink(m),share=owner&&!confirmed&&future.length>0&&allowedCode(m.botInvite)?'<section class="card stack"><h2>Приглашение</h2><p class="small">Первый вход нового участника требует вашего подтверждения.</p>'+(link?button('Поделиться в Telegram','share','primary'):'')+'<input class="copy" aria-label="Код приглашения" readonly value="'+esc(m.botInvite)+'" id="invite-value">'+button('Копировать код','copy-invite','small')+'</section>':'';
 const requests=owner&&m.accessRequests?.length?'<section class="card stack requests"><h2>Запросы на подключение</h2><p class="small">Проверьте, кому принадлежит аккаунт перед одобрением.</p>'+m.accessRequests.map(q=>'<article class="stack"><div><strong>'+esc(q.accountName)+'</strong><p class="small">Место: '+esc(q.participantName)+'</p>'+q.identities.map(i=>tag((i.provider==='telegram'?'Telegram':'Discord')+' ✓ '+(i.username?'@'+i.username:i.displayName||''),'good')).join(' ')+'</div><div class="grid">'+button('Принять','approve','primary small','data-request="'+esc(q.id)+'"')+button('Отклонить','decline','small','data-request="'+esc(q.id)+'"')+'</div></article>').join('')+'</section>':'';
 return '<button class="back" data-action="nav" data-view="meetings">← Все встречи</button><div class="stack"><div class="tight"><div class="row">'+tag(m.group||'Встреча')+tag(confirmed?'Подтверждено':owner?'Организатор':'Участник','good')+'</div><div class="meeting-hero"><h1>'+esc(m.title)+'</h1>'+boss+'</div>'+(m.note?'<p class="muted">'+esc(m.note)+'</p>':'')+'</div>'+(m.groupId&&workspace.groups.some(g=>g.id===m.groupId)?button('Чат компании','open-company','small','data-group="'+esc(m.groupId)+'"'):'')+requests+ballot+result+share+button('Обновить','refresh','small')+(owner?'<section class="card stack"><h3>Управление встречей</h3><p class="small">Приглашения будут закрыты.</p>'+button('Удалить встречу','delete-meeting','danger small')+'</section>':'')+'</div>'
}
function slot(s,i){return '<div class="slot" data-slot><div class="row"><span class="small">Вариант '+(i+1)+'</span>'+button('Убрать','remove-slot','small','data-index="'+i+'" '+(draft.slots.length===1?'disabled':''))+'</div><div class="field"><label for="mini-date-'+i+'">Дата</label><input id="mini-date-'+i+'" type="date" min="'+localDate(0)+'" value="'+esc(s.date)+'" required></div><div class="grid"><div class="field"><label for="mini-start-'+i+'">Начало</label><input id="mini-start-'+i+'" type="time" value="'+esc(s.start)+'" required></div><div class="field"><label for="mini-end-'+i+'">Конец</label><input id="mini-end-'+i+'" type="time" value="'+esc(s.end)+'" required></div></div></div>'}
function guestNames(text){return text.split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean)}
function nameKey(value){return String(value||'').normalize('NFC').trim().toLowerCase()}
function checkGuestNames(text,host){
 const names=guestNames(text),hostKey=nameKey(host),seen=new Set(),duplicates=new Set();
 const self=!!hostKey&&names.some(n=>nameKey(n)===hostKey);
 for(const n of names){const key=nameKey(n);if(seen.has(key))duplicates.add(n);seen.add(key)}
 return {names,self,duplicates:[...duplicates],message:self?'«'+host+'» уже добавлен как организатор. Уберите своё имя из гостей. Если это другой человек, подпишите его фамилией или ником.':duplicates.size?'Повторяются имена: '+[...duplicates].join(', ')+'. Укажите фамилии или ники.':''};
}
function syncGuestValidation(){
 const field=document.querySelector('#mini-guests');if(!field||!user)return null;
 const validation=checkGuestNames(field.value,user.name);
 const error=document.querySelector('#mini-guests-error'),remove=document.querySelector('[data-action=remove-self]');
 error.textContent=validation.message;error.hidden=!validation.message;field.setAttribute('aria-invalid',validation.message?'true':'false');remove.hidden=!validation.self;
 const submit=field.form.querySelector('[type=submit]');if(submit)submit.disabled=busy||!!validation.message;
 return validation;
}
function create(){return '<div class="stack"><div class="tight"><span class="eyebrow">Новая встреча</span><h1>Когда соберёмся?</h1><p class="muted">Предложите время, друзья отметят свои варианты.</p></div><form id="mini-create" class="stack card"><div class="field"><label for="mini-title">Название</label><input id="mini-title" name="title" maxlength="100" placeholder="Например, вечер Dota 2" required value="'+esc(draft.title)+'"></div><div class="field"><label for="mini-guests">Кого зовём?</label><div class="organizer-hint"><span class="tag good">Организатор ✓</span><strong>'+esc(user.name)+'</strong><span class="small">Вы уже в списке</span></div><textarea id="mini-guests" name="guests" maxlength="2100" placeholder="Например, Катя, Дима" aria-describedby="mini-guests-hint mini-guests-error" required>'+esc(draft.guests)+'</textarea><p id="mini-guests-hint" class="small">До 50 гостей через запятую или с новой строки. Своё имя добавлять не нужно.</p><p id="mini-guests-error" class="error" role="status" hidden></p><button type="button" class="btn small" data-action="remove-self" hidden>Убрать моё имя из гостей</button></div><div class="field"><label for="mini-group">Название компании (необязательно)</label><input id="mini-group" name="group" maxlength="60" placeholder="Пати на вечер" value="'+esc(draft.group)+'" '+(draft.groupId?'readonly':'')+'></div><div class="field"><label for="mini-note">Детали (необязательно)</label><textarea id="mini-note" name="note" maxlength="300">'+esc(draft.note)+'</textarea></div><label class="check"><input type="checkbox" name="protected" '+(draft.protected?'checked':'')+'> <span>Только подтверждённые аккаунты. Организатор одобряет нового участника.</span></label><div class="tight"><h2>Варианты времени</h2><span class="small">'+esc(validZone())+'</span></div><div class="stack" id="mini-slots">'+draft.slots.map(slot).join('')+'</div>'+button('+ Добавить вариант','add-slot')+'<button class="btn primary full" type="submit">Создать встречу</button></form></div>'}
function syncDraft(){const f=document.querySelector('#mini-create');if(!f||!draft)return;for(const k of ['title','guests','group','note'])draft[k]=f.elements[k].value;draft.protected=f.elements.protected.checked;draft.slots=[...f.querySelectorAll('[data-slot]')].map(e=>{const [date,start,end]=e.querySelectorAll('input');return {date:date.value,start:start.value,end:end.value}})}
function inviteView(){return '<div class="stack"><h1>Приглашение</h1>'+(invite?'<section class="card stack"><h2>'+esc(invite.title||'Запрос доступа')+'</h2>'+(invite.kind==='pending'?'<p>Запрос отправлен. Организатор должен подтвердить, что это ваш аккаунт.</p>'+button('Проверить статус','check-invite','primary'):invite.kind==='choose'?'<p class="small">Выберите своё место. Это не голосование: организатор проверит ваш аккаунт.</p>'+invite.people.map(p=>button(esc(p.name),'request-seat','','data-person="'+esc(p.id)+'"')).join(''):'')+'</section>':'<form id="mini-invite" class="card stack"><label for="mini-code">Код или ссылка приглашения</label><input id="mini-code" name="code" maxlength="300" placeholder="j_…" required value="'+esc(inviteCode)+'"><button class="btn primary full" type="submit">Открыть встречу</button><p class="small">Получите у организатора код или откройте ссылку из Telegram.</p></form>')+(invite?button('Другое приглашение','reset-invite','small'):'')+'</div>'}
function ask(text){return new Promise(resolve=>{try{if(tg?.showConfirm){tg.showConfirm(text,v=>resolve(!!v));return}}catch{}resolve(window.confirm(text))})}
function companies(){
 const cards=workspace.groups.map(g=>'<article class="card"><button class="meeting-link stack" data-action="open-company" data-group="'+esc(g.id)+'"><div class="row"><span class="eyebrow">Компания</span>'+tag(g.role==='owner'?'Организатор':'Участник','good')+'</div><h2>'+esc(g.name)+'</h2><p class="small">'+(g.members?.length||g.guests.length+1)+' участников · '+g.meetingIds.length+' встреч</p><span class="chat-link">Открыть чат →</span></button></article>').join('');
 return '<div class="stack"><div class="tight"><span class="eyebrow">Ваш круг</span><h1>Компании</h1><p class="muted">Общие планы, голосования и переписка.</p></div>'+(cards||'<section class="card empty stack"><h2>Пока нет компаний</h2><p class="muted">Укажите название компании при создании первой встречи.</p>'+button('Создать встречу','nav','primary','data-view="create"')+'</section>')+'</div>'
}
function chatFor(id){if(!chats.has(id))chats.set(id,{messages:[],older:false,loaded:false,error:''});return chats.get(id)}
function mergeMessages(c,records){const map=new Map(c.messages.map(m=>[m.id,m]));for(const m of records)map.set(m.id,m);c.messages=[...map.values()].sort((a,b)=>a.at.localeCompare(b.at)||a.id.localeCompare(b.id))}
function syncChatDraft(){const f=document.querySelector('#mini-chat-form');if(!f||!groupId)return;const d=chatDrafts.get(groupId)||{};chatDrafts.set(groupId,{...d,text:f.elements.text.value,kind:f.elements.kind?.value||'text'})}
function chatMessage(m){
 const clock=(()=>{try{return new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'}).format(new Date(m.at))}catch{return ''}})();
 const info='<div class="row chat-meta"><strong>'+esc(m.own?'Вы':m.author)+'</strong><time>'+esc(clock)+'</time></div>';
 if(m.kind==='poll'){const meeting=workspace.meetings.find(x=>x.id===m.meetingId),r=meeting?rank(meeting):null;return '<article class="chat-msg poll">'+info+tag('Голосование','accent')+'<h3>'+esc(meeting?.title||m.title||'Встреча')+'</h3>'+(r?'<p class="small">'+r.answered+' / '+r.total+' ответили</p>'+meter(r.answered,r.total)+button(meeting.confirmed?'Посмотреть итог':expired(meeting)?'Голосование закрыто':'Открыть голосование','open','small','data-id="'+esc(meeting.id)+'"'):'<p class="small">Встреча недоступна или удалена.</p>')+'</article>'}
 return '<article class="chat-msg '+(m.kind==='announcement'?'announcement':m.own?'own':'other')+'">'+info+(m.kind==='announcement'?tag('Анонс','accent'):'')+'<div class="chat-body">'+esc(m.text)+'</div></article>'
}
function paintChat({bottom=false,preserve=false}={}){
 const panel=document.querySelector('#mini-chat-history');if(!panel||!groupId)return;
 const c=chatFor(groupId),top=panel.scrollTop,height=panel.scrollHeight,near=height-top-panel.clientHeight<45;
 panel.innerHTML=(c.older?button('Загрузить ещё','chat-older','small full'):'')+(c.messages.length?c.messages.map(chatMessage).join(''):'<p class="chat-empty muted">'+(c.error?esc(c.error):c.loaded?'Пока нет сообщений. Начните разговор.':'Загружаем чат…')+'</p>');
 if(preserve)panel.scrollTop=top+panel.scrollHeight-height;else if(bottom||near)panel.scrollTop=panel.scrollHeight;else panel.scrollTop=top;
}
async function refreshChat(direction='new',force=false){
 const id=groupId;if(!id||view!=='company'||chatRefreshing&&!force)return;
 chatRefreshing=true;const c=chatFor(id);try{
 const before=direction==='older'?c.messages[0]?.id:null,after=direction==='new'&&c.loaded?c.messages.at(-1)?.id:null;
 const q=before?'?before='+encodeURIComponent(before):after?'?after='+encodeURIComponent(after):'';
 const r=await request('/companies/'+encodeURIComponent(id)+'/chat'+q);
 const first=!c.loaded;if(first||before)c.older=r.hasMore;c.loaded=true;c.error='';const changed=r.messages.some(m=>!c.messages.some(old=>old.id===m.id));mergeMessages(c,r.messages);
 if(view==='company'&&groupId===id&&(changed||first||before))paintChat({bottom:first,preserve:!!before});
 if(after&&r.hasMore&&view==='company'&&groupId===id)setTimeout(()=>refreshChat(),100);
 }catch(e){if(!e.stale){c.error=e.message;if(view==='company'&&groupId===id){paintChat();if(force)toast(e.message,'bad')}}}finally{chatRefreshing=false}
}
async function openCompany(id){const g=workspace.groups.find(x=>x.id===id);if(!g)throw Error('Компания недоступна.');if(view==='company')syncChatDraft();view='company';groupId=id;meetingId=null;render();window.scrollTo(0,0);await refreshChat(chatFor(id).loaded?'new':'initial')}
function companyView(g){
 if(!g)return '<div class="card stack"><h2>Компания недоступна</h2>'+button('К компаниям','nav','primary','data-view="companies"')+'</div>';
 const d=chatDrafts.get(g.id)||{},owner=g.role==='owner',meetings=workspace.meetings.filter(m=>m.groupId===g.id);
 const members=(g.members||[]).map(p=>'<div class="row member-line"><strong>'+esc(p.name)+'</strong>'+tag(p.role==='owner'?'Создатель':p.joined?'В чате':'Ожидает подключения',p.joined?'good':'')+'</div>').join('');
 return '<div class="stack"><button class="back" data-action="nav" data-view="companies">← Компании</button><div class="tight"><div class="row">'+tag(owner?'Организатор':'Участник','good')+tag((g.members?.length||g.guests.length+1)+' участников')+'</div><h1>'+esc(g.name)+'</h1></div><div class="row"><h2>Чат компании</h2>'+tag('Общий чат')+'</div><section class="card mini-chat"><div id="mini-chat-history" class="chat-history-mini" aria-label="Сообщения" role="log" aria-live="polite"></div><form id="mini-chat-form" class="stack chat-compose">'+(owner?'<label class="small" for="mini-chat-kind">Тип сообщения</label><select name="kind" id="mini-chat-kind"><option value="text" '+(d.kind!=='announcement'?'selected':'')+'>Сообщение</option><option value="announcement" '+(d.kind==='announcement'?'selected':'')+'>Анонс от организатора</option></select>':'')+'<label class="small" for="mini-chat-text">Сообщение</label><textarea id="mini-chat-text" name="text" required maxlength="2000" placeholder="Написать компании…">'+esc(d.text||'')+'</textarea><button type="submit" class="btn primary full" '+(!d.text?.trim()?'disabled':'')+'>Отправить</button></form></section>'+(meetings.length?'<details class="card"><summary>Поделиться голосованием</summary><form id="mini-poll-form" class="stack spaced"><label for="mini-poll-id" class="small">Встреча</label><select id="mini-poll-id" name="meetingId" required><option value="">Выберите встречу</option>'+meetings.map(m=>'<option value="'+esc(m.id)+'">'+esc(m.title)+'</option>').join('')+'</select><button type="submit" class="btn primary full">Отправить в чат</button></form></details>':'')+'<details class="card"><summary>Участники · '+(g.members?.length||0)+'</summary><div class="stack spaced">'+members+'</div></details><section class="card stack"><div class="row"><h2>Встречи</h2>'+tag(meetings.length)+'</div>'+(meetings.length?meetings.map(m=>button(esc(m.title),'open','small','data-id="'+esc(m.id)+'"')).join(''):'<p class="small">Пока нет встреч.</p>')+(owner?button('+ Новая встреча','group-create','primary'):'')+'</section>'+(owner?'<section class="card stack"><h3>Управление компанией</h3><p class="small">Компания и чат будут удалены. Встречи и голоса сохранятся отдельно.</p>'+button('Удалить компанию','delete-company','danger small')+'</section>':'')+'</div>'
}
function profile(){return '<div class="stack"><h1>Мой аккаунт</h1><section class="card stack"><div class="row"><h2>'+esc(user.name)+'</h2>'+tag('Telegram ✓','good')+'</div><p class="small">'+(pilot?'Закрытый тест Mini App. Здесь отдельные тестовые встречи, рабочие данные не затрагиваются.':'Этот аккаунт связан с Ритмом. Голоса, встречи и компании общие с сайтом.')+'</p><div class="row divider"><span>Встречи</span><strong>'+workspace.meetings.length+'</strong></div><div class="row divider"><span>Компании</span><strong>'+workspace.groups.length+'</strong></div>'+(pilot?'':button('Открыть полную версию','full-site','small'))+'</section><section class="card stack"><h3>Подключённые сервисы</h3>'+['telegram','discord','steam'].map(p=>'<div class="row"><span>'+({telegram:'Telegram',discord:'Discord',steam:'Steam'}[p])+'</span>'+tag(user.verifiedPlatforms?.includes(p)?'Подтверждено ✓':'Не подключено',user.verifiedPlatforms?.includes(p)?'good':'')+'</div>').join('')+'</section>'+button('Закрыть Mini App','close-app','small')+'</div>'}
let previousView;
function render(){
 if(!user)return;
 const html=view==='meetings'?meetings():view==='meeting'?meeting(findMeeting()):view==='create'?create():view==='invite'?inviteView():view==='companies'?companies():view==='company'?companyView(findGroup()):profile();
 app.innerHTML=layout(html);
 if(previousView!==view&&!reduce)app.querySelector('.page')?.animate?.(
  [{opacity:.45,translate:'0 6px'},{opacity:1,translate:'0 0'}],
  {duration:240,easing:'cubic-bezier(.2,.72,.24,1)'});
 previousView=view;
 if(view==='create')syncGuestValidation();if(view==='company')paintChat({bottom:true});renderVersion++;try{if(view==='meetings')tg?.BackButton?.hide();else tg?.BackButton?.show()}catch{}playMascot(renderVersion);
}
const atlases={};function getAtlas(name){if(!atlases[name]){const image=new Image();image.src='/assets/mini-boss-'+name.toLowerCase()+'.webp';atlases[name]={image,count:name==='Idle'?40:28,duration:name==='Idle'?3.2:2.2}}return atlases[name]}
function playMascot(version){const c=document.querySelector('#mini-boss');if(!c)return;const ctx=c.getContext('2d');if(!ctx)return;let last=-1,then=performance.now();const draw=now=>{if(version!==renderVersion||!c.isConnected)return;if(document.hidden){setTimeout(()=>requestAnimationFrame(draw),300);return}let motion=(now-then)/1000;if(scene==='Celebrate'&&motion>2.2){scene='Idle';then=now;motion=0}const name=scene==='Celebrate'?'Celebrate':'Idle',a=getAtlas(name),frame=reduce?0:Math.min(a.count-1,Math.floor((motion%a.duration)/a.duration*a.count));if(a.image.complete&&a.image.naturalWidth&&frame!==last){ctx.clearRect(0,0,220,270);ctx.drawImage(a.image,(frame%4)*220,Math.floor(frame/4)*270,220,270,0,0,220,270);last=frame}if(!reduce||!a.image.complete)requestAnimationFrame(draw)};requestAnimationFrame(draw)}
function renderAuth(message=''){
 const actual=!!initData,name=authNeeds?.name;
 const full=pilot?'':button('Полная версия Ритма','full-site','small');
 const close=button('Закрыть и открыть заново','close-app','small');
 const fallback=(!pilot&&bot?'<a class="btn primary" href="https://t.me/'+esc(bot)+'?startapp">Открыть в Telegram</a>':'')+full;
 let controls;
 if(actual&&relaunchRequired)controls='<h2>Откройте приложение заново</h2><p>Для безопасного входа Telegram должен создать новый запуск.</p>'+close;
 else if(actual&&authNeeds)controls='<h2>Продолжить с Telegram</h2><p>'+(pilot?'Создадим отдельную тестовую учётную запись для Telegram. Рабочие данные не затрагиваются.':'Создадим аккаунт без email и пароля. Если у вас уже есть аккаунт Ритма, сначала привяжите его через профиль и бота.')+'</p>'+button('Продолжить','create-account','primary')+(pilot?'':button('У меня есть аккаунт','full-site','small'));
 else if(actual)controls='<h2>Подтверждение входа</h2>'+button('Повторить вход через Telegram','retry-auth','primary')+close;
 else controls='<h2>Откройте в Telegram</h2><p>'+(pilot?'Этот адрес предназначен для нативного Telegram и допущенных тестировщиков.':'Автоматический вход работает только из Mini App. В обычном браузере используйте полную версию.')+'</p>'+fallback;
 app.innerHTML='<div class="auth">'+brand+'<div class="hero"><div class="hero-copy"><span class="eyebrow">Встречи без переписок</span><h1>'+(name?'Здравствуй, '+esc(name):'Поймайте общий ритм.')+'</h1><p class="muted">Встречи, компания и голосования в Telegram.</p></div>'+boss+'</div><section class="card stack">'+(message?'<p class="error" role="alert">'+esc(message)+'</p>':'')+controls+'</section></div>';
 nativeCall(()=>tg?.BackButton?.hide());renderVersion++;playMascot(renderVersion);
}
async function authenticate(createAccount=false){
 if(!initData){renderAuth(sdkUnavailable?'Не удалось подключиться к Telegram. Проверьте соединение и откройте приложение заново.':'');return}
 if(relaunchRequired){renderAuth('Откройте приложение заново.');return}
 const result=await request('/auth/telegram-mini','POST',{initData,createAccount},true);
 if(result.kind==='needs-account'){authNeeds=result;renderAuth();return}
 if(!result.user?.id)throw new MiniError('Сервер не подтвердил аккаунт.');
 // Do not display account data until the first workspace request verifies
 // the issued cookie. Embedded browsers blocking cookies get reopen guidance.
 clearAccount();user=result.user;pendingStart=result.startParam;await load();
 if(pendingStart&&allowedCode(pendingStart)){
  inviteCode=pendingStart;
  try{await openInvite(inviteCode)}catch(e){if(!user||e.stale)return;view='invite';render();toast(e.message,'bad')}
 }else{view='meetings';meetingId=null;render()}
}
function codeFrom(v){const text=v.trim();if(allowedCode(text))return text;try{const u=new URL(text);const c=u.searchParams.get('startapp')||u.searchParams.get('start');if(u.protocol==='https:'&&u.hostname==='t.me'&&!u.username&&!u.password&&allowedCode(c))return c}catch{}throw Error('Нужен код j_… или ссылка-приглашение Telegram.')}
async function openInvite(code,background=false){
 const epoch=sessionEpoch;
 const stillOpen=()=>epoch===sessionEpoch&&!!user&&(!background||view==='invite'&&inviteCode===code&&!busy);
 const data=await request('/mini/invite','POST',{code});
 if(!stillOpen())return;
 inviteCode=code;
 if(data.kind==='account'){
  await load();if(!stillOpen())return;
  invite=null;
  const m=workspace.meetings.find(x=>x.id===data.meetingId);if(!m)throw Error('Встреча недоступна.');
  view='meeting';meetingId=m.id;dirtyVote=false;choices=new Set(m.memberOnly?m.choices||[]:m.votes?.[m.hostId]||[]);remember=!!m.remember;render();
 }else{invite=data;view='invite';render()}
}
async function copy(value){try{await navigator.clipboard.writeText(value);toast('Скопировано')}catch{const field=document.querySelector('#invite-value');if(field){field.focus();field.select();try{if(document.execCommand('copy')){toast('Скопировано');return}}catch{}}toast('Выделите код и скопируйте вручную','bad')}}
function navigateExternal(url){try{if(tg?.openLink)tg.openLink(url);else location.href=url}catch{location.href=url}}
app.addEventListener('click',async e=>{const el=e.target.closest('[data-action]');if(!el||busy)return;const a=el.dataset.action;
 try{
  if(a==='nav'){if(view==='create')syncDraft();go(el.dataset.view);return}
  if(a==='open'){go('meeting',el.dataset.id);return}
  if(a==='open-company'){await openCompany(el.dataset.group);return}
  if(a==='group-create'){const g=findGroup();if(!g||g.role!=='owner')return;draft={title:'',note:'',group:g.name,groupId:g.id,guests:g.guests.join(', '),protected:true,slots:[{date:localDate(1),start:'19:30',end:'21:00'},{date:localDate(2),start:'19:30',end:'21:00'}]};go('create');return}
  if(a==='chat-older'){await refreshChat('older');return}
  if(a==='delete-company'){const g=findGroup();if(!g||g.role!=='owner'||!await ask('Удалить компанию «'+g.name+'» и переписку? Встречи, голоса и итоги останутся отдельно.'))return;busy=true;el.disabled=true;await request('/companies/'+encodeURIComponent(g.id),'DELETE');chats.delete(g.id);chatDrafts.delete(g.id);if(draft?.groupId===g.id)draft=null;await load();view='companies';groupId=null;render();toast('Компания удалена. Встречи сохранены.');return}
  if(a==='delete-meeting'){const m=el.dataset.id?workspace.meetings.find(x=>x.id===el.dataset.id):findMeeting();if(!m||m.memberOnly||!await ask('Удалить встречу «'+m.title+'»? Приглашения будут закрыты.'))return;busy=true;el.disabled=true;await request('/meetings/'+encodeURIComponent(m.id),'DELETE');await load();view='meetings';meetingId=null;render();toast('Встреча удалена');return}

  if(a==='full-site'){navigateExternal(location.origin+'/#account');return}
  if(a==='close-app'){if(tg?.close)tg.close();else location.reload();return}
  if(a==='add-slot'||a==='remove-slot'){syncDraft();if(a==='add-slot'){if(draft.slots.length>=12)throw Error('Максимум 12 вариантов.');draft.slots.push({date:localDate(1),start:'19:00',end:'20:30'})}else if(draft.slots.length>1)draft.slots.splice(Number(el.dataset.index),1);document.querySelector('#mini-slots').innerHTML=draft.slots.map(slot).join('');return}
  if(a==='remove-self'){const field=document.querySelector('#mini-guests');if(field){field.value=guestNames(field.value).filter(n=>nameKey(n)!==nameKey(user.name)).join(', ');syncDraft();syncGuestValidation();field.focus()}return}
  if(a==='reset-invite'){invite=null;inviteCode='';render();return}
  if(a==='copy-invite'){const m=findMeeting();if(m)await copy(m.botInvite);return}
  if(a==='share'){const m=findMeeting(),url=m&&invitationLink(m);if(!url)throw Error('Mini App ссылка пока не настроена.');const share='https://t.me/share/url?url='+encodeURIComponent(url)+'&text='+encodeURIComponent(m.title+' — выбери удобное время в Ритме');if(tg?.openTelegramLink)tg.openTelegramLink(share);else navigateExternal(share);return}
  if(a==='confirm'){const m=findMeeting(),r=rank(m),count=r.slots.find(x=>x.id===el.dataset.slot)?.count;if(count!==r.total&&!await ask('Не все смогут прийти. Подтвердить это время?'))return}
  if(a==='approve'&&!await ask('Вы проверили, кому принадлежит этот аккаунт?'))return;
  busy=true;el.disabled=true;
  if(a==='retry-auth'||a==='create-account'){await authenticate(a==='create-account');return}
  if(a==='check-invite'){await openInvite(inviteCode);return}
  if(a==='request-seat'){const r=await request('/mini/request','POST',{code:inviteCode,participantId:el.dataset.person});if(r.decision==='declined'){toast('Запрос отклонён. Свяжитесь с организатором.','bad');return}await openInvite(inviteCode);toast('Запрос отправлен');return}
  const m=findMeeting();if(a==='refresh'){await load();render();return}
  if(!m)return;
  if(a==='approve'||a==='decline'){await request('/meetings/'+encodeURIComponent(m.id)+'/access/'+encodeURIComponent(el.dataset.request),'POST',{approve:a==='approve'});await load();render();toast(a==='approve'?'Участник принят':'Запрос отклонён');return}
  if(a==='confirm'){await request('/meetings/'+encodeURIComponent(m.id)+'/confirm','POST',{slotId:el.dataset.slot,allowPartial:true});await load();render();toast('Время подтверждено');return}
 }catch(err){if(!err.stale){if(a==='retry-auth'||a==='create-account')authFailure(err);else if(!user)renderAuth(err.message);else toast(err.message,'bad')}}finally{busy=false;el.disabled=false}
});
app.addEventListener('input',e=>{if(e.target.id==='mini-guests')syncGuestValidation();if(e.target.id==='mini-chat-text'){syncChatDraft();const submit=e.target.form.querySelector('[type=submit]');if(submit)submit.disabled=busy||!e.target.value.trim()}});
app.addEventListener('change',e=>{if(e.target.form?.id==='mini-vote'){dirtyVote=true;choices=new Set([...e.target.form.querySelectorAll('[name=choice]:checked')].map(x=>x.value));remember=!!e.target.form.elements.remember?.checked}});
app.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;const f=e.target;busy=true;const el=f.querySelector('[type=submit]');if(el)el.disabled=true;
 try{
  if(f.id==='mini-chat-form'||f.id==='mini-poll-form'){const g=findGroup();if(!g)throw Error('Компания недоступна.');const input=f.id==='mini-poll-form'?{kind:'poll',meetingId:f.elements.meetingId.value}:{kind:f.elements.kind?.value==='announcement'&&g.role==='owner'?'announcement':'text',text:f.elements.text.value.trim()};if(input.kind==='poll'&&!input.meetingId)throw Error('Выберите встречу.');if(input.kind!=='poll'&&!input.text)throw Error('Напишите сообщение.');const key=JSON.stringify(input);const d=chatDrafts.get(g.id)||{};const clientId=d.retryKey===key&&d.retryId?d.retryId:crypto.randomUUID();chatDrafts.set(g.id,{...d,retryKey:key,retryId:clientId});const msg=await request('/companies/'+encodeURIComponent(g.id)+'/chat','POST',{clientId,...input});const c=chatFor(g.id);mergeMessages(c,[msg]);if(f.id==='mini-chat-form'){f.elements.text.value='';if(f.elements.kind)f.elements.kind.value='text';chatDrafts.set(g.id,{text:'',kind:'text'})}else{const back=chatDrafts.get(g.id)||{};delete back.retryKey;delete back.retryId;chatDrafts.set(g.id,back)}paintChat({bottom:true});await refreshChat('initial',true);toast(input.kind==='poll'?'Голосование отправлено':input.kind==='announcement'?'Анонс опубликован':'Сообщение отправлено');return}
 if(f.id==='mini-invite'){await openInvite(codeFrom(f.elements.code.value));return}
 if(f.id==='mini-create'){syncDraft();const check=checkGuestNames(draft.guests,user.name);if(check.message){syncGuestValidation();document.querySelector('#mini-guests')?.focus();throw Error(check.message)}const guests=check.names;const m=await request('/meetings','POST',{title:draft.title,group:draft.group,...(draft.groupId?{groupId:draft.groupId}:{}),note:draft.note,guests,zone:validZone(),identityRequired:draft.protected,slots:draft.slots});draft=null;await load();view='meeting';meetingId=m.id;dirtyVote=false;choices=new Set(m.votes?.[m.hostId]||[]);remember=false;render();toast('Встреча создана');return}
 if(f.id==='mini-vote'){const m=findMeeting();if(!m)throw Error('Встреча недоступна.');choices=new Set([...f.querySelectorAll('[name=choice]:checked')].map(x=>x.value));remember=!!f.elements.remember?.checked;await request((m.memberOnly?'/member-meetings/':'/meetings/')+encodeURIComponent(m.id)+'/vote','PUT',{choices:[...choices],remember});await load();dirtyVote=false;scene='Celebrate';render();toast('Ответ сохранён');return}
 }catch(err){if(!err.stale)toast(err.message,'bad')}finally{busy=false;if(el)el.disabled=false;if(view==='create')syncGuestValidation();if(view==='company'){const f=document.querySelector('#mini-chat-form');if(f)f.querySelector('[type=submit]').disabled=!f.elements.text.value.trim()}}
});
setInterval(async()=>{
 if(!user||busy||polling||document.hidden||tg?.isActive===false||!['meetings','meeting','invite','companies','company'].includes(view))return;
 polling=true;const previousView=view,previousId=meetingId;
 try{
  if(view==='invite'&&invite?.kind==='pending'){await openInvite(inviteCode,true);return}
  if(view==='invite')return;
  if(view==='company'){const prior=JSON.stringify(workspace);await refreshChat('new');await load();if(view==='company'&&!findGroup()){view='companies';groupId=null;render()}else if(view==='company'&&prior!==JSON.stringify(workspace))paintChat();return}
  const previous=JSON.stringify(workspace);await load();
  if(previousView!==view||previousId!==meetingId||busy||previous===JSON.stringify(workspace))return;
  const m=findMeeting();if(view==='meeting'&&m&&!dirtyVote){choices=new Set(m.memberOnly?m.choices||[]:m.votes?.[m.hostId]||[]);remember=!!m.remember}render()
 }catch{}finally{polling=false}
},4000);
(async()=>{
 sdkUnavailable=!await waitForSDK();tg=window.Telegram?.WebApp||null;initData=typeof tg?.initData==='string'?tg.initData:'';
 nativeReady();await authenticate();
})().catch(authFailure);
})();
