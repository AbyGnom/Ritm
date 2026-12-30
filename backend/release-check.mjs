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
 }catch(error){console.error(error.message);process.exitCode=1}
}
