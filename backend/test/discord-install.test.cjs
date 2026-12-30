const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {Events,MessageFlags}=require('discord.js');
const {DiscordRunner,discordInstallUrl}=require('../dist/discord-runner');
const a='111111111111111111',b='222222222222222222',c='333333333333333333',appId='444444444444444444';
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function fake(){
 const client=new EventEmitter(),calls=[],engineCalls=[];
 client.user={username:'Ritm'};client.guilds={cache:new Map([[a,{id:a,available:true}]])};
 client.application={id:appId,botPublic:true,fetch:async()=>client.application,commands:{create:async(data,guild)=>{assert.equal(data.name,'ritm');assert.match(guild,/^\d{18}$/);calls.push(guild)}}};
 client.login=async()=>{};client.destroy=()=>{};
 const engine={command:async(actor,cmd)=>{engineCalls.push({actor,cmd});return {text:'test'}}};
 const join=id=>{const g={id,available:true};client.guilds.cache.set(id,g);client.emit(Events.GuildCreate,g);return g};
 const interaction=guildId=>({guildId,user:{id:'555555555555555555',username:'QA',bot:false},isChatInputCommand:()=>true,isButton:()=>false,commandName:'ritm',options:{getSubcommand:()=> 'meetings',getString:()=>null},deferReply:async options=>{assert.equal(options.flags,MessageFlags.Ephemeral)},editReply:async payload=>{assert.equal(payload.content,'test')}});
 return {client,calls,engineCalls,engine,join,interaction};
}
test('installation uses official minimal guild OAuth URL, no server ID or admin',()=>{
 const u=new URL(discordInstallUrl(appId));
 assert.equal(u.origin,'https://discord.com');assert.equal(u.pathname,'/oauth2/authorize');
 assert.equal(u.searchParams.get('scope'),'bot applications.commands');
 assert.equal(u.searchParams.get('permissions'),'0');assert.equal(u.searchParams.get('integration_type'),'0');
 assert.equal(u.searchParams.get('guild_id'),null);assert.equal(discordInstallUrl('bad'),null);
});
test('multi-guild registers existing and newly installed servers only, commands remain ephemeral',async()=>{
 const f=fake(),r=new DiscordRunner('fake',a,f.engine,true,f.client);
 try{
  r.start();f.client.emit(Events.ClientReady,f.client);await settle();
  assert.deepEqual(f.calls,[a]);assert.equal(r.status().ready,true);assert.equal(r.status().publicInstall,true);
  const g=f.join(b);f.client.emit(Events.GuildAvailable,g);await settle();
  assert.deepEqual(f.calls,[a,b]);
  f.client.emit(Events.InteractionCreate,f.interaction(b));f.client.emit(Events.InteractionCreate,f.interaction(c));
  await settle();assert.equal(f.engineCalls.length,1);assert.equal(f.engineCalls[0].cmd,'meetings');
  f.client.guilds.cache.delete(b);f.client.emit(Events.GuildDelete,g);
  f.client.emit(Events.InteractionCreate,f.interaction(b));await settle();assert.equal(f.engineCalls.length,1);
 }finally{r.stop()}
});
test('disabled multi-guild keeps existing single-guild restriction and hides install link',async()=>{
 const f=fake(),r=new DiscordRunner('fake',a,f.engine,false,f.client);
 try{r.start();f.client.emit(Events.ClientReady,f.client);await settle();
  f.join(b);await settle();assert.deepEqual(f.calls,[a]);assert.equal(r.status().installUrl,null);
  f.client.emit(Events.InteractionCreate,f.interaction(b));await settle();assert.equal(f.engineCalls.length,0);
 }finally{r.stop()}
});
test('Discord schedules reconnect once and cancels it on shutdown',async t=>{
 const f=fake();let attempts=0;
 f.client.login=async()=>{attempts++;throw Error('offline')};
 const runner=new DiscordRunner('fake',a,f.engine,true,f.client);
 runner.start();runner.start();await settle();
 assert.equal(attempts,1);assert.equal(runner.status().ready,false);
 assert(runner.retry);
 const retry=runner.retry;
 const clear=t.mock.method(global,'clearTimeout');
 runner.stop();
 assert(clear.mock.calls.some(call=>call.arguments[0]===retry));
 assert.equal(runner.status().ready,false);
});
