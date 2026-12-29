import { Body, Controller, Get, Injectable, Module, OnModuleDestroy, OnModuleInit, Param, Post, Req, ServiceUnavailableException } from '@nestjs/common';
import type {Request} from 'express';
import { z } from 'zod';
import { AuthModule, AuthService } from './auth.module';
import { PrismaService } from './prisma.service';
import { MeetingsModule } from './meetings.module';
import { issueLinkCode, unlinkIdentity, Provider } from './verified-identity';
import { BotEngine } from './bot-engine';
import { TelegramRunner } from './telegram-runner';
import { DiscordRunner } from './discord-runner';
import { parse } from './validation';

@Injectable()
class IntegrationsService implements OnModuleInit,OnModuleDestroy{
 private telegram?:TelegramRunner;private discord?:DiscordRunner;
 constructor(private db:PrismaService,private engine:BotEngine){}
 onModuleInit(){
  if(process.env.TELEGRAM_BOT_TOKEN&&process.env.TELEGRAM_BOT_POLLING!=='off'){this.telegram=new TelegramRunner(process.env.TELEGRAM_BOT_TOKEN,this.engine);this.telegram.start()}
  if(process.env.DISCORD_BOT_TOKEN){this.discord=new DiscordRunner(process.env.DISCORD_BOT_TOKEN,process.env.DISCORD_TEST_GUILD_ID,this.engine);this.discord.start()}
 }
 onModuleDestroy(){this.telegram?.stop();this.discord?.stop()}
 async view(userId?:string){
  const identities=userId?await this.db.externalIdentity.findMany({where:{userId,verifiedAt:{not:null}},select:{provider:true,displayName:true,username:true,verifiedAt:true}}):[];
  return {telegram:this.telegram?.status()||{ready:false,configured:false,username:null,error:null},discord:this.discord?.status()||{ready:false,configured:false,username:null,error:null},identities};
 }
 async link(userId:string,provider:Provider){
  const status=provider==='telegram'?this.telegram?.status():this.discord?.status();
  if(!status?.ready)throw new ServiceUnavailableException('Тестовый бот пока не подключён.');
  const code=await issueLinkCode(this.db,userId,provider);
  return {...code,provider,botUsername:status.username,link:provider==='telegram'&&status.username?'https://t.me/'+status.username+'?start='+code.code:null};
 }
 unlink(userId:string,provider:Provider){return unlinkIdentity(this.db,userId,provider)}
}
const providerSchema=z.enum(['telegram','discord']);
@Controller('integrations')
class IntegrationsController{
 constructor(private service:IntegrationsService,private auth:AuthService){}
 @Get() async view(@Req() req:Request){return this.service.view((await this.auth.current(req))?.id)}
 @Post(':provider/link') async link(@Req() req:Request,@Param('provider') provider:string){return this.service.link((await this.auth.require(req)).id,parse(providerSchema,provider))}
 @Post(':provider/unlink') async unlink(@Req() req:Request,@Param('provider') provider:string){return this.service.unlink((await this.auth.require(req)).id,parse(providerSchema,provider))}
}
@Module({imports:[AuthModule,MeetingsModule],providers:[BotEngine,IntegrationsService],controllers:[IntegrationsController]})
export class IntegrationsModule{}
