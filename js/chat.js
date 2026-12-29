/* Company chat UI. Native controls, private local demonstration; no network or
   simulated incoming messages. The storage adapter can later become an API. */
(function(){
 'use strict';
 const model=window.RitmChatModel,drafts=new Map(),identities=new Map(),serverCache=new Map(),retryKeys=new Map();
 const live=()=>!!window.RitmBackend?.active;
 const platformLabels={steam:'Steam',discord:'Discord',telegram:'Telegram'};
 let mounted=null,resume=null,activeWrites=0;const announcementDrafts=new Map();
 const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el};
 const icon='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.6 8.6 0 0 1-9 8.5 10 10 0 0 1-3.5-.6L3 21l1.5-5A8 8 0 0 1 3 11.5 8.6 8.6 0 0 1 12 3a8.6 8.6 0 0 1 9 8.5Z"/><path d="M7.5 10h9m-9 4h6"/></svg>';
 const sendIcon='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="round" aria-hidden="true"><path d="m3 11 18-8-8 18-3-7-7-3Zm7 3L21 3"/></svg>';
 const pollIcon='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h16M6 17v-6m6 6V4m6 13V8"/></svg>';
 const announceIcon='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="m3 9 5 0 11-5v16L8 15H3zM8 15l2 6h3l-2-5m10-7h2m-2 6h2"/></svg>';
 const dateFormat=new Intl.DateTimeFormat('ru-RU',{weekday:'short',day:'numeric',month:'long'});
 const formatSlot=s=>dateFormat.format(new Date(s.date+'T12:00:00'))+' · '+s.start+'–'+s.end;
 function selectedAuthor(group){
  if(live())return (group.members||[]).map(p=>({...p,key:p.id})).find(p=>p.id===group.memberId);
  const people=model.members(group);let value=identities.get(group.id);
  if(!value)try{value=sessionStorage.getItem('ritm.chat.author:'+group.id)}catch{}
  return people.find(p=>p.key===value)||people[0];
 }
 function meetingPerson(group,meeting){const current=selectedAuthor(group);return meeting.participants.find(p=>model.memberKey(p.name)===current?.key)}
 function share(group,meeting){return live()?window.RitmBackend.sendChat(group.id,{kind:'poll',meetingId:meeting.id,clientId:crypto.randomUUID()}):model.sharePoll(localStorage,group,selectedAuthor(group).key,meeting)}
 function link(label,href,kind='sm'){const a=make('a','btn '+kind,label);a.href=href;return a}
 function info(meeting,selected){
  const r=meeting.memberOnly?meeting.aggregate:RitmModel.rank(meeting),confirmed=meeting.confirmed&&meeting.slots.find(s=>s.id===meeting.confirmed.slotId),person=live()?(meeting.memberOnly?(meeting.myParticipantId?{id:meeting.myParticipantId}:null):meeting.participants.find(p=>p.id===meeting.hostId)):meeting.participants.find(p=>model.memberKey(p.name)===selected);
  const expired=RitmModel.expired(meeting);
  return {r,confirmed,expired,person,answered:meeting.memberOnly?meeting.answered:!!person&&Object.hasOwn(meeting.votes,person.id),status:confirmed?'Время согласовано':expired?'Время прошло':r.complete?'Все ответили':'Голосование открыто'}
 }
 function voteLink(meeting,x){return !x.expired&&!x.confirmed&&x.person&&meeting.canVote!==false?link(x.answered?'Изменить голос':'Голосовать',(live()?(meeting.memberOnly?'#results/':'#host-vote/'):'#chat-vote/')+meeting.id,'primary sm'):null}
 function meter(x,from=0){const track=make('div','chat-poll-meter');track.setAttribute('role','progressbar');track.setAttribute('aria-label','Ответили '+x.r.answered+' из '+x.r.total);track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax',String(x.r.total));track.setAttribute('aria-valuenow',String(x.r.answered));const bar=make('span');const value=x.r.answered/x.r.total;bar.style.width=Math.round(value*100)+'%';bar.style.setProperty('--meter-start',String(value?Math.min(1,from/value):0));track.append(bar);return track}
 function panel(){return '<section class="company-chat" aria-labelledby="company-chat-title"><header class="chat-header"><div class="chat-title"><h2 id="company-chat-title">Чат компании</h2><p class="chat-local">'+(live()?'Сообщения видят только подключённые участники.':'Демо: сообщения только в этом браузере.')+'</p></div>'+(live()?'<span class="chat-connection" role="status"><i></i> Подключение</span>':'<div class="field chat-identity"><label for="chat-author">Проверить от имени</label><select id="chat-author" aria-label="Проверить чат от имени участника"></select></div>')+'</header><div class="chat-hud" hidden></div><div class="chat-history-wrap"><div class="chat-history" id="chat-history" tabindex="0" role="log" aria-live="polite" aria-relevant="additions text" aria-label="История сообщений"></div><button class="btn sm chat-latest" type="button" hidden>К новым сообщениям ↓</button></div><form class="chat-compose" id="chat-compose"><div class="field chat-input"><label class="visually-hidden" for="chat-text">Сообщение</label><textarea id="chat-text" name="message" rows="2" maxlength="'+model.MAX_LENGTH+'" placeholder="Написать компании…" aria-describedby="chat-key-hint"></textarea></div><div class="chat-compose-bottom"><div class="chat-tools"><button class="btn sm chat-tool" type="button" id="chat-poll-toggle" aria-expanded="false" aria-controls="chat-poll-picker">'+pollIcon+'<span>Встреча</span></button><button class="btn sm chat-tool" type="button" id="chat-announce-toggle" aria-pressed="false">'+announceIcon+'<span>Анонс</span></button></div><span id="chat-key-hint" class="chat-key-hint">Enter — отправить · Shift+Enter — новая строка</span><span class="chat-count" aria-live="off"></span><button class="btn primary chat-send" type="submit" disabled>'+sendIcon+'<span>Отправить</span></button></div><div class="chat-poll-picker" id="chat-poll-picker" hidden><div class="chat-picker-head"><strong>Поделиться встречей</strong><button class="btn sm chat-picker-close" type="button" aria-label="Закрыть список">Закрыть</button></div><div class="chat-picker-list"></div></div><p class="error chat-error" role="alert"></p></form></section>'}
 function dayKey(date){return date.getFullYear()+'-'+date.getMonth()+'-'+date.getDate()}
 function dateLabel(date){const today=new Date(),yesterday=new Date();yesterday.setDate(yesterday.getDate()-1);const key=dayKey(date);return key===dayKey(today)?'Сегодня':key===dayKey(yesterday)?'Вчера':new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',...(date.getFullYear()!==today.getFullYear()?{year:'numeric'}:{})}).format(date)}
 const formatTime=new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'});
 function beforeRender(){
  const panel=document.querySelector('.company-chat'),history=panel?.querySelector('.chat-history'),text=panel?.querySelector('#chat-text');
  resume=panel&&history&&text?{groupId:panel.dataset.groupId,top:history.scrollTop,near:history.scrollHeight-history.scrollTop-history.clientHeight<60,focus:document.activeElement===text,start:text.selectionStart,end:text.selectionEnd,hudId:panel.querySelector('.chat-hud')?.dataset.meetingId,hudRatio:Number(panel.querySelector('.chat-hud')?.dataset.ratio)||0}:null;
 }
 function mount(group,meetings=[]){
  mounted?.abort();mounted=null;
  const panel=document.querySelector('.company-chat');if(!panel||!group){resume=null;return}panel.dataset.groupId=group.id;const previous=resume?.groupId===group.id?resume:null;resume=null;
  mounted=new AbortController();const {signal}=mounted;
  const history=panel.querySelector('.chat-history'),latest=panel.querySelector('.chat-latest'),form=panel.querySelector('form'),author=panel.querySelector('#chat-author'),text=panel.querySelector('#chat-text'),send=form.querySelector('button[type=submit]'),err=panel.querySelector('.chat-error'),count=panel.querySelector('.chat-count');
  const server=live(),members=server?(group.members||[]).map(p=>({...p,key:p.id})):model.members(group);let selected=selectedAuthor(group)?.key;
  if(!selected)return;
  const meetingsById=new Map(meetings.filter(m=>m.groupId===group.id&&group.meetingIds.includes(m.id)).map(m=>[m.id,m]));
  const hud=panel.querySelector('.chat-hud'),picker=panel.querySelector('.chat-poll-picker'),pickerList=picker.querySelector('.chat-picker-list'),toggle=panel.querySelector('#chat-poll-toggle'),announce=panel.querySelector('#chat-announce-toggle');let announcing=announcementDrafts.get(group.id)||false,pickerOpen=false,pickerAnimation=null,hudId=previous?.hudId,hudRatio=previous?.hudRatio||0;
  if(author){for(const person of members){const opt=make('option','',person.name);opt.value=person.key;author.append(opt)}author.value=selected}
  if(server&&group.role!=='owner'){announce.hidden=true;announcing=false;}
  text.value=drafts.get(group.id)||'';toggle.disabled=!meetingsById.size;
  let messages=[],renderedAuthor=null,fetching=false,loadSeq=0,sending=false,olderBusy=false,hasMore=false,initialized=false;
  const connection=panel.querySelector('.chat-connection');
  const setConnection=(ok)=>{if(connection&&connection.dataset.online!==String(ok)){connection.dataset.online=String(ok);connection.replaceChildren(make('i'),document.createTextNode(ok?' На связи':' Нет связи'))}};
  // Keep retry IDs across navigation/re-renders. A lost HTTP response
  // must not duplicate a message that the server already committed.
  const serverSend=async payload=>{
   const key=group.id+':'+JSON.stringify(payload);
   if(!retryKeys.has(key))retryKeys.set(key,crypto.randomUUID());
   const id=retryKeys.get(key);
   const result=await window.RitmBackend.sendChat(group.id,{...payload,clientId:id});
   retryKeys.delete(key);return result;
  };
  function mergeRows(rows){const byId=new Map(rows.map(m=>[m.id,m]));return [...byId.values()].sort((a,b)=>a.at.localeCompare(b.at)||a.id.localeCompare(b.id))}

  const bottom=()=>{history.scrollTop=history.scrollHeight;latest.hidden=true};
  const nearBottom=()=>history.scrollHeight-history.scrollTop-history.clientHeight<60;
  function sizeInput(){text.style.height='auto';text.style.height=Math.min(138,Math.max(58,text.scrollHeight+2))+'px'}
  function controls(){drafts.set(group.id,text.value);announcementDrafts.set(group.id,announcing);panel.dataset.announcing=String(announcing);announce.setAttribute('aria-pressed',String(announcing));text.placeholder=announcing?'Написать важный анонс…':'Написать компании…';send.querySelector('span').textContent=announcing?'Опубликовать':'Отправить';send.disabled=sending||!text.value.trim()||text.value.length>model.MAX_LENGTH;count.textContent=text.value.length>1700?text.value.length+'/'+model.MAX_LENGTH:'';sizeInput()}
  function pollCard(m){
   const el=make('div','chat-poll-card'),meeting=meetingsById.get(m.meetingId);
   if(!meeting){el.append(make('strong','chat-poll-title',m.title),make('p','chat-poll-status','Встреча удалена или недоступна.'));return el}
   const x=info(meeting,selected),heading=make('div','chat-poll-heading'),label=make('span','chat-poll-kind',x.confirmed?'Итоги встречи':'Голосование');
   heading.innerHTML=pollIcon;heading.append(label);
   el.append(heading,make('h3','chat-poll-title',meeting.title));
   if(x.confirmed)el.append(make('strong','chat-poll-time',formatSlot(x.confirmed)));
   else{el.append(make('p','chat-poll-status',x.r.answered+' из '+x.r.total+' ответили · '+x.status.toLowerCase()),meter(x));}
   const actions=make('div','chat-poll-actions'),vote=voteLink(meeting,x);
   if(vote)actions.append(vote);actions.append(link(x.confirmed?'Детали встречи':'Результаты','#results/'+meeting.id,'sm'));el.append(actions);return el
  }
  function updateHud(next){
   const shared=[...next].reverse().map(m=>m.kind==='poll'?meetingsById.get(m.meetingId):null).filter(Boolean);
   const options=[...meetingsById.values()];
   const active=shared.find(m=>!m.confirmed&&!RitmModel.expired(m))||options.find(m=>!m.confirmed&&!RitmModel.expired(m))||shared.find(m=>m.confirmed)||options.find(m=>m.confirmed);
   if(!active){hud.hidden=true;hud.replaceChildren();delete hud.dataset.signature;return}
   const x=info(active,selected),signature=[active.id,x.r.answered,x.r.total,selected,x.answered,active.confirmed?.slotId,active.title].join('|');
   if(hud.dataset.signature===signature)return;hud.dataset.signature=signature;hud.hidden=false;hud.replaceChildren();
   const copy=make('div','chat-hud-copy'),mark=make('span','chat-hud-mark');mark.innerHTML=pollIcon;
   copy.append(make('span','chat-hud-label',x.confirmed?'Согласованная встреча':'Текущее голосование'),make('strong','chat-hud-title',active.title));
   const status=make('div','chat-hud-status');
   status.append(make('span','chat-hud-detail',x.confirmed?formatSlot(x.confirmed):x.r.answered+' / '+x.r.total+' ответили'));
   if(!x.confirmed)status.append(meter(x,hudId===active.id?hudRatio:0));hudId=active.id;hudRatio=x.r.answered/x.r.total;hud.dataset.meetingId=hudId;hud.dataset.ratio=String(hudRatio);
   const actions=make('div','chat-hud-actions'),vote=voteLink(active,x);if(vote)actions.append(vote);
   actions.append(link(x.confirmed?'Детали':'Итоги','#results/'+active.id,'sm'));
   hud.append(mark,copy,status,actions);
  }
  function animatePicker(open){
   pickerAnimation?.cancel();const mode=document.documentElement.dataset.uiMotion,full=mode==='full';
   if(mode==='off'||typeof picker.animate!=='function'){picker.hidden=!open;return}
   const closed=full?{clipPath:'inset(100% 0 0 0)'}:{opacity:0},visible=full?{clipPath:'inset(0)'}:{opacity:1};
   pickerAnimation=picker.animate(open?[closed,visible]:[visible,closed],{duration:open?260:180,easing:'cubic-bezier(.25,.65,.25,1)'});
   pickerAnimation.finished.then(()=>{if(!pickerOpen)picker.hidden=true}).catch(()=>{});
  }
  function closePicker(focus=false){
   if(!pickerOpen)return;pickerOpen=false;picker.inert=true;toggle.setAttribute('aria-expanded','false');animatePicker(false);if(focus)toggle.focus({preventScroll:true});
  }
  function openPicker(){
   if(pickerOpen){closePicker(true);return}
   pickerList.replaceChildren();
   for(const meeting of meetingsById.values()){
    const x=info(meeting,selected),row=make('button','chat-picker-row');row.type='button';row.dataset.shareMeeting=meeting.id;
    const desc=make('span','chat-picker-copy');desc.append(make('strong','',meeting.title),make('small','',x.confirmed?formatSlot(x.confirmed):x.r.answered+' из '+x.r.total+' ответили'));
    row.append(desc,make('span','chat-picker-action',x.confirmed?'Опубликовать итог':'Отправить опрос'));pickerList.append(row);
   }
   pickerOpen=true;picker.hidden=false;picker.inert=false;toggle.setAttribute('aria-expanded','true');animatePicker(true);pickerList.querySelector('button')?.focus({preventScroll:true});
  }
  async function shareMeeting(id,{scrollPage=false}={}){
   if(sending)return;sending=true;activeWrites++;controls();try{if(server){await serverSend({kind:'poll',meetingId:id})}else model.sharePoll(localStorage,group,selected,meetingsById.get(id));if(signal.aborted)return;err.textContent='';closePicker(false);await refresh({forceBottom:true});if(scrollPage&&panel.getBoundingClientRect().top<65)panel.scrollIntoView({block:'start',behavior:document.documentElement.dataset.uiMotion==='full'?'smooth':'instant'})}
   catch(e){err.textContent=e.message||'Не удалось отправить встречу.'}finally{sending=false;activeWrites--;if(!signal.aborted)controls()}
  }
  function addMessage(m,previous,animate){
   const date=new Date(m.at);
   if(!previous||dayKey(new Date(previous.at))!==dayKey(date))history.append(make('div','chat-day',dateLabel(date)));
   const own=server?m.own:m.authorKey===selected,article=make('article','chat-message'+(own?' is-own':''));article.dataset.messageId=m.id;
   const avatar=make('span','chat-avatar',m.author.slice(0,1).toUpperCase());avatar.setAttribute('aria-hidden','true');
   avatar.dataset.color=String(Math.max(0,members.findIndex(p=>p.key===m.authorKey))%4);
   const bubble=make('div','chat-bubble'),meta=make('div','chat-meta'),name=make('strong','chat-name',own?m.author+' · вы':m.author),time=make('time','chat-time',formatTime.format(date));time.dateTime=date.toISOString();
   meta.append(name);if(server&&m.authorIdentity&&members.find(p=>p.key===m.authorKey)?.identity===m.authorIdentity){const person=members.find(p=>p.key===m.authorKey),verified=person?.verifiedPlatforms||[],platforms=[...new Set([...(person?.platforms||[]),...verified])];for(const platform of platforms){const label=make('span','chat-platform'+(verified.includes(platform)?' verified':''),(platformLabels[platform]||platform)+(verified.includes(platform)?' ✓':''));label.title=verified.includes(platform)?'Подтверждённый аккаунт':'Указано пользователем, не подтверждено';meta.append(label)}}meta.append(time);bubble.append(meta);
   if(m.kind==='poll'){article.classList.add('is-poll');bubble.append(pollCard(m))}
   else if(m.kind==='announcement'){article.classList.add('is-announcement');const title=make('div','chat-announcement-title');title.innerHTML=announceIcon;title.append(make('strong','','Анонс'));bubble.append(title,make('p','chat-text',m.text))}
   else bubble.append(make('p','chat-text',m.text));article.append(avatar,bubble);history.append(article);
   if(animate&&document.documentElement.dataset.uiMotion!=='off'&&typeof article.animate==='function'){
    const reduced=document.documentElement.dataset.uiMotion==='reduced',animation=article.animate(reduced?[{opacity:.5},{opacity:1}]:[{opacity:.25,transform:'translateY(5px)'},{opacity:1,transform:'translateY(0)'}],{duration:reduced?180:260,easing:'cubic-bezier(.25,.65,.25,1)'});animation.finished.catch(()=>{});
   }
  }
  function paint(next,{forceBottom=false,initial=false,prepend=false}={}){
   if(signal.aborted)return;
   const shouldScroll=!prepend&&(initial||forceBottom||nearBottom()),oldTop=history.scrollTop,previousCount=messages.length,oldHeight=history.scrollHeight;
   const append=!prepend&&messages.length>0&&renderedAuthor===selected&&messages.every((m,i)=>next[i]?.id===m.id&&JSON.stringify(next[i])===JSON.stringify(m));
   if(append&&messages.length===next.length&&JSON.stringify(messages)===JSON.stringify(next)){updateHud(next);if(forceBottom)bottom();return}
   if(!append){history.replaceChildren();if(!next.length){const empty=make('div','chat-empty'),mark=make('div','chat-empty-mark');mark.innerHTML=icon;empty.append(mark,make('h3','','Первое сообщение'),make('p','','Обсудите планы, договоритесь о деталях или просто позовите друзей поиграть.'));history.append(empty)}}
   history.querySelector('.chat-load-older')?.remove();
   if(server&&hasMore){const older=make('button','btn sm chat-load-older','Ранее в чате ↑');older.type='button';older.disabled=olderBusy;history.prepend(older)}
   const start=append?messages.length:0;
   for(let i=start;i<next.length;i++)addMessage(next[i],next[i-1],!initial&&!prepend&&i>=previousCount);
   messages=next;renderedAuthor=selected;updateHud(next);
   if(shouldScroll)bottom();else{history.scrollTop=prepend?oldTop+history.scrollHeight-oldHeight:oldTop;if(!prepend&&next.length>previousCount)latest.hidden=false}
  }
  async function refresh(options={}){
   if(!server){try{paint(model.read(localStorage,group.id),options)}catch{err.textContent='Не удалось прочитать историю в этом браузере.'}return}
   if((fetching&&!options.forceBottom)||olderBusy)return;
   const seq=++loadSeq;fetching=true;
   try{
    let next=messages;
    if(!initialized||!next.length){
     const data=await window.RitmBackend.chat(group.id);if(signal.aborted||seq!==loadSeq)return;hasMore=data.hasMore;next=mergeRows(data.messages);initialized=true;
    }else{
     // Fetch forwards from the last seen message, not a sliding newest-60
     // window. Even after an inactive tab misses a burst, no rows disappear.
     for(let i=0;i<5;i++){
      const data=await window.RitmBackend.chat(group.id,null,next[next.length-1].id);if(signal.aborted||seq!==loadSeq)return;
      next=mergeRows([...next,...data.messages]);if(!data.hasMore||!data.messages.length)break;
     }
    }
    setConnection(true);form.inert=false;serverCache.set(group.id,{messages:next,hasMore});paint(next,options);
   }
   catch(e){if(!signal.aborted&&seq===loadSeq){setConnection(false);if(e.status===401||e.status===404){serverCache.delete(group.id);messages=[];initialized=false;history.replaceChildren(make('p','chat-empty','Нет доступа к чату.'));err.textContent=e.message;form.inert=true}}}
   finally{if(seq===loadSeq)fetching=false}
  }
  history.addEventListener('click',async e=>{
   if(!server||!e.target.closest('.chat-load-older')||olderBusy||fetching||!messages.length)return;
   olderBusy=true;e.target.disabled=true;
   try{const data=await window.RitmBackend.chat(group.id,messages[0].id);if(signal.aborted)return;const rows=mergeRows([...data.messages,...messages]);hasMore=data.hasMore;paint(rows,{prepend:true});serverCache.set(group.id,{messages:rows,hasMore})}
   catch(e){err.textContent=e.message}finally{olderBusy=false;const button=history.querySelector('.chat-load-older');if(button)button.disabled=false}
  },{signal});
  toggle.addEventListener('click',openPicker,{signal});
  picker.querySelector('.chat-picker-close').addEventListener('click',()=>closePicker(true),{signal});
  pickerList.addEventListener('click',e=>{const el=e.target.closest('[data-share-meeting]');if(el)shareMeeting(el.dataset.shareMeeting)},{signal});
  announce.addEventListener('click',()=>{announcing=!announcing;closePicker(false);controls();text.focus({preventScroll:true})},{signal});
  document.addEventListener('pointerdown',e=>{if(pickerOpen&&!picker.contains(e.target)&&!toggle.contains(e.target))closePicker(false)},{signal});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&pickerOpen){e.preventDefault();closePicker(true)}},{signal});
  document.querySelector('.company-workspace')?.addEventListener('click',e=>{const el=e.target.closest('[data-chat-share]');if(el)shareMeeting(el.dataset.chatShare,{scrollPage:true})},{signal});
  author?.addEventListener('change',()=>{selected=author.value;identities.set(group.id,selected);try{sessionStorage.setItem('ritm.chat.author:'+group.id,selected)}catch{}refresh({forceBottom:nearBottom()});},{signal});
  text.addEventListener('input',()=>{err.textContent='';controls()},{signal});
  text.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.isComposing&&!matchMedia('(pointer:coarse)').matches){e.preventDefault();if(!send.disabled)form.requestSubmit()}},{signal});
  form.addEventListener('submit',async e=>{e.preventDefault();if(send.disabled||sending)return;err.textContent='';sending=true;activeWrites++;controls();const original=text.value;try{if(server){await serverSend({kind:announcing?'announcement':'text',text:original.trim()})}else model.send(localStorage,group,selected,original,announcing?'announcement':'text');if(signal.aborted){if(drafts.get(group.id)===original){drafts.delete(group.id);announcementDrafts.delete(group.id)}return}if(text.value===original)text.value='';announcing=false;controls();await refresh({forceBottom:true});text.focus({preventScroll:true})}catch(e){err.textContent=e.name==='QuotaExceededError'?'В браузере нет места для сообщения.':(e.message||'Не удалось сохранить сообщение.')}finally{sending=false;activeWrites--;if(!signal.aborted)controls()}},{signal});
  history.addEventListener('scroll',()=>{if(nearBottom())latest.hidden=true},{signal,passive:true});latest.addEventListener('click',bottom,{signal});
  if(server){
   const cached=serverCache.get(group.id);if(cached){hasMore=cached.hasMore;initialized=true;paint(cached.messages,{initial:true})}
   const timer=setInterval(()=>{if(!document.hidden&&!signal.aborted)refresh()},2000);signal.addEventListener('abort',()=>clearInterval(timer),{once:true});
  }else window.addEventListener('storage',e=>{if(e.key===null||e.key?.startsWith(model.prefix(group.id)))refresh()},{signal});
  controls();refresh({initial:!serverCache.has(group.id)});if(previous){if(!previous.near)history.scrollTop=previous.top;if(previous.focus){text.focus({preventScroll:true});text.setSelectionRange(previous.start,previous.end)}}
 }
 window.RitmChat={panel,beforeRender,mount,selectedAuthor,meetingPerson,share,get pending(){return activeWrites>0},clear(){mounted?.abort();mounted=null;serverCache.clear();drafts.clear();announcementDrafts.clear();retryKeys.clear();resume=null}};
})();
