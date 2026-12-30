import { Body, Controller, Get, Injectable, Module, OnModuleDestroy, OnModuleInit, Param, Post, Req, Res, ServiceUnavailableException } from '@nestjs/common';
import type {Request,Response} from 'express';
import { z } from 'zod';
import { AuthModule, AuthService, oauthSessionBinding } from './auth.module';
import { PrismaService } from './prisma.service';
import { MeetingsModule } from './meetings.module';
import { issueLinkCode, redeemLinkCode, unlinkIdentity, Provider } from './verified-identity';
import { BotEngine } from './bot-engine';
import { TelegramRunner } from './telegram-runner';
import { TelegramWebhookService, TelegramWebhookController } from './telegram-webhook';
import { DiscordRunner } from './discord-runner';
import { parse } from './validation';
import { DiscordOAuth, discordOAuthConfig } from './discord-oauth';

@Injectable()
class IntegrationsService implements OnModuleInit,OnModuleDestroy{
 private telegram?:TelegramRunner;private discord?:DiscordRunner;private oauth=new DiscordOAuth();
 constructor(private db:PrismaService,private engine:BotEngine,private telegramWebhook:TelegramWebhookService){}
 onModuleInit(){
  if(!this.telegramWebhook.status()&&process.env.TELEGRAM_BOT_TOKEN&&process.env.TELEGRAM_BOT_POLLING!=='off'){this.telegram=new TelegramRunner(process.env.TELEGRAM_BOT_TOKEN,this.engine);this.telegram.start()}
  if(process.env.DISCORD_BOT_TOKEN){this.discord=new DiscordRunner(process.env.DISCORD_BOT_TOKEN,process.env.DISCORD_TEST_GUILD_ID,this.engine,process.env.DISCORD_GUILD_INSTALLS==='1');this.discord.start()}
 }
 onModuleDestroy(){this.telegram?.stop();this.discord?.stop()}
 async view(userId?:string){
  const identities=userId?await this.db.externalIdentity.findMany({where:{userId,verifiedAt:{not:null}},select:{provider:true,displayName:true,username:true,verifiedAt:true}}):[];
  return {telegram:this.telegramWebhook.status()||this.telegram?.status()||{ready:false,configured:false,username:null,error:null},discord:{...(this.discord?.status()||{ready:false,configured:false,username:null,error:null}),oauthReady:!!discordOAuthConfig(),...(!userId?{installUrl:null,publicInstall:false}:{})},identities};
 }
 async link(userId:string,provider:Provider){
  const status=provider==='telegram'?(this.telegramWebhook.status()||this.telegram?.status()):this.discord?.status();
  if(!status?.ready)throw new ServiceUnavailableException('Тестовый бот пока не подключён.');
  const code=await issueLinkCode(this.db,userId,provider);
  return {...code,provider,botUsername:status.username,link:provider==='telegram'&&status.username?'https://t.me/'+status.username+'?start='+code.code:null};
 }
 async oauthStart(userId:string,binding:string){
  const config=discordOAuthConfig();if(!config)throw new ServiceUnavailableException('Подключение через Discord пока не настроено.');
  const link=await issueLinkCode(this.db,userId,'discord',true);
  return this.oauth.start(userId,binding,link.code,config);
 }
 async oauthFinish(userId:string,binding:string,input:{state:string,code:string,iss:string}){
  const {actor,linkCode}=await this.oauth.finish(userId,binding,input);
  await redeemLinkCode(this.db,actor,linkCode);
  return {ok:true};
 }
 unlink(userId:string,provider:Provider){return unlinkIdentity(this.db,userId,provider)}
}
const providerSchema=z.enum(['telegram','discord']);
@Controller('integrations')
class IntegrationsController{
 constructor(private service:IntegrationsService,private auth:AuthService){}
 @Get() async view(@Req() req:Request){return this.service.view((await this.auth.current(req))?.id)}
 @Post('discord/oauth/start') async start(@Req() req:Request){return this.service.oauthStart((await this.auth.require(req)).id,oauthSessionBinding(req))}
 @Get('discord/callback') callback(@Req() req:Request,@Res() res:Response){
  // Session cookies are SameSite=Strict; complete via same-origin POST after landing.
  const q=new URLSearchParams();
  for(const key of ['state','code','iss','error']){const value=req.query[key];if(typeof value==='string'&&value.length<=1024)q.set(key,value)}
  return res.redirect(303,'/#discord-return?'+q.toString());
 }
 @Post('discord/oauth/finish') async finish(@Req() req:Request,@Body() raw:unknown){
  const input=parse(z.object({state:z.string().regex(/^[A-Za-z0-9_-]{43}$/),code:z.string().min(1).max(1024),iss:z.literal('https://discord.com')}),raw);
  return this.service.oauthFinish((await this.auth.require(req)).id,oauthSessionBinding(req),input);
 }
 @Post(':provider/link') async link(@Req() req:Request,@Param('provider') provider:string){return this.service.link((await this.auth.require(req)).id,parse(providerSchema,provider))}
 @Post(':provider/unlink') async unlink(@Req() req:Request,@Param('provider') provider:string){return this.service.unlink((await this.auth.require(req)).id,parse(providerSchema,provider))}
}
@Module({imports:[AuthModule,MeetingsModule],providers:[BotEngine,IntegrationsService,TelegramWebhookService],controllers:[IntegrationsController,TelegramWebhookController]})
export class IntegrationsModule{}
