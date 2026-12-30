module.exports=({c,ev,until,snap,click})=>async mode=>{
 const selector='[data-workspace-boss="'+mode+'"]';
 console.log('Checking 3D scene',mode);
 await until("document.querySelector('"+selector+"')?.dataset.mascotRenderer==='webgl-rig'");
 const hash=await ev('location.hash');
 await ev('window.scrollTo({top:0,behavior:"instant"})');
 for(const width of [320,1440]){
  await c('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:(width>600 && process.env.RITM_QA_SOFTWARE) ? .75 : 1,mobile:width<600});
  await until("document.querySelector('"+selector+" canvas')?.clientWidth>72");
  if(width===320)await snap('scene-'+mode+'-'+width);
  if(await ev("document.documentElement.scrollWidth>innerWidth"))throw Error('Overflow '+mode+' '+width);
 }
 await c('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await until("document.documentElement.dataset.uiMotion==='full'");
 await click(selector+' button');
 await until("['Wave','Jump','LookAround','ScratchHead','Sway','Celebrate'].includes(document.querySelector('"+selector+"')?.dataset.mascotState)");
 if(await ev('location.hash')!==hash)throw Error('Scene changed route '+mode);
 await snap('scene-'+mode+'-action');
 await c('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await until("document.documentElement.dataset.uiMotion==='reduced'");
};
