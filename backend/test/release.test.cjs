const {test}=require('node:test'),assert=require('node:assert/strict');
const {TelegramRunner}=require('../dist/telegram-runner');
test('release preflight rejects invalid environments before connecting',async()=>{
 const {validateRelease}=await import('../release-check.mjs');
 const env={NODE_ENV:'production',RITM_PUBLIC_BETA:'1',BETA_SIGNUP_CODE:'disposable-qa',INVITE_SECRET:'a'.repeat(32),
  DATABASE_URL:'postgresql://test@db.invalid/ritm_beta',RENDER_EXTERNAL_URL:'https://test.invalid',DISCORD_OAUTH_CLIENT_ID:'111111111111111111'};
 assert.equal(validateRelease(env).callback,env.RENDER_EXTERNAL_URL+'/api/v1/integrations/discord/callback');
 for(const change of [{PUBLIC_ORIGIN:'http://test.invalid'},{DATABASE_URL:'invalid'},{RITM_ALLOW_E2E:'1'},{RITM_RELEASE_SHA:'bad'},
  {DISCORD_OAUTH_REDIRECT_URI:'http://localhost'},{TELEGRAM_BOT_TOKEN:'CHANGE_ME'},{DISCORD_BOT_TOKEN:'x'.repeat(48)}]){
  assert.throws(()=>validateRelease({...env,...change}));
 }
});
test('Telegram retries a rejected delivery without repeating the action',async t=>{
 let sent=0,commands=0,delay=0;
 const bot=new TelegramRunner('fake',{command:async()=>{commands++;return {text:'ok'}}});
 bot.pause=async ms=>{delay=ms};
 t.mock.method(global,'fetch',async()=>++sent===1?
  Response.json({ok:false,error_code:429,parameters:{retry_after:7}},{status:429}):Response.json({ok:true}));
 await bot.handle({message:{chat:{type:'private',id:10},from:{id:10,is_bot:false},text:'/start'}});
 assert.deepEqual([sent,commands,delay],[2,1,7000]);bot.stop();
});
