/* Enabled only when the Nest server injects its API meta tag. The existing
   GitHub Pages build remains a separate local prototype. */
(function(){
 'use strict';
 const base=document.querySelector('meta[name=ritm-backend]')?.content;
 const active=base==='/api/v1';let expectedAccount=null;let reloading=false;
 const sessionKey='ritm.session.changed.v1';
 function resetPage(){if(reloading)return;reloading=true;window.RitmNotifications?.clear();window.RitmChat?.clear();location.reload()}
 if(active)window.addEventListener('storage',e=>{if(e.key===sessionKey)resetPage()});
 function broadcastSessionChange(){try{localStorage.setItem(sessionKey,crypto.randomUUID())}catch{}}
 async function request(path,{method='GET',body,token,share,claimKey}={}){
  if(!active)throw Error('Серверный режим недоступен.');
  const headers={Accept:'application/json'};
  const unbound=['/auth/me','/auth/login','/auth/register','/auth/external'].includes(path);
  if(!unbound)headers['X-Ritm-Account']=expectedAccount||'guest';
  if(body!==undefined)headers['Content-Type']='application/json';
  if(token)headers.Authorization='Guest '+token;
  if(share){headers.Authorization='Share '+share;if(claimKey)headers['X-Ritm-Claim']=claimKey}
  let res;try{res=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),credentials:'same-origin',cache:'no-store'})}catch{throw Error('Сервер недоступен. Проверьте подключение и повторите попытку.')}
  let data;try{data=await res.json()}catch{throw Error('Сервер вернул неизвестный ответ.')}
  if(!res.ok){if(data.code==='SESSION_CHANGED')resetPage();const error=new Error(Array.isArray(data.message)?data.message.join(' '):(data.message||'Запрос не выполнен.'));error.status=res.status;throw error}
  if(unbound)expectedAccount=data.user?.id||null;else if(path==='/auth/logout')expectedAccount=null;
  if(['/auth/login','/auth/register','/auth/external','/auth/logout'].includes(path))broadcastSessionChange();
  return data;
 }
 const enc=encodeURIComponent;
 window.RitmBackend={active,integrations:()=>request('/integrations'),discordOAuthStart:()=>request('/integrations/discord/oauth/start',{method:'POST',body:{}}),discordOAuthFinish:body=>request('/integrations/discord/oauth/finish',{method:'POST',body}),linkProvider:provider=>request('/integrations/'+enc(provider)+'/link',{method:'POST',body:{}}),unlinkProvider:provider=>request('/integrations/'+enc(provider)+'/unlink',{method:'POST',body:{}}),externalLogin:body=>request('/auth/external',{method:'POST',body}),requestAccess:(token,personal=false)=>request(personal?'/guest/account-request':'/share/account-request',{method:'POST',...(personal?{token}:{share:token}),body:{}}),decideAccess:(id,rid,approve)=>request('/meetings/'+enc(id)+'/access/'+enc(rid),{method:'POST',body:{approve}}),chat:(id,before,after)=>request('/companies/'+enc(id)+'/chat'+(before?'?before='+enc(before):after?'?after='+enc(after):'')),sendChat:(id,body)=>request('/companies/'+enc(id)+'/chat',{method:'POST',body}),removeCompany:id=>request('/companies/'+enc(id),{method:'DELETE'}),addCompanyMember:(id,body)=>request('/companies/'+enc(id)+'/members',{method:'POST',body}),companyInvite:(id,member)=>request('/companies/'+enc(id)+'/members/'+enc(member)+'/invite',{method:'POST',body:{}}),disconnect:(id,member)=>request('/companies/'+enc(id)+'/members/'+enc(member)+'/disconnect',{method:'POST',body:{}}),companyPreview:token=>request('/companies/join/preview',{method:'POST',body:{token}}),companyJoin:token=>request('/companies/join',{method:'POST',body:{token}}),memberVote:(id,choices,remember)=>request('/member-meetings/'+enc(id)+'/vote',{method:'PUT',body:{choices,remember}}),avatar:avatarId=>request('/profile/avatar',{method:'PUT',body:{avatarId}}),profile:body=>request('/profile',{method:'PUT',body}),notices:before=>request('/notifications'+(before?'?before='+enc(before):'')),readNotices:body=>request('/notifications/read',{method:'POST',body}),me:()=>request('/auth/me'),register:body=>request('/auth/register',{method:'POST',body}),login:body=>request('/auth/login',{method:'POST',body}),logout:()=>request('/auth/logout',{method:'POST',body:{}}),meetingChat:(id,token,before,body)=>request('/meetings/'+enc(id)+'/chat'+(before?'?before='+enc(before):''),{token,...(body?{method:'POST',body:{body}}:{})}),workspace:()=>request('/workspace'),create:body=>request('/meetings',{method:'POST',body}),vote:(id,choices)=>request('/meetings/'+encodeURIComponent(id)+'/vote',{method:'PUT',body:{choices}}),confirm:(id,slotId,allowPartial)=>request('/meetings/'+encodeURIComponent(id)+'/confirm',{method:'POST',body:{slotId,allowPartial}}),rotate:(id,participantId)=>request('/meetings/'+encodeURIComponent(id)+'/invites/'+encodeURIComponent(participantId)+'/rotate',{method:'POST',body:{}}),rotateShare:id=>request('/meetings/'+encodeURIComponent(id)+'/share/rotate',{method:'POST',body:{}}),resetParticipant:(id,participantId)=>request('/meetings/'+encodeURIComponent(id)+'/invites/'+encodeURIComponent(participantId)+'/reset',{method:'POST',body:{clearResponse:true}}),share:(share,claimKey)=>request('/share',{share,claimKey}),claim:(share,claimKey,participantId)=>request('/share/claim',{method:'POST',share,claimKey,body:{participantId}}),remove:id=>request('/meetings/'+encodeURIComponent(id),{method:'DELETE'}),guest:token=>request('/guest',{token}),guestVote:(token,choices,remember)=>request('/guest/vote',{method:'PUT',token,body:{choices,remember}})};
})();
