/* Company chat UI. Native controls, private local demonstration; no network or
   simulated incoming messages. The storage adapter can later become an API. */
(function(){
 'use strict';
 const model=window.RitmChatModel,drafts=new Map(),identities=new Map();
 let mounted=null,resume=null;
 const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el};
 const icon='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.6 8.6 0 0 1-9 8.5 10 10 0 0 1-3.5-.6L3 21l1.5-5A8 8 0 0 1 3 11.5 8.6 8.6 0 0 1 12 3a8.6 8.6 0 0 1 9 8.5Z"/><path d="M7.5 10h9m-9 4h6"/></svg>';
 const sendIcon='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="round" aria-hidden="true"><path d="m3 11 18-8-8 18-3-7-7-3Zm7 3L21 3"/></svg>';
 function panel(){return '<section class="company-chat" aria-labelledby="company-chat-title"><header class="chat-header"><div class="chat-title"><h2 id="company-chat-title">Чат компании</h2><p class="chat-local">Локальная версия. Сообщения остаются в этом браузере.</p></div><div class="field chat-identity"><label for="chat-author">Проверить от имени</label><select id="chat-author" aria-label="Проверить чат от имени участника"></select></div></header><div class="chat-history-wrap"><div class="chat-history" id="chat-history" tabindex="0" role="log" aria-live="polite" aria-relevant="additions text" aria-label="История сообщений"></div><button class="btn sm chat-latest" type="button" hidden>К новым сообщениям ↓</button></div><form class="chat-compose" id="chat-compose"><div class="field chat-input"><label class="visually-hidden" for="chat-text">Сообщение</label><textarea id="chat-text" name="message" rows="2" maxlength="'+model.MAX_LENGTH+'" placeholder="Написать компании…" aria-describedby="chat-key-hint"></textarea></div><div class="chat-compose-bottom"><span id="chat-key-hint" class="chat-key-hint">Enter — отправить · Shift+Enter — новая строка</span><span class="chat-count" aria-live="off"></span><button class="btn primary chat-send" type="submit" disabled>'+sendIcon+'<span>Отправить</span></button></div><p class="error chat-error" role="alert"></p></form></section>'}
 function dayKey(date){return date.getFullYear()+'-'+date.getMonth()+'-'+date.getDate()}
 function dateLabel(date){const today=new Date(),yesterday=new Date();yesterday.setDate(yesterday.getDate()-1);const key=dayKey(date);return key===dayKey(today)?'Сегодня':key===dayKey(yesterday)?'Вчера':new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',...(date.getFullYear()!==today.getFullYear()?{year:'numeric'}:{})}).format(date)}
 const formatTime=new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'});
 function beforeRender(){
  const panel=document.querySelector('.company-chat'),history=panel?.querySelector('.chat-history'),text=panel?.querySelector('#chat-text');
  resume=panel&&history&&text?{groupId:panel.dataset.groupId,top:history.scrollTop,near:history.scrollHeight-history.scrollTop-history.clientHeight<60,focus:document.activeElement===text,start:text.selectionStart,end:text.selectionEnd}:null;
 }
 function mount(group){
  mounted?.abort();mounted=null;
  const panel=document.querySelector('.company-chat');if(!panel||!group){resume=null;return}panel.dataset.groupId=group.id;const previous=resume?.groupId===group.id?resume:null;resume=null;
  mounted=new AbortController();const {signal}=mounted;
  const history=panel.querySelector('.chat-history'),latest=panel.querySelector('.chat-latest'),form=panel.querySelector('form'),author=panel.querySelector('#chat-author'),text=panel.querySelector('#chat-text'),send=form.querySelector('button[type=submit]'),err=panel.querySelector('.chat-error'),count=panel.querySelector('.chat-count');
  const members=model.members(group);let selected=identities.get(group.id);
  if(!selected)try{selected=sessionStorage.getItem('ritm.chat.author:'+group.id)}catch{}
  if(!members.some(m=>m.key===selected))selected=members[0].key;
  for(const person of members){const opt=make('option','',person.name);opt.value=person.key;author.append(opt)}
  author.value=selected;text.value=drafts.get(group.id)||'';
  let messages=[],renderedAuthor=null;
  const bottom=()=>{history.scrollTop=history.scrollHeight;latest.hidden=true};
  const nearBottom=()=>history.scrollHeight-history.scrollTop-history.clientHeight<60;
  function sizeInput(){text.style.height='auto';text.style.height=Math.min(138,Math.max(58,text.scrollHeight+2))+'px'}
  function controls(){drafts.set(group.id,text.value);send.disabled=!text.value.trim()||text.value.length>model.MAX_LENGTH;count.textContent=text.value.length>1700?text.value.length+'/'+model.MAX_LENGTH:'';sizeInput()}
  function addMessage(m,previous,animate){
   const date=new Date(m.at);
   if(!previous||dayKey(new Date(previous.at))!==dayKey(date))history.append(make('div','chat-day',dateLabel(date)));
   const own=m.authorKey===selected,article=make('article','chat-message'+(own?' is-own':''));article.dataset.messageId=m.id;
   const avatar=make('span','chat-avatar',m.author.slice(0,1).toUpperCase());avatar.setAttribute('aria-hidden','true');
   avatar.dataset.color=String(Math.max(0,members.findIndex(p=>p.key===m.authorKey))%4);
   const bubble=make('div','chat-bubble'),meta=make('div','chat-meta'),name=make('strong','chat-name',own?m.author+' · вы':m.author),time=make('time','chat-time',formatTime.format(date));time.dateTime=date.toISOString();
   meta.append(name,time);bubble.append(meta,make('p','chat-text',m.text));article.append(avatar,bubble);history.append(article);
   if(animate&&document.documentElement.dataset.uiMotion!=='off'&&typeof article.animate==='function'){
    const reduced=document.documentElement.dataset.uiMotion==='reduced',animation=article.animate(reduced?[{opacity:.5},{opacity:1}]:[{opacity:.25,transform:'translateY(5px)'},{opacity:1,transform:'translateY(0)'}],{duration:reduced?180:260,easing:'cubic-bezier(.25,.65,.25,1)'});animation.finished.catch(()=>{});
   }
  }
  function refresh({forceBottom=false,initial=false}={}){
   let next;try{next=model.read(localStorage,group.id)}catch{err.textContent='Не удалось прочитать историю в этом браузере.';return}
   const shouldScroll=initial||forceBottom||nearBottom(),oldTop=history.scrollTop,previousCount=messages.length;
   const append=messages.length>0&&renderedAuthor===selected&&messages.every((m,i)=>next[i]?.id===m.id);
   if(!append){history.replaceChildren();if(!next.length){const empty=make('div','chat-empty'),mark=make('div','chat-empty-mark');mark.innerHTML=icon;empty.append(mark,make('h3','','Первое сообщение'),make('p','','Обсудите планы, договоритесь о деталях или просто позовите друзей поиграть.'));history.append(empty)}}
   const start=append?messages.length:0;
   for(let i=start;i<next.length;i++)addMessage(next[i],next[i-1],!initial&&i>=previousCount);
   messages=next;renderedAuthor=selected;
   if(shouldScroll)bottom();else{history.scrollTop=oldTop;if(next.length>previousCount)latest.hidden=false}
  }
  author.addEventListener('change',()=>{selected=author.value;identities.set(group.id,selected);try{sessionStorage.setItem('ritm.chat.author:'+group.id,selected)}catch{}refresh({forceBottom:nearBottom()});},{signal});
  text.addEventListener('input',()=>{err.textContent='';controls()},{signal});
  text.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.isComposing&&!matchMedia('(pointer:coarse)').matches){e.preventDefault();if(!send.disabled)form.requestSubmit()}},{signal});
  form.addEventListener('submit',e=>{e.preventDefault();if(send.disabled)return;err.textContent='';try{model.send(localStorage,group,selected,text.value);text.value='';controls();refresh({forceBottom:true});text.focus({preventScroll:true})}catch(e){err.textContent=e.name==='QuotaExceededError'?'В браузере нет места для сообщения.':(e.message||'Не удалось сохранить сообщение.')}},{signal});
  history.addEventListener('scroll',()=>{if(nearBottom())latest.hidden=true},{signal,passive:true});latest.addEventListener('click',bottom,{signal});
  window.addEventListener('storage',e=>{if(e.key===null||e.key?.startsWith(model.prefix(group.id)))refresh()},{signal});
  controls();refresh({initial:true});if(previous){if(!previous.near)history.scrollTop=previous.top;if(previous.focus){text.focus({preventScroll:true});text.setSelectionRange(previous.start,previous.end)}}
 }
 window.RitmChat={panel,beforeRender,mount};
})();
