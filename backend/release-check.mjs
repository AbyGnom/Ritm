// No network calls, database access or secret values in diagnostics.
import {pathToFileURL} from 'node:url';
import {existsSync} from 'node:fs';
export function validateRelease(env){
 const errors=[];
 const origin=env.PUBLIC_ORIGIN||env.RENDER_EXTERNAL_URL;
 let url,db;
 try{url=new URL(origin)}catch{}
 if(!url||url.protocol!=='https:'||url.origin!==origin||url.username||url.password)
   errors.push('PUBLIC_ORIGIN must be the exact HTTPS origin without a trailing slash');
 if(env.NODE_ENV!=='production'||env.RITM_PUBLIC_BETA!=='1')errors.push('Expected NODE_ENV=production and RITM_PUBLIC_BETA=1');
 if(!env.BETA_SIGNUP_CODE||env.BETA_SIGNUP_CODE.trim().length<12)errors.push('Set a beta access code of at least 12 characters');
 if(!env.INVITE_SECRET||env.INVITE_SECRET.trim().length<32||env.INVITE_SECRET===env.BETA_SIGNUP_CODE)errors.push('Set a separate INVITE_SECRET of at least 32 characters');
 try{db=new URL(env.DATABASE_URL)}catch{}
 if(!db||!['postgresql:','postgres:'].includes(db.protocol)||!db.hostname||db.pathname.length<2||/CHANGE_ME|\/ritm_qa_/i.test(env.DATABASE_URL))
   errors.push('Expected a dedicated PostgreSQL release database');
 if(env.RITM_ALLOW_E2E==='1'||env.RITM_TEST_EXPIRE_FIXTURE==='1'||env.TELEGRAM_MINI_APP_ONLY==='1'||env.TELEGRAM_MINI_APP_ENABLED==='1')
   errors.push('Disable QA fixtures and Mini App flags for this website beta');
 const mail=env.RITM_MAIL_DRIVER||'off';
 if(env.RITM_EMAIL_REQUIRED!==undefined&&!['','0','1'].includes(env.RITM_EMAIL_REQUIRED))
   errors.push('RITM_EMAIL_REQUIRED must be 0 or 1');
 if(!['off','resend'].includes(mail))errors.push('Use only off or resend mail transport in release');
 if(env.RITM_EMAIL_REQUIRED==='1'&&mail!=='resend')errors.push('Required email verification needs configured release mail');
 if(mail==='resend'&&(!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(env.RITM_MAIL_FROM||'')||!/^re_[A-Za-z0-9_-]{10,}$/.test(env.RESEND_API_KEY||'')))
   errors.push('Configure RITM_MAIL_FROM and a send-only RESEND_API_KEY');
 if(env.RITM_TRUST_PROXY_HOPS!==undefined&&env.RITM_TRUST_PROXY_HOPS!=='1')
   errors.push('RITM_TRUST_PROXY_HOPS permits only one trusted proxy');
 if(env.RITM_RELEASE_SHA!==undefined&&!/^[a-f0-9]{40}$/i.test(env.RITM_RELEASE_SHA))errors.push('RITM_RELEASE_SHA must be a full Git commit SHA');
 const telegramMode=env.TELEGRAM_BOT_MODE;
 if(telegramMode&&!['polling','webhook'].includes(telegramMode))errors.push('Invalid TELEGRAM_BOT_MODE');
 if(telegramMode==='webhook'){
   const secret=env.TELEGRAM_WEBHOOK_SECRET||'',username=env.TELEGRAM_BOT_USERNAME||'';
   if(!/^[A-Za-z0-9_-]{32,256}$/.test(secret)||secret===env.INVITE_SECRET||secret===env.BETA_SIGNUP_CODE)errors.push('Set an independent TELEGRAM_WEBHOOK_SECRET of 32–256 URL-safe characters');
   if(!/^[A-Za-z0-9_]{5,32}$/.test(username)||!/bot$/i.test(username))errors.push('Set TELEGRAM_BOT_USERNAME to the bot username');
   if(env.TELEGRAM_BOT_TOKEN)errors.push('Do not set TELEGRAM_BOT_TOKEN in receive-only webhook mode');
 }else if(env.TELEGRAM_WEBHOOK_SECRET||env.TELEGRAM_BOT_USERNAME)errors.push('Set TELEGRAM_BOT_MODE=webhook for webhook configuration');
 if(env.TELEGRAM_BOT_TOKEN){
   if(!/^\d+:[\w-]{20,}$/.test(env.TELEGRAM_BOT_TOKEN)||env.TELEGRAM_BOT_TOKEN.includes('DISPOSABLE_'))errors.push('Check TELEGRAM_BOT_TOKEN');
   if(env.TELEGRAM_BOT_POLLING==='off')errors.push('Polling is disabled for the configured Telegram bot');
 }
 const id=/^\d{16,20}$/;
 if(env.DISCORD_BOT_TOKEN){
   if(/\s/.test(env.DISCORD_BOT_TOKEN)||env.DISCORD_BOT_TOKEN.length<20)errors.push('Check DISCORD_BOT_TOKEN');
   if(env.DISCORD_GUILD_INSTALLS!=='1'&&!id.test(env.DISCORD_TEST_GUILD_ID||''))errors.push('Set DISCORD_TEST_GUILD_ID or DISCORD_GUILD_INSTALLS=1');
 }
 const callback=origin+'/api/v1/integrations/discord/callback';
 if(env.DISCORD_OAUTH_CLIENT_ID||env.DISCORD_OAUTH_REDIRECT_URI){
   if(!id.test(env.DISCORD_OAUTH_CLIENT_ID||''))errors.push('Check DISCORD_OAUTH_CLIENT_ID');
   if(env.DISCORD_OAUTH_REDIRECT_URI&&env.DISCORD_OAUTH_REDIRECT_URI!==callback)errors.push('Discord callback must match PUBLIC_ORIGIN and /api/v1/integrations/discord/callback');
 }
 if(errors.length)throw Error(errors.join('\n'));
 return {origin,db,callback};
}
export function checkBuild(){
 for(const file of ['dist/main.js','../index.html','../js/pulse.bundle.js','../js/meeting-chat.js','../css/finish.css']){
   if(!existsSync(new URL(file,import.meta.url)))throw Error('Missing build file: '+file);
 }
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
   validateRelease(process.env);checkBuild();
   console.log('PASS closed beta configuration and build');
   for(const name of ['TELEGRAM_BOT_TOKEN','DISCORD_BOT_TOKEN','DISCORD_OAUTH_CLIENT_ID'])console.log(name,process.env[name]?'configured':'disabled');
   console.log('Telegram webhook',process.env.TELEGRAM_BOT_MODE==='webhook'?'configured':'disabled');
   console.log('Email delivery',process.env.RITM_MAIL_DRIVER==='resend'?'configured':'disabled');
 }catch(error){console.error(error.message);process.exitCode=1}
}
