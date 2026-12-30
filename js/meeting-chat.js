// The same meeting panel survives workspace refreshes, including unsent text.
(function(){
 'use strict';
 const tracking=document.querySelector('meta[name="ritm-meeting-chat"]')?.content==='2';
 let current=null;
 function mount(id,token,account,title){
  const main=document.querySelector('#main');
  if(!id||!main){current=null;return}
  const focus=current?.focused;
  if(!current||current.id!==id||current.token!==token||current.account!==account)current=create(id,token,account,title);
  const guest=main.querySelector('.server-guest');
  if(guest)guest.insertBefore(current.panel,guest.querySelector(':scope > .guest-next'));
  else main.querySelector('.page-intro')?.after(current.panel);
  if(focus===current.input)current.input.focus({preventScroll:true});
  if(location.hash==='#results/'+id+'/chat'&&current.hash!==location.hash){
   current.panel.open=true;
   const panel=current.panel;
   requestAnimationFrame(()=>panel.scrollIntoView({block:'center',behavior:'instant'}));
  }
  current.hash=location.hash;
  if(current.panel.open)current.refresh();
  if(token)current.checkGuest();
 }
 function create(id,token,account,title){
  const panel=document.createElement('details');
  panel.className='meeting-talk';
  panel.innerHTML='<summary>Чат встречи <span class="small">Только участники</span></summary>'+
   '<div class="talk-content"><p class="small">Сообщения видны организатору и участникам этой встречи, включая гостей с персональными ссылками.</p>'+
   '<button type="button" class="btn sm earlier" hidden>Показать предыдущие</button>'+
   '<div role="log" aria-label="Сообщения встречи" tabindex="0" class="talk-log"></div>'+
   '<form><textarea class="input" rows="2" maxlength="2000" required aria-label="Сообщение в чат встречи" placeholder="Напишите сообщение…"></textarea>'+
   '<button class="btn primary" type="submit">Отправить</button></form><div role="status" class="error"></div></div>';
  const input=panel.querySelector('textarea'),form=input.form,send=form.querySelector('button'),
   earlier=panel.querySelector('.earlier'),log=panel.querySelector('.talk-log'),status=panel.querySelector('[role=status]');
  const session={id,token,account,panel,input,refresh,markSeen,checkGuest};
  let acknowledged=0,saving=false,checking=false,guestLatest=null;
  function visible(){
   if(document.hidden||!panel.open||!panel.isConnected||!log.lastElementChild)return false;
   const rect=log.lastElementChild.getBoundingClientRect();
   const bottom=document.querySelector('.mobile-nav')?.getBoundingClientRect();
   return rect.bottom>60&&rect.bottom<=(bottom?.height?bottom.top:innerHeight)+1&&log.scrollHeight-log.scrollTop-log.clientHeight<5;
  }
  async function markSeen(){
   if(!tracking||session!==current||saving||last<=acknowledged||!visible())return;
   const through=last;saving=true;
   try{
    await window.RitmBackend.readMeetingChat(id,token,through);
    acknowledged=through;
    if(session===current){
     if(token)checkGuest();
     else document.dispatchEvent(new Event('ritm:meeting-read'));
    }
   }catch{/* Retry on next refresh while the end of the chat is visible. */}
   finally{saving=false}
  }
  async function checkGuest(){
   if(!tracking||!token||checking||document.hidden||current!==session)return;
   checking=true;
   try{
    const data=await window.RitmBackend.chatSummary(id,token);
    if(session!==current)return;
    const latest=data.last?.id||0;
    if(guestLatest!==null&&latest>guestLatest&&latest>acknowledged&&!visible()){
     window.RitmNotifications.notify('meeting.message',{...data.last,meeting:title,eventId:'guest-chat-'+id+'-'+latest});
    }
    guestLatest=Math.max(guestLatest||0,latest);
    const summary=panel.querySelector('summary');
    let badge=summary.querySelector('.talk-unread');
    if(!data.count||latest<=acknowledged){badge?.remove();return}
    if(!badge){badge=document.createElement('span');badge.className='talk-unread';summary.append(badge)}
    badge.textContent=data.count;badge.title='Непрочитанных сообщений: '+data.count;
   }catch{/* Guest access is also checked by the invitation view. */}
   finally{checking=false}
  }
  session.visible=visible;
  log.addEventListener('scroll',markSeen,{passive:true});
  let loading=false,first=0,last=0;
  input.onfocus=()=>session.focused=input;
  input.onblur=()=>{if(panel.isConnected)session.focused=null};
  function row(msg){
   const item=document.createElement('article'),label=document.createElement('b'),body=document.createElement('p');
   if(msg.mine)item.className='own';
   const date=new Date(msg.createdAt).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
   label.textContent=(msg.mine?'Вы':msg.name)+(msg.host?' · организатор':'')+' · '+date;
   body.textContent=msg.body;item.append(label,body);return item;
  }
  async function refresh(mode='latest'){
   if(loading||session!==current||!panel.isConnected)return;
   const older=mode==='older',posting=mode==='send',text=input.value.trim();
   if(posting&&!text){input.focus();return}
   loading=true;send.disabled=earlier.disabled=true;
   try{
    const data=await window.RitmBackend.meetingChat(id,token,older?first:null,posting?text:null);
    if(session!==current)return;
    status.textContent='';
    if(posting&&input.value.trim()===text)input.value='';
    const rows=data.messages,atEnd=log.scrollHeight-log.scrollTop-log.clientHeight<48;
    if(!rows.length&&!first&&log.textContent)return;
    if(!first||(!older&&data.more&&rows[0].id>last)){
     log.replaceChildren(...rows.map(row));earlier.hidden=!data.more;
     if(!rows.length)log.textContent='Здесь пока тихо. Обсудите место встречи или другие детали.';
     first=rows[0]?.id||0;last=rows.at(-1)?.id||0;log.scrollTop=log.scrollHeight;
    }else if(older){
     const height=log.scrollHeight;
     log.prepend(...rows.map(row));first=rows[0]?.id||first;earlier.hidden=!data.more;
     log.scrollTop+=log.scrollHeight-height;
    }else{
     const fresh=rows.filter(m=>m.id>last);
     log.append(...fresh.map(row));last=fresh.at(-1)?.id||last;
     if(atEnd||posting)log.scrollTop=log.scrollHeight;
    }
    requestAnimationFrame(markSeen);
   }catch(error){
    if([401,403,404].includes(error.status)){log.replaceChildren();first=last=0;earlier.hidden=true}
    status.textContent=error.message||'Не удалось загрузить чат';
   }finally{loading=false;send.disabled=earlier.disabled=false}
  }
  panel.ontoggle=()=>{if(panel.open)refresh()};
  earlier.onclick=()=>refresh('older');
  form.onsubmit=e=>{e.preventDefault();e.stopPropagation();refresh('send')};
  input.onkeydown=e=>{
   if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!matchMedia('(pointer:coarse)').matches){e.preventDefault();form.requestSubmit()}
  };
  return session;
 }
 document.addEventListener('click',e=>{
  const link=e.target.closest('a[href]');
  if(!current||!link||link.hash!=='#results/'+current.id+'/chat'||location.hash!==link.hash)return;
  e.preventDefault();
  current.panel.open=true;
  current.panel.scrollIntoView({block:'center',behavior:'instant'});
 });
 window.addEventListener('scroll',()=>current?.markSeen(),{passive:true});
 document.addEventListener('visibilitychange',()=>current?.markSeen());
 setInterval(()=>{
  if(!current||document.hidden)return;
  if(current.panel.open)current.refresh();
  if(current.token)current.checkGuest();
 },3500);
 window.RitmMeetingChat={mount,reading:id=>current?.id===id&&current.visible()};
})();
