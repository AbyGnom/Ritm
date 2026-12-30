// Read-only provider checks. Never start polling, modify a webhook or register commands.
import {readFileSync} from 'node:fs';
import {parseEnv} from 'node:util';
const env=process.argv.includes('--local')?parseEnv(readFileSync(new URL('.env',import.meta.url),'utf8')):process.env;
const telegram=env.TELEGRAM_BOT_TOKEN,discord=env.DISCORD_BOT_TOKEN;
async function get(url,headers={}){
 const response=await fetch(url,{headers,redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Object.assign(Error(),{status:response.status});
 return response.json();
}
async function check(name,run){
 try{
  const result=await run();
  if(result){console.error(name,result);process.exitCode=1}
  else console.log(name,'OK');
 }catch(e){
  console.error(name,e.status?'HTTP '+e.status:'Connection failed');
  process.exitCode=1;
 }
}
await Promise.all([
 check('Telegram',async()=>{
  if(!telegram||!/^\d+:[\w-]{20,}$/.test(telegram))return 'Missing or invalid bot configuration';
  const base='https://api.telegram.org/bot'+telegram+'/';
  const me=await get(base+'getMe');
  if(!me.ok||!me.result.is_bot)return 'Identity check failed';
  const hook=await get(base+'getWebhookInfo');
  if(!hook.ok||hook.result.url)return 'Check webhook before starting polling';
  if(env.TELEGRAM_BOT_POLLING==='off')return 'Polling disabled';
 }),
 check('Discord',async()=>{
  if(!discord)return 'Missing bot configuration';
  const me=await get('https://discord.com/api/v10/users/@me',{Authorization:'Bot '+discord});
  if(!me.bot)return 'Identity check failed';
  if(env.DISCORD_OAUTH_CLIENT_ID&&me.id!==env.DISCORD_OAUTH_CLIENT_ID)return 'OAuth application does not match the bot';
  if(env.DISCORD_GUILD_INSTALLS!=='1'&&!/^\d{16,20}$/.test(env.DISCORD_TEST_GUILD_ID||''))return 'Missing server ID';
 })
]);
