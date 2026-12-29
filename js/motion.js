(function(){
 const root=document.documentElement,key='ritm.motion.v4';
 let preference=null;try{preference=localStorage.getItem(key)}catch{}
 root.dataset.motion=preference==='off'?'off':'on';
 function enabled(){return root.dataset.motion!=='off'}
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
 const current=new Set();let pageTransition=null,generation=0;
 function syncPreference(){root.dataset.uiMotion=!enabled()?'off':reduced.matches&&preference!=='on'?'reduced':'full'}
 syncPreference();
 function canAnimate(){return enabled()}
 function fullMotion(){return root.dataset.uiMotion==='full'}
 function set(v){preference=v==='off'?'off':'on';root.dataset.motion=preference;syncPreference();try{localStorage.setItem(key,preference)}catch{}document.dispatchEvent(new Event('ritm:motion'))}
 function interruptPage(){pageTransition?.skipTransition();pageTransition=null;delete root.dataset.routeTransition}
 function stop(){for(const animation of current)animation.cancel();current.clear();interruptPage()}
 function run(el,frames,options){
  if(!el||!canAnimate())return null;
  const animation=el.animate(frames,options);current.add(animation);
  animation.finished.catch(()=>{}).finally(()=>current.delete(animation));return animation;
 }
 function syncNav(){
  const nav=document.querySelector('.topbar .nav'),active=nav?.querySelector('a.active'),marker=nav?.querySelector('.nav-marker');
  if(!marker||!active||!nav.clientWidth)return;
  const left=active.offsetLeft,width=active.offsetWidth;
  nav.style.setProperty('--marker-x',left+'px');nav.style.setProperty('--marker-w',width+'px');
 }
 function turn(render){
  const id=++generation;stop();
  if(!canAnimate()){render();return}
  // Use native page snapshots when available. They crossfade the old and new
  // content without moving the header, changing layout or blocking a new route.
  const noticeBusy=!!document.querySelector('.ritm-notice,.hook-notice-canvas[data-phase]')||root.dataset.hookNotice==='active';
  if(fullMotion()&&typeof document.startViewTransition==='function'&&!noticeBusy){
   root.dataset.routeTransition='on';
   let transition;
   try{transition=document.startViewTransition(()=>{if(id===generation)render()})}catch(e){delete root.dataset.routeTransition;render();enterMain();return}
   pageTransition=transition;
   transition.ready.catch(()=>{if(id===generation&&pageTransition===transition)transition.updateCallbackDone.then(()=>{if(id===generation&&canAnimate())enterMain()}).catch(()=>{})});transition.updateCallbackDone.catch(()=>{});
   transition.finished.catch(()=>{}).finally(()=>{if(pageTransition===transition){pageTransition=null;delete root.dataset.routeTransition}});
   return;
  }
  // Native transition unsupported or a notification is already arriving:
  // paint immediately, only animate opacity on the work surface.
  render();enterMain();
 }
 function enterMain(){
  const main=document.getElementById('main');if(!main)return;
  const full=fullMotion()&&document.body.dataset.view!=='home';
  run(main,full?[{opacity:.18,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}]:[{opacity:.4},{opacity:1}],{duration:full?470:260,easing:'cubic-bezier(.25,.65,.25,1)'});
 }
 window.addEventListener('resize',syncNav,{passive:true});document.fonts?.addEventListener('loadingdone',syncNav);
 document.addEventListener('ritm:motion',()=>{if(!canAnimate())stop()});reduced.addEventListener?.('change',()=>{syncPreference();stop()});
 window.RitmMotion={enabled,set,turn,stop,syncNav,interruptPage,reveal(el){run(el,fullMotion()?[{opacity:0,clipPath:'inset(0 0 100% 0)'},{opacity:1,clipPath:'inset(0)'}]:[{opacity:.35},{opacity:1}],{duration:fullMotion()?360:240,easing:'cubic-bezier(.25,.65,.25,1)'})}};
})();
