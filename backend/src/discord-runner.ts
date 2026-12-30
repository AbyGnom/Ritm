import { Client, GatewayIntentBits, Events, ApplicationCommandOptionType, MessageFlags, ButtonStyle, ComponentType, Interaction } from 'discord.js';
import { BotEngine, BotReply } from './bot-engine';
import type { Actor } from './verified-identity';

const idPattern=/^\d{16,20}$/;
export function discordInstallUrl(applicationId:string){
 if(!idPattern.test(applicationId))return null;
 const u=new URL('https://discord.com/oauth2/authorize');
 u.search=new URLSearchParams({client_id:applicationId,scope:'bot applications.commands',permissions:'0',integration_type:'0'}).toString();
 return u.href;
}
const commandData={name:'ritm',description:'Ритм — найти удобное время встречи',options:[
 {type:ApplicationCommandOptionType.Subcommand as const,name:'help',description:'Как пользоваться Ритмом'},
 {type:ApplicationCommandOptionType.Subcommand as const,name:'meetings',description:'Открыть ваши встречи'},
 {type:ApplicationCommandOptionType.Subcommand as const,name:'link',description:'Подключить существующий аккаунт',options:[{type:ApplicationCommandOptionType.String as const,name:'code',description:'Одноразовый код из профиля',required:true}]},
 {type:ApplicationCommandOptionType.Subcommand as const,name:'join',description:'Открыть приглашение',options:[{type:ApplicationCommandOptionType.String as const,name:'code',description:'Код приглашения j_…',required:true}]},
 {type:ApplicationCommandOptionType.Subcommand as const,name:'guest',description:'Начать без электронной почты и пароля'},
 {type:ApplicationCommandOptionType.Subcommand as const,name:'login',description:'Получить одноразовый код входа на сайт'}
]};
export class DiscordRunner{
 private client:Client;
 private connected=false;private username:string|null=null;private error:string|null=null;private stopped=false;
 private registered=new Set<string>();private pending=new Set<string>();private timer?:ReturnType<typeof setInterval>;
 private reconciling=false;
 private started=false;
 private retry?:ReturnType<typeof setTimeout>;
 private async login(delay=5000){
  try{await this.client.login(this.token)}
  catch(e){
   if(this.stopped)return;
   this.connected=false;
   if((e as {code?:string})?.code==='TokenInvalid'){
    this.error='Токен Discord недействителен.';return;
   }
   this.error='Discord временно недоступен. Повторяем подключение.';
   this.retry=setTimeout(()=>{if(!this.stopped)void this.login(Math.min(delay*2,60000))},delay);
   this.retry.unref();
  }
 }
 constructor(private token:string,private guildId:string|undefined,private engine:BotEngine,private allowInstalls=false,client?:Client){
  // No privileged intents, message content access, or server history reads.
  this.client=client||new Client({intents:[GatewayIntentBits.Guilds]});
 }
 private permitted(id:string){return idPattern.test(id)&&(this.allowInstalls||id===this.guildId)}
 private guildAvailable(id:string){return this.permitted(id)&&this.client.guilds.cache.get(id)?.available===true}
 status(){
  const ready=this.connected&&Array.from(this.registered).some(id=>this.guildAvailable(id));
  return {configured:true,ready,username:this.username,error:this.error,
   installUrl:this.allowInstalls&&this.connected&&this.client.application?discordInstallUrl(this.client.application.id):null,
   publicInstall:this.allowInstalls&&this.client.application?.botPublic===true};
 }
 private async register(id:string){
  if(this.stopped||!this.connected||!this.guildAvailable(id)||this.registered.has(id)||this.pending.has(id)||!this.client.application)return;
  this.pending.add(id);
  try{
   // Discord upserts same-name commands; avoid touching any other command.
   await this.client.application.commands.create(commandData,id);
   if(!this.stopped&&this.connected&&this.guildAvailable(id)){this.registered.add(id);this.error=null}
  }catch{if(!this.registered.size)this.error='Не удалось зарегистрировать /ritm. Проверьте приглашение бота.'}
  finally{this.pending.delete(id)}
 }
 private async reconcile(){
  if(this.reconciling||this.stopped||!this.connected)return;
  this.reconciling=true;
  try{
   for(const id of this.registered)if(!this.client.guilds.cache.has(id))this.registered.delete(id);
   for(const id of this.client.guilds.cache.keys())await this.register(id);
   if(!this.registered.size&&!this.allowInstalls)this.error='Бот ещё не добавлен на тестовый сервер.';
  }finally{this.reconciling=false}
 }
 start(){
  if(this.stopped||this.started)return;this.started=true;
  if(!this.allowInstalls&&(!this.guildId||!idPattern.test(this.guildId))){this.error='Укажите ID отдельного тестового сервера Discord.';return}
  this.client.on(Events.ClientReady,client=>{
   if(this.stopped)return;this.username=client.user.username;this.connected=true;this.error=null;void this.reconcile();if(this.allowInstalls)void client.application.fetch().catch(()=>{})
  });
  this.client.on(Events.GuildCreate,g=>{void this.register(g.id)});
  this.client.on(Events.GuildAvailable,g=>{void this.register(g.id)});
  this.client.on(Events.GuildDelete,g=>{this.registered.delete(g.id)});
  this.client.on(Events.InteractionCreate,i=>{void this.handle(i)});
  this.client.on(Events.Error,()=>{/* Never log raw SDK exceptions: they may contain credentials. */});
  this.client.on(Events.ShardDisconnect,()=>{this.connected=false;this.error='Discord-соединение восстанавливается.'});
  this.client.on(Events.ShardResume,()=>{if(this.username&&!this.stopped){this.connected=true;this.error=null;void this.reconcile()}});
  this.timer=setInterval(()=>{void this.reconcile()},30000);this.timer.unref();
  void this.login();
 }
 stop(){this.stopped=true;if(this.retry)clearTimeout(this.retry);this.connected=false;if(this.timer)clearInterval(this.timer);this.registered.clear();this.client.destroy()}
 private payload(r:BotReply){return {
  content:r.text.slice(0,1950),allowedMentions:{parse:[] as never[]},
  components:(r.rows||[]).slice(0,5).map(row=>({type:ComponentType.ActionRow as const,components:row.slice(0,5).map(b=>({type:ComponentType.Button as const,style:ButtonStyle.Secondary as const,label:b.label.slice(0,75),custom_id:b.data}))}))
 }}
 private async handle(i:Interaction){
  if(!i.guildId||!this.connected||!this.guildAvailable(i.guildId)||!this.registered.has(i.guildId)||i.user.bot)return; // installed and registered guilds only
  if(!i.isChatInputCommand()&&!i.isButton())return;
  if(i.isChatInputCommand()&&i.commandName!=='ritm')return;
  const a:Actor={provider:'discord',id:i.user.id,name:i.user.globalName||i.user.username,username:i.user.username};
  try{
   if(i.isChatInputCommand()){
    await i.deferReply({flags:MessageFlags.Ephemeral});
    const cmd=i.options.getSubcommand(),argument=i.options.getString('code')||'';
    await i.editReply(this.payload(await this.engine.command(a,cmd,argument)));
   }else if(i.isButton()){
    await i.deferUpdate();await i.editReply(this.payload(await this.engine.action(a,i.customId)));
   }
  }catch{
   try{if(i.deferred||i.replied)await i.editReply({content:'Не удалось выполнить действие. Повторите позже.',components:[],allowedMentions:{parse:[]}});else await i.reply({content:'Не удалось выполнить действие.',flags:MessageFlags.Ephemeral})}catch{}
  }
 }
}
