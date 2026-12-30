/* Typed notification events. Rendering and entrance can be replaced independently. */
(function(root){
 'use strict';
 const clean=(value,max=160)=>String(value??'').trim().slice(0,max);
 const TYPES={
  'hook.preview':()=>({tone:'success',icon:'check',title:'Тестовое уведомление',body:'Босс на связи!',meta:'Проверка хука · данные не меняются',duration:4800}),
  'meeting.participant-joined':p=>({tone:'success',icon:'check',title:'Новый участник встречи',body:clean(p.person,60),meta:clean(p.meeting,100),action:'К встрече',href:p.href}),
  'meeting.created':p=>({tone:'success',icon:'calendar',title:'Встреча создана',body:clean(p.meeting),meta:p.total?'Участников: '+p.total+' · можно отправить приглашение':'Приглашение готово',action:p.href?'К встрече':null,href:p.href}),
  'vote.received':p=>({tone:'success',icon:'vote',title:p.updated?'Ответ обновлён':'Новый ответ',body:[clean(p.person,60),clean(p.meeting,100)].filter(Boolean).join(' · '),meta:p.answered===p.total?'Все участники ответили':p.answered+' из '+p.total+' ответили',action:p.href?'К встрече':null,href:p.href,duration:5600,progress:[p.answered,p.total]}),
  'vote.saved':p=>({tone:'success',icon:'check',title:p.updated?'Ответ обновлён':'Ответ сохранён',body:clean(p.meeting),meta:p.local?'Ответ учтён в результатах встречи':'Передайте ссылку с ответом организатору'}),
  'meeting.confirmed':p=>({tone:'success',icon:'calendar-check',title:'Встреча подтверждена',body:clean(p.meeting),meta:clean(p.when),action:p.href?'К встрече':null,href:p.href}),
  'meeting.message':p=>({tone:'neutral',icon:'info',title:'Сообщение во встрече',body:[clean(p.person,40),clean(p.body,110)].filter(Boolean).join(': '),meta:clean(p.meeting,100),action:'В чат встречи',href:p.href}),
  'chat.message':p=>({tone:'neutral',icon:'info',title:'Сообщение в компании',body:[clean(p.person,40),clean(p.body,110)].filter(Boolean).join(': '),meta:clean(p.company,60),action:'В чат',href:p.href}),
  'chat.announcement':p=>({tone:'neutral',icon:'announce',title:'Новый анонс',body:clean(p.body,140),meta:clean(p.company,60),action:'В чат',href:p.href}),
  'chat.poll':p=>({tone:'neutral',icon:'vote',title:'Голосование в чате',body:clean(p.body,140),meta:clean(p.company,60),action:'В чат',href:p.href}),
  'company.joined':p=>({tone:'success',icon:'check',title:'Новый участник компании',body:clean(p.person,60),meta:clean(p.company,60),action:'В чат',href:p.href}),
  'meeting.access-request':p=>({tone:'neutral',icon:'info',title:'Запрос на подключение',body:[clean(p.person,60),clean(p.meeting,100)].filter(Boolean).join(' · '),action:'Проверить',href:p.href}),
  'meeting.access-approved':p=>({tone:'success',icon:'check',title:'Приглашение принято',body:clean(p.meeting),action:'К встрече',href:p.href}),
  'meeting.access-declined':p=>({tone:'neutral',icon:'info',title:'Запрос не подтверждён',body:clean(p.meeting),meta:'Обратитесь к организатору.',action:'Мои встречи',href:p.href}),
  'meeting.cancelled':p=>({tone:'warning',icon:'alert',title:'Встреча отменена',body:clean(p.meeting),action:'Мои встречи',href:p.href}),
  'company.disconnected':p=>({tone:'neutral',icon:'info',title:'Доступ к компании закрыт',body:clean(p.company)||'Организатор отключил ваш аккаунт.',meta:'Организатор отключил ваш аккаунт.',action:'Мои компании',href:'#groups'}),
  'meeting.deleted':p=>({tone:'success',icon:'check',title:'Встреча удалена',body:clean(p.meeting),meta:p.server?'Приглашение закрыто':'Из этого браузера'}),
  'copy.success':p=>({tone:'success',icon:'copy',title:'Скопировано',body:clean(p.body)||'Можно вставить в чат'}),
  'success':p=>({tone:'success',icon:'check',title:clean(p.title||'Готово',120),body:clean(p.body),duration:4000}),
  'warning':p=>({tone:'warning',icon:'alert',title:clean(p.title||'Обратите внимание',120),body:clean(p.body),duration:5600}),
  'error':p=>({tone:'error',icon:'alert',title:p.title||'Не удалось выполнить действие',body:clean(p.message,220),duration:8000}),
  'info':p=>({tone:'neutral',icon:'info',title:clean(p.title||p.message,120),body:clean(p.body),duration:4000})
 };
 function describe(type,payload={}){
  const event=(TYPES[type]||TYPES.info)(payload);
  event.type=type;
  // Only app-local hash destinations are accepted; text is always assigned via textContent.
  if(typeof event.href!=='string'||!/^#(?:(?:results|meetings|groups|group)(?:\/[a-zA-Z0-9-]{1,80})?|results\/[a-zA-Z0-9-]{1,80}\/chat)$/.test(event.href)){delete event.href;delete event.action}
  return event;
 }
 function changedVotes(before,after){
  const result=[],previous=new Map((before?.meetings||[]).map(m=>[m.id,m]));
  for(const meeting of after?.meetings||[]){
   const old=previous.get(meeting.id);if(!old||meeting.example)continue;
   const answered=meeting.participants.filter(p=>Object.hasOwn(meeting.votes||{},p.id)).length,total=meeting.participants.length;
   for(const p of meeting.participants){
    if(p.id===meeting.hostId||!Object.hasOwn(meeting.votes||{},p.id))continue;
    const newVote=meeting.votes[p.id],oldVote=old.votes?.[p.id],updated=Array.isArray(oldVote);
    if(!Array.isArray(newVote)||updated&&oldVote.slice().sort().join('|')===newVote.slice().sort().join('|'))continue;
    result.push({meeting:meeting.title,person:p.name,answered,total,updated,href:'#results/'+meeting.id,meetingId:meeting.id,participantId:p.id});
   }
  }
  return result;
 }
 if(typeof module==='object'&&module.exports){module.exports={describe,changedVotes};return}
 const host=document.getElementById('notification-host'),live=document.getElementById('notification-live'),urgent=document.getElementById('notification-urgent');
 if(!host||!live||!urgent)return;
 const ICONS={
  calendar:'<rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v4m8-4v4M4 10h16m-8 3v5m-2.5-2.5h5"/>',
  'calendar-check':'<rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 3v4m8-4v4M4 10h16m-12 5 2.5 2.5 5-5"/>',
  vote:'<path d="M5 11h4l2.2-5 3.2 12 2.2-7H20"/><circle cx="12" cy="12" r="9" stroke-opacity=".35"/>',
  check:'<path d="m6 12 4 4 8-8"/><circle cx="12" cy="12" r="9" stroke-opacity=".45"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/>',
  alert:'<path d="m10.5 4-8 14a1.5 1.5 0 0 0 1.3 2.2h16.4A1.5 1.5 0 0 0 21.5 18l-8-14a1.7 1.7 0 0 0-3 0ZM12 9v4m0 3h.01"/>',
  announce:'<path d="M3 9h5l11-5v16L8 15H3zM8 15l2 6h3l-2-5m10-7h2m-2 6h2"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>'
 };
 const svg=(path,size=24)=>'<svg xmlns="http://www.w3.org/2000/svg" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
 const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!=null)el.textContent=text;return el};
 let active=null,queue=[],serial=0,entranceAdapter=null;
 const reduced=()=>root.RitmMotion?root.RitmMotion.enabled()===false:root.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const events=new EventTarget();
 function setTop(){
  const header=document.querySelector('.topbar')?.getBoundingClientRect();
  const top=Math.max(14,Math.min(105,Math.max(0,header?.bottom||0)+13));
  host.style.setProperty('--notice-top',top+'px');
 }
 function notify(type,payload={}){
  const info=describe(type,payload),key=payload.eventId||'';
  if(key&&(active?.key===key||queue.some(n=>n.key===key)))return false;
  const item={id:'notice-'+(++serial),key,detail:info};
  if(queue.length>=12)queue.shift();
  queue.push(item);next();return item.id;
 }
 function showCard(item){
  const d=item.detail,card=make('article','ritm-notice');card.dataset.tone=d.tone;card.dataset.event=d.type;card.dataset.noticeId=item.id;
  const icon=make('div','notice-icon');icon.innerHTML=svg(ICONS[d.icon]||ICONS.info);
  const copy=make('div','notice-copy');copy.append(make('strong','notice-title',d.title));
  if(d.body)copy.append(make('p','notice-body',d.body));
  if(d.meta)copy.append(make('p','notice-meta',d.meta));
  if(d.progress){
   const [answered,total]=d.progress,steps=make('div','notice-votes');steps.setAttribute('aria-hidden','true');
   for(let i=0;i<Math.min(16,total);i++){const step=make('i');if(i<answered)step.className='filled';steps.append(step)}
   copy.append(steps)
  }
  if(d.action&&d.href){
   const action=make('a','notice-action',d.action);action.href=d.href;const arrow=make('span','notice-action-arrow');arrow.innerHTML=svg('<path d="M7 17 17 7M7 7h10v10"/>',14);action.append(arrow);action.addEventListener('click',()=>dismiss(item.id));copy.append(action)
  }
  const close=make('button','notice-close');close.type='button';close.setAttribute('aria-label','Закрыть уведомление');close.innerHTML=svg('<path d="m7 7 10 10M17 7 7 17"/>',19);close.addEventListener('click',()=>dismiss(item.id)); 
  const countdown=make('div','notice-countdown');countdown.setAttribute('aria-hidden','true');const bar=make('i');countdown.append(bar);
  const crack=make('span','notice-crack');crack.setAttribute('aria-hidden','true');
  crack.innerHTML='<svg viewBox="0 0 64 34" fill="none" xmlns="http://www.w3.org/2000/svg"><g class="crack-shadow" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" stroke-linejoin="miter"><path pathLength="1" d="M32 34 31 26 36 21 32 14 38 9 37 2M31 26 22 23 18 17 10 15M36 21 45 19 50 13 57 12M32 14 24 11 22 5M45 19 49 25 58 26M31 26 26 31 18 32"/></g><g class="crack-light" stroke="currentColor" stroke-width=".8" stroke-linecap="square" stroke-linejoin="miter"><path pathLength="1" d="M32 34 31 26 36 21 32 14 38 9 37 2M31 26 22 23 18 17 10 15M36 21 45 19 50 13 57 12M32 14 24 11 22 5M45 19 49 25 58 26M31 26 26 31 18 32"/></g></svg>';
  card.append(icon,copy,close,crack,countdown);
  item.card=card;item.bar=bar;item.abort=new AbortController();item.remaining=d.duration||4800;item.holds=new Set();item.phase='enter';item.entranceDone=false;item.card.dataset.phase='enter';
  if(document.hidden)item.holds.add('document');
  // A card can slide under a parked mouse during the hook. Do not pause until
  // it is readable; even deliberate hover pauses are bounded.
  card.addEventListener('pointerenter',()=>{if(item.phase!=='shown'||item.hoverUsed)return;item.hoverUsed=true;hold(item,'pointer');clearTimeout(item.hoverTimer);item.hoverTimer=setTimeout(()=>release(item,'pointer'),1400)});card.addEventListener('pointerleave',()=>{clearTimeout(item.hoverTimer);release(item,'pointer')});
  card.addEventListener('focusin',()=>hold(item,'focus'));card.addEventListener('focusout',e=>{if(!card.contains(e.relatedTarget))release(item,'focus')});
  return card;
 }
 async function defaultEnter(item){
  if(reduced())return;
  const card=item.card,rect=card.getBoundingClientRect(),distance=rect.bottom+28;
  const a=card.animate([{transform:'translate3d(0,-'+distance+'px,0)',opacity:0},{transform:'translate3d(0,0,0)',opacity:1}],{duration:380,easing:'cubic-bezier(.22,1,.36,1)',fill:'both'});
  item.animation=a;try{await a.finished}catch{}finally{a.cancel();if(item.animation===a)item.animation=null}
 }
 function announce(item){
  const text=[item.detail.title,item.detail.body,item.detail.meta].filter(Boolean).join('. ');
  const target=item.detail.tone==='error'?urgent:live;target.textContent='';requestAnimationFrame(()=>{if(active===item)target.textContent=text})
 }
 function next(){
  if(active||!queue.length)return;
  const item=queue.shift();active=item;setTop();
  root.RitmMotion?.interruptPage?.();host.replaceChildren(showCard(item));announce(item);
  events.dispatchEvent(new CustomEvent('before-enter',{detail:{id:item.id,type:item.detail.type,element:item.card}}));
  const markShown=()=>{
   if(active!==item||item.abort.signal.aborted||item.phase!=='enter')return;
   if(item.detail.type==='hook.preview'&&!item.card.dataset.hookMode){item.card.dataset.hookMode='fallback';const meta=item.card.querySelector('.notice-meta');if(meta)meta.textContent=reduced()?'Анимации отключены.':'3D-режим недоступен. Проверьте WebGL2.'}
   item.phase='shown';item.card.dataset.phase='shown';events.dispatchEvent(new CustomEvent('shown',{detail:{id:item.id,type:item.detail.type,element:item.card}}));root.RitmSound?.play(item.detail);resume(item);
  };
  const enter=async()=>{
   try{
    if(!reduced()&&entranceAdapter){
     try{await entranceAdapter({element:item.card,detail:{...item.detail},getRect:()=>item.card.getBoundingClientRect(),playDefault:()=>defaultEnter(item),onSettled:markShown,signal:item.abort.signal})}
     catch(e){if(!item.abort.signal.aborted)await defaultEnter(item)}
    }else await defaultEnter(item);
   }finally{item.entranceDone=true;markShown();if(active===item&&item.phase==='exit'&&item.exitDone)removeItem(item)}
  };
  enter();
 }
 function resume(item){
  if(active!==item||item.phase!=='shown'||item.holds.size||item.timer)return;
  if(item.remaining<=0){dismiss(item.id);return}
  item.started=performance.now();const ratio=item.remaining/(item.detail.duration||4800);
  item.bar.style.transform='scaleX('+ratio+')';
  if(!reduced()){
   item.countdown=item.bar.animate([{transform:'scaleX('+ratio+')'},{transform:'scaleX(0)'}],{duration:item.remaining,easing:'linear',fill:'forwards'});
  }
  item.timer=setTimeout(()=>{item.timer=null;dismiss(item.id,true)},item.remaining);
 }
 function hold(item,why){
  item.holds.add(why);if(item.timer){clearTimeout(item.timer);item.timer=null;item.remaining=Math.max(0,item.remaining-(performance.now()-item.started));item.countdown?.cancel();item.countdown=null;item.bar.style.transform='scaleX('+item.remaining/(item.detail.duration||4800)+')'}
 }
 function release(item,why){item.holds.delete(why);resume(item)}
 function removeItem(item){
  if(active!==item)return;clearTimeout(item.hoverTimer);host.replaceChildren();active=null;events.dispatchEvent(new CustomEvent('dismissed',{detail:{id:item.id,type:item.detail.type}}));next();
 }
 async function dismiss(id,automatic=false){
  const item=active;if(!item||item.id!==id||item.phase==='exit')return false;
  item.phase='exit';item.card.dataset.phase='exit';clearTimeout(item.timer);clearTimeout(item.hoverTimer);item.animation?.cancel();item.countdown?.cancel();
  // A timed dismissal hides the card independently of the already-landed
  // hook; the actor can finish the flip even on slow hardware.
  if(!automatic)item.abort.abort();
  item.card.style.pointerEvents='none';
  if(!reduced()){
   const a=item.card.animate([{transform:'translateY(0)',opacity:1},{transform:'translateY(-12px)',opacity:0}],{duration:280,easing:'cubic-bezier(.45,0,.7,1)',fill:'forwards'});
   item.animation=a;try{await a.finished}catch{}item.card.style.opacity='0';a.cancel();
  }else item.card.style.opacity='0';
  item.card.style.visibility='hidden';item.exitDone=true;
  if(item.entranceDone||!automatic)removeItem(item);
  return true;
 }
 document.addEventListener('visibilitychange',()=>{if(active){if(document.hidden)hold(active,'document');else release(active,'document')}});
 document.addEventListener('ritm:render',setTop);window.addEventListener('resize',setTop);window.visualViewport?.addEventListener('resize',setTop);
 document.addEventListener('ritm:motion',()=>{if(reduced()&&active){active.animation?.finish();active.countdown?.cancel()}});
 function clear(){
  queue=[];const item=active;active=null;if(item){clearTimeout(item.timer);clearTimeout(item.hoverTimer);item.abort.abort();item.animation?.cancel();item.countdown?.cancel()}
  host.replaceChildren();live.textContent='';urgent.textContent='';root.RitmSound?.stop();
 }
 root.RitmNotifications={notify,describe,changedVotes,events,dismiss,clear,setEntrance(adapter){if(adapter!==null&&typeof adapter!=='function')throw TypeError('Expected animation adapter');entranceAdapter=adapter},get pending(){return queue.length+(active?1:0)}};
})(typeof window==='undefined'?globalThis:window);
