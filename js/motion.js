(function(){
 const root=document.documentElement,key='ritm.motion.v4';
 try{root.dataset.motion=localStorage.getItem(key)||'on'}catch{}
 function enabled(){return root.dataset.motion!=='off'}
 function set(v){root.dataset.motion=v==='off'?'off':'on';try{localStorage.setItem(key,root.dataset.motion)}catch{}document.dispatchEvent(new Event('ritm:motion'))}
 let current=null;
 function stop(){if(current){current.cancel();current=null}}
 function turn(render){
  stop();render();const main=document.getElementById('main');
  if(!enabled()||!main)return;
  current=main.animate([{opacity:.25,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:420,easing:'cubic-bezier(.2,.8,.2,1)'});
  current.finished.catch(()=>{}).finally(()=>{current=null});
 }
 document.addEventListener('ritm:motion',()=>{if(!enabled())stop()});
 window.RitmMotion={enabled,set,turn,stop};
})();
