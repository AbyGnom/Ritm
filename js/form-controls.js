/* Select-only combobox. The native select remains the submitted form control
   and the fallback if JavaScript enhancement cannot run. */
(function(){
 let controller=null;
 function setup(){
  controller?.abort();controller=null;
  const select=document.querySelector('#participant');
  if(!select||select.disabled||select.dataset.enhanced)return;
  const label=select.closest('.field')?.querySelector('label');
  if(!label||select.options.length<2)return;
  controller=new AbortController();const signal=controller.signal;
  const wrapper=document.createElement('div');wrapper.className='select-control';
  const trigger=document.createElement('button');trigger.type='button';trigger.id='participant-trigger';trigger.className='select-trigger';
  trigger.setAttribute('role','combobox');trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls','participant-options');trigger.setAttribute('aria-required',String(select.required));
  label.id='participant-label';label.htmlFor=trigger.id;trigger.setAttribute('aria-labelledby','participant-label participant-value');
  const value=document.createElement('span');value.id='participant-value';value.className='select-value';trigger.append(value);
  const arrow=document.createElementNS('http://www.w3.org/2000/svg','svg');arrow.setAttribute('width','16');arrow.setAttribute('height','16');arrow.setAttribute('viewBox','0 0 24 24');arrow.setAttribute('fill','none');arrow.setAttribute('aria-hidden','true');arrow.classList.add('select-chevron');
  const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','m6 9 6 6 6-6');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.8');path.setAttribute('stroke-linecap','square');path.setAttribute('stroke-linejoin','miter');arrow.append(path);trigger.append(arrow);
  const list=document.createElement('div');list.id='participant-options';list.className='select-options';list.setAttribute('role','listbox');list.setAttribute('aria-labelledby',label.id);list.setAttribute('aria-hidden','true');list.inert=true;
  const options=Array.from(select.options).filter(o=>o.value&&!o.disabled).map((o,i)=>{const el=document.createElement('div');el.className='select-option';el.id='participant-option-'+i;el.setAttribute('role','option');el.setAttribute('aria-selected','false');el.textContent=o.textContent;list.append(el);return{native:o,el}});
  if(!options.length)return;
  select.before(wrapper);wrapper.append(select,trigger,list);select.dataset.enhanced='true';select.classList.add('select-native');select.tabIndex=-1;select.setAttribute('aria-hidden','true');
  let open=false,index=-1,search='',searchAt=0,insidePointer=false;
  function sync(){const selected=select.options[select.selectedIndex];value.textContent=selected?.textContent||'Выберите своё имя';value.dataset.placeholder=String(!select.value);for(const item of options)item.el.setAttribute('aria-selected',String(item.native.value===select.value));if(select.value)trigger.removeAttribute('aria-invalid')}
  function move(i){index=Math.max(0,Math.min(options.length-1,i));for(let j=0;j<options.length;j++)options[j].el.classList.toggle('is-active',j===index);trigger.setAttribute('aria-activedescendant',options[index].el.id);const top=options[index].el.offsetTop,bottom=top+options[index].el.offsetHeight;if(top<list.scrollTop)list.scrollTop=top;else if(bottom>list.scrollTop+list.clientHeight)list.scrollTop=bottom-list.clientHeight}
  function show(direction=1){if(open)return;open=true;const r=trigger.getBoundingClientRect(),h=window.visualViewport?.height||innerHeight,below=h-r.bottom-16,above=r.top-16;wrapper.dataset.drop=below<160&&above>below?'up':'down';list.style.setProperty('--select-max',Math.max(92,Math.min(260,wrapper.dataset.drop==='up'?above:below))+'px');wrapper.dataset.open='true';trigger.setAttribute('aria-expanded','true');list.inert=false;list.setAttribute('aria-hidden','false');let i=options.findIndex(o=>o.native.value===select.value);move(i<0?(direction<0?options.length-1:0):i)}
  function close(){if(!open)return;open=false;wrapper.dataset.open='false';trigger.setAttribute('aria-expanded','false');trigger.removeAttribute('aria-activedescendant');list.setAttribute('aria-hidden','true');list.inert=true;index=-1;for(const item of options)item.el.classList.remove('is-active')}
  function choose(i){const item=options[i];if(!item)return;const changed=select.value!==item.native.value;select.value=item.native.value;sync();close();if(changed)select.dispatchEvent(new Event('change',{bubbles:true}));const error=select.form?.querySelector('#vote-error');if(error?.textContent==='Выберите своё имя.')error.textContent='';}
  trigger.addEventListener('click',()=>open?close():show(),{signal});
  options.forEach((item,i)=>{
   let touchStart=null;
   item.el.addEventListener('pointermove',()=>{if(open&&index!==i){index=i;for(let j=0;j<options.length;j++)options[j].el.classList.toggle('is-active',j===index);trigger.setAttribute('aria-activedescendant',item.el.id)}},{signal});
   item.el.addEventListener('pointerdown',e=>{insidePointer=true;if(e.pointerType==='mouse')e.preventDefault();else touchStart={id:e.pointerId,x:e.clientX,y:e.clientY}},{signal});
   item.el.addEventListener('pointerup',e=>{if(open&&touchStart?.id===e.pointerId&&Math.hypot(e.clientX-touchStart.x,e.clientY-touchStart.y)<10){e.preventDefault();choose(i);trigger.focus({preventScroll:true})}touchStart=null},{signal});
   item.el.addEventListener('pointercancel',()=>{touchStart=null},{signal});
   item.el.addEventListener('click',()=>{if(open){choose(i);trigger.focus({preventScroll:true})}},{signal});
  });
  trigger.addEventListener('keydown',e=>{switch(e.key){
   case 'ArrowDown':case 'ArrowUp':e.preventDefault();{const d=e.key==='ArrowDown'?1:-1;if(!open)show(d);else move(index+d)}break;
   case 'Home':case 'End':e.preventDefault();if(!open)show();move(e.key==='Home'?0:options.length-1);break;
   case 'Enter':case ' ':e.preventDefault();if(open)choose(index);else show();break;
   case 'Escape':if(open){e.preventDefault();close()}break;
   case 'Tab':if(open)close();break;
   default:if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){const now=performance.now();search=now-searchAt>650?'':search;search+=e.key.toLocaleLowerCase('ru');searchAt=now;let i=options.findIndex(o=>o.native.textContent.trim().toLocaleLowerCase('ru').startsWith(search));if(i>=0){e.preventDefault();if(!open)show();move(i)}}
  }},{signal});
  document.addEventListener('pointerdown',e=>{insidePointer=open&&list.contains(e.target);if(open&&!wrapper.contains(e.target))close()},{signal});document.addEventListener('pointerup',()=>{setTimeout(()=>{insidePointer=false},0)},{signal});document.addEventListener('pointercancel',()=>{insidePointer=false},{signal});
  trigger.addEventListener('blur',()=>queueMicrotask(()=>{if(open&&!insidePointer&&!wrapper.contains(document.activeElement))close()}),{signal});
  select.addEventListener('change',sync,{signal});select.addEventListener('invalid',e=>{e.preventDefault();trigger.setAttribute('aria-invalid','true');const error=select.form?.querySelector('#vote-error');if(error)error.textContent='Выберите своё имя.';trigger.focus();show()},{signal});
  window.addEventListener('resize',close,{signal});sync();
 }
 document.addEventListener('ritm:render',setup);if(document.readyState!=='loading')setup();
})();
