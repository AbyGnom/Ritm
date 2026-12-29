import { Client, GatewayIntentBits, Events, ApplicationCommandOptionType, MessageFlags, ButtonStyle, ComponentType, Interaction } from 'discord.js';
import { BotEngine, BotReply } from './bot-engine';
import type { Actor } from './verified-identity';

export class DiscordRunner{
 private client:Client;private ready=false;private username:string|null=null;private error:string|null=null;private stopped=false;
 constructor(private token:string,private guildId:string|undefined,private engine:BotEngine){
  // No privileged intents, message content access, or server history reads.
  this.client=new Client({intents:[GatewayIntentBits.Guilds]});
 }
 status(){return {configured:true,ready:this.ready,username:this.username,error:this.error}}
 start(){
  if(!this.guildId||!/^\d{16,20}$/.test(this.guildId)){this.error='Укажите ID отдельного тестового сервера Discord.';return}
  this.client.once(Events.ClientReady,async client=>{
   try{
    if(this.stopped)return;this.username=client.user.username;
    const commands=await client.application.commands.fetch({guildId:this.guildId!});
    const options=[
     {type:ApplicationCommandOptionType.Subcommand as const,name:'help',description:'Как пользоваться Ритмом'},
     {type:ApplicationCommandOptionType.Subcommand as const,name:'meetings',description:'Открыть ваши встречи'},
     {type:ApplicationCommandOptionType.Subcommand as const,name:'link',description:'Подключить существующий аккаунт',options:[{type:ApplicationCommandOptionType.String as const,name:'code',description:'Одноразовый код из профиля',required:true}]},
     {type:ApplicationCommandOptionType.Subcommand as const,name:'join',description:'Открыть приглашение',options:[{type:ApplicationCommandOptionType.String as const,name:'code',description:'Код приглашения j_…',required:true}]},
     {type:ApplicationCommandOptionType.Subcommand as const,name:'guest',description:'Начать без электронной почты и пароля'},
     {type:ApplicationCommandOptionType.Subcommand as const,name:'login',description:'Получить одноразовый код входа на сайт'}
    ];
    const existing=commands.find(c=>c.name==='ritm'),data={name:'ritm',description:'Ритм — найти удобное время встречи',options};
    if(existing)await existing.edit(data);else await client.application.commands.create(data,this.guildId!);
    this.ready=true;this.error=null;
   }catch{this.ready=false;this.error='Не удалось зарегистрировать /ritm в тестовом сервере. Проверьте приглашение бота.'}
  });
  this.client.on(Events.InteractionCreate,i=>{void this.handle(i)});
  this.client.on(Events.Error,()=>{/* Never log raw SDK exceptions: they may contain credentials. */});
  this.client.on(Events.ShardDisconnect,()=>{this.ready=false;this.error='Discord-соединение восстанавливается.'});
  this.client.on(Events.ShardResume,()=>{if(this.username&&!this.stopped){this.ready=true;this.error=null}});
  this.client.login(this.token).catch(()=>{this.ready=false;this.error='Не удалось подключить Discord. Проверьте токен и сеть.'});
 }
 stop(){this.stopped=true;this.ready=false;this.client.destroy()}
 private payload(r:BotReply){return {
  content:r.text.slice(0,1950),allowedMentions:{parse:[] as never[]},
  components:(r.rows||[]).slice(0,5).map(row=>({type:ComponentType.ActionRow as const,components:row.slice(0,5).map(b=>({type:ComponentType.Button as const,style:ButtonStyle.Secondary as const,label:b.label.slice(0,75),custom_id:b.data}))}))
 }}
 private async handle(i:Interaction){
  if(i.guildId!==this.guildId||i.user.bot)return; // isolated test guild only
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
