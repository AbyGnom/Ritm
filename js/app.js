(function(){
'use strict';
const M=RitmModel, app=document.querySelector('#app'),B=window.RitmBackend,server=!!B?.active,beta=server&&document.querySelector('meta[name=ritm-beta]')?.content==='closed';
let state=server?M.empty():M.read(localStorage),draft=null,lastRoute='',guestReceipt=state.lastReceipt||null;
let account=null,authRegister=false,authTarget='#create',workspaceSeq=0,busy=0,serverReady=!server,serverFailure='',guestData=null,guestRouteToken=null,guestError='',guestLoading=false,guestSeq=0,guestSaved=false,workspaceLoaded=!server;
let joinRouteToken=null,joinData=null,joinError='',joinLoading=false,joinSeq=0,guestResultsOpen=false,guestPollBusy=false;
let authExternal=false,integrationStatus={identities:[]},integrationReturn=null;const integrationLinks=new Map();
let discordReturn=null;
const mailAvailable=server&&['enabled','required'].includes(B?.emailMode);
const mailViews=new Set(['verify-email','reset-password','forgot-password']);
let mailLink=null,mailDone='',mailStatus='';
// Keep bearer credentials out of page history and never store them in local/session storage.
// Opening a confirmation link shows an explicit button; scanners cannot redeem by GET.
function captureMailLink(){
 if(!server)return;
 const match=location.hash.match(/^#(verify-email|reset-password)\/(.*)$/);
 if(match){mailLink={kind:match[1],token:/^[A-Za-z0-9_-]{43}$/.test(match[2])?match[2]:null};mailDone='';mailStatus='';history.replaceState(null,'',location.pathname+location.search+'#'+match[1]);}
}
captureMailLink();
if(server&&location.hash.startsWith('#discord-return?')){
 const q=new URLSearchParams(location.hash.slice('#discord-return?'.length));
 discordReturn={state:q.get('state'),code:q.get('code'),iss:q.get('iss'),error:q.get('error')};
 history.replaceState(null,'',location.pathname+'#account');
 try{integrationReturn=sessionStorage.getItem('ritm.discord.return');sessionStorage.removeItem('ritm.discord.return')}catch{}
 if(!/^#(?:join|guest)\/[A-Za-z0-9_.-]+$/.test(integrationReturn||''))integrationReturn=null;
}
const openedPersonal=new Set(),companyLinks=new Map();
 let companyPreviewToken=null,companyPreviewData=null,companyPreviewError='',companyPreviewLoading=false,noticeInbox={items:[],unread:0,important:[],hasMore:false},noticeHistory=[],noticeMore=false,noticeSeq=0,noticeWho=null,noticeBusy=false,noticeSeen=new Set();
 let noticePanelOpen=false,noticePanelEpoch=0,noticeAction=null,noticePanelError='',noticeFocusRoute=null;
 const platforms={steam:'Steam',discord:'Discord',telegram:'Telegram'};
 const platformPaths={"telegram":"M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z","discord":"M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z","steam":"M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.862 20.307 6.486 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.605 0 11.979 0zM7.54 18.21l-1.473-.61c.262.543.714.999 1.314 1.25 1.297.539 2.793-.076 3.332-1.375.263-.63.264-1.319.005-1.949s-.75-1.121-1.377-1.383c-.624-.26-1.29-.249-1.878-.03l1.523.63c.956.4 1.409 1.5 1.009 2.455-.397.957-1.497 1.41-2.454 1.012H7.54zm11.415-9.303c0-1.662-1.353-3.015-3.015-3.015-1.665 0-3.015 1.353-3.015 3.015 0 1.665 1.35 3.015 3.015 3.015 1.663 0 3.015-1.35 3.015-3.015zm-5.273-.005c0-1.252 1.013-2.266 2.265-2.266 1.249 0 2.266 1.014 2.266 2.266 0 1.251-1.017 2.265-2.266 2.265-1.253 0-2.265-1.014-2.265-2.265z"};
 // Brand paths: Simple Icons 14.15.0 (CC0; brand marks remain trademarks).
 function platformIcon(p,size=20){const d=platformPaths[p];return typeof d==='string'?'<svg class="platform-icon platform-icon-'+p+'" viewBox="0 0 24 24" width="'+size+'" height="'+size+'" fill="currentColor" aria-hidden="true" focusable="false"><path d="'+d+'"/></svg>':''}
const guestViews=new Set(['guest','join']);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={
 moon:'<path d="M20 15.2A8.3 8.3 0 0 1 8.8 4 8.8 8.8 0 1 0 20 15.2Z"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4"/>',
 plus:'<path d="M12 5v14M5 12h14"/>', account:'<circle cx="12" cy="8" r="3.4"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>', calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h3m3 0h3"/>',
 people:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m5 9v-2a5 5 0 0 0-3-4.6"/>',
 home:'<path d="m3 11 9-8 9 8v9H3zM9 20v-6h6v6"/>',
 volume:'<path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>', muted:'<path d="M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5"/>',
 alert:'<path d="m12 3 10 18H2L12 3ZM12 9v5m0 3h.01"/>',
 check:'<path d="m5 12 4 4L19 6"/>', link:'<path d="m10 13 4-4m-6 7-2 2a4 4 0 0 1-5-5l4-4a4 4 0 0 1 5 0m4 6a4 4 0 0 0 5 0l4-4a4 4 0 0 0-5-5l-2 2"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', lock:'<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
 x:'<path d="m6 6 12 12M18 6 6 18"/>', arrow:'<path d="M6 18 18 6M8 6h10v10"/>', repeat:'<path d="M20 8H5l4-4M5 16h15l-4 4M20 8l-4 4M5 16l4-4"/>'
};
const icon=(name,size=21)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[name]+'</svg>';
const btn=(label,href,kind='')=>'<a class="btn '+kind+'" href="'+esc(href)+'">'+label+'</a>';
const action=(label,name,kind='',extra='')=>'<button type="button" class="btn '+kind+'" data-action="'+name+'" '+extra+'>'+label+'</button>';
const badge=(label,color='neutral')=>'<span class="badge '+color+'">'+esc(label)+'</span>';
const logo=()=>'<a class="brand" href="#home" aria-label="Ритм, на главную"><svg class="brand-mark" width="40" height="32" viewBox="0 0 48 36" fill="none" aria-hidden="true"><path d="M2 19h11l6-14 8 26 7-12h12" stroke="currentColor" stroke-width="3.5" stroke-linecap="square" stroke-linejoin="miter"/></svg><span>РИТМ</span></a>';
const dateLabel=d=>new Intl.DateTimeFormat('ru-RU',{weekday:'short',day:'numeric',month:'long'}).format(new Date(d+'T12:00:00'));
const time=s=>s.start+'–'+s.end;
const ava=(p,i=0)=>'<span class="avatar '+['lav','mint','pink','yellow'][i%4]+'" title="'+esc(p.name)+'">'+esc(p.name.slice(0,1).toUpperCase())+'</span>';
const avas=people=>'<div class="avatar-row">'+people.slice(0,6).map(ava).join('')+(people.length>6?'<span class="small"> &nbsp;+'+(people.length-6)+'</span>':'')+'</div>';
const plural=(n,one,two,many)=>n%100>=11&&n%100<=14?many:n%10===1?one:n%10>=2&&n%10<=4?two:many;
const npeople=n=>n+' '+plural(n,'участник','участника','участников');
const fullUrl=route=>location.href.split('#')[0]+route;
const invitation=m=>fullUrl('#invite/'+M.encode(M.publicMeeting(m)));
const getMeeting=id=>state.meetings.find(m=>m.id===id);
const getGroup=id=>state.groups.find(g=>g.id===id);
const fallback=msg=>'<section class="card empty"><div class="step-icon yellow">'+icon('lock')+'</div><h2>Не удалось открыть</h2><p>'+esc(msg)+'</p>'+btn('К моим встречам','#meetings','primary')+'</section>';
const notify=(type,payload={})=>window.RitmNotifications.notify(type,payload);
function save(){if(server)throw Error('Локальное сохранение отключено в серверном режиме.');try{M.write(localStorage,state);return true}catch(e){state=M.read(localStorage);guestReceipt=state.lastReceipt||null;notify('error',{title:'Данные не сохранены',message:'Проверьте доступ к хранилищу браузера.'});return false}}
function successToast(message){notify('success',{title:message})}
function votePayload(m,id,updated=false){
 const r=M.rank(m),p=m.participants.find(p=>p.id===id);
 return {meeting:m.title,person:p?.name||'Участник',answered:r.answered,total:r.total,updated,href:'#results/'+m.id};
}
function importNotice(m,b,old){
 const updated=Array.isArray(old),choices=m.votes[b.participantId]||[];
 if(updated&&old.slice().sort().join('|')===choices.slice().sort().join('|'))successToast('Этот ответ уже учтён');
 else notify('vote.received',votePayload(m,b.participantId,updated));
}
function route(){const hash=location.hash.slice(1)||'home';const [view,arg]=hash.split('/');return {view,arg,hash}}
function motionButton(){const enabled=window.RitmMotion?.enabled()!==false;return '<button class="icon-btn motion-toggle" type="button" data-action="motion" title="'+(enabled?'Выключить анимации':'Включить анимации')+'" aria-label="'+(enabled?'Выключить анимации':'Включить анимации')+'" aria-pressed="'+enabled+'"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 13h3l3-7 4 12 3-7h3"/><path d="M4 5h4M16 19h4"/></svg></button>'}
function soundButton(){const enabled=window.RitmSound?.enabled()!==false;const label=enabled?'Выключить звуки уведомлений':'Включить звуки уведомлений';return '<button class="icon-btn sound-toggle" type="button" data-action="sound" title="'+label+'" aria-label="'+label+'" aria-pressed="'+enabled+'">'+icon(enabled?'volume':'muted',20)+'</button>'}
function hookPreviewButton(){return '<button class="hook-preview-btn" type="button" data-action="hook-preview" title="Тест анимации уведомления Босса">Хук</button>'}
function themeButton(){const dark=document.documentElement.dataset.theme==='dark';return '<button class="icon-btn" type="button" data-action="theme" title="'+(dark?'Светлая тема':'Тёмная тема')+'" aria-label="'+(dark?'Включить светлую тему':'Включить тёмную тему')+'">'+icon(dark?'sun':'moon')+'</button>'}
function pulseNavigation(){
 const names=['Свой ритм','Предложить','Совпасть','Повторить'];
 return '<nav class="pulse-rail" aria-label="Слайды главной">'+names.map((name,i)=>'<button type="button" data-pulse-go="'+i+'" aria-label="Слайд '+(i+1)+': '+name+'" title="'+name+'" aria-current="'+(i===0)+'"><span></span><small>0'+(i+1)+'</small></button>').join('')+'</nav>';
}
function noticeButton(){return '<button type="button" class="icon-btn notice-inbox-button" data-action="notice-toggle" aria-haspopup="dialog" aria-expanded="'+noticePanelOpen+'" aria-controls="notice-dropdown" aria-label="Уведомления'+(noticeInbox.unread?', непрочитанных '+noticeInbox.unread:'')+'" title="Уведомления">'+icon('bell',20)+'<span class="notice-number" aria-hidden="true" '+(noticeInbox.unread?'':'hidden')+'>'+Math.min(99,noticeInbox.unread)+(noticeInbox.unread>99?'+':'')+'</span></button>'}
 function paintMeetingCounts(){
  if(!account)return;
  const counts=new Map(state.meetings.map(m=>[m.id,m.chatUnread||0]));
  const total=state.meetings.reduce((n,m)=>n+(m.chatUnread||0),0);
  function paint(node,count,href){
   if(!node)return;
   let badge=node.querySelector('.talk-unread');
   if(!count){badge?.remove();return}
   if(!badge){
    badge=document.createElement(href?'a':'span');badge.className='talk-unread';
    if(href)badge.href=href;
    node.append(badge);
   }
   badge.textContent=count>99?'99+':String(count);
   badge.title='Непрочитанных сообщений: '+count;
   badge.setAttribute('aria-label',badge.title);
  }
  for(const node of document.querySelectorAll('nav a[href="#meetings"]'))paint(node,total);
  for(const row of document.querySelectorAll('[data-chat-meeting]')){
   const id=row.dataset.chatMeeting;
   paint(row.querySelector('.status-line'),counts.get(id),'#results/'+id+'/chat');
  }
  const id=route().arg;
  if(route().view==='results')paint(document.querySelector('.meeting-talk summary'),counts.get(id));
  window.RitmMotion?.syncNav();
 }
 function layout(content,view,guest=false){
 const nav=[['home','Главная','home'],['meetings','Мои встречи','calendar'],['groups','Компании','people']];
 const active=view==='create'||view==='results'||view==='response'?'meetings':view==='group'?'groups':view;
 const links=nav.map(([key,label])=>'<a href="#'+key+'" class="'+(active===key?'active':'')+'" '+(active===key?'aria-current="page"':'')+'>'+label+'</a>').join('');
 const mobile=nav.map(([key,label,i])=>'<a href="#'+key+'" class="'+(active===key?'active':'')+'" '+(active===key?'aria-current="page"':'')+'>'+icon(i,20)+label+'</a>').join('');
 return '<div class="wrap"><header class="topbar '+(guest?'guest-header':'')+'">'+logo()+'<nav class="nav" aria-label="Основное меню">'+links+'<span class="nav-marker" aria-hidden="true"></span></nav><div class="bar-actions">'+(!guest&&!beta&&['127.0.0.1','localhost'].includes(location.hostname)&&new URLSearchParams(location.search).has('debug')?hookPreviewButton():'')+motionButton()+themeButton()+soundButton()+(server&&account&&!account.emailVerificationRequired&&!guest?noticeButton():'')+(server&&!guest?'<a class="btn server-account sm" href="#account" aria-label="'+(account?'Мой аккаунт':'Войти')+'"><span class="server-account-icon">'+icon('account',19)+'</span><span class="server-account-text">'+esc(account?.name||'Войти')+'</span></a>':'')+(!guest?btn(icon('plus',18)+' Встреча','#create','primary sm'):'')+'</div></header><main id="main">'+content+'</main><footer class="footer">'+logo()+'<span>Встречайтесь чаще. Планируйте меньше.</span><span>'+ (server?(beta?'Закрытая бета · временная база':'Серверная тестовая версия · этап 3'):'Прототип · данные хранятся в браузере') +'</span>'+''+'</footer></div>'+(!guest?'<nav class="mobile-nav" aria-label="Мобильное меню">'+mobile+'</nav>':'')+(view==='home'?pulseNavigation():'')
}
const avatarCatalog=[{id:'01',name:'Лесной жакет'},{id:'02',name:'Терракотовый худи'},{id:'03',name:'Охра'},{id:'04',name:'Зелёный свитер'}];
const avatarKnown=id=>avatarCatalog.some(a=>a.id===id),campPages=new Map();
function intro(eyebrow,title,description,cta='',room=null,sceneOverride=''){
 const kind=route().view,withHero=true;
 const mode=room?'campfire-room':sceneOverride||({
  meetings:'lounge',groups:'campfire',group:'campfire',create:'alarm',example:'arcade',
  account:'portrait','company-join':'trail',receipt:'prize',response:'prize',
  'verify-email':'post-office','reset-password':'post-office','forgot-password':'post-office'
 })[kind]||'ballot';
 const gesture={alarm:'завести будильник',portrait:'сделать игрушечное фото',arcade:'сыграть на автомате',
  trail:'повернуть указатели',ballot:'разыграть сценку с бюллетенем',prize:'подбросить кубок',
  'post-office':'отправить письмо',campfire:'сделать глоток','campfire-room':'сделать глоток'}[mode]||'поздороваться';
 const allPlayers=room?(room.members||[]).filter(p=>p.joined&&avatarKnown(p.avatarId)):[],pageCount=Math.max(1,Math.ceil(allPlayers.length/3)),page=Math.min(pageCount-1,Math.max(0,campPages.get(room?.id)||0));
 const selectedPlayers=allPlayers.slice(page*3,page*3+3).map(p=>({memberId:p.id,avatarId:p.avatarId,name:p.name}));
 const avatarPages=room&&pageCount>1?'<div class="camp-avatar-pages"><button type="button" class="btn sm" data-action="camp-players-page" data-group="'+esc(room.id)+'" data-page="'+(page-1)+'" aria-label="Предыдущие участники" '+(page===0?'disabled':'')+'>←</button><span class="small">'+(page*3+1)+'–'+Math.min(allPlayers.length,page*3+3)+' из '+allPlayers.length+'</span><button type="button" class="btn sm" data-action="camp-players-page" data-group="'+esc(room.id)+'" data-page="'+(page+1)+'" aria-label="Следующие участники" '+(page===pageCount-1?'disabled':'')+'>→</button></div>':'';
 const mayInvite=room&&!room.poll&&(!server||room.role==='owner')&&room.guests.length<(server?50:15);
 const inviteSeats=room?'<div class="camp-seat-controls">'+[0,1,2].map(i=>selectedPlayers[i]?'<span class="camp-member-label" data-camp-seat="'+i+'">'+esc(selectedPlayers[i].name)+'</span>':mayInvite?'<button type="button" class="camp-seat-invite" data-action="company-add-person" data-group="'+esc(room.id)+'" data-camp-seat="'+i+'" title="Пригласить участника" aria-label="Пригласить участника, свободное место '+(i+1)+'">'+icon('plus',22)+'</button>':'').join('')+'</div>':'';
 const motif='<div class="workspace-boss" '+(room?'data-company-id="'+esc(room.id)+'" data-avatar-seats="'+esc(JSON.stringify(selectedPlayers))+'" ':'')+'data-workspace-boss="'+mode+'"><button type="button" class="workspace-boss-stage" aria-label="Босс: '+gesture+'"><canvas aria-hidden="true"></canvas></button>'+inviteSeats+avatarPages+'</div>';
 const context=kind==='example'||kind==='invite'||kind==='guest'||kind==='join'||kind==='chat-vote'||kind==='host-vote'||kind==='response'||kind==='group'||kind==='results';
 return '<div class="page-intro '+(withHero?'with-hero':'')+'"><div class="intro-copy">'+(context&&eyebrow?'<div class="intro-context">'+eyebrow+'</div>':'')+'<h1>'+title+'</h1><p>'+description+'</p>'+(cta?'<div class="intro-actions">'+cta+'</div>':'')+'</div>'+motif+'</div>'
}
function home(){
 return `<div class="pulse-story" id="pulse-story">
   <div class="pulse-stage">
     <canvas class="pulse-canvas" id="pulse-canvas" aria-hidden="true"></canvas>
     <div class="pulse-grain"></div>
     <div class="pulse-grid"></div>
     <div class="pulse-index"><span data-pulse-number>01</span><i></i><span>04</span></div>
   <div class="pulse-chapters">
     <section class="pulse-chapter chapter-first" data-chapter="0">
       <div class="chapter-content">

         <div class="chapter-lead">
           <h1>Поймайте<br>общий <em>ритм.</em></h1>
           <div class="home-integrations" aria-label="Интеграции Ритма">
             <span class="home-integrations-label">${server?'Голосование в мессенджерах':'Интеграции серверной версии'}</span>
             <div class="home-integrations-list">
               ${['telegram','discord'].map(p=>server?'<a class="home-service" href="#account" aria-label="Подключить '+platforms[p]+'">'+platformIcon(p,20)+'<span>'+platforms[p]+'</span></a>':'<span class="home-service">'+platformIcon(p,20)+'<span>'+platforms[p]+'</span></span>').join('')}
               <span class="home-service planned">${platformIcon('steam',20)}<span>Steam</span><small>скоро</small></span>
             </div>
           </div>
         </div><div class="chapter-detail">
         <p>Предложите время встречи. Друзья отметят удобные варианты, а Ритм покажет, когда свободны все.</p>
         <div class="chapter-actions">${btn('Создать встречу '+icon('arrow',18),'#create','primary')}${action('Пример '+icon('arrow',15),'demo','quiet')}</div>
         <div class="chapter-note">Для обычной встречи гостям достаточно ссылки.</div></div>
       </div>
     </section>
     <section class="pulse-chapter align-right" data-chapter="1">
       <div class="chapter-content">

         <h2>Каждый живёт<br> в своём <em>ритме.</em></h2><div class="chapter-detail">
         <p>Предложите несколько вариантов и отправьте одну ссылку. Друзья отметят, когда могут прийти.</p>
         <div class="chapter-note">Не нужно открывать свой личный календарь.</div></div>
       </div>
     </section>
     <section class="pulse-chapter" data-chapter="2">
       <div class="chapter-content">

         <h2>Наконец-то<br> все свободны<span class="accent-period">.</span></h2><div class="chapter-detail">
         <div class="chapter-time"><span>19:30</span><small>ПЯТНИЦА / ВСТРЕЧА<br>4 ИЗ 4 СВОБОДНЫ</small></div>
         <p>Ритм сравнит ответы и покажет лучшее окно. Вы выбираете то время, которое подходит всем.</p>
         <div class="chapter-actions">${action('Открыть пример встречи '+icon('arrow',15),'demo','quiet')}</div></div>
       </div>
     </section>
     <section class="pulse-chapter align-right chapter-last" data-chapter="3">
       <div class="chapter-content">

         <h2>Встречайтесь<br> <em>чаще.</em></h2><div class="chapter-detail">
         <p>Сохраните свою компанию. В следующий раз Ритм предложит знакомые интервалы, а друзья просто подтвердят время.</p>
         <div class="chapter-actions">${btn('Создать встречу '+icon('arrow',18),'#create','primary')}${btn('Мои компании','#groups','quiet')}</div></div>
       </div>
     </section>
   </div>
   </div>
 </div>`;
}
function exampleMeeting(){
 const m=M.seed(M.empty()).meetings[0],results=M.rank(m);
 return intro('Пример встречи',esc(m.title),'Четверо друзей выбирают время для игры. Это пример, ответы не сохраняются.',btn('Создать свою встречу','#create','primary'))+
 '<div class="grid-2 workspace-layout example-layout">'+guestResults({...m,results})+
 '<aside class="card mint result-highlight"><h2>Подходит всем четверым</h2><div class="best-time">'+esc(dateLabel(results.best.date))+'<br>'+time(results.best)+'</div><p>Все отметили этот вариант. Теперь организатор может подтвердить встречу.</p></aside></div>'
}
function meetingRow(m,share=false){
 const expired=M.expired(m);
 const r=m.memberOnly?m.aggregate:M.rank(m),s=m.confirmed?m.slots.find(x=>x.id===m.confirmed.slotId):null;
 return '<article class="meeting-row" data-chat-meeting="'+esc(m.id)+'"><div><div class="status-line">'+badge(m.confirmed?'Подтверждена':expired?'Время прошло':r.total<2?'Пригласите друзей':r.complete?'Все ответили':'Ждём ответы',expired?'neutral':m.confirmed||r.total>1&&r.complete?'mint':'yellow')+(m.example?badge('Пример','lav'):'')+'</div><h3>'+esc(m.title)+'</h3><p>'+esc(m.group||'Разовая встреча')+' · '+(s?esc(dateLabel(s.date)+' · '+time(s)):r.answered+' из '+r.total+' ответили')+'</p><div class="meter" aria-label="Ответили '+r.answered+' из '+r.total+'"><span style="width:'+Math.round(r.answered/r.total*100)+'%"></span></div></div>'+(share?'<div class="company-meeting-actions">'+btn(m.confirmed?'Посмотреть':'Открыть','#results/'+m.id,'sm')+'<button type="button" class="btn sm" data-chat-share="'+esc(m.id)+'" aria-label="'+(m.confirmed?'Опубликовать итог':'Отправить голосование')+' в чат: '+esc(m.title)+'">В чат</button></div>':'<div class="meeting-row-actions">'+btn(m.confirmed?'Посмотреть':'Открыть','#results/'+m.id,'sm')+(!m.memberOnly?btn('Повторить','#create/repeat-'+m.id,'sm')+action('Удалить','delete','sm meeting-row-delete','data-id="'+esc(m.id)+'" aria-label="Удалить встречу '+esc(m.title)+'"'):'')+'</div>')+'</article>'
}
function meetings(){
 const active=[],past=[],done=[];
 for(const m of state.meetings){
   if(m.confirmed)done.push(m);
   else if(M.expired(m))past.push(m);
   else active.push(m);
 }
 const empty='<div class="card empty"><div class="step-icon lav">'+icon('calendar')+'</div><h2>Ещё нет ни одной встречи</h2><p>Создайте первую встречу или откройте пример с готовыми ответами друзей.</p><div class="actions" style="justify-content:center">'+btn('Создать встречу','#create','primary')+action('Попробовать пример','demo')+'</div></div>';
 return intro('Ваши планы','Мои встречи','Следите за ответами друзей и подтверждайте время встречи.',state.meetings.length?btn(icon('plus',18)+' Новая встреча','#create','primary'):'')+(state.meetings.length?'<div class="grid-2 workspace-layout meeting-workspace"><div class="stack workspace-sections"><section class="card list-panel"><div class="section-title"><h2>В процессе</h2>'+badge(active.length,'lav')+'</div>'+(active.length?'<div class="meeting-list">'+active.map(m=>meetingRow(m)).join('')+'</div>':'<p class="muted">Открытых приглашений нет.</p>')+'</section><section class="card list-panel"><div class="section-title"><h2>Подтверждённые</h2>'+badge(done.length,'mint')+'</div>'+(done.length?'<div class="meeting-list">'+done.map(m=>meetingRow(m)).join('')+'</div>':'<p class="muted">Здесь появятся согласованные встречи.</p>')+'</section>'+(past.length?'<section class="card list-panel"><div class="section-title"><h2>Без выбранного времени</h2>'+badge(past.length)+'</div><div class="meeting-list">'+past.map(m=>meetingRow(m)).join('')+'</div></section>':'')+'</div><aside class="card workspace-aside"><div class="step-icon">'+icon('repeat')+'</div><h2>Одни и те же друзья?</h2><p style="margin:9px 0 18px">Сохраните состав компании и повторяйте встречи без заполнения с нуля.</p>'+btn('Компании','#groups')+'</aside></div>':empty)
}
function newDraft(group){
 const friday=(()=>{let d=M.today();for(let i=1;i<=7;i++){const next=M.datePlus(d,i);if(new Date(next+'T12:00:00').getDay()===5)return next}return M.datePlus(d,1)})();
 const templates=group?M.repeat(group):[];
 return {title:group?.lastTitle||'',host:server?(account?.name||''):group?.host||'',guests:group?.guests?.join(', ')||'',group:group?.name||'',groupId:group?.id||null,identityRequired:false,note:'',slots:templates.length?templates:[{date:friday,start:'19:30',end:'21:00'},{date:M.datePlus(friday,1),start:'19:30',end:'21:00'}]}
}
function slotHtml(s,i){return '<div class="slot-row" data-slot data-preferred="'+(s.preferred?'1':'0')+'"><div class="field"><label for="date-'+i+'">Дата</label><input id="date-'+i+'" aria-label="Дата варианта '+(i+1)+'" type="date" min="'+M.today()+'" value="'+esc(s.date)+'" required></div><div class="field"><label for="start-'+i+'">Начало</label><input id="start-'+i+'" aria-label="Начало варианта '+(i+1)+'" type="time" value="'+esc(s.start)+'" required></div><div class="field"><label for="end-'+i+'">Конец</label><input id="end-'+i+'" aria-label="Конец варианта '+(i+1)+'" type="time" value="'+esc(s.end)+'" required></div><button type="button" class="remove-slot" data-action="remove-slot" data-index="'+i+'" aria-label="Удалить вариант '+(i+1)+'" '+(draft.slots.length===1?'disabled':'')+'>'+icon('x',18)+'</button></div>'}
const plans=['Посидеть с друзьями','Поиграть вечером','Сходить в кино'];
function repeatDraft(m){
 const group=getGroup(m.groupId);
 const slots=M.repeat({template:m.slots.map(s=>({...s,preferred:s.id===m.confirmed?.slotId}))});
 return {...newDraft(group),title:m.title,host:server?account.name:m.host,note:m.note||'',identityRequired:!!m.identityRequired,
  guests:m.participants.filter(p=>p.id!==m.hostId).map(p=>p.name).join(', '),slots,period:'repeat',repeating:true,quick:true};
}
function slotSummary(){
 return draft.slots.map(s=>'<div class="quick-slot"><span>'+esc(dateLabel(s.date))+'</span><b>'+esc(time(s))+'</b>'+(s.preferred?badge('В прошлый раз','mint'):'')+'</div>').join('');
}
function quickCreate(){
 const preset=plans.indexOf(draft.title),again=!!draft.repeating;
 const options=[...plans,'Свой вариант'].map((title,i)=>action('<span aria-hidden="true">'+['🍻','🎮','🎬','✎'][i]+'</span>'+title,'quick-plan','quick-plan','data-index="'+i+'" aria-pressed="'+(i===(preset<0?3:preset))+'"')).join('');
 const groups=state.groups.filter(g=>!server||g.role==='owner');
 const periods=[['weekend','Выходные'],['evening','Ближайшие вечера']];
 return intro('',again?'Повторить встречу':'Когда собираемся?',again?'Состав и время уже заполнены. Друзья ответят заново.':'Одна ссылка для всей компании.')+
 '<form id="create-form" data-quick class="quick-form card raised"><div class="quick-setup stack">'+
 '<fieldset><legend>Что в планах?</legend><div class="quick-plans">'+options+'</div></fieldset>'+
 '<div class="field" id="custom-plan" '+(preset>=0?'hidden':'')+'><label for="title">Название встречи</label><input id="title" name="title" required maxlength="100" placeholder="Например, настолки" value="'+esc(draft.title)+'"></div>'+
 (server?'':'<div class="field"><label for="host">Ваше имя</label><input id="host" name="host" required maxlength="40" autocomplete="given-name" value="'+esc(draft.host)+'"></div>')+
 (!again||!draft.groupId?'<div class="quick-company"><div class="field"><label for="quick-group">Компания</label><select id="quick-group"><option value="">Разовая встреча</option>'+groups.map(g=>'<option value="'+esc(g.id)+'" '+(draft.groupId===g.id?'selected':'')+'>'+esc(g.name)+'</option>').join('')+'</select></div>'+action('+ Создать компанию','quick-company','sm','aria-expanded="false" aria-controls="new-company"')+'</div><div class="field" id="new-company" hidden><label for="new-company-name">Название компании</label><input id="new-company-name" maxlength="60" placeholder="Например, Свои" disabled><span class="small">Компания и её общий чат появятся вместе со встречей.</span></div>':'')+
 (server?'':'<div class="field" id="guest-names-field"><label for="guests">Кого зовём?'+(again&&draft.group?' · '+esc(draft.group):'')+'</label><textarea rows="2" name="guests" id="guests" required maxlength="'+(server?2100:650)+'" placeholder="Саша, Аня, Дима">'+esc(draft.guests)+'</textarea><span class="small">Имена через запятую, без себя.</span></div>')+
 '<p class="hint" id="company-guest-hint" hidden>Состав компании заполнится автоматически. После создания отправьте друзьям одну ссылку.</p>'+
 action('Другие даты и настройки','quick-details','quiet sm')+'</div>'+
 '<div class="quick-summary stack"><fieldset><legend>Когда удобно?</legend><div class="quick-periods">'+periods.map(([key,label])=>action(label,'quick-time','sm','data-period="'+key+'" aria-pressed="'+(key===draft.period)+'"')).join('')+'</div></fieldset>'+
 '<div id="quick-times" aria-live="polite">'+slotSummary()+'</div><p class="small">Часовой пояс · '+esc(M.zone())+'. Вы свободны во всех вариантах.</p>'+
 (draft.note?'<p>'+esc(draft.note)+'</p>':'')+
 '<div id="form-error" class="error" role="alert"></div><button class="btn primary quick-submit" type="submit">Получить ссылку '+icon('arrow',18)+'</button><p class="small" id="quick-share-note">'+(draft.identityRequired?'Требуется подтверждённый аккаунт.':server?'Друзья смогут ответить без регистрации.':'В ссылке будут имена гостей. Из другого браузера ответ нужно переслать организатору.')+'</p></div></form>';
}
function create(groupId){
 if(!draft&&groupId?.startsWith('repeat-')){
  const m=getMeeting(groupId.slice(7));
  if(!m||m.memberOnly)return fallback('Встреча недоступна.');
  draft=repeatDraft(m);
 }
 if(!draft&&!groupId)draft={...newDraft(),quick:true,title:plans[0],period:'weekend',slots:M.quickSlots('weekend')};
 if(draft?.quick)return quickCreate();
 if(server&&!draft&&groupId&&getGroup(groupId)?.role!=='owner')return fallback('Новые встречи в этой компании создаёт организатор.');
 if(!draft)draft=newDraft(getGroup(groupId));
 return intro('Новая встреча','Когда соберёмся?','Предложите удобное время и отправьте друзьям ссылку на голосование.')+'<div class="grid-2 workspace-layout create-workspace"><form id="create-form" class="card raised stack form-panel"><h2>Детали встречи</h2><div class="field"><label for="title">Название встречи</label><input id="title" name="title" maxlength="100" placeholder="Например, вечер Dota 2" required value="'+esc(draft.title)+'"></div><div class="grid-even meeting-identity"><div class="field"><label for="host">Ваше имя</label><input id="host" name="host" maxlength="40" placeholder="Илья" required '+(server?'readonly':'')+' value="'+esc(draft.host)+'"></div><div class="field"><label for="group">Название компании (необязательно)</label><input id="group" name="group" maxlength="60" placeholder="Пати на вечер" value="'+esc(draft.group)+'"><span class="small">Укажите название, если нужен общий чат.</span></div></div>'+ (server?'':'<div class="field" id="guest-names-field"><label for="guests">Кого зовём?</label><textarea id="guests" name="guests" placeholder="Катя, Мария, Дима" required maxlength="'+(server?2100:650)+'">'+esc(draft.guests)+'</textarea><span class="small">Имена через запятую или с новой строки. Максимум '+(server?50:15)+'. Себя добавлять не нужно.</span></div>')+'<p class="hint" id="company-guest-hint" hidden>Состав компании заполнится автоматически. После создания отправьте друзьям одну ссылку.</p>'+(server?'<fieldset class="identity-mode"><legend>Доступ к голосованию</legend><label class="check"><input type="checkbox" name="identityRequired" '+(draft.identityRequired?'checked':'')+'> <span>Только подтверждённые аккаунты Telegram или Discord</span></label><p class="small">Приглашённые подтверждают личность через Telegram или Discord. Анонимные ответы отключены. Для обычной встречи оставьте этот пункт выключенным.</p>'+(!integrationStatus.telegram?.ready&&!integrationStatus.discord?.ready?'<p class="small">Боты ещё не подключены. Защищённая встреча станет доступна участникам после настройки.</p>':'')+'</fieldset>':'')+'<div class="field"><label for="note">Детали (необязательно)</label><textarea id="note" name="note" maxlength="300" placeholder="Где, во что играем или повод">'+esc(draft.note)+'</textarea></div><div class="form-section"><h2>Варианты времени</h2><p class="muted small" style="margin-bottom:13px">Часовой пояс организатора: '+esc(M.zone())+'. Вы свободны во всех предложенных вариантах; позже свой голос можно изменить.</p><div id="slot-list" class="stack-tight">'+draft.slots.map(slotHtml).join('')+'</div>'+(draft.slots.some(s=>s.preferred)?'<p class="small" style="margin-top:8px">Подставили прошлые варианты на следующую неделю, включая подтверждённое время.</p>':'')+'<div class="actions" style="margin-top:12px">'+action(icon('plus',18)+' Добавить вариант','add-slot','sm')+action('Добавить выходные','weekend','sm soft')+'</div></div><div class="hint">'+icon('lock',18)+' '+(server?'Одна ссылка для всей компании. Обычная встреча допускает гостей; защищённая требует подтверждения аккаунта.':'В ссылке будут имена, описание и варианты этой встречи. Личное расписание не требуется.')+'</div><div id="form-error" class="error" role="alert"></div><button class="btn primary block" type="submit">Создать приглашение</button></form><aside class="stack workspace-guide"><section class="card mint"><div class="step-icon">'+icon('link')+'</div><h2>Приглашение по ссылке</h2><p style="margin-top:9px">'+(server?'Отправьте одну ссылку в общий чат. Для защищённой встречи понадобится подтверждённый аккаунт.':'Скопируйте приглашение, отправьте в чат компании. Каждый выбирает своё имя и отмечает удобное время.')+'</p></section><section class="card"><h3>Что будет дальше</h3><div class="stack-tight" style="margin-top:15px"><div class="preview-row">'+icon('check')+' Друзья голосуют</div><div class="preview-row">'+icon('check')+' Ритм сравнивает варианты</div><div class="preview-row">'+icon('check')+' Вы подтверждаете общее окно</div></div></section><div class="hint">'+(server?'<strong>Синхронизация включена.</strong> Ответы сразу сохраняются на сервере и обновляются у организатора.':'<strong>Пока без сервера.</strong> Ответы в другом браузере можно передать организатору ссылкой на ответ.')+'</div></aside></div>'
}
function syncCompanyGuestMode(){
 const form=document.querySelector('#create-form'),field=form?.querySelector('#guest-names-field'),hint=form?.querySelector('#company-guest-hint');
 if(!form||!hint)return;
 const company=form.querySelector('#new-company-name');
 const companySelected=!!(server&&(form.hasAttribute('data-quick')?(company&&!company.disabled||form.querySelector('#quick-group')?.value||draft?.groupId):form.elements.group?.value.trim()));
 if(field){field.hidden=server;field.querySelector('textarea').required=!server;field.querySelector('textarea').disabled=server;}hint.hidden=!server;if(server)hint.textContent=companySelected?'Состав компании заполнится автоматически. После создания отправьте друзьям одну ссылку.':'Отправьте ссылку друзьям после создания. Каждый добавит себя и проголосует сам.';
 const note=form.querySelector('#quick-share-note');if(server&&note)note.textContent=draft.identityRequired?'Требуется подтверждённый аккаунт.':companySelected?'Друзья вступят в компанию под своими аккаунтами.':'Друзья смогут ответить без регистрации.';
}
function syncDraft(){
 const form=document.querySelector('#create-form');if(!form||!draft)return;
 if(form.hasAttribute('data-quick')){
  const company=form.querySelector('#new-company-name');
  if(company&&!company.disabled){
   const value=company.value.trim();
   if(!value||state.groups.some(g=>g.name.trim().toLowerCase()===value.toLowerCase())){
    company.setCustomValidity(!value?'Введите название компании.':'Такое название уже есть. Выберите компанию из списка или придумайте другое название.');
    company.reportValidity();return false;
   }
   draft.group=value;draft.groupId=null;
  }
  draft.title=form.elements.title.value;
  draft.guests=server?'':form.elements.guests?.value||'';
  if(!server)draft.host=form.elements.host.value;
  return;
 }
 for(const k of ['title','host','group','guests','note'])draft[k]=form.elements[k]?.disabled?'':form.elements[k]?.value||'';if(server)draft.guests='';
 draft.identityRequired=!!form.elements.identityRequired?.checked;
 const group=getGroup(draft.groupId);if(group&&group.name!==draft.group)draft.groupId=null;
 draft.slots=[...form.querySelectorAll('[data-slot]')].map(row=>{const [date,start,end]=row.querySelectorAll('input');return {date:date.value,start:start.value,end:end.value,preferred:row.dataset.preferred==='1'}})
}
function slotsOnly(){document.querySelector('#slot-list').innerHTML=draft.slots.map(slotHtml).join('')}
function groups(){
 const items=state.groups.map(g=>'<article class="card group-card raised">'+avas([{name:g.host},...g.guests.map(name=>({name}))])+'<div class="company-copy"><h3>'+esc(g.name)+'</h3><p>'+npeople(g.guests.length+1)+' · '+g.meetingIds.length+' '+plural(g.meetingIds.length,'встреча','встречи','встреч')+'</p></div><div class="actions">'+btn('Чат компании','#group/'+g.id,'primary sm')+(!server||g.role==='owner'?btn('Повторить встречу','#create/'+g.id,'sm')+action('Удалить','delete-company','quiet sm','data-group="'+esc(g.id)+'" aria-label="Удалить компанию '+esc(g.name)+'"'):'')+'</div></article>').join('');
 return intro('Ваш круг','Компании','Один раз сохраните состав друзей, затем повторяйте встречи с готовыми участниками и временем.',btn('Новая встреча','#create','primary'))+(items?'<div class="company-list">'+items+'</div>':'<section class="card empty"><div class="step-icon mint">'+icon('people')+'</div><h2>Ваша первая компания</h2><p>Введите название компании при создании встречи. Ритм запомнит участников и предложенные окна времени.</p>'+btn('Создать встречу','#create','primary')+'</section>')+'<div class="card strip workspace-strip"><div><h2>Время запоминается, а не угадывается</h2><p>Повторная встреча предложит те же дни недели и часы. Друзья подтвердят, что всё ещё могут.</p></div>'+icon('repeat',34)+'</div>'
}
function platformBadges(values=[],verified=[]){return [...new Set([...values,...verified])].map(value=>platforms[value]?'<span class="platform-tag'+(verified.includes(value)?' verified':'')+'" title="'+(verified.includes(value)?'Подтверждённый аккаунт':'Указано пользователем, не подтверждено')+'">'+esc(platforms[value])+(verified.includes(value)?' ✓':'')+'</span>':'').join('')}
 function companyMembers(g){
  if(!server)return [{name:g.host,host:true},...g.guests.map(name=>({name}))].map((p,i)=>'<div class="member-row">'+ava(p,i)+'<b class="grow">'+esc(p.name)+'</b>'+(p.host?badge('Организатор','lav'):'')+'</div>').join('');
  return (g.members||[]).map((p,i)=>{
   const link=companyLinks.get(p.id),href=link?fullUrl('#company-join/'+link.token):'';
   return '<div class="company-person"><div class="member-row">'+ava(p,i)+'<div class="grow company-person-copy"><b>'+esc(p.name)+(p.id===g.memberId?' · вы':'')+'</b><span class="small">'+(p.role==='owner'?'Организатор':p.joined?'Участник чата':'Приглашён к встречам')+'</span>'+((p.platforms?.length||p.verifiedPlatforms?.length)?'<div class="platform-tags">'+platformBadges(p.platforms||[],p.verifiedPlatforms||[])+'</div>':'')+(p.bio?'<p class="small">'+esc(p.bio)+'</p>':'')+'</div>'+badge(p.joined?'В чате':'Гость',p.joined?'mint':'neutral')+'</div>'+
    (g.role==='owner'&&p.role!=='owner'?'<div class="company-access-actions">'+(!p.joined?action(link||p.invitePending?'Обновить приглашение':'Пригласить в чат','company-invite','quiet sm','data-group="'+esc(g.id)+'" data-member="'+esc(p.id)+'"'):action('Отключить доступ','company-disconnect','quiet sm','data-group="'+esc(g.id)+'" data-member="'+esc(p.id)+'"'))+'</div>':'')+
    (link&&!p.joined?'<div class="company-join-link stack-tight"><label class="small" for="company-link-'+esc(p.id)+'">Одноразовая ссылка для '+esc(p.name)+'</label><input id="company-link-'+esc(p.id)+'" class="input" readonly value="'+esc(href)+'">'+action('Копировать ссылку','copy-company-invite','sm','data-member="'+esc(p.id)+'"')+'<p class="small">Только для этого участника. Действует 7 дней.</p></div>':'')+'</div>'
  }).join('')
 }
 function groupView(g){
 if(!g)return fallback('Компания не найдена или у вас нет доступа.');
 const meetings=g.meetingIds.map(getMeeting).filter(Boolean).reverse(),owner=!server||g.role==='owner';
 return intro('<a class="company-back" href="#groups">← Компании</a>',esc(g.name),npeople(g.guests.length+1)+' · Общие планы и переписка.','',g)+
 '<div class="company-workspace">'+window.RitmChat.panel()+'<aside class="company-sidebar">'+(owner?btn(icon('plus',18)+' Новая встреча','#create/'+g.id,'primary'):'')+
 '<section class="card list-panel"><div class="section-title"><h2>Участники</h2><span class="small">'+npeople(g.guests.length+1)+'</span></div>'+(server&&owner?companyShareButton(g):'')+companyMembers(g)+(owner&&g.guests.length<(server?50:15)?'<div class="company-add-more">'+action(icon('plus',16)+' Добавить гостя вручную','company-add-person','sm','data-group="'+esc(g.id)+'" data-camp-seat="sidebar"')+'</div>':'')+(server&&owner?'<p class="small company-access-help">По общей ссылке друзья вступят сами. Можно также добавить гостя вручную и отправить ему личное приглашение.</p>':'')+'</section>'+
 '<section class="card list-panel"><div class="section-title"><h2>История встреч</h2><span class="small">'+meetings.length+'</span></div>'+(meetings.length?'<div class="meeting-list">'+meetings.map(m=>meetingRow(m,true)).join('')+'</div>':'<p class="muted">Пока нет встреч.</p>')+'</section>'+(owner?'<section class="card stack-tight"><h3>Управление компанией</h3><p class="small">Компания и переписка будут удалены. Встречи и голоса сохранятся отдельно.</p>'+action('Удалить компанию','delete-company','quiet sm','data-group="'+esc(g.id)+'"')+'</section>':'')+'</aside></div>';
 }
 function memberMeeting(m){
  const confirmed=m.confirmed&&m.slots.find(s=>s.id===m.confirmed.slotId),r=m.aggregate;
  return intro(m.groupId?'Встреча компании':'Разовая встреча',esc(m.title),esc(m.group||'Приглашение в аккаунте')+' · '+esc(m.zone),(m.groupId&&getGroup(m.groupId)?btn('Чат компании','#group/'+m.groupId,'primary sm')+' ': '')+btn('Мои встречи','#meetings','sm'),null,confirmed||m.answered?'prize':'ballot')+
    '<div class="member-meeting-grid"><section class="card stack">'+(m.participantName?'<div class="server-guest-name">'+ava({name:m.participantName})+'<div><strong>'+esc(m.participantName)+'</strong><div class="small">Ваш аккаунт · приглашение принято</div></div></div>':'')+(confirmed?'<h2>Встреча подтверждена</h2><div class="best-time">'+esc(dateLabel(confirmed.date)+' · '+time(confirmed))+'</div>':M.expired(m)?'<h2>Все варианты времени прошли</h2>':m.myParticipantId&&m.canVote===false?'<h2>Подключите Telegram или Discord</h2><p>Для этой встречи нужен подтверждённый аккаунт.</p>'+action('Подключить аккаунт','connect-from-invite','primary'):m.myParticipantId?'<h2>'+ (m.answered?'Ваш ответ':'Когда вам удобно?')+'</h2>'+(m.note?'<p>'+esc(m.note)+'</p>':'')+(m.suggested?'<p class="hint">Подставили ваши привычные окна. Проверьте и подтвердите их.</p>':'')+'<form class="stack" id="member-vote-form" data-id="'+esc(m.id)+'"><fieldset><legend>Варианты времени</legend><p class="small">Можно выбрать несколько вариантов или ни одного.</p><div class="vote-list">'+m.slots.map(s=>voteOption(s,m.zone,m.choices)).join('')+'</div></fieldset>'+(m.groupId?'<label class="check"><input type="checkbox" id="member-remember" '+(m.remember?'checked':'')+'> <span>Запомнить мои привычные окна для компании.</span></label>':'')+'<p class="error" id="member-vote-error" role="alert"></p><button class="btn primary block" type="submit">Сохранить ответ</button></form>':'<h2>Вы не участвуете в этой встрече</h2><p class="muted">Можно следить за общими итогами и обсудить планы в чате.</p>')+'</section>'+guestResults({...m,results:r})+'</div>';
 }
function voteRoom(m){
 const group=getGroup(m.groupId);
 const members=m.participants.flatMap((p,index)=>{
  if(p.id===m.hostId||!Object.hasOwn(m.votes,p.id))return [];
  const member=group?.members?.find(x=>x.id===p.companyMemberId);
  const avatarId=avatarKnown(member?.avatarId)?member.avatarId:avatarCatalog[(index-1+4)%4].id;
  return [{id:p.id,name:p.name,joined:true,avatarId}];
 });
 return {id:'poll-'+m.id,poll:true,members};
}
function responseProgress(m){
 const friends=m.participants.filter(p=>p.id!==m.hostId);
 const waiting=friends.filter(p=>!Object.hasOwn(m.votes,p.id));
 const count=friends.length-waiting.length;
 const next=!friends.length?'Пригласите друзей':waiting.length?'Ждём · '+waiting.slice(0,3).map(p=>esc(p.name)).join(', ')+(waiting.length>3?' и ещё '+(waiting.length-3):''):'Все друзья ответили';
 return '<span class="quick-progress"><b>Ответы гостей · '+count+' из '+friends.length+'</b><span>'+next+'</span></span>';
}
function quickShare(m){
 if(server&&!m.shareToken)return companyShareButton(getGroup(m.groupId),'Пригласить друзей');
 const attrs='data-id="'+esc(m.id)+'"';
 return action(icon('link',17)+' Скопировать ссылку',server?'copy-shared-invite':'copy-invite','primary sm',attrs)+
 (navigator.share?action('Поделиться','quick-share','sm',attrs):'');
}
function results(m){
 if(!m)return fallback('Встреча не найдена или у вас нет доступа.');
 if(server&&m.memberOnly)return memberMeeting(m);
 const r=M.rank(m),c=m.confirmed?m.slots.find(s=>s.id===m.confirmed.slotId):null;
  const available=r.slots.filter(s=>M.upcoming(s)),expired=M.expired(m),b=available[0]||r.best;
 const url=server?'':invitation(m);
 const resultTitle=c?'Встреча подтверждена':expired?'Время прошло':r.total<2?'Пригласите друзей':!r.complete?'Пока ждём ответы':b.unanimous?'Нашлось время для всех!':'Общего окна нет';
 const chosen=c||b;
 const summary=c?'Время выбрано организатором.':expired?'Все предложенные варианты уже прошли. Создайте встречу с новыми датами.':r.total<2?'Отправьте ссылку друзьям. Они появятся в голосовании после вступления.':!r.complete?'С учётом организатора ответили '+r.answered+' из '+r.total+'.':b.unanimous?'В это время свободны все: '+npeople(r.total)+'.':b.count?'Лучший вариант подходит '+b.count+' из '+r.total+'. Не все смогут прийти.':'Ни один предложенный вариант не подходит.';
 const color=c||!expired&&r.total>1&&r.complete&&b.unanimous?'mint':'yellow';
 const memberStatus=p=>Object.hasOwn(m.votes,p.id)?badge('Ответил','mint'):badge('Ждём','neutral');
 return intro('Результаты встречи',esc(m.title),esc(m.group||'Разовая встреча')+' · '+esc(m.zone)+(expired||c?'':responseProgress(m)),(!expired&&!c?quickShare(m):'')+(m.groupId&&getGroup(m.groupId)?btn('Чат компании','#group/'+m.groupId,'sm')+' '+(server?action('Отправить в чат','server-share-poll','quiet sm','data-id="'+esc(m.id)+'"')+' ':''): '')+btn('Повторить встречу','#create/repeat-'+m.id,'sm'),voteRoom(m))+
 '<div class="grid-2 workspace-layout results-workspace"><div class="stack workspace-sections"><section class="card raised result-highlight '+color+'"><div class="status-line">'+badge(resultTitle,color)+'</div><div class="best-time">'+esc(dateLabel(chosen.date))+'<br>'+time(chosen)+'</div><p>'+esc(summary)+'</p>'+(c?action('Скопировать итог','copy-summary','sm', 'data-id="'+m.id+'"')+(server&&m.shareToken?' '+action('Ссылка на итог','copy-shared-invite','sm','data-id="'+esc(m.id)+'"'):'')+(!server&&m.groupId&&getGroup(m.groupId)?' '+action('Опубликовать итог в чате','share-poll','sm','data-id="'+m.id+'"'):''):!expired&&r.total>1&&r.complete&&b.unanimous?action(icon('check',18)+' Подтвердить это время','confirm','primary', 'data-id="'+m.id+'" data-slot="'+b.id+'"'):'')+'</section>'+
 (server?accessRequests(m):'')+(expired?'':!c&&server?serverInvites(m):!c?'<section class="card"><div class="section-title"><h2>Приглашение</h2>'+badge('Без регистрации','mint')+'</div><p class="muted" style="margin-bottom:12px">Скопируйте ссылку в чат. Каждый участник выбирает своё имя.</p><div class="copy-row"><input class="input" id="invite-link" aria-label="Ссылка на приглашение" readonly value="'+esc(url)+'">'+action('Копировать','copy-invite','primary','data-id="'+m.id+'"')+'</div><div class="actions" style="margin-top:13px">'+btn('Открыть как гость',url,'sm')+(m.groupId&&getGroup(m.groupId)?action('Отправить в чат','share-poll','sm','data-id="'+m.id+'"'):'')+'</div><p class="small" style="margin-top:12px">Без сервера голос из другого браузера нужно передать ссылкой на ответ. В этом браузере ответ сразу появится здесь.</p><form id="import-form" data-id="'+m.id+'" class="form-section stack-tight"><label class="field-label" for="response-token">Ответ от друга</label><div class="copy-row"><input class="input" id="response-token" name="token" placeholder="Вставьте ссылку или код ответа" required>'+ '<button class="btn sm" type="submit">Добавить ответ</button></div><div id="import-error" class="error" role="alert"></div></form></section>':'<section class="card"><h2>Следующая встреча</h2><p class="muted" style="margin:9px 0 16px">Сохраните привычный состав и предложите новые даты.</p>'+(m.groupId?btn('Повторить встречу','#create/'+m.groupId,'primary'):btn('Создать новую встречу','#create','primary'))+'</section>')+
 '<section class="card list-panel"><div class="section-title"><h2>Все варианты</h2>'+badge(r.answered+'/'+r.total+' ответов','lav')+'</div><div class="result-list">'+r.slots.map(s=>{
 const universal=s.unanimous,confirmed=c?.id===s.id,past=!c&&(expired||!M.upcoming(s)),canChoose=!c&&!past&&r.total>1&&r.complete&&s.count>0;
 return '<div class="result-row"><div><h3>'+esc(dateLabel(s.date))+' · '+time(s)+'</h3><span class="small">'+(universal?'Подходит всем':s.count+' из '+s.total+' могут'+(s.waiting.length?', '+s.waiting.length+' ещё не ответили':''))+'</span><div class="meter"><span style="width:'+Math.round(s.count/s.total*100)+'%"></span></div>'+(!universal&&s.no.length?'<div class="small">Не могут: '+esc(s.no.map(p=>p.name).join(', '))+'</div>':'')+'</div><div class="actions">'+(confirmed?badge('Выбрано','mint'):past?badge('Время прошло','neutral'):universal?badge('Все свободны','mint'):'')+(canChoose?action(universal?'Выбрать':'Выбрать не для всех','confirm','sm','data-id="'+m.id+'" data-slot="'+s.id+'"'):'')+'</div></div>'
 }).join('')+'</div>'+(!c&&(expired||r.complete&&!b.unanimous)?'<div class="hint" style="margin-top:15px">'+(expired?'Все окна уже прошли. ':'Можно выбрать частичный вариант с явным подтверждением или создать новое приглашение с другими датами. ')+btn('Новые варианты',m.groupId?'#create/'+m.groupId:'#create','sm')+'</div>':'')+'</section>'+
 '<section class="card matrix-panel"><div class="section-title"><h2>Кто когда может</h2></div><div class="matrix-scroll"><table class="matrix"><thead><tr><th>Участник</th>'+m.slots.map(s=>'<th>'+esc(dateLabel(s.date))+'<br>'+time(s)+'</th>').join('')+'</tr></thead><tbody>'+m.participants.map(p=>'<tr><th scope="row">'+esc(p.name)+'</th>'+m.slots.map(s=>{const has=Object.hasOwn(m.votes,p.id),yes=m.votes[p.id]?.includes(s.id);return '<td><span class="vote-dot '+(has?(yes?'yes':'no'):'wait')+'" aria-label="'+(has?(yes?'Свободен':'Не может'):'Не ответил')+'">'+(has?(yes?'✓':'×'):'·')+'</span></td>'}).join('')+'</tr>').join('')+'</tbody></table></div><p class="small" style="margin-top:12px">✓ свободен · × не может · · ещё не ответил</p></section></div>'+
 '<aside class="stack"><section class="card"><div class="section-title"><h2>Участники</h2>'+badge(r.answered+' / '+r.total,'lav')+'</div>'+m.participants.map((p,i)=>'<div class="member-row">'+ava(p,i)+'<div class="grow"><b>'+esc(p.name)+'</b><div class="small">'+(p.id===m.hostId?'Организатор':p.registered?(m.groupId?'Участник чата':'Аккаунт Ритма'):'Гость')+'</div></div>'+memberStatus(p)+'</div>').join('')+(!c&&!expired?action('Изменить свой ответ','host-vote','sm','data-id="'+m.id+'"'):'')+'</section><section class="card lav"><div class="step-icon">'+icon('lock')+'</div><h3>Только свободное время</h3><p style="margin-top:8px">В Ритме не нужно раскрывать работу, учёбу и личные дела. Участники видят только варианты этой встречи.</p></section><section class="card stack-tight"><h3>Управление встречей</h3><p class="small">Приглашения будут закрыты.</p><button class="btn quiet sm" type="button" data-action="delete" data-id="'+m.id+'">'+(server?'Удалить встречу':'Удалить встречу из этого браузера')+'</button></section></aside></div>'
}
function companyVote(meetingId){
 const meeting=getMeeting(meetingId),group=meeting&&getGroup(meeting.groupId);
 if(!meeting||!group||!group.meetingIds.includes(meeting.id))return fallback('Встреча не найдена в компании.');
 const member=window.RitmChat.meetingPerson(group,meeting);
 if(!member||meeting.confirmed)return '<div class="guest-wrap">'+intro('Встреча компании',esc(meeting.title),meeting.confirmed?'Время уже согласовано.':'Вы не участвовали в этой встрече.')+btn('Вернуться в чат','#group/'+group.id,'primary')+' '+btn('Итоги','#results/'+meeting.id,'sm')+'</div>';
 const host=member.id===meeting.hostId;return invite(host?meeting.id:M.encode(M.publicMeeting(meeting)),host,{groupId:group.id,personId:member.id});
}
function invite(token,hostMode=false,chat=null){
 let m;
 try{m=hostMode?getMeeting(token):M.validateInvite(M.decode(token));if(!m)throw Error('Встреча не найдена.')}catch(e){return fallback(e.message)}
 const existing=getMeeting(m.id);
 if((hostMode||existing||m.zone===M.zone())&&M.expired(existing||m))return fallback('Все варианты времени уже прошли. Попросите организатора предложить новые даты.');
 if(existing?.confirmed)return '<div class="guest-wrap">'+intro('Приглашение',esc(m.title),'Встреча уже подтверждена. Свяжитесь с организатором, если нужно изменить время.')+btn('На главную','#home','primary')+'</div>';
 const people=hostMode?m.participants.filter(p=>p.id===m.hostId):m.participants.filter(p=>p.id!==m.hostId);
 const localSaved=state.guestVotes[m.id]||{};
 const selected=chat?.personId||(hostMode?m.hostId:people.length===1?people[0].id:localSaved.last||'');
 const choices=hostMode?m.votes[m.hostId]||[]:((chat?existing?.votes[selected]:localSaved[selected])||existing?.votes[selected]||m.suggestions?.[selected]||[]);
 const hasSuggestion=selected&&Object.hasOwn(m.suggestions||{},selected);
 const remembered=hostMode?false:(localSaved['remember:'+selected]??existing?.recurring?.[selected]??!!hasSuggestion);
 return '<div class="guest-wrap">'+intro('Приглашение от '+esc(m.host),esc(m.title),'Отметьте все варианты, когда вам удобно. Регистрация не нужна.',chat?btn('← Вернуться в чат','#group/'+chat.groupId,'sm'):'')+'<section class="card raised stack"><div class="status-line">'+badge(m.group||'Разовая встреча','lav')+badge(npeople(m.participants.length),'mint')+'</div>'+(m.note?'<p>'+esc(m.note)+'</p>':'')+'<form id="vote-form" data-token="'+esc(token)+'" data-host="'+(hostMode?'1':'0')+'" '+(chat?'data-chat-group="'+esc(chat.groupId)+'"':'')+' class="stack"><div class="field"><label for="participant">Кто вы?</label><select required name="participant" id="participant" '+(hostMode||chat?'disabled':'')+'><option value="">Выберите своё имя</option>'+people.map(p=>'<option value="'+p.id+'" '+(p.id===selected?'selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select></div><fieldset><legend>Когда вы свободны?</legend><p class="small">Время указано в часовом поясе '+esc(m.zone)+'. Можно отметить несколько вариантов или ни одного.</p><div id="suggestion-note" class="hint" '+(hasSuggestion?'':'hidden')+'>Подставлены ваши привычные окна. Проверьте и подтвердите или измените их.</div><div class="vote-list">'+m.slots.map(s=>voteOption(s,m.zone,choices)).join('')+'</div></fieldset><div class="hint">Если не можете ни в одно из предложенных окон, оставьте все варианты пустыми.</div>'+(!hostMode&&m.group?'<label class="check"><input type="checkbox" id="remember-window" '+(remembered?'checked':'')+'> <span>Запомнить мои обычные окна для будущих встреч этой компании. Ритм предложит их в следующий раз, но не отправит ответ без меня.</span></label>':'')+'<div class="error" id="vote-error" role="alert"></div><button class="btn primary block" type="submit">Готово</button></form></section><p class="small" style="margin:17px 0;text-align:center">'+(server?'Название ваших личных дел не требуется. Ответ сохранится на сервере.':'Название ваших личных дел не требуется. В прототипе ответы не отправляются на сервер.')+'</p></div>'
}
function receipt(){
 if(!guestReceipt)return fallback('Сначала отметьте удобное время в приглашении.');
 const {m,b}=guestReceipt,local=getMeeting(m.id);
 const url=fullUrl('#response/'+M.encode(b));
 return '<div class="guest-wrap">'+intro('Готово','Ответ сохранён!',local?'Организатор может увидеть его в результатах этой встречи.':'Передайте ответ организатору, чтобы он увидел ваше время.')+'<section class="card mint raised stack"><div class="step-icon">'+icon('check',26)+'</div><h2>'+esc(m.title)+'</h2><p>'+ (b.choices.length?'Вы отметили '+b.choices.length+' '+plural(b.choices.length,'вариант','варианта','вариантов')+'.':'Вы сообщили, что ни один вариант не подходит.')+'</p><div class="copy-row"><input class="input" id="ballot-link" readonly aria-label="Ссылка с ответом" value="'+esc(url)+'">'+action('Копировать ответ','copy-ballot','primary')+'</div><div class="actions">'+btn('Изменить ответ','#invite/'+M.encode(M.publicMeeting(m)),'sm')+(local?btn('К результатам','#results/'+m.id,'sm'):'')+'</div></section><p class="small" style="margin-top:14px">Пока нет бэкенда: если вы голосовали со своего устройства, отправьте ссылку организатору.</p></div>'
}
function response(token){
 try{const b=M.decode(token),m=getMeeting(b.meetingId);if(!m)throw Error('Откройте ссылку в том браузере, где создавали встречу.');if(!m.participants.some(p=>p.id===b.participantId&&p.id!==m.hostId)||!Array.isArray(b.choices)||b.choices.some(s=>!m.slots.some(t=>t.id===s)))throw Error('Некорректный ответ.');
 return '<div class="guest-wrap">'+intro('Ответ друга',esc(m.title),esc(m.participants.find(p=>p.id===b.participantId).name)+' отправил ответ на вашу встречу.')+'<section class="card stack"><h2>Добавить ответ?</h2><p>'+ (b.choices.length?'Выбрано вариантов: '+b.choices.length:'Ни одно время не подходит.')+'</p>'+action('Принять ответ','accept-ballot','primary','data-token="'+esc(token)+'')+btn('Вернуться к встрече','#results/'+m.id)+'</section></div>';
 }catch(e){return fallback(e.message)}
}

function voteOption(slot,zone,choices){
 const adjusted=viewerTime(slot,zone);
 // Old local invites only contain the organizer's wall time.
 const past=(slot.startAt||zone===M.zone())&&!M.upcoming(slot);
 const label=past?'Время прошло':'<span class="not-picked">Выбрать</span><span class="picked">Выбрано</span>';
 return '<label class="vote-option"><input type="checkbox" name="choice" value="'+esc(slot.id)+'" '+
   (choices.includes(slot.id)?'checked ':'')+(past?'disabled':'')+'><span><strong>'+esc(slot.date===M.today()&&zone===M.zone()?'Сегодня':slot.date===M.datePlus(M.today(),1)&&zone===M.zone()?'Завтра':dateLabel(slot.date))+'</strong>'+
   '<span class="small">'+esc(time(slot))+'</span>'+(adjusted?'<span class="small">У вас: '+esc(adjusted)+'</span>':'')+
   (past?'<span class="visually-hidden">Время прошло</span>':'')+'</span><span class="badge neutral vote-label" aria-hidden="true">'+label+'</span></label>'
}
function viewerTime(slot,zone){
 try{const localZone=Intl.DateTimeFormat().resolvedOptions().timeZone;if(localZone===zone||!slot.startAt||!slot.endAt)return '';
  const start=new Date(slot.startAt),end=new Date(slot.endAt),f=new Intl.DateTimeFormat('ru-RU',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
  const endFormat=start.toDateString()===end.toDateString()?new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit'}):f;
  return f.format(start)+' – '+endFormat.format(end);
 }catch{return ''}
}
function accessRequests(m){
 const rows=m.accessRequests||[];if(!rows.length)return '';
 return '<section class="card stack access-requests"><div class="section-title"><h2>Запросы на подключение</h2>'+badge(rows.length,'yellow')+'</div><p class="small">Ник может совпасть у разных людей. Проверьте, чей это аккаунт. Подтверждённая плашка означает владение аккаунтом сервиса, но не гарантирует, что это ваш друг.</p>'+rows.map(q=>'<article class="access-request-row"><div class="server-guest-name">'+ava({name:q.accountName})+'<div class="grow"><strong>'+esc(q.accountName)+'</strong><div class="small">'+esc(q.email||'Вход через сервис')+'</div>'+((q.identities||[]).map(i=>'<div class="small">'+esc(platforms[i.provider]||i.provider)+' ✓ '+esc(i.username?'@'+i.username:i.displayName||'')+'</div>').join(''))+'<div class="small">Приглашение: '+esc(q.participantName)+'</div></div></div><div class="actions">'+action(m.groupId?'Дать доступ к компании':'Добавить в встречу','approve-access','primary sm','data-id="'+esc(m.id)+'" data-request="'+esc(q.id)+'"')+action('Отклонить','decline-access','quiet sm','data-id="'+esc(m.id)+'" data-request="'+esc(q.id)+'"')+'</div></article>').join('')+'</section>';
}
function companyShareButton(g,label='Пригласить по общей ссылке'){
 return g?.role==='owner'?action(icon('link',16)+' '+label,'company-shared-link','primary sm','data-group="'+esc(g.id)+'"'):'';
}
async function openSharedCompanyLink(g){
 if(document.querySelector('#company-shared-dialog'))return;
 const d=document.createElement('dialog');d.id='company-shared-dialog';d.className='camp-invite-dialog';d.setAttribute('aria-labelledby','company-shared-title');
 d.innerHTML='<div class="stack camp-invite-form"><div class="camp-invite-heading"><h2 id="company-shared-title">Пригласить друзей</h2><button class="btn quiet sm" type="button" data-close-share aria-label="Закрыть">×</button></div><p>Одна ссылка для всей компании. Друзья войдут под своими аккаунтами и добавятся к открытым голосованиям.</p><div class="field"><label for="company-share-url">Общая ссылка</label><input id="company-share-url" class="input" readonly value=""><button type="button" class="btn primary block" data-copy-share disabled>Копировать ссылку</button></div><p class="small">Любой зарегистрированный человек с этой ссылкой сможет вступить. Делитесь только с друзьями.</p><button class="btn quiet sm" type="button" data-rotate-share disabled>Обновить ссылку (старая перестанет работать)</button><p class="error" role="alert"></p></div>';
 document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
 const input=d.querySelector('#company-share-url'),copyButton=d.querySelector('[data-copy-share]'),rotateButton=d.querySelector('[data-rotate-share]'),err=d.querySelector('.error');let pending=false;
 async function load(rotate=false){if(pending)return;pending=true;rotateButton.disabled=copyButton.disabled=true;err.textContent='';try{const result=await B.companySharedInvite(g.id,rotate);input.value=fullUrl('#company-join/'+result.token);d.querySelector('label[for=company-share-url]').textContent='Общая ссылка · до '+new Date(result.expiresAt).toLocaleDateString('ru-RU');copyButton.disabled=false;}catch(e){err.textContent=e.message;}finally{pending=false;rotateButton.disabled=false;}}
 d.addEventListener('click',async e=>{if(e.target.closest('[data-close-share]'))d.close();else if(e.target.closest('[data-copy-share]')&&input.value){try{await navigator.clipboard.writeText(input.value);copyButton.textContent='Скопировано'}catch{input.focus();input.select();document.execCommand('copy')}}else if(e.target.closest('[data-rotate-share]')&&confirm('Обновить общую ссылку? Старая перестанет работать.'))await load(true)});
 await load();
}
function serverInvites(m){
 const invites=m.invites||[],open=openedPersonal.has(m.id),href=m.shareToken?fullUrl('#join/'+m.shareToken):'';
 const groupShare=companyShareButton(getGroup(m.groupId));
 const shared=href?'<div class="shared-invite stack-tight"><label class="field-label" for="shared-link">Общая ссылка на встречу</label><div class="copy-row"><input class="input" id="shared-link" readonly value="'+esc(href)+'">'+action('Копировать ссылку','copy-shared-invite','primary','data-id="'+esc(m.id)+'"')+'</div><div class="actions"><a class="text-btn" href="'+esc(href)+'">Открыть приглашение</a>'+action('Обновить общую ссылку','rotate-shared-invite','quiet sm','data-id="'+esc(m.id)+'"')+'</div></div>':groupShare?'':'<p class="muted">Нет действующих приглашений.</p>';
 const detail=action((open?'Свернуть':'Персональные ссылки')+' · '+invites.length,'toggle-personal-invites','quiet sm','aria-expanded="'+open+'" data-id="'+esc(m.id)+'"');
 return '<section class="card stack"><div class="section-title"><h2>Приглашение</h2>'+badge(m.identityRequired?'Подтверждённые аккаунты':m.groupId&&!m.shareToken?'Вход в аккаунт':'Без регистрации','mint')+'</div><p class="muted">'+(m.identityRequired?'Для голосования участнику нужен подтверждённый аккаунт Telegram или Discord.':m.openJoin?'Отправьте ссылку друзьям. Каждый добавит себя и отметит удобное время.':m.groupId&&!m.shareToken?'Сначала пригласите друзей по ссылке компании.':'Отправьте одну ссылку в общий чат. Участники с подключёнными аккаунтами сразу попадут в свою встречу. Гости без аккаунта выбирают имя.')+'</p>'+(groupShare?'<div class="stack-tight"><p>Не нужно вписывать имена: друзья вступят сами по общей ссылке компании.</p>'+groupShare+'</div>':'')+shared+(m.shareToken?nativeInviteControls(m.botInvite):'')+(m.identityRequired||m.openJoin||!m.shareToken?'':'<p class="small">Если новый аккаунт совпадает с именем гостя, подтвердите запрос один раз. Анонимные гости не подтверждают личность — отправляйте ссылку только участникам.</p>')+'<div class="server-personal-panel">'+(m.identityRequired||!m.shareToken?'':detail)+(open?'<div class="server-invites">'+(invites.length?invites.map((p,i)=>{
 const personal=fullUrl('#guest/'+p.token),answered=Object.hasOwn(m.votes,p.participantId);
 return '<div class="server-invite"><div class="server-invite-head"><strong>'+esc(p.name)+'</strong>'+badge(answered?'Ответил':p.claimed?'Имя занято':'Ждём',answered?'mint':'neutral')+'</div><div class="copy-row"><input class="input" id="guest-link-'+i+'" aria-label="Приглашение для '+esc(p.name)+'" readonly value="'+esc(personal)+'">'+action('Копировать','copy-server-invite','sm','data-link-index="'+i+'" data-id="'+esc(m.id)+'"')+'</div><div class="actions"><a class="text-btn" href="'+esc(personal)+'">Открыть</a>'+action('Обновить ссылку','rotate-server-invite','quiet sm','data-id="'+esc(m.id)+'" data-participant="'+esc(p.participantId)+'"')+((p.claimed||answered)?action('Освободить имя','reset-server-guest','quiet sm','data-id="'+esc(m.id)+'" data-participant="'+esc(p.participantId)+'"'):'')+'</div></div>'
 }).join(''):'<p class="muted">Нет действующих персональных ссылок.</p>')+'</div>':'')+'</div><p class="small server-status" role="status">Синхронизация с сервером включена</p></section>'
}
function nativeInviteControls(code){
 if(!code||!/^j_[a-f0-9]{32}_[A-Za-z0-9_-]{22}$/.test(code))return '';
 const u=integrationStatus.telegram?.username;
 return '<div class="integration-invite stack-tight"><strong>Голосование в мессенджерах</strong>'+((integrationStatus.telegram?.ready&&/^[A-Za-z0-9_]{5,32}$/.test(u||''))?'<a class="btn sm" href="https://t.me/'+esc(u)+'?start='+esc(code)+'" target="_blank" rel="noopener noreferrer">Открыть в Telegram ↗</a>'+action('Копировать ссылку Telegram','copy-telegram-invite','quiet sm','data-code="'+esc(code)+'"'):'')+'<label class="small">Код приглашения для Discord / Telegram</label><div class="copy-row"><input class="input" readonly value="'+esc(code)+'" aria-label="Код приглашения">'+action('Копировать','copy-native','sm')+'</div><p class="small">В личном чате с ботом: /join КОД. В Discord: /ritm join, поле code. '+(!integrationStatus.telegram?.ready&&!integrationStatus.discord?.ready?'Боты пока не настроены.':'')+'</p></div>'
}
function discordInstallSection(status){
 try{
  const u=new URL(status.installUrl),s=u.searchParams;
  if(u.origin!=='https://discord.com'||u.pathname!=='/oauth2/authorize'||!/^\d{16,20}$/.test(s.get('client_id')||'')||s.get('scope')!=='bot applications.commands'||s.get('permissions')!=='0'||s.get('integration_type')!=='0'||[...s.keys()].length!==4)return '';
  return '<div class="integration-install stack-tight"><strong>Ритм на сервере</strong><p class="small">Выберите сервер, где у вас есть право управления. Бот сам добавит команду /ritm. Администраторские права не нужны.</p><a class="btn sm integration-install-btn" href="'+esc(u.href)+'" target="_blank" rel="noopener noreferrer">Добавить бота на сервер '+icon('arrow',14)+'</a>'+(!status.publicInstall?'<p class="small">В тестовой конфигурации установка доступна владельцу приложения.</p>':'')+'</div>';
 }catch{return ''}
}
function integrationsPanel(){
 const rows=['telegram','discord'].map(p=>{
  const linked=integrationStatus.identities?.find(i=>i.provider===p),status=integrationStatus[p]||{},pending=integrationLinks.get(p);
  const waiting=p==='telegram'&&status.transport==='webhook'&&status.deliveryVerified===false;
  const label=linked?'Подтверждён ✓':waiting?'Проверка':(status.ready||status.oauthReady)?'Доступен':status.configured?'Подключается':'Не настроен';
  const description=waiting?'После запуска ещё нет сообщений от бота. Отправьте /help в личном чате с ним и проверьте ответ.':p==='telegram'?'Голосование и встречи в мессенджере':'Голосование через бота на сервере';
  let controls='';
  if(linked){
   controls='<div class="integration-identity"><span class="integration-identity-label">Ваш аккаунт</span><strong>'+esc(linked.username?'@'+linked.username:linked.displayName||'Аккаунт подтверждён')+'</strong></div><div class="integration-actions">'+(p==='discord'&&status.oauthReady?action('Переподключить Discord ↗','discord-oauth','quiet sm'):'')+action('Отключить','unlink-provider','quiet sm','data-provider="'+p+'"')+'</div>';
  }else if(pending){
   controls='<p class="small">Одноразовый код на 5 минут. Не пересылайте его другим.</p><div class="copy-row"><input class="input" readonly value="'+esc(pending.code)+'" aria-label="Код подключения '+platforms[p]+'">'+action('Копировать','copy-native','sm')+'</div>';
   controls+=(p==='telegram'&&pending.link&&/^https:\/\/t\.me\/[a-zA-Z0-9_]+\?start=l_[A-Za-z0-9_-]+$/.test(pending.link)?'<a class="btn primary sm" href="'+esc(pending.link)+'" target="_blank" rel="noopener noreferrer">Подключить в Telegram ↗</a>':'<p class="small">Выполните '+(p==='discord'?'/ritm link (поле code)':'/link КОД')+' в боте.</p>')+action('Новый код','link-provider','quiet sm','data-provider="'+p+'"');
  }else if(p==='discord'&&status.oauthReady){
   controls='<p class="small">Подтвердите аккаунт Discord и вернитесь сюда автоматически.</p><div class="integration-actions">'+action('Подключить Discord ↗','discord-oauth','primary sm')+(status.ready?action('Подключить по коду','link-provider','quiet sm','data-provider="discord"'):'')+'</div>';
  }else if(status.ready){
   controls=action('Подключить','link-provider','primary sm','data-provider="'+p+'"');
  }else{
   controls='<p class="small">'+esc(status.error||'Подключение станет доступно после настройки тестового бота.')+'</p>';
  }
  return '<article class="integration-row" data-platform="'+p+'"><header class="integration-head"><span class="integration-logo platform-symbol" aria-hidden="true">'+platformIcon(p,24)+'</span><div class="integration-name"><h3>'+platforms[p]+'</h3><p>'+description+'</p></div>'+badge(label,linked?'mint':'neutral')+'</header><div class="integration-body">'+controls+'</div>'+(p==='discord'?discordInstallSection(status):'')+'</article>';
 }).join('');
 const upcoming='<article class="integration-row integration-upcoming" data-platform="steam"><header class="integration-head"><span class="integration-logo platform-symbol" aria-hidden="true">'+platformIcon('steam',24)+'</span><div class="integration-name"><h3>Steam</h3><p>Игровой аккаунт</p></div>'+badge('Скоро','neutral')+'</header><p class="small">Подключение аккаунта появится позже. Отметить Steam в профиле уже можно.</p></article>';
 return '<section class="card integration-panel" id="integration-panel"><div class="integration-panel-title"><h2>Подключённые сервисы</h2><p class="small">Один аккаунт Ритма для встреч на сайте и в мессенджерах.</p></div><div class="integration-list">'+rows+upcoming+'</div>'+(integrationReturn?action('Вернуться к встрече','return-invite','primary'):'')+'</section>';
}
async function refreshIntegrations({repaint=false,force=false}={}){
 const who=account?.id,previous=JSON.stringify(integrationStatus);
 try{const next=await B.integrations();if(who!==account?.id)return;integrationStatus=next;if(account){account.verifiedPlatforms=next.identities.map(i=>i.provider);for(const i of next.identities)integrationLinks.delete(i.provider)}
 if(repaint&&(force||previous!==JSON.stringify(next))&&route().view==='account'){const panel=document.querySelector('#integration-panel');if(panel)panel.outerHTML=integrationsPanel()}
 }catch(e){if(!repaint)console.warn('Integrations unavailable')}
}
function protectedInvitePage(m){
 return '<div class="guest-wrap server-guest">'+intro('',esc(m.title),'Защищённое голосование')+'<section class="card stack"><h2>Подтвердите свой аккаунт</h2><p>Организатор разрешил голосовать только через подтверждённый Telegram или Discord. Можно продолжить в боте без email и пароля.</p>'+nativeInviteControls(m.botInvite)+action(account?'Подключить аккаунт':'Войти или подключить сервис','connect-from-invite','primary')+btn('На главную','#home','quiet sm')+'</section></div>'
}
function avatarWardrobe(user){
 const chosen=avatarKnown(user.avatarId)?user.avatarId:null,preview=chosen||'01';
 return '<section class="card avatar-wardrobe" data-avatar-wardrobe data-preview-avatar="'+preview+'" aria-label="Персонаж"><div class="wardrobe-showcase"><div class="wardrobe-view-head"><span class="small">Ваш персонаж</span><span class="badge '+(chosen?'mint':'neutral')+'" data-avatar-status>'+(chosen?'Выбран':'Не выбран')+'</span></div><div class="wardrobe-stage"><img data-avatar-fallback src="assets/avatars/'+preview+'.webp?v=7-repaired" alt="Предпросмотр персонажа"><canvas data-avatar-canvas aria-label="Объёмный персонаж, перетащите для поворота"></canvas></div><p class="small wardrobe-hint">Поверните персонажа на 360°, перетащив его.</p></div><div class="wardrobe-picker"><div class="wardrobe-heading"><p class="small">Персонаж / стартовые образы</p><h2>Выберите своего героя</h2><p>Этот образ будет отображаться у костра вашей компании.</p></div><div class="wardrobe-options">'+avatarCatalog.map(a=>'<button type="button" class="wardrobe-option" data-action="avatar-select" data-avatar-id="'+a.id+'" aria-pressed="'+(a.id===chosen)+'"><span class="wardrobe-number">'+a.id+'</span><img src="assets/avatars/'+a.id+'.webp?v=7-repaired" alt=""><span class="wardrobe-name">'+esc(a.name)+'</span><span class="wardrobe-selected">'+(a.id===chosen?'Выбран ✓':'Выбрать')+'</span></button>').join('')+'</div><p class="small wardrobe-future">Одежда и аксессуары появятся позже. Все стартовые образы бесплатны.</p><p class="error" data-avatar-error role="alert"></p></div></section>'
}
function mailIdentityPanel(){
 if(!account?.email)return '';
 if(account.emailVerified)return '<p class="email-auth-status">'+badge('Email подтверждён','mint')+'</p>';
 if(!mailAvailable)return '<p class="small email-auth-status">Email ещё не подтверждён. Почтовый сервис выключен в этой версии.</p>';
 return '<section class="email-auth-panel stack-tight"><div class="section-title"><h3>Подтверждение почты</h3>'+badge('Не подтверждён','yellow')+'</div><p class="small">Подтвердите адрес, чтобы восстановить пароль при необходимости.</p><div class="actions">'+action('Отправить письмо','email-resend','sm')+action('Проверить статус','email-check','quiet sm')+'</div><p class="small" role="status">'+esc(mailStatus)+'</p></section>';
}
function pendingEmailView(){
 return '<div class="server-auth">'+intro('','Подтвердите email','Почта нужна для безопасного доступа и восстановления пароля.','',null,'post-office')+'<section class="card server-auth-card stack"><h2>Проверьте почту</h2><p>Откройте ссылку из письма для <strong class="email-address">'+esc(account?.email)+'</strong>. После подтверждения можно продолжить работу.</p><p class="small">Если письмо не пришло, проверьте спам. Повторный запрос доступен не чаще раза в минуту.</p>'+action('Отправить письмо повторно','email-resend','primary block')+action('Проверить статус','email-check','sm')+'<p class="small" role="status">'+esc(mailStatus)+'</p>'+action('Выйти из аккаунта','server-logout','quiet sm')+'</section></div>';
}
function emailActionView(kind){
 const wrap=(title,body)=>'<div class="server-auth">'+intro('',title,'Безопасность вашего аккаунта')+'<section class="card server-auth-card stack">'+body+'</section></div>';
 const err='<p class="error" id="mail-action-error" role="alert"></p>';
 if(!mailAvailable)return wrap('Почтовый сервис недоступен','<p>Почтовый сервис пока не настроен.</p>'+btn('Войти в аккаунт','#account','primary'));
 if(mailDone===kind){
  if(kind==='forgot-password')return wrap('Проверьте почту','<p role="status">Если такой подтверждённый адрес есть в Ритме, письмо для восстановления будет отправлено. Проверьте также папку «Спам».</p>'+btn('Вернуться ко входу','#account','primary')+action('Запросить новое письмо','email-forgot','quiet sm'));
  return wrap(kind==='verify-email'?'Email подтверждён':'Пароль изменён','<p class="server-guest-status" role="status">'+(kind==='verify-email'?'Адрес успешно подтверждён.':'Пароль изменён. Все прежние веб-сессии вашего аккаунта завершены.')+'</p>'+btn(kind==='verify-email'?'К аккаунту':'Войти с новым паролем','#account','primary'));
 }
 if(kind==='forgot-password')return wrap('Восстановление пароля','<p>Укажите подтверждённый адрес электронной почты, связанный с вашим аккаунтом.</p><form id="email-reset-request-form" class="stack"><div class="field"><label for="recovery-email">Email</label><input id="recovery-email" name="email" type="email" autocomplete="email" maxlength="254" required></div>'+err+'<button class="btn primary block" type="submit">Получить ссылку</button></form><p class="small">Если email не подтверждён, попробуйте войти через ранее подключённый Telegram или Discord.</p>'+btn('Вернуться ко входу','#account','quiet sm'));
 if(!mailLink?.token||mailLink.kind!==kind)return wrap('Ссылка недоступна','<p>Откройте ссылку из письма ещё раз или запросите новую.</p>'+btn(kind==='reset-password'?'Запросить восстановление':'Вернуться к аккаунту',kind==='reset-password'?'#forgot-password':'#account','primary'));
 if(kind==='verify-email')return wrap('Подтверждение email',account?'<p>Подтвердите адрес почты для аккаунта <strong class="email-address">'+esc(account.email||account.name)+'</strong>, только если вы сами зарегистрировались.</p><form id="email-verification-form" class="stack">'+err+'<button class="btn primary block" type="submit">Подтвердить адрес</button></form>'+action('Сменить аккаунт','company-join-switch','quiet sm'):'<p>Для безопасного подтверждения войдите в тот аккаунт, которому принадлежит адрес. После входа вы вернётесь сюда.</p>'+action('Войти','email-link-login','primary block'));
 return wrap('Новый пароль','<p>Задайте новый пароль не короче 10 символов. Старые веб-сессии этого аккаунта будут завершены.</p><form id="email-reset-password-form" class="stack"><div class="field"><label for="new-password">Новый пароль</label><input id="new-password" name="password" type="password" minlength="10" maxlength="128" autocomplete="new-password" required></div><div class="field"><label for="confirm-password">Повторите пароль</label><input id="confirm-password" name="confirm" type="password" minlength="10" maxlength="128" autocomplete="new-password" required></div>'+err+'<button class="btn primary block" type="submit">Сохранить новый пароль</button></form>'+btn('Отмена','#account','quiet sm'));
}
function accountView(){
 if(account?.emailVerificationRequired)return pendingEmailView();
 if(account){
  const marks=['telegram','discord','steam'].map(id=>'<label class="check profile-platform" data-platform="'+id+'"><span class="platform-symbol" aria-hidden="true">'+platformIcon(id,18)+'</span><span class="profile-platform-name">'+platforms[id]+'</span><input type="checkbox" name="platform" value="'+id+'" '+((account.platforms||[]).includes(id)?'checked':'')+'></label>').join('');
  return '<div class="server-auth server-profile">'+intro('','Мой аккаунт','Управляйте встречами и компаниями из одного аккаунта.')+avatarWardrobe(account)+'<section class="card server-auth-card profile-card"><div class="profile-account-head">'+ava({name:account.name})+'<div class="profile-account-copy"><h2>'+esc(account.name)+'</h2><p>'+esc(account.email||'Вход через подтверждённый сервис')+'</p></div></div>'+mailIdentityPanel()+'<form id="server-profile-form" class="stack"><div class="field"><label for="profile-bio">О себе</label><textarea id="profile-bio" maxlength="160" placeholder="Например, играю по вечерам">'+esc(account.bio||'')+'</textarea></div><fieldset><legend>Где я общаюсь</legend><p class="small profile-platform-caption">Выберите сервисы, где с вами удобно связаться.</p><div class="profile-platforms">'+marks+'</div><p class="small">Отметки видны участникам компаний, но не подтверждают владение аккаунтом.</p></fieldset><p class="error" id="profile-error" role="alert"></p><button class="btn primary" type="submit">Сохранить профиль</button></form><div class="actions profile-card-footer">'+btn('Мои встречи','#meetings','sm')+action('Выйти','server-logout','quiet sm')+'</div></section>'+integrationsPanel()+'</div>';
 }
 return '<div class="server-auth">'+intro('',authExternal?'Вход через бота':authRegister?'Создайте аккаунт':'Войти в Ритм','Организатору нужен аккаунт. Гостям достаточно ссылки на встречу.','',null,'post-office')+'<section class="card server-auth-card"><div class="server-auth-tabs">'+action('Войти','server-login-mode','sm','aria-pressed="'+(!authRegister&&!authExternal)+'"')+action('Регистрация','server-register-mode','sm','aria-pressed="'+(authRegister&&!authExternal)+'"')+action('Через бота','server-external-mode','sm','aria-pressed="'+authExternal+'"')+'</div><form id="server-auth-form" class="stack">'+(authExternal?'<p class="small">Получите одноразовый код командой /login в Telegram или /ritm login в Discord.</p><div class="field"><label for="external-code">Код входа</label><input id="external-code" name="code" autocomplete="off" maxlength="80" required></div>':(authRegister?'<div class="field"><label for="account-name">Ваше имя</label><input id="account-name" name="name" autocomplete="name" maxlength="40" required></div>':'')+'<div class="field"><label for="account-email">Email</label><input id="account-email" name="email" type="email" autocomplete="email" maxlength="254" required></div>'+(!authExternal&&beta&&authRegister?'<div class="field"><label for="beta-code">Код закрытого теста</label><input id="beta-code" name="betaCode" type="password" autocomplete="off" maxlength="256" required><p class="small">Код выдаёт организатор тестирования.</p></div>':'')+'<div class="field"><label for="account-password">Пароль</label><input id="account-password" name="password" type="password" minlength="10" maxlength="128" autocomplete="'+(authRegister?'new-password':'current-password')+'" required></div>')+'<p class="error" id="account-error" role="alert"></p><button class="btn primary block" type="submit">'+(authRegister?'Создать аккаунт':'Войти')+'</button></form>'+(!authRegister&&!authExternal&&mailAvailable?action('Забыли пароль?','email-forgot','quiet sm email-forgot'):'')+'<p class="server-preview-banner">'+(beta?'Закрытый тест. Данные могут быть удалены после тестирования. Используйте отдельный пароль.'+(!mailAvailable?' Почта пока не подтверждается.':''):'Не используйте пароль от другого сервиса.')+'</p></section></div>'
}
 async function loadCompanyPreview(token){
  companyPreviewLoading=true;companyPreviewError='';
  try{const data=await B.companyPreview(token);if(route().view==='company-join'&&route().arg===token)companyPreviewData=data}
  catch(e){if(route().view==='company-join'&&route().arg===token)companyPreviewError=e.message}
  finally{if(route().view==='company-join'&&route().arg===token){companyPreviewLoading=false;render()}}
 }
 function companyJoinView(token){
  if(token!==companyPreviewToken){companyPreviewToken=token;companyPreviewData=null;companyPreviewError='';companyPreviewLoading=true;queueMicrotask(()=>loadCompanyPreview(token))}
  const p=companyPreviewData;
  return '<div class="guest-wrap">'+intro('Приглашение в компанию',p?esc(p.company):'Вступить в компанию','Приглашение даёт доступ к чату и встречам.')+'<section class="card stack">'+(companyPreviewLoading?'<p>Проверяем приглашение…</p>':companyPreviewError?'<p class="error">'+esc(companyPreviewError)+'</p>'+action('Повторить','company-preview-retry','sm'):p?(p.shared?'<h2>Вступить в компанию</h2><p>Ваш аккаунт автоматически добавится в компанию и открытые голосования. Вы сможете общаться в чате и отвечать за себя.</p>':'<h2>Приглашение для '+esc(p.name)+'</h2><p>После вступления имя будет связано с вашим аккаунтом. Вы сможете голосовать в компании и общаться в чате. Личные гостевые ссылки этого участника перестанут действовать, прежние голоса сохранятся.</p>')+(account?'<p class="small">Вы вошли как '+esc(account.name)+'.</p>'+action('Вступить в компанию','company-join','primary')+action('Сменить аккаунт','company-join-switch','quiet sm'):action('Войти или зарегистрироваться','company-join-login','primary')):'')+btn('На главную','#home','quiet')+'</section></div>';
 }
 function mergeNotices(...rows){return [...new Map(rows.flat().map(n=>[n.id,n])).values()].sort((a,b)=>b.at.localeCompare(a.at)||b.id.localeCompare(a.id))}
 function noticeRows(){return mergeNotices(noticeHistory,noticeInbox.items,noticeInbox.important||[])}
 // The inbox is a non-modal, anchored dropdown outside #app. A workspace
 // refresh never replaces it or resets the scroll position of its list.
 function noticePanel(){return document.getElementById('notice-dropdown')}
 function ensureNoticePanel(){
  let panel=noticePanel();if(!panel){panel=document.createElement('section');panel.id='notice-dropdown';panel.className='notice-dropdown';panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-labelledby','notice-dropdown-title');panel.innerHTML='<h2 id="notice-dropdown-title">Уведомления</h2>';panel.addEventListener('click',handleNoticePanelClick);document.body.append(panel)}return panel;
 }
 function positionNoticePanel(){
  const panel=noticePanel(),bell=document.querySelector('.notice-inbox-button');if(!panel||panel.hidden||!bell)return;
  const rect=bell.getBoundingClientRect(),vw=document.documentElement.clientWidth,vh=window.innerHeight,gap=12;
  const compact=vw<=650,width=Math.min(440,Math.max(0,vw-gap*2));
  const mobileBar=compact&&vh>420?document.querySelector('.mobile-nav')?.getBoundingClientRect().height||0:0;
  const top=Math.max(gap,Math.min(rect.bottom+gap,vh-150));
  const left=compact?Math.max(gap,(vw-width)/2):Math.max(gap,Math.min(rect.right-width,vw-width-gap));
  panel.style.setProperty('--inbox-top',top+'px');panel.style.setProperty('--inbox-left',left+'px');panel.style.setProperty('--inbox-width',width+'px');
  panel.style.setProperty('--inbox-max-height',Math.max(100,Math.min(590,vh-top-gap-mobileBar))+'px');
 }
 function noticeEntry(n){
  const d=window.RitmNotifications.describe(n.kind,n.payload||{}),date=new Date(n.at),when=Number.isFinite(date.getTime())?new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(date):'';
  const mark=d.icon==='check'?'check':d.icon==='alert'?'alert':n.kind.startsWith('chat.')||n.kind==='meeting.message'?'people':d.icon.startsWith('calendar')?'calendar':'bell';
  return '<button type="button" data-action="notice-open" data-notice="'+esc(n.id)+'" data-tone="'+esc(d.tone)+'" class="notice-entry '+(n.read?'':'unread')+'" aria-label="'+esc((n.read?'':'Непрочитанное. ')+(d.href?'Открыть: ':'Прочитать: ')+d.title+(d.body?'. '+d.body:'')+(d.meta?'. '+d.meta:'')+(when?'. '+when:''))+'" '+(noticeAction?'aria-disabled="true"':'')+'><span class="notification-entry-icon" aria-hidden="true">'+icon(mark,18)+'</span><span class="notification-entry-copy"><span class="notification-entry-title">'+esc(d.title)+(n.read?'':'<i aria-hidden="true"></i>')+'</span>'+(d.body?'<span class="notification-entry-body">'+esc(d.body)+'</span>':'')+(d.meta?'<span class="notification-entry-meta">'+esc(d.meta)+'</span>':'')+'<time datetime="'+esc(n.at)+'" class="notification-entry-time">'+esc(when)+'</time></span><span class="notification-entry-go" aria-hidden="true">'+(d.href?icon('arrow',14):!n.read?icon('check',15):'')+'</span></button>';
 }
 function renderNoticePanel(){
  const panel=noticePanel();if(!panel||panel.hidden)return;
  const active=panel.contains(document.activeElement)?document.activeElement:null,key=active?.dataset.action,id=active?.dataset.notice;
  const scroll=panel.querySelector('.notice-dropdown-list')?.scrollTop||0;
  const rows=noticeRows(),important=(noticeInbox.important||[]).filter(n=>!n.read),pinned=new Set(important.map(n=>n.id)),rest=rows.filter(n=>!pinned.has(n.id)),more=noticeHistory.length?noticeMore:noticeInbox.hasMore;
  panel.innerHTML='<header class="notice-dropdown-head"><div><h2 id="notice-dropdown-title">Уведомления</h2><p aria-live="polite">'+(noticeInbox.unread?'Непрочитанных: '+noticeInbox.unread:'Всё прочитано')+'</p></div><button type="button" class="notice-dropdown-close" data-action="notice-close" aria-label="Закрыть уведомления">'+icon('x',19)+'</button></header>'+
   (noticeInbox.unread?'<div class="notice-dropdown-tools"><button type="button" class="notice-read-all" data-action="notice-read-all" '+(noticeAction?'aria-disabled="true"':'')+'>'+icon('check',15)+'Прочитать все</button></div>':'')+
   (noticePanelError?'<p class="notice-dropdown-error" role="alert">'+esc(noticePanelError)+'</p>':'')+
   '<div class="notice-dropdown-list" '+(noticeAction?'aria-busy="true"':'')+'>'+
   (important.length?'<section class="notice-dropdown-group"><h3>Важные анонсы <span>'+important.length+'</span></h3>'+important.map(noticeEntry).join('')+'</section>':'')+
   (rest.length?'<section class="notice-dropdown-group">'+(important.length?'<h3>Остальные события</h3>':'')+rest.map(noticeEntry).join('')+'</section>':!rows.length?'<div class="notice-dropdown-empty"><span aria-hidden="true">'+icon('bell',26)+'</span><strong>Пока тихо</strong><p>Здесь появятся ответы друзей, анонсы и сообщения.</p></div>':'')+
   (more?'<button type="button" class="notice-load-more" data-action="notice-load-older" '+(noticeAction?'aria-disabled="true"':'')+'>'+(noticeAction?'Подождите…':'Загрузить ещё')+'</button>':'')+'</div>';
  panel.querySelector('.notice-dropdown-list').scrollTop=scroll;
  if(active){const next=[...panel.querySelectorAll('[data-action]')].find(e=>e.dataset.action===key&&e.dataset.notice===id);(next||panel.querySelector('[data-action="notice-close"]'))?.focus({preventScroll:true})}
 }
 function syncNoticeUI(repaint=false){
  const bell=document.querySelector('.notice-inbox-button');
  if(!bell){if(noticePanelOpen)closeNoticePanel(false);return}
  const panel=ensureNoticePanel();bell.setAttribute('aria-expanded',String(noticePanelOpen));bell.setAttribute('aria-label','Уведомления'+(noticeInbox.unread?', непрочитанных '+noticeInbox.unread:''));
  const number=bell.querySelector('.notice-number');number.hidden=!noticeInbox.unread;number.textContent=Math.min(99,noticeInbox.unread)+(noticeInbox.unread>99?'+':'');
  if(panel&&noticePanelOpen&&!panel.hidden){if(repaint)renderNoticePanel();positionNoticePanel()}
 }
 function openNoticePanel(){
  if(!document.querySelector('.notice-inbox-button'))return;
  const panel=ensureNoticePanel();
  noticePanelOpen=true;noticePanelEpoch++;noticePanelError='';panel.hidden=false;syncNoticeUI(true);panel.querySelector('[data-action="notice-close"]')?.focus({preventScroll:true});
 }
 function closeNoticePanel(restore=false){
  noticePanelOpen=false;noticePanelEpoch++;const panel=noticePanel();if(panel)panel.hidden=true;
  const bell=document.querySelector('.notice-inbox-button');bell?.setAttribute('aria-expanded','false');if(restore)bell?.focus({preventScroll:true});
 }
 async function handleNoticePanelClick(event){
  const el=event.target.closest('[data-action]');if(!el)return;
  const name=el.dataset.action;if(name==='notice-close'){closeNoticePanel(true);return}if(!noticePanelOpen||noticeAction)return;
  if(!['notice-open','notice-read-all','notice-load-older'].includes(name))return;
  const entry=name==='notice-open'?noticeRows().find(n=>n.id===el.dataset.notice):null;if(name==='notice-open'&&!entry)return;
  const epoch=noticePanelEpoch,hash=route().hash,token=Symbol();noticeAction=token;noticePanelError='';renderNoticePanel();
  try{
   if(name==='notice-load-older'){await loadOlderNotices()}
   else if(name==='notice-read-all'){await readNotices({all:true})}
   else if(entry&&(entry.read||await readNotices({ids:[entry.id]}))){
    const detail=window.RitmNotifications.describe(entry.kind,entry.payload||{});
    if(detail.href&&noticePanelOpen&&noticePanelEpoch===epoch&&route().hash===hash){closeNoticePanel(false);noticeFocusRoute=detail.href.slice(1);navigate(detail.href)}
   }
  }catch(e){if(noticePanelOpen&&noticePanelEpoch===epoch)noticePanelError=e.message||'Не удалось обновить уведомления.'}
  finally{if(noticeAction===token){noticeAction=null;syncNoticeUI(true)}}
 }
 document.addEventListener('pointerdown',e=>{if(noticePanelOpen&&!e.target.closest('#notice-dropdown,.notice-inbox-button'))closeNoticePanel(false)});
 document.addEventListener('focusin',e=>{if(noticePanelOpen&&!e.target.closest('#notice-dropdown,.notice-inbox-button'))closeNoticePanel(false)});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&noticePanelOpen){e.preventDefault();e.stopPropagation();closeNoticePanel(true)}});
 window.addEventListener('resize',positionNoticePanel,{passive:true});window.addEventListener('scroll',positionNoticePanel,{passive:true});

 function clearServerSession(){closeNoticePanel(false);noticePanel()?.remove();noticeAction=null;noticePanelError='';noticeFocusRoute=null;integrationLinks.clear();integrationStatus={identities:[]};window.RitmNotifications?.clear();joinRouteToken=null;joinData=null;joinSeq++;guestRouteToken=null;guestData=null;guestSeq++;window.RitmChat?.clear();companyLinks.clear();noticeInbox={items:[],unread:0,important:[],hasMore:false};noticeHistory=[];noticeMore=false;noticeSeq++;noticeBusy=false;noticeWho=null;noticeSeen.clear()}
 async function loadNotices({toastNew=false}={}){
  if(!account||account.emailVerificationRequired||noticeBusy)return;
  const who=account.id,seq=++noticeSeq;noticeBusy=true;try{
   const next=await B.notices();if(account?.id!==who||seq!==noticeSeq)return;
   const first=noticeWho!==who,old=noticeInbox;noticeWho=who;
   const observed=mergeNotices(next.items,next.important||[]);
   if(first)noticeSeen=new Set(observed.map(n=>n.id));
   else if(toastNew){
    const fresh=observed.filter(n=>!n.read&&!noticeSeen.has(n.id)&&!(n.kind==='meeting.message'&&window.RitmMeetingChat.reading(n.payload?.meetingId))&&!((n.kind==='chat.message'||n.kind==='chat.poll')&&n.payload?.href==='#'+route().hash));
    // Announcements matter even when the recipient is already in that chat.
    // Prioritize them over ordinary message toasts in a burst.
    const announcements=fresh.filter(n=>n.kind==='chat.announcement'),other=fresh.filter(n=>n.kind!=='chat.announcement');
    for(const n of [...announcements,...other].slice(0,3).reverse())notify(n.kind,{...n.payload,eventId:n.id});
   }
   for(const n of observed)noticeSeen.add(n.id);if(noticeSeen.size>1000)noticeSeen=new Set(observed.map(n=>n.id));
   if(noticeHistory.length){noticeHistory=mergeNotices(noticeHistory,old.items);if(next.unread===0)noticeHistory=noticeHistory.map(n=>({...n,read:true}))}
   noticeInbox=next;
   syncNoticeUI(JSON.stringify(old)!==JSON.stringify(next));
  }catch(e){if(e.status===401&&account?.id===who)clearServerSession()}
  finally{if(seq===noticeSeq)noticeBusy=false}
 }
 async function readNotices(body){
  const seq=++noticeSeq,who=account?.id;noticeBusy=true;
  try{const next=await B.readNotices(body);if(seq!==noticeSeq||account?.id!==who)return false;
   noticeHistory=noticeHistory.map(n=>body.all||body.ids?.includes(n.id)?{...n,read:true}:n);noticeInbox=next;syncNoticeUI(true);return true;
  }finally{if(seq===noticeSeq)noticeBusy=false}
 }
 async function loadOlderNotices(){
  const cursor=(noticeHistory.at(-1)||noticeInbox.items.at(-1))?.id;if(!cursor)return;
  const seq=++noticeSeq,who=account?.id;noticeBusy=true;
  try{const older=await B.notices(cursor);if(seq!==noticeSeq||account?.id!==who)return;noticeHistory=mergeNotices(noticeHistory,noticeInbox.items,older.items);noticeMore=older.hasMore;syncNoticeUI(true)}finally{if(seq===noticeSeq)noticeBusy=false}
 }
function claimBrowserKey(){
 const storageKey='ritm.guest-browser.v1';
 try{let key=localStorage.getItem(storageKey);if(!/^[a-f0-9]{64}$/.test(key||'')){key=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');localStorage.setItem(storageKey,key);if(localStorage.getItem(storageKey)!==key)throw Error('Storage unavailable')}return key}
 catch{throw Error('Разрешите сохранение данных в браузере или попросите организатора прислать персональную ссылку.')}
}
function currentGuestToken(){const r=route();return r.view==='guest'?r.arg:r.view==='join'&&r.arg===joinRouteToken?joinData?.guestToken:null}
function sameGuestRoute(token){return !!token&&currentGuestToken()===token}
function expiredInvitation(){
 return '<div class="guest-wrap">'+intro('','Голосование закрыто','Все варианты времени прошли. Попросите организатора предложить новые даты.',btn('На главную','#home','primary'),null,'alarm')+'</div>'
}
function joinPage(token){
 if(token!==joinRouteToken){joinRouteToken=token;joinData=null;joinError='';joinLoading=true;guestRouteToken=null;guestData=null;guestSeq++;queueMicrotask(()=>loadJoin(token))}
 if(joinData?.kind==='expired')return expiredInvitation();
 if(['protected','verification-required'].includes(joinData?.kind))return protectedInvitePage(joinData);
 if(joinData?.kind==='claimed')return guestPage(joinData.guestToken);
 if(joinData?.kind==='open'||joinData?.kind==='open-account'){
  const m=joinData,registered=m.kind==='open-account',head=intro('Приглашение от '+esc(m.host),esc(m.title),m.confirmed?'Время встречи согласовано.':'Отметьте удобное время после вступления.','',null,m.confirmed?'prize':'ballot');
  if(m.confirmed)return '<div class="guest-wrap">'+head+'<section class="card mint stack"><h2>Встреча подтверждена</h2><div class="best-time">'+esc(dateLabel(m.confirmed.date)+' · '+time(m.confirmed))+'</div>'+btn('На главную','#home','primary')+'</section></div>';
  return '<div class="guest-wrap server-guest">'+head+'<section class="card stack"><h2>'+ (registered?'Вступить во встречу':'Как вас зовут?')+'</h2><form id="open-join-form" class="stack">'+(registered?'<p>Вы вошли как <strong>'+esc(m.accountName)+'</strong>. Встреча появится в ваших встречах.</p>':'<div class="field"><label for="open-join-name">Ваше имя</label><input id="open-join-name" name="name" maxlength="40" autocomplete="given-name" required placeholder="Например, Саша"></div><p class="small">Ваш ответ будет закреплён за этим браузером. Для надёжного подтверждения личности войдите в аккаунт.</p>')+'<p id="open-join-error" class="error" role="alert"></p><button class="btn primary" type="submit">Продолжить к голосованию</button></form><div class="actions">'+(!registered?action('У меня есть аккаунт','join-login','quiet sm'):action('Сменить аккаунт','company-join-switch','quiet sm'))+btn('На главную','#home','quiet sm')+'</div></section></div>';
 }
 if(joinData?.kind==='account-match'||joinData?.kind==='not-invited')return signedInvitePage(joinData);
 if(joinData?.kind==='account')return '<div class="guest-wrap"><section class="card stack"><h2>Открываем вашу встречу…</h2>'+btn('Мои встречи','#meetings','sm')+'</section></div>';
 if(joinLoading)return '<div class="guest-wrap"><section class="card stack"><h2>Открываем приглашение…</h2><p class="muted">Проверяем доступ.</p></section></div>';
 if(joinError||!joinData)return '<div class="guest-wrap stack"><section class="card stack"><h2>Не удалось открыть приглашение</h2><p>'+esc(joinError||'Ссылка недействительна.')+'</p>'+action('Повторить','server-join-retry','primary')+btn('На главную','#home','sm')+'</section></div>';
 const m=joinData,head=intro('Приглашение от '+esc(m.host),esc(m.title),m.confirmed?'Время встречи согласовано.':'Выберите своё имя. Оно закрепится за этим браузером.','',null,m.confirmed?'prize':'ballot');
 if(m.confirmed)return '<div class="guest-wrap server-guest">'+head+'<section class="card mint stack"><h2>Встреча подтверждена</h2><div class="best-time">'+esc(dateLabel(m.confirmed.date)+' · '+time(m.confirmed))+'</div><p>Часовой пояс: '+esc(m.zone)+'</p>'+(viewerTime(m.confirmed,m.zone)?'<p><strong>У вас: '+esc(viewerTime(m.confirmed,m.zone))+'</strong></p>':'')+btn('На главную','#home','primary')+'</section></div>';
 const available=m.participants.filter(p=>p.available).length;
 return '<div class="guest-wrap server-guest">'+head+'<section class="card stack"><div class="section-title"><h2>Как вас зовут?</h2>'+badge(m.answered+' / '+m.total+' ответили','mint')+'</div>'+(m.group?badge(m.group,'lav'):'')+(available?'<form id="server-join-form" class="stack">'+(available<=8?'<div class="quick-names">'+m.participants.filter(p=>p.available).map(p=>action(esc(p.name),'pick-name','','data-person="'+esc(p.id)+'"')).join('')+'</div>':'')+'<div class="field" '+(available<=8?'hidden':'')+'><label for="shared-participant">Ваше имя</label><select id="shared-participant" name="participant" required><option value="">Выберите себя из списка</option>'+m.participants.map(p=>'<option value="'+esc(p.id)+'" '+(p.available?'':'disabled')+'>'+esc(p.name+(p.available?'':p.registered?' — в аккаунте':p.answered?' — ответил':' — имя занято'))+'</option>').join('')+'</select></div><p class="small">Нет вашего имени? Свяжитесь с организатором.</p><p id="server-join-error" class="error" role="alert"></p><button class="btn primary block" type="submit" '+(available<=8?'hidden':'')+'>Продолжить к голосованию</button></form>':'<p class="muted">Все имена уже заняты или на них ответили. Попросите организатора прислать персональное приглашение.</p>')+'<div class="actions">'+action('Обновить список','server-join-retry','quiet sm')+action('У меня есть аккаунт','join-login','quiet sm')+btn('На главную','#home','quiet sm')+'</div></section></div>';
}
function signedInvitePage(m){
 const match=m.kind==='account-match',pending=m.decision==='pending',declined=m.decision==='declined';
 const heading=match?(declined?'Запрос отклонён':pending?'Ждём подтверждения':'Вы в списке приглашённых'):'Ваш аккаунт не приглашён';
 const explanation=match?(declined?'Организатор отклонил запрос. Попросите его обновить персональное приглашение.':pending?'Организатор получил запрос. Как только он подтвердит аккаунт, встреча откроется автоматически.':'Имя совпало с приглашением. Поскольку ники могут повторяться, организатор должен подтвердить аккаунт один раз. '+(m.company?'После подтверждения будут доступны чат и будущие встречи компании.':'После подтверждения встреча появится в разделе «Мои встречи».')):'Этот аккаунт не связан ни с одним приглашённым участником. Попросите организатора добавить вас или войдите под правильным аккаунтом.';
 return '<div class="guest-wrap server-guest">'+intro('',heading,match?esc(m.title):'Доступ к встрече ограничен')+'<section class="card stack"><div class="server-guest-name">'+ava({name:m.accountName})+'<div><strong>'+esc(m.accountName)+'</strong><div class="small">Вы вошли в Ритм</div></div></div>'+(match&&m.company?badge(m.company,'lav'):'')+'<p>'+esc(explanation)+'</p>'+(match&&!m.decision?'<p class="small">В запросе организатор увидит ваше имя, данные аккаунта и подтверждённые сервисы.</p>'+action('Запросить подключение','request-account-access','primary block'):pending?action('Проверить статус',route().view==='guest'?'server-guest-retry':'server-join-retry','sm'): '')+'<div class="actions">'+action('Сменить аккаунт','company-join-switch','quiet sm')+btn('Мои встречи','#meetings','quiet sm')+'</div></section></div>';
}
async function loadJoin(token,{quiet=false}={}){
 const seq=++joinSeq;if(!quiet){joinLoading=true;joinError=''}
 try{const data=await B.share(token,account?undefined:claimBrowserKey());if(seq!==joinSeq||route().view!=='join'||route().arg!==token)return;
  if(data.kind==='account'){
   joinData=data;
   const current=(await B.me()).user;if(!current)throw Error('Войдите в аккаунт.');
   if(account?.id!==current.id){clearServerSession();account=current;state=M.empty();workspaceLoaded=false;joinRouteToken=token;joinData=data;}
   await loadWorkspace();
   if(route().view==='join'&&route().arg===token&&getMeeting(data.meetingId))navigate('#results/'+data.meetingId);
   else if(route().view==='join'&&route().arg===token)throw Error('Встреча недоступна. Обновите приглашение.');
   return;
  }
  if(quiet&&JSON.stringify(data)===JSON.stringify(joinData))return;
  joinData=data;if(data.kind==='claimed'&&guestRouteToken!==data.guestToken){guestRouteToken=null;guestData=null}
  if(quiet)render();
 }catch(e){if(seq!==joinSeq||route().view!=='join'||route().arg!==token)return;if(quiet)return;joinData=null;joinError=e.message}
 finally{if(seq===joinSeq&&route().view==='join'&&route().arg===token){joinLoading=false;if(!quiet)render()}}
}
function guestResults(m){
 const r=m.results;if(!r)return '';
 const counts=new Map(r.slots.map(s=>[s.id,s.count])),best=Math.max(0,...m.slots.filter(s=>M.upcoming(s)).map(s=>counts.get(s.id)||0));
 return '<section class="card stack guest-results" id="guest-results"><div class="section-title"><h2>Результаты голосования</h2>'+badge(r.answered+' / '+r.total+' ответили','mint')+'</div><div class="meter" aria-label="Прогресс голосования"><span style="width:'+Math.round(100*r.answered/r.total)+'%"></span></div><p class="muted small">'+(m.confirmed?'Итоговое время подтверждено организатором.':M.expired(m)?'Все варианты времени прошли.':r.complete?'Все участники ответили. Итоговое время выбирает организатор.':'Предварительные итоги. Осталось ответов: '+(r.total-r.answered)+'.')+'</p><div class="guest-results-list">'+m.slots.map(s=>{const count=counts.get(s.id)||0;return '<div class="guest-result-row"><div class="spaced"><strong>'+esc(dateLabel(s.date)+' · '+time(s))+'</strong>'+badge(count+' / '+r.total,count===r.total?'mint':'neutral')+'</div><div class="meter"><span style="width:'+Math.round(100*count/r.total)+'%"></span></div>'+(m.confirmed?.slotId===s.id?'<span class="small">Выбранное время</span>':!m.confirmed&&!M.upcoming(s)?'<span class="small">Время прошло</span>':!m.confirmed&&count===best&&best>0?'<span class="small">Лучший '+(r.complete?'вариант':'вариант пока')+'</span>':'')+'</div>'}).join('')+'</div><p class="small">Показаны только суммарные ответы, без личных голосов.</p></section>';
}
function guestNext(m){return '<div class="guest-next actions">'+(m.results?action(guestResultsOpen?'Скрыть результаты':'Посмотреть результаты','server-guest-results','primary','aria-expanded="'+guestResultsOpen+'"'): '')+(m.groupId&&getGroup(m.groupId)?btn('Чат компании','#group/'+m.groupId,'quiet'):'')+btn('На главную','#home','quiet')+'</div>'+(m.answered&&m.groupId&&!getGroup(m.groupId)?'<p class="small guest-company-tip">Чат этой встречи уже доступен. Для общего чата компании понадобится отдельное приглашение.</p>':'')+(guestResultsOpen?guestResults(m):'')}
function guestPage(token){
 if(!token)return '<div class="guest-wrap"><section class="card stack"><h2>Приглашение недействительно</h2>'+btn('На главную','#home','primary')+'</section></div>';
 if(token!==guestRouteToken){guestRouteToken=token;guestData=null;guestError='';guestSaved=false;guestResultsOpen=false;guestLoading=true;queueMicrotask(()=>loadGuest(token))}
 if(guestData?.kind==='expired')return expiredInvitation();
 if(['protected','verification-required'].includes(guestData?.kind))return protectedInvitePage(guestData);
 if(guestData?.kind==='account-match'||guestData?.kind==='not-invited')return signedInvitePage(guestData);
 if(guestData?.kind==='account')return '<div class="guest-wrap"><section class="card stack"><h2>Открываем вашу встречу…</h2>'+btn('Мои встречи','#meetings','sm')+'</section></div>';
 if(guestLoading)return '<div class="guest-wrap"><section class="card stack"><h2>Открываем приглашение…</h2><p class="muted">Получаем данные встречи.</p></section></div>';
 if(guestError||!guestData)return '<div class="guest-wrap"><section class="card stack"><h2>Не удалось открыть приглашение</h2><p>'+esc(guestError||'Ссылка недействительна.')+'</p>'+(account?action('Сменить аккаунт','company-join-switch','primary')+action('Продолжить без аккаунта','guest-sign-out','sm'):action('Повторить','server-guest-retry','primary'))+btn('На главную','#home','sm')+'</section></div>';
 const m=guestData,confirmed=m.confirmed&&m.slots.find(s=>s.id===m.confirmed.slotId);
 if(M.expired(m))return '<div class="guest-wrap server-guest">'+intro('Приглашение от '+esc(m.host),esc(m.title),'Все варианты времени прошли. Попросите организатора предложить новые даты.')+guestResults(m)+btn('На главную','#home','sm')+'</div>';
 const head=intro('Приглашение от '+esc(m.host),esc(m.title),confirmed?'Время встречи согласовано.':'Отметьте все варианты, когда вам удобно. Регистрация не нужна.','',null,confirmed||m.answered?'prize':'ballot');
 if(confirmed)return '<div class="guest-wrap server-guest">'+head+'<section class="card mint stack"><h2>Встреча подтверждена</h2><div class="best-time">'+esc(dateLabel(confirmed.date)+' · '+time(confirmed))+'</div><p>Часовой пояс: '+esc(m.zone)+'</p>'+(viewerTime(confirmed,m.zone)?'<p><strong>У вас: '+esc(viewerTime(confirmed,m.zone))+'</strong></p>':'')+btn('На главную','#home','primary')+'</section>'+(m.results?guestResults(m):'')+'</div>';
 return '<div class="guest-wrap server-guest">'+head+'<section class="card raised stack"><div class="server-guest-name">'+ava(m.participant)+'<div><strong>'+esc(m.participant.name)+'</strong><div class="small">'+(route().view==='join'?'Имя закреплено за этим браузером':'Ваше персональное приглашение')+'</div></div></div>'+(m.group?badge(m.group,'lav'):'')+(m.note?'<p>'+esc(m.note)+'</p>':'')+(m.suggested?'<div class="hint">Подставили ваши привычные окна. Проверьте и подтвердите или измените их.</div>':'')+(m.answered?'<div class="server-guest-status" role="status">'+(guestSaved?'Ответ сохранён! Организатор уже видит его.':'Вы уже ответили. Можно изменить свой голос.')+'</div>':'')+'<form id="server-guest-form" class="stack"><fieldset><legend>Когда вы свободны?</legend><p class="small">Часовой пояс встречи: '+esc(m.zone)+'. Отметьте все удобные варианты или ни одного.</p><div class="vote-list">'+m.slots.map(s=>voteOption(s,m.zone,m.choices)).join('')+'</div></fieldset>'+(m.group?'<label class="check"><input type="checkbox" id="server-remember" '+(m.remember?'checked':'')+'> <span>Запомнить мои привычные окна для компании.</span></label>':'')+'<p class="error" id="server-guest-error" role="alert"></p><button class="btn primary block" type="submit">Готово</button></form></section>'+guestNext(m)+'</div>'
}
async function loadGuest(token,{quiet=false}={}){
 const seq=++guestSeq;if(!quiet){guestLoading=true;guestError='';}
 try{const data=await B.guest(token);if(seq!==guestSeq||!sameGuestRoute(token))return;if(quiet&&JSON.stringify(data)===JSON.stringify(guestData))return;guestData=data;guestError='';if(quiet&&data.kind!=='account')render();
 if(data.kind==='account'){const current=(await B.me()).user;if(!current)throw Error('Войдите в аккаунт.');if(account?.id!==current.id){clearServerSession();account=current;state=M.empty();workspaceLoaded=false;}await loadWorkspace();if(sameGuestRoute(token)&&getMeeting(data.meetingId))navigate('#results/'+data.meetingId);}
 }
 catch(e){if(seq!==guestSeq||!sameGuestRoute(token)||quiet)return;guestData=null;guestError=e.message}
 finally{if(seq===guestSeq&&sameGuestRoute(token)){guestLoading=false;if(!quiet)render()}}
}
async function loadWorkspace({notifyChanges=false,repaint=false}={}){
 if(!server||!account||account.emailVerificationRequired)return;const seq=++workspaceSeq,who=account.id;
 try{
  const next=await B.workspace();if(seq!==workspaceSeq||account?.id!==who)return;
  if(repaint&&window.RitmChat?.pending)return;
  if(next.accountId!==who){clearServerSession();account=(await B.me()).user;state=M.empty();workspaceLoaded=false;if(account)await loadWorkspace();render();return}
  const before=state,withoutCounts=(key,value)=>key==='chatUnread'?undefined:value;
  const changed=JSON.stringify(before,withoutCounts)!==JSON.stringify(next,withoutCounts);state=next;paintMeetingCounts();workspaceLoaded=true;serverFailure='';
  if(changed&&repaint&&!['create','host-vote','guest','join','account','home','company-join','notifications'].includes(route().view)){
   const selection=route(),m=selection.view==='results'?getMeeting(selection.arg):null,form=document.querySelector('#member-vote-form');
   if(m?.memberOnly&&m.myParticipantId&&m.canVote!==false&&!m.confirmed&&form){const panel=document.querySelector('#guest-results');if(panel)panel.outerHTML=guestResults({...m,results:m.aggregate})}
   else render();
  }
  // Persistent server notices replace the previous snapshot-based duplicate toasts.
  const el=document.querySelector('.server-status');if(el){el.textContent='Синхронизация с сервером включена';delete el.dataset.error}
 }catch(e){if(seq!==workspaceSeq)return;if(e.status===401){clearServerSession();account=null;state=M.empty();workspaceLoaded=false;render();return}serverFailure=e.message;const el=document.querySelector('.server-status');if(el){el.textContent='Нет связи с сервером. Повторяем подключение…';el.dataset.error='true'}else if(!repaint)throw e}
}
async function startServer(){
 let discordResult=null;
 try{account=(await B.me()).user;
  if(discordReturn){const reply=discordReturn;discordReturn=null;
   if(reply.error)discordResult={error:'Подключение Discord отменено.'};
   else if(!account)discordResult={error:'Войдите в аккаунт и снова подключите Discord.'};
   else try{await B.discordOAuthFinish({state:reply.state,code:reply.code,iss:reply.iss});discordResult={ok:true}}catch(e){discordResult={error:e.message}}
  }
  if(!account?.emailVerificationRequired){await refreshIntegrations();if(account){await loadWorkspace();await loadNotices()}}serverFailure=''}catch(e){serverFailure=e.message}
 serverReady=true;render();
 if(discordResult?.ok)successToast('Discord подключён');else if(discordResult?.error)notify('error',{message:discordResult.error});
}
function render(){
 let r=route();const legacyNotice=server&&serverReady&&r.view==='notifications'&&account&&!account.emailVerificationRequired;
 // A saved old #notifications link opens the dropdown over the last page (or meetings).
 if(legacyNotice){const previous=lastRoute&&!['notifications','guest','join','company-join'].includes(lastRoute.split('/')[0])?lastRoute:'meetings';history.replaceState(null,'',location.pathname+location.search+'#'+previous);r=route()}
 if(r.hash!==lastRoute&&noticePanelOpen)closeNoticePanel(false);
 if(r.view!=='create'||r.hash!==lastRoute)draft=null;
 let html,guest=false,displayView=r.view;
 if(server&&!serverReady){html='<section class="card stack"><h2>Подключаем Ритм…</h2><p class="muted">Загружаем данные.</p></section>';displayView='account'}
 else if(server&&mailViews.has(r.view)){html=emailActionView(r.view);displayView='account'}
 else if(server&&account?.emailVerificationRequired&&r.view!=='home'){html=pendingEmailView();displayView='account'}
 else if(server&&serverFailure&&!workspaceLoaded&&!guestViews.has(r.view)&&r.view!=='home'){html='<section class="card stack"><h2>Нет связи с сервером</h2><p>'+esc(serverFailure)+'</p>'+action('Повторить','server-retry','primary')+'</section>';displayView='account'}
 else if(server&&r.view==='guest'){html=guestPage(r.arg);guest=true;displayView='guest'}
 else if(server&&r.view==='join'){if(lastRoute!==r.hash)joinRouteToken=null;html=joinPage(r.arg);guest=true;displayView='guest'}
 else if(server&&r.view==='company-join'){if(lastRoute!==r.hash)companyPreviewToken=null;html=companyJoinView(r.arg);guest=true;displayView='guest'}
  else if(server&&r.view==='account'){html=accountView();displayView='account'}
 else if(server&&!account&&['meetings','groups','group','create','results','host-vote','notifications'].includes(r.view)){authTarget='#'+r.hash;html=accountView();displayView='account'}
 else if(server&&['invite','receipt','response','chat-vote'].includes(r.view)){html=fallback('Эта ссылка относится к локальному прототипу. Попросите организатора прислать серверное приглашение.');guest=true}
 else switch(r.view){case 'home':html=home();break;case 'example':html=exampleMeeting();break;case 'meetings':html=meetings();break;case 'groups':html=groups();break;case 'group':html=groupView(getGroup(r.arg));break;case 'create':html=create(r.arg);break;case 'results':html=results(getMeeting(r.arg));break;case 'invite':html=invite(r.arg);guest=true;break;case 'host-vote':html=getMeeting(r.arg)?.memberOnly?memberMeeting(getMeeting(r.arg)):invite(r.arg,true);guest=true;break;case 'chat-vote':html=companyVote(r.arg);guest=true;break;case 'receipt':html=receipt();guest=true;break;case 'response':html=response(r.arg);guest=true;break;default:html=fallback('Страница не найдена.');}
 if(lastRoute!==r.hash)window.scrollTo({top:0,left:0,behavior:'instant'});
 
 window.RitmChat?.beforeRender();app.innerHTML=layout(html,displayView,guest);syncCompanyGuestMode();lastRoute=r.hash;
 if(server&&document.querySelector('meta[name="ritm-meeting-chat"]')){
  const token=guest&&['join','guest'].includes(r.view)?currentGuestToken():null;
  const meeting=token&&guestRouteToken===token&&!guestError&&!guestLoading&&!guestData?.kind?guestData:
    displayView==='results'?getMeeting(r.arg):null;
  const allowed=meeting&&(!meeting.memberOnly||meeting.myParticipantId&&(!meeting.identityRequired||account?.verifiedPlatforms?.length));
  window.RitmMeetingChat.mount(allowed?meeting.id:null,token,account?.id,meeting?.title);
  paintMeetingCounts();
 }
 document.body.dataset.view=displayView;syncNoticeUI();if(legacyNotice)openNoticePanel();if(noticeFocusRoute===r.hash){noticeFocusRoute=null;const main=document.getElementById('main');main?.setAttribute('tabindex','-1');main?.focus({preventScroll:true})}window.RitmMotion?.syncNav();document.dispatchEvent(new CustomEvent('ritm:render'));const chatGroup=r.view==='group'?getGroup(r.arg):null;window.RitmChat?.mount(chatGroup,chatGroup?chatGroup.meetingIds.map(getMeeting).filter(Boolean).reverse():[]);
 document.title='Ритм · '+({home:'Встречайтесь чаще',example:'Пример встречи',meetings:'Мои встречи',groups:'Компании',create:'Новая встреча',results:'Результаты',invite:'Приглашение',guest:'Голосование',join:'Приглашение',receipt:'Ответ сохранён',group:'Компания',response:'Ответ друга','host-vote':'Мой голос','chat-vote':'Голосование компании','notifications':'Уведомления','company-join':'Приглашение в компанию','account':'Аккаунт','verify-email':'Подтверждение почты','reset-password':'Новый пароль','forgot-password':'Восстановление пароля'}[r.view]||'Встречи');
}
function animateRoute(){
 if(route().hash===lastRoute){render();return}
 if(window.RitmMotion)window.RitmMotion.turn(render);else render();
}
function navigate(hash){if(location.hash===hash)render();else location.hash=hash}
async function copy(value,input){
 try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(value);notify('copy.success',{body:'Ссылка готова для отправки'});return}}
 catch(e){}
 if(input){input.focus();input.select();input.setSelectionRange(0,input.value.length);try{if(document.execCommand('copy')){notify('copy.success',{body:'Ссылка готова для отправки'});return}}catch(e){}}
 notify('info',{title:'Скопируйте ссылку вручную',body:'Выделите её и нажмите Ctrl+C.'})
}
function openCompanySeat(g,seat){
 if(document.querySelector('#camp-invite-dialog'))return;
 const isOpen=m=>m&&!m.confirmed&&m.groupId===g.id&&!M.expired(m);
 const hud=getMeeting(document.querySelector('.chat-hud')?.dataset.meetingId);
 const active=isOpen(hud)?hud:g.meetingIds.map(getMeeting).filter(isOpen).reverse()[0];
 const d=document.createElement('dialog');d.id='camp-invite-dialog';d.className='camp-invite-dialog';d.setAttribute('aria-labelledby','camp-invite-title');
 d.innerHTML='<form class="camp-invite-form stack"><div class="camp-invite-heading"><div><span class="small">Свободное место у костра</span><h2 id="camp-invite-title">Позвать друга</h2></div><button type="button" class="btn quiet sm" data-seat-close aria-label="Закрыть">×</button></div><p>Добавим человека в состав компании'+(active?' и текущее голосование.':' для будущих встреч.')+'</p>'+(active?'<div class="camp-invite-poll"><span class="small">Голосование</span><strong>'+esc(active.title)+'</strong></div>':'')+'<div class="field"><label for="camp-invite-name">Имя участника</label><input id="camp-invite-name" name="name" maxlength="40" required autocomplete="off" placeholder="Например, Саша"></div><p class="error" role="alert"></p><button class="btn primary block" type="submit">Добавить участника</button></form>';
 document.body.append(d);
 let pending=false;
 const close=()=>{if(!pending)d.close()};
 d.addEventListener('cancel',e=>{if(pending)e.preventDefault()});
 d.addEventListener('close',()=>{d.remove();document.querySelector('[data-company-id="'+g.id+'"] [data-camp-seat="'+seat+'"]')?.focus({preventScroll:true})},{once:true});
 d.addEventListener('click',async e=>{if(e.target.closest('[data-seat-close]'))close();const b=e.target.closest('[data-seat-copy]');if(b){const input=d.querySelector('#camp-invite-link');try{await navigator.clipboard.writeText(input.value);b.textContent='Скопировано'}catch{input.focus();input.select();if(document.execCommand('copy'))b.textContent='Скопировано'}}});
 d.addEventListener('submit',async e=>{
  e.preventDefault();if(pending)return;
  const form=e.target,name=String(new FormData(form).get('name')||'').trim(),err=form.querySelector('.error'),submit=form.querySelector('[type=submit]');
  pending=true;busy++;submit.disabled=true;err.textContent='';
  try{
   let result,link='';
   if(server){result=await B.addCompanyMember(g.id,{name,meetingId:active?.id||null});companyLinks.set(result.memberId,result);link=fullUrl('#company-join/'+result.token);await loadWorkspace()}
   else{result=M.addCompanyGuest(state,g.id,name,active?.id||null);if(!save())throw Error('Не удалось сохранить участника.');if(result.meetingId)link=invitation(getMeeting(result.meetingId))}
   if(route().view==='group'&&route().arg===g.id)render();
   d.innerHTML='<div class="stack camp-invite-form"><div class="camp-invite-heading"><div><span class="small">Место забронировано</span><h2 id="camp-invite-title">'+esc(result.name)+' в компании</h2></div><button type="button" class="btn quiet sm" data-seat-close aria-label="Закрыть">×</button></div><p>'+(result.meetingId?'Добавлен в текущее голосование. Остальные ответы сохранены.':'Добавлен для будущих встреч.')+'</p>'+(link?'<div class="field"><label for="camp-invite-link">'+(server?'Личное приглашение в компанию':'Ссылка на голосование')+'</label><input id="camp-invite-link" readonly value="'+esc(link)+'"><button type="button" class="btn primary block" data-seat-copy>Копировать ссылку</button></div>':'')+'<p class="small">'+(server?'Отправьте ссылку другу. После входа он получит доступ к компании и голосованию.':'В демо участник сохранён в этом браузере.')+'</p><button class="btn block" type="button" data-seat-close>Готово</button></div>';
   d.querySelector('[data-seat-copy]')?.focus();
  }catch(e){err.textContent=e.message||'Не удалось добавить участника.'}
  finally{pending=false;busy--;submit.disabled=false}
 });
 d.showModal();d.querySelector('#camp-invite-name')?.focus();
}
function importValue(value,m){const raw=value.trim();const token=raw.includes('#response/')?raw.split('#response/')[1]:raw;const b=M.decode(token);const old=m.votes[b.participantId]?.slice();M.importBallot(m,b);M.updatePreference(state,m,b.participantId);return {b,old}}
app.addEventListener('click',async e=>{
 const el=e.target.closest('[data-action]');if(!el){const a=e.target.closest('a[href^="#"]');if(a&&a.getAttribute('href')==='#'+route().hash){e.preventDefault();window.scrollTo({top:0,behavior:window.RitmMotion?.enabled()===false?'instant':'smooth'})}return;}
 const name=el.dataset.action,m=getMeeting(el.dataset.id);
 try{
 switch(name){
 case 'quick-share':{
  if(!m||m.memberOnly||server&&!m.shareToken)break;
  try{await navigator.share({title:m.title,text:m.host+' приглашает вас · '+m.title,url:server?fullUrl('#join/'+m.shareToken):invitation(m)})}
  catch(error){if(error.name!=='AbortError')notify('info',{title:'Скопируйте ссылку и отправьте её в чат'})}
  break;
 }
 case 'pick-name':{
  const form=el.form;if(form.dataset.submitting==='true')break;
  form.elements.participant.value=el.dataset.person;form.requestSubmit();break
 }
 case 'quick-plan':{
  const input=document.querySelector('#title'),custom=Number(el.dataset.index)===3;
  if(!input.closest('[hidden]'))draft.customTitle=input.value;
  input.value=custom?draft.customTitle||'':plans[Number(el.dataset.index)];
  document.querySelector('#custom-plan').hidden=!custom;
  for(const item of el.parentNode.children)item.setAttribute('aria-pressed',String(item===el));
  if(custom)input.focus();
  break
 }
 case 'quick-time':{
  draft.period=el.dataset.period;draft.slots=M.quickSlots(draft.period);
  for(const item of el.parentNode.children)item.setAttribute('aria-pressed',String(item===el));
  const times=document.querySelector('#quick-times');times.innerHTML=slotSummary();window.RitmMotion?.reveal(times);break
 }
 case 'quick-company':{
  const field=document.querySelector('#new-company'),input=field.querySelector('input'),select=document.querySelector('#quick-group');
  const open=field.hidden;
  field.hidden=!open;input.disabled=!open;input.required=open;
  select.closest('.field').hidden=open;
  el.setAttribute('aria-expanded',String(open));el.textContent=open?'Отменить создание компании':'+ Создать компанию';
  syncCompanyGuestMode();if(open)input.focus();else{input.setCustomValidity('');draft.groupId=select.value||null;draft.group=getGroup(select.value)?.name||'';select.focus()}
  break
 }
 case 'quick-details':if(syncDraft()===false)break;draft.quick=false;render();break;
 case 'camp-players-page':{const id=el.dataset.group,p=Number(el.dataset.page);if(Number.isInteger(p)&&p>=0&&[route().arg,'poll-'+route().arg].includes(id)){campPages.set(id,p);render()}break}
 case 'avatar-select':{
  if(!server||!account||!avatarKnown(el.dataset.avatarId)||el.dataset.avatarId===account.avatarId)break;
  const panel=el.closest('[data-avatar-wardrobe]'),id=el.dataset.avatarId;if(!panel||panel.dataset.saving==='true')break;
  panel.dataset.saving='true';panel.querySelectorAll('[data-avatar-id]').forEach(b=>b.disabled=true);panel.querySelector('[data-avatar-error]').textContent='';busy++;
  try{account=(await B.avatar(id)).user;await loadWorkspace();panel.dataset.previewAvatar=id;for(const b of panel.querySelectorAll('[data-avatar-id]')){const on=b.dataset.avatarId===id;b.setAttribute('aria-pressed',String(on));b.querySelector('.wardrobe-selected').textContent=on?'Выбран ✓':'Выбрать'}const s=panel.querySelector('[data-avatar-status]');s.textContent='Выбран';s.className='badge mint';document.dispatchEvent(new CustomEvent('ritm:avatar-select',{detail:{avatarId:id}}))}
  catch(e){panel.querySelector('[data-avatar-error]').textContent=e.message}
  finally{busy--;delete panel.dataset.saving;panel.querySelectorAll('[data-avatar-id]').forEach(b=>b.disabled=false)}break
 }
 case 'company-shared-link':{const g=getGroup(el.dataset.group);if(server&&g?.role==='owner')await openSharedCompanyLink(g);break}
 case 'company-add-person':{const g=getGroup(el.dataset.group);if(g&&(!server||g.role==='owner'))openCompanySeat(g,el.dataset.campSeat);break}
 case 'company-invite':{const g=getGroup(el.dataset.group),id=el.dataset.member;if(!g||g.role!=='owner')break;if((companyLinks.has(id)||g.members?.find(p=>p.id===id)?.invitePending)&&!window.confirm('Старая ссылка перестанет действовать. Обновить?'))break;el.disabled=true;busy++;try{companyLinks.set(id,await B.companyInvite(g.id,id));render()}finally{busy--;el.disabled=false}break}
 case 'copy-company-invite':{const id=el.dataset.member,link=companyLinks.get(id);if(link)await copy(fullUrl('#company-join/'+link.token),document.querySelector('#company-link-'+id));break}
 case 'delete-company':{const g=getGroup(el.dataset.group);if(!g||server&&g.role!=='owner'||!window.confirm('Удалить компанию «'+g.name+'» и её переписку? Встречи, голоса и итоги останутся отдельно. Отменить удаление компании нельзя.'))break;busy++;el.disabled=true;try{if(server){await B.removeCompany(g.id);for(const p of g.members||[])companyLinks.delete(p.id);await loadWorkspace()}else{state.groups=state.groups.filter(v=>v.id!==g.id);for(const m of state.meetings)if(m.groupId===g.id){m.groupId=null;m.group=''};if(!save())break;try{const prefix=window.RitmChatModel.prefix(g.id),keys=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k?.startsWith(prefix))keys.push(k)}for(const k of keys)localStorage.removeItem(k)}catch{}}window.RitmChat?.clear();navigate('#groups');successToast('Компания удалена. Встречи сохранены.')}finally{busy--;el.disabled=false}break}
 case 'company-disconnect':{const g=getGroup(el.dataset.group),id=el.dataset.member;if(!g||!window.confirm('Закрыть доступ участника к чату и аккаунтному голосованию? История сообщений и голоса сохранятся, привычные окна будут сброшены. Старая общая ссылка компании перестанет действовать.'))break;busy++;el.disabled=true;try{await B.disconnect(g.id,id);companyLinks.delete(id);await loadWorkspace();render();successToast('Доступ закрыт')}finally{busy--;el.disabled=false}break}
 case 'company-preview-retry':await loadCompanyPreview(route().arg);break;
 case 'company-join-login':authTarget='#'+route().hash;navigate('#account');break;
 case 'company-join-switch':{const target='#'+route().hash;await B.logout();clearServerSession();account=null;state=M.empty();workspaceLoaded=false;workspaceSeq++;authTarget=target;navigate('#account');break}
 case 'company-join':{busy++;el.disabled=true;try{const joined=await B.companyJoin(route().arg);companyPreviewToken=null;companyPreviewData=null;await loadWorkspace();navigate('#group/'+joined.companyId);successToast('Вы вступили в компанию')}finally{busy--;el.disabled=false}break}
 case 'server-share-poll':{const g=m&&getGroup(m.groupId);if(!g)break;busy++;el.disabled=true;try{await window.RitmChat.share(g,m);navigate('#group/'+g.id);successToast('Встреча опубликована в чате')}finally{busy--;el.disabled=false}break}
 case 'notice-toggle':if(noticePanelOpen)closeNoticePanel(true);else openNoticePanel();break;
 case 'email-forgot':mailDone='';mailStatus='';navigate('#forgot-password');break;
 case 'email-link-login':authTarget='#verify-email';authExternal=false;authRegister=false;navigate('#account');break;
 case 'email-resend':{busy++;el.disabled=true;try{await B.resendEmail();mailStatus='Запрос принят. Проверьте почту и папку «Спам»; повторите позже, если письмо не пришло.';render()}finally{busy--;el.disabled=false}break}
 case 'email-check':{busy++;el.disabled=true;try{account=(await B.me()).user;if(!account){clearServerSession();state=M.empty();navigate('#account');break}if(account.emailVerified){mailStatus='Почта подтверждена.';await refreshIntegrations();await loadWorkspace();await loadNotices();render();successToast('Email подтверждён')}else{mailStatus='Почта ещё не подтверждена.';render()}}finally{busy--;el.disabled=false}break}
 case 'server-login-mode':authExternal=false;authRegister=false;render();break;
 case 'server-register-mode':authExternal=false;authRegister=true;render();break;
 case 'server-external-mode':authExternal=true;authRegister=false;render();break;
 case 'copy-telegram-invite':{const u=integrationStatus.telegram?.username,code=el.dataset.code;if(/^[A-Za-z0-9_]{5,32}$/.test(u||'')&&/^j_[a-f0-9]{32}_[A-Za-z0-9_-]{22}$/.test(code||''))await copy('https://t.me/'+u+'?start='+code);break}
 case 'copy-native':{const input=el.closest('.copy-row')?.querySelector('input');if(input)await copy(input.value,input);break}
 case 'discord-oauth':{busy++;el.disabled=true;try{const next=await B.discordOAuthStart(),u=new URL(next.url);if(u.origin!=='https://discord.com'||u.pathname!=='/oauth2/authorize')throw Error('Неверный адрес Discord.');try{if(integrationReturn)sessionStorage.setItem('ritm.discord.return',integrationReturn);else sessionStorage.removeItem('ritm.discord.return')}catch{}location.assign(u.href)}finally{busy--;el.disabled=false}break}
 case 'link-provider':{busy++;el.disabled=true;try{const p=el.dataset.provider;integrationLinks.set(p,await B.linkProvider(p));document.querySelector('#integration-panel').outerHTML=integrationsPanel()}finally{busy--;el.disabled=false}break}
 case 'unlink-provider':{if(!window.confirm('Отключить аккаунт? Если других подтверждённых сервисов нет, голосование в защищённых встречах станет недоступно.'))break;busy++;el.disabled=true;try{await B.unlinkProvider(el.dataset.provider);integrationLinks.delete(el.dataset.provider);await refreshIntegrations({repaint:true,force:true});await loadWorkspace();successToast('Сервис отключён')}finally{busy--;el.disabled=false}break}
 case 'connect-from-invite':{integrationReturn='#'+route().hash;if(!account){authTarget='#account';authExternal=true;authRegister=false}navigate('#account');break}
 case 'return-invite':{const target=integrationReturn;integrationReturn=null;if(target)navigate(target);break}
 case 'server-retry':serverReady=false;render();await startServer();break;
 case 'server-guest-retry':if(route().view==='join')await loadJoin(route().arg);else await loadGuest(currentGuestToken());break;
 case 'server-join-retry':await loadJoin(route().arg);break;
 case 'join-login':authTarget='#'+route().hash;navigate('#account');break;
 case 'guest-sign-out':{await B.logout();clearServerSession();account=null;state=M.empty();workspaceLoaded=false;workspaceSeq++;render();break}
 case 'request-account-access':{const token=route().arg,personal=route().view==='guest';busy++;el.disabled=true;try{await B.requestAccess(token,personal);if(personal)await loadGuest(token);else await loadJoin(token)}finally{busy--;el.disabled=false}break}
 case 'approve-access':case 'decline-access':{if(!m)break;const approve=name==='approve-access',q=m.accessRequests?.find(q=>q.id===el.dataset.request);if(!q)break;if(approve&&!window.confirm('Подтвердить аккаунт '+q.accountName+' ('+(q.email||'подтверждённый сервис')+') для '+q.participantName+'? '+(m.groupId?'Он получит доступ к чату и встречам компании. ':'')+'Прежний голос сохранится.'))break;busy++;el.disabled=true;try{await B.decideAccess(m.id,q.id,approve);await loadWorkspace();render();successToast(approve?'Аккаунт подключён':'Запрос отклонён')}finally{busy--;el.disabled=false}break}
 case 'server-guest-results':{guestResultsOpen=!guestResultsOpen;const old=document.querySelector('.guest-next');if(old){document.querySelector('#guest-results')?.remove();old.outerHTML=guestNext(guestData);if(guestResultsOpen){const panel=document.querySelector('#guest-results');window.RitmMotion?.reveal(panel);panel?.scrollIntoView({block:'start',behavior:window.RitmMotion?.enabled()===false?'instant':'smooth'})}}break}
 case 'toggle-personal-invites':{if(!m)break;if(openedPersonal.has(m.id))openedPersonal.delete(m.id);else openedPersonal.add(m.id);render();break}
 case 'copy-shared-invite':if(m?.shareToken)await copy(fullUrl('#join/'+m.shareToken),document.querySelector('#shared-link'));break;
 case 'rotate-shared-invite':{if(!m||!window.confirm('Старая общая ссылка перестанет открываться. Голоса, выбранные имена и персональные ссылки сохранятся. Обновить ссылку?'))break;el.disabled=true;busy++;try{await B.rotateShare(m.id);await loadWorkspace();render();successToast('Общая ссылка обновлена')}finally{busy--;el.disabled=false}break}
 case 'reset-server-guest':{if(!m||!window.confirm('Освободить имя? Текущий голос этого гостя будет удалён, прежняя персональная ссылка перестанет работать. Другие ответы останутся.'))break;el.disabled=true;busy++;try{await B.resetParticipant(m.id,el.dataset.participant);await loadWorkspace();render();successToast('Имя снова доступно для выбора')}finally{busy--;el.disabled=false}break}
 case 'server-logout':await B.logout();clearServerSession();account=null;state=M.empty();workspaceLoaded=false;draft=null;workspaceSeq++;authTarget='#create';navigate('#account');break;
 case 'rotate-server-invite':{if(!m||!window.confirm('Старая ссылка перестанет работать. Отклонённые запросы смогут быть отправлены заново. Обновить приглашение?'))break;el.disabled=true;busy++;try{await B.rotate(m.id,el.dataset.participant);await loadWorkspace();render();successToast('Ссылка обновлена')}finally{busy--;el.disabled=false}break}
 case 'copy-server-invite':{const i=Number(el.dataset.linkIndex),link=m?.invites?.[i];if(link)await copy(fullUrl('#guest/'+link.token),document.querySelector('#guest-link-'+i));break}
 case 'hook-preview':{const previous=document.querySelector('.ritm-notice[data-event="hook.preview"]');if(previous)await window.RitmNotifications.dismiss(previous.dataset.noticeId);notify('hook.preview',{eventId:'hook-preview'});break}
 case 'motion':{window.RitmMotion.set(window.RitmMotion.enabled()?'off':'on');el.focus({preventScroll:true});successToast(window.RitmMotion.enabled()?'Анимации включены':'Анимации выключены');break}
 case 'sound':{window.RitmSound?.set(!window.RitmSound.enabled(),{preview:true});break}
 case 'theme':{const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=theme;try{localStorage.setItem('ritm.theme',theme)}catch(e){}el.outerHTML=themeButton();document.querySelector('[data-action=theme]')?.focus({preventScroll:true});window.RitmVisual?.theme();break}
 case 'replay-intro':window.RitmVisual?.replay();break;
 case 'demo':if(server){navigate('#example');break}M.seed(state);if(!save())break;navigate('#results/'+state.meetings.find(m=>m.example).id);break;
 case 'add-slot':{syncDraft();if(draft.slots.length>=12){notify('warning',{title:'Максимум 12 вариантов',body:'Удалите один из вариантов, чтобы добавить новый.'});break}const lastSlot=draft.slots.at(-1);draft.slots.push({date:M.datePlus(lastSlot.date||M.today(),1),start:lastSlot.start||'19:00',end:lastSlot.end||'20:30'});slotsOnly();const added=document.querySelector('#date-'+(draft.slots.length-1));window.RitmMotion?.reveal(added?.closest('[data-slot]'));added?.focus();break}
 case 'remove-slot':syncDraft();if(draft.slots.length>1){const index=Number(el.dataset.index);draft.slots.splice(index,1);slotsOnly();document.querySelector('#date-'+Math.min(index,draft.slots.length-1))?.focus({preventScroll:true})}break;
 case 'weekend':{
   syncDraft();
   const before=draft.slots.length;
   draft.slots=M.weekendSlots(draft.slots);
   const count=draft.slots.length-before;
   if(!count){successToast('Варианты на выходные уже есть');break}
   slotsOnly();
   const first=document.querySelector('#date-'+before);
   window.RitmMotion?.reveal(first.closest('[data-slot]'));first.focus();
   successToast('Добавили '+count+' '+plural(count,'вариант','варианта','вариантов')+' на выходные');break
 }
 case 'copy-invite':if(m)await copy(invitation(m),document.querySelector('#invite-link'));break;
 case 'copy-ballot':if(guestReceipt)await copy(fullUrl('#response/'+M.encode(guestReceipt.b)),document.querySelector('#ballot-link'));break;
 case 'copy-summary':if(m?.confirmed){const s=m.slots.find(s=>s.id===m.confirmed.slotId);const value=m.title+' — '+dateLabel(s.date)+', '+time(s)+' ('+m.zone+')';try{await navigator.clipboard.writeText(value);notify('copy.success',{body:'Итог встречи готов для отправки'})}catch(e){window.prompt('Скопируйте итог встречи:',value)}}break;
 case 'confirm':{const s=M.rank(m).slots.find(s=>s.id===el.dataset.slot);if(!s)break;if(!M.upcoming(s)){render();throw Error('Это время уже прошло. Выберите другой вариант.')}if(!s.unanimous&&!window.confirm('Не смогут прийти: '+s.no.map(p=>p.name).join(', ')+'. Всё равно подтвердить?'))break;if(server){el.disabled=true;busy++;try{await B.confirm(m.id,s.id,!s.unanimous);await loadWorkspace();render()}finally{busy--;el.disabled=false}}else{M.confirm(m,s.id,!s.unanimous);M.remember(state,m);if(!save())break;render()};notify('meeting.confirmed',{meeting:m.title,when:dateLabel(s.date)+' · '+time(s)});break}
 case 'share-poll':{const g=m&&getGroup(m.groupId);if(!g)throw Error('Компания не найдена.');window.RitmChat.share(g,m);navigate('#group/'+g.id);break}
 case 'host-vote':if(m)navigate('#host-vote/'+m.id);break;
 case 'accept-ballot':{const b=M.decode(el.dataset.token),target=getMeeting(b.meetingId);if(!target)throw Error('Встреча не найдена.');const old=target.votes[b.participantId]?.slice();M.importBallot(target,b);M.updatePreference(state,target,b.participantId);if(!save())break;navigate('#results/'+target.id);importNotice(target,b,old);break}
 case 'delete':if(m&&!m.memberOnly&&window.confirm(server?'Удалить эту встречу и закрыть приглашения?':'Удалить эту встречу и её ответы из браузера?')){if(server){el.disabled=true;busy++;try{await B.remove(m.id);await loadWorkspace();navigate('#meetings');notify('meeting.deleted',{meeting:m.title,server:true})}finally{busy--;el.disabled=false}break}state.meetings=state.meetings.filter(v=>v.id!==m.id);state.groups.forEach(g=>g.meetingIds=g.meetingIds.filter(id=>id!==m.id));delete state.guestVotes[m.id];if(!save())break;navigate('#meetings');notify('meeting.deleted',{meeting:m.title})}break;
 }
 }catch(err){notify('error',{message:err.message})}
});
app.addEventListener('change',e=>{
 if(e.target.id!=='participant')return;
 const form=e.target.form;try{const m=M.validateInvite(M.decode(form.dataset.token));const id=e.target.value;const local=getMeeting(m.id),saved=state.guestVotes[m.id]||{};
 const hasSuggestion=Object.hasOwn(m.suggestions||{},id);
 const votes=saved[id]||local?.votes[id]||m.suggestions?.[id]||[];
 form.querySelectorAll('[name=choice]').forEach(x=>x.checked=votes.includes(x.value));
 const helper=form.querySelector('#suggestion-note');if(helper)helper.hidden=!hasSuggestion;
 const check=form.querySelector('#remember-window');if(check)check.checked=saved['remember:'+id]??local?.recurring?.[id]??hasSuggestion}catch(e){}
});
app.addEventListener('submit',async e=>{
 e.preventDefault();const f=e.target;
 if(f.dataset.submitting==='true')return;
 if(server&&['email-reset-request-form','email-verification-form','email-reset-password-form'].includes(f.id)){
  busy++;f.dataset.submitting='true';const submit=f.querySelector('[type=submit]');submit.disabled=true;
  const values=Object.fromEntries(new FormData(f));
  try{
   if(f.id==='email-reset-request-form'){await B.requestPassword(values.email);mailDone='forgot-password'}
   else if(f.id==='email-verification-form'){
    if(!mailLink?.token||mailLink.kind!=='verify-email')throw Error('Ссылка недействительна. Откройте письмо заново.');
    await B.verifyEmail(mailLink.token);mailLink=null;mailDone='verify-email';account=(await B.me()).user;
    if(account&&!account.emailVerificationRequired){await refreshIntegrations();await loadWorkspace();await loadNotices()}
   }else{
    if(values.password!==values.confirm)throw Error('Пароли не совпадают.');
    if(!mailLink?.token||mailLink.kind!=='reset-password')throw Error('Ссылка недействительна. Откройте письмо заново.');
    await B.resetPassword(mailLink.token,values.password);mailLink=null;mailDone='reset-password';clearServerSession();
    account=(await B.me()).user;state=M.empty();workspaceLoaded=false;serverFailure='';authExternal=false;authRegister=false;
    if(account&&!account.emailVerificationRequired){await refreshIntegrations();await loadWorkspace();await loadNotices()}
   }
   render();
  }catch(error){f.querySelector('#mail-action-error').textContent=error.message}
  finally{busy--;delete f.dataset.submitting;submit.disabled=false}return;
 }
 if(server&&f.id==='server-auth-form'){
  f.dataset.submitting='true';const submit=f.querySelector('[type=submit]');submit.disabled=true;
  try{const values=Object.fromEntries(new FormData(f));const wasRegister=authRegister;clearServerSession();account=(authExternal?await B.externalLogin(values):authRegister?await B.register(values):await B.login(values)).user;state=M.empty();workspaceLoaded=false;serverFailure='';if(!account.emailVerificationRequired){await refreshIntegrations();await loadWorkspace();await loadNotices()}authRegister=false;authExternal=false;const target=authTarget||'#meetings';authTarget='#meetings';navigate(account.emailVerificationRequired&&target!=='#verify-email'?'#account':target);if(wasRegister&&mailAvailable&&!account.emailVerificationRequired)successToast('Запрос подтверждения почты принят')}
  catch(e){f.querySelector('#account-error').textContent=e.message}
  finally{delete f.dataset.submitting;submit.disabled=false}return;
 }
 if(server&&f.id==='server-profile-form'){
  busy++;f.dataset.submitting='true';const submit=f.querySelector('[type=submit]');submit.disabled=true;
  try{account=(await B.profile({bio:f.querySelector('#profile-bio').value,platforms:[...f.querySelectorAll('[name=platform]:checked')].map(e=>e.value)})).user;await loadWorkspace();render();successToast('Профиль сохранён')}catch(e){f.querySelector('#profile-error').textContent=e.message}finally{busy--;delete f.dataset.submitting;submit.disabled=false}return;
 }
 if(server&&f.id==='member-vote-form'){
  busy++;f.dataset.submitting='true';const submit=f.querySelector('[type=submit]');submit.disabled=true;
  try{const updated=!!getMeeting(f.dataset.id)?.answered;const m=await B.memberVote(f.dataset.id,[...f.querySelectorAll('[name=choice]:checked')].map(e=>e.value),!!f.querySelector('#member-remember')?.checked);await loadWorkspace();render();notify('vote.saved',{meeting:m.title,local:true,updated})}catch(e){f.querySelector('#member-vote-error').textContent=e.message}finally{busy--;delete f.dataset.submitting;submit.disabled=false}return;
 }
 if(server&&f.id==='open-join-form'){
  const token=route().arg,body=account?{}:{name:f.elements.name.value.trim()};
  f.dataset.submitting='true';const submit=f.querySelector('[type=submit]');submit.disabled=true;busy++;
  try{const joined=await B.enroll(token,account?undefined:claimBrowserKey(),body);if(route().view==='join'&&route().arg===token){joinData=joined;if(joined.kind==='account')await loadJoin(token);else{guestRouteToken=null;render()}}}
  catch(err){f.querySelector('#open-join-error').textContent=err.message}
  finally{busy--;delete f.dataset.submitting;submit.disabled=false}return;
 }
 if(server&&f.id==='server-join-form'){
  const token=route().arg,participant=f.elements.participant.value;if(!participant)return;
  f.dataset.submitting='true';const submit=f.querySelector('[type=submit]');submit.disabled=true;busy++;
  try{const claimed=await B.claim(token,claimBrowserKey(),participant);if(route().view==='join'&&route().arg===token){joinData=claimed;guestRouteToken=null;render()}}
  catch(err){f.querySelector('#server-join-error').textContent=err.message}
  finally{busy--;delete f.dataset.submitting;submit.disabled=false}return;
 }
 if(server&&f.id==='server-guest-form'){
  f.dataset.submitting='true';const submit=f.querySelector('[type=submit]');submit.disabled=true;
  const token=currentGuestToken(),updated=!!guestData?.answered;busy++;
  try{const next=await B.guestVote(token,[...f.querySelectorAll('[name=choice]:checked')].map(x=>x.value),!!f.querySelector('#server-remember')?.checked);if(sameGuestRoute(token)){guestData=next;guestSaved=true;render();notify('vote.saved',{meeting:next.title,local:true,updated})}}
  catch(e){f.querySelector('#server-guest-error').textContent=e.message}
  finally{busy--;delete f.dataset.submitting;submit.disabled=false}return;
 }
 if(f.id==='create-form'){
  try{if(syncDraft()===false)return;const guests=draft.guests.split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean);
   if(server){f.dataset.submitting='true';const submit=f.querySelector('[type=submit]');submit.disabled=true;busy++;try{const m=await B.create({title:draft.title,groupId:draft.groupId,group:draft.group,identityRequired:draft.identityRequired,openJoin:true,note:draft.note,slots:draft.slots,guests,zone:M.zone()});await loadWorkspace();draft=null;navigate('#results/'+m.id);notify('meeting.created',{meeting:m.title,total:m.participants.length})}finally{busy--;delete f.dataset.submitting;submit.disabled=false}return}
   const m=M.makeMeeting({...draft,guests});M.applyPreferences(m,getGroup(draft.groupId));state.meetings.unshift(m);M.remember(state,m);if(!save())return;draft=null;navigate('#results/'+m.id);notify('meeting.created',{meeting:m.title,total:m.participants.length})}
  catch(err){f.querySelector('#form-error').textContent=err.message;notify('error',{title:'Не удалось создать встречу',message:err.message})}
 }else if(f.id==='vote-form'){
  try{const host=f.dataset.host==='1',m=host?getMeeting(f.dataset.token):M.validateInvite(M.decode(f.dataset.token)),id=host?m.hostId:f.elements.participant.value;
  if(!id||!m.participants.some(p=>p.id===id&&(host||p.id!==m.hostId)))throw Error('Выберите своё имя.');
  const choices=[...f.querySelectorAll('[name=choice]:checked')].map(x=>x.value);if(server&&host){f.dataset.submitting='true';const submit=f.querySelector('[type=submit]');submit.disabled=true;busy++;try{await B.vote(m.id,choices);await loadWorkspace();navigate('#results/'+m.id);notify('vote.saved',{meeting:m.title,local:true,updated:true})}finally{busy--;delete f.dataset.submitting;submit.disabled=false}return}const local=getMeeting(m.id);const remember=!!f.querySelector('#remember-window')?.checked;
  if(local?.confirmed)throw Error('Встреча уже подтверждена.');
  const chatGroup=f.dataset.chatGroup?getGroup(f.dataset.chatGroup):null;
  if(f.dataset.chatGroup&&(!chatGroup||!local||local.groupId!==chatGroup.id||window.RitmChat.meetingPerson(chatGroup,local)?.id!==id))throw Error('Участник или встреча изменились. Откройте голосование из чата снова.');
  const old=local?.votes[id]||state.guestVotes[m.id]?.[id];
  if(local){M.respond(local,id,choices,host?undefined:remember);if(!host)M.updatePreference(state,local,id)}
  if(host){if(!save())return;navigate(chatGroup?'#group/'+chatGroup.id:'#results/'+m.id);notify('vote.saved',{meeting:m.title,local:true,updated:true});return}
  state.guestVotes[m.id]={...state.guestVotes[m.id],last:id,[id]:choices,['remember:'+id]:remember};if(chatGroup){if(!save())return;navigate('#group/'+chatGroup.id);notify('vote.saved',{meeting:m.title,local:true,updated:Array.isArray(old)});return}guestReceipt={m,b:M.ballot(m,id,choices,remember)};state.lastReceipt=guestReceipt;if(!save())return;navigate('#receipt');notify('vote.saved',{meeting:m.title,local:!!local,updated:Array.isArray(old)})
  }catch(err){f.querySelector('#vote-error').textContent=err.message;notify('error',{title:'Не удалось сохранить ответ',message:err.message})}
 }else if(f.id==='import-form'){
  try{const m=getMeeting(f.dataset.id);if(!m)throw Error('Встреча не найдена.');const {b,old}=importValue(f.elements.token.value,m);if(!save())return;render();importNotice(m,b,old)}
  catch(err){f.querySelector('#import-error').textContent=err.message;notify('error',{title:'Не удалось добавить ответ',message:err.message})}
 }
});
document.querySelector('.skip').addEventListener('click',e=>{e.preventDefault();const main=document.querySelector('#main');main.tabIndex=-1;main.focus();main.scrollIntoView()});
app.addEventListener('input',e=>{if(e.target.id==='new-company-name')e.target.setCustomValidity('');if(e.target.id==='group'||e.target.id==='new-company-name')syncCompanyGuestMode()});
app.addEventListener('change',e=>{
 if(e.target.id!=='quick-group'||!draft?.quick)return;
 if(!draft.groupId&&!server)draft.looseGuests=document.querySelector('#guests')?.value||'';
 const group=getGroup(e.target.value);
 draft.groupId=group?.id||null;draft.group=group?.name||'';
 const field=document.querySelector('#guests');if(field)field.value=group?group.guests.join(', '):draft.looseGuests||'';syncCompanyGuestMode();
});
document.addEventListener('ritm:meeting-read',()=>{
 if(account&&!account.emailVerificationRequired&&!guestViews.has(route().view)){
  loadWorkspace({repaint:true});loadNotices({toastNew:true});
 }
});
window.addEventListener('hashchange',()=>{captureMailLink();animateRoute()});
document.addEventListener('ritm:motion',()=>{
 const button=document.querySelector('[data-action=motion]');
 if(!button)return;
 const on=window.RitmMotion.enabled();
 button.setAttribute('aria-pressed',String(on));
 button.title=on?'Выключить анимации':'Включить анимации';
 button.setAttribute('aria-label',button.title);
});
document.addEventListener('ritm:sound',()=>{const el=document.querySelector('[data-action=sound]');if(el){const focused=document.activeElement===el;el.outerHTML=soundButton();if(focused)document.querySelector('[data-action=sound]')?.focus({preventScroll:true})}});
window.addEventListener('storage',e=>{
 if(!server&&e.key===M.KEY){
  const before=state;state=M.read(localStorage);
  // Real other-tab responses only. No simulated users or notifications on load.
  const updates=window.RitmNotifications.changedVotes(before,state);
  const currentView=route().view;
  if(currentView!=='create'&&currentView!=='chat-vote')render();
  if(!['invite','receipt','host-vote','chat-vote','response'].includes(currentView))for(const event of updates)notify('vote.received',event);
 }
 if(e.key==='ritm.theme'){document.documentElement.dataset.theme=e.newValue==='dark'?'dark':'light';const el=document.querySelector('[data-action=theme]');if(el)el.outerHTML=themeButton();window.RitmVisual?.theme()}
});
if(server){
 startServer();
 setInterval(async()=>{
  if(document.hidden||busy||!serverReady||account?.emailVerificationRequired||mailViews.has(route().view))return;
  if(route().view==='join'&&joinData?.kind==='account-match'&&joinData.decision==='pending'&&!joinLoading&&!guestPollBusy){guestPollBusy=true;try{await loadJoin(route().arg,{quiet:true})}finally{guestPollBusy=false}}
  if(route().view==='account')await refreshIntegrations({repaint:true});
  if(account&&!guestViews.has(route().view)){await loadWorkspace({repaint:true});await loadNotices({toastNew:true})}
  if(route().view==='guest'&&guestData?.kind==='account-match'&&guestData.decision==='pending'&&!guestLoading&&!guestPollBusy){guestPollBusy=true;try{await loadGuest(route().arg,{quiet:true})}finally{guestPollBusy=false}}
  if(guestViews.has(route().view)&&guestData&&!guestData.kind&&!guestData.confirmed&&!guestLoading&&!guestPollBusy){
   const token=currentGuestToken();if(!token)return;guestPollBusy=true;try{const data=await B.guest(token);if(sameGuestRoute(token)&&!busy){if(data.confirmed||data.expired&&!guestData.expired){guestData=data;render()}else if(JSON.stringify(data.results)!==JSON.stringify(guestData.results)){guestData={...guestData,results:data.results};const panel=document.querySelector('#guest-results');if(panel&&guestResultsOpen)panel.outerHTML=guestResults(guestData)}}}
   catch(e){if(e.status===404&&sameGuestRoute(token)&&!busy){if(route().view==='join')await loadJoin(route().arg);else{guestError=e.message;guestData=null;render()}}}finally{guestPollBusy=false}
  }
 },2400);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&account&&!account.emailVerificationRequired&&!busy&&!guestViews.has(route().view)&&!mailViews.has(route().view))loadWorkspace({repaint:true}).then(()=>loadNotices({toastNew:true}))});
}else render();
})();
