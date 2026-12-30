import { Body, Controller, ForbiddenException, HttpCode, Injectable, NotFoundException, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { BotEngine, BotReply } from './bot-engine';
import { PrismaService } from './prisma.service';
import type { Actor } from './verified-identity';

export type TelegramWebhookConfig={username:string;secretDigest:Buffer};
const digest=(s:string)=>createHash('sha256').update(s).digest();
export function telegramWebhookConfig(env:NodeJS.ProcessEnv=process.env):TelegramWebhookConfig|null{
 const mode=env.TELEGRAM_BOT_MODE;
 if(mode&&mode!=='polling'&&mode!=='webhook')throw Error('Invalid TELEGRAM_BOT_MODE');
 if(mode!=='webhook'){
  if(env.TELEGRAM_WEBHOOK_SECRET||env.TELEGRAM_BOT_USERNAME)throw Error('Set TELEGRAM_BOT_MODE=webhook for webhook configuration');
  return null;
 }
 const secret=env.TELEGRAM_WEBHOOK_SECRET||'',username=env.TELEGRAM_BOT_USERNAME||'';
 if(!/^[A-Za-z0-9_-]{32,256}$/.test(secret)||secret===env.INVITE_SECRET||secret===env.BETA_SIGNUP_CODE)throw Error('Set an independent TELEGRAM_WEBHOOK_SECRET of 32–256 URL-safe characters');
 if(!/^[A-Za-z0-9_]{5,32}$/.test(username)||!/bot$/i.test(username))throw Error('Set TELEGRAM_BOT_USERNAME to the bot username');
 if(env.TELEGRAM_BOT_TOKEN)throw Error('Do not set TELEGRAM_BOT_TOKEN in receive-only webhook mode');
 return {username,secretDigest:digest(secret)};
}
const safeId=z.number().int().safe().positive();
const chat=z.object({id:z.number().int().safe(),type:z.string().max(32)});
const user=z.object({id:safeId,is_bot:z.boolean(),first_name:z.string().min(1).max(256),last_name:z.string().max(256).optional(),username:z.string().regex(/^[A-Za-z0-9_]{1,64}$/).optional()});
const message=z.object({message_id:safeId,from:user.optional(),chat,text:z.string().max(4096).optional()});
const query=z.object({id:z.string().min(1).max(256),from:user,message:message.optional(),data:z.string().max(64).optional()});
const update=z.object({update_id:safeId,message:message.optional(),callback_query:query.optional()});
type User=z.infer<typeof user>;
type Reply=Record<string,unknown> & {method:string};
const actor=(u:User):Actor=>({provider:'telegram',id:String(u.id),name:[u.first_name,u.last_name].filter(Boolean).join(' '),username:u.username});
const keyboard=(r:BotReply)=>({inline_keyboard:(r.rows||[]).map(row=>row.map(b=>({text:b.label,callback_data:b.data})))});
const content=(r:BotReply)=>({text:r.text.slice(0,3900),reply_markup:keyboard(r)});

@Injectable()
export class TelegramWebhookService{
 private readonly config=telegramWebhookConfig();
 private delivered=false;
 private nextCleanup=0;
 constructor(private db:PrismaService,private engine:BotEngine){}
 status(){return this.config?{configured:true,ready:true,username:this.config.username,error:null,transport:'webhook',deliveryVerified:this.delivered}:null}
 // Store only an update ID and receipt time; never store the update, actor, reply or login code.
 // Claim before running the action, so concurrent/retried POSTs cannot execute it twice.
 private async claim(updateId:number){
  const count=await this.db.$executeRaw`INSERT INTO "TelegramWebhookReceipt" ("updateId") VALUES (${BigInt(updateId)}) ON CONFLICT ("updateId") DO NOTHING`;
  if(Date.now()>this.nextCleanup){
   this.nextCleanup=Date.now()+60*60_000;
   void this.db.$executeRaw`DELETE FROM "TelegramWebhookReceipt" WHERE "receivedAt" < NOW() - INTERVAL '2 days'`.catch(()=>{});
  }
  return count===1;
 }
 async process(header:unknown,raw:unknown):Promise<Reply|{}>{
  if(!this.config)throw new NotFoundException();
  if(typeof header!=='string'||!/^[A-Za-z0-9_-]{32,256}$/.test(header)||!timingSafeEqual(digest(header),this.config.secretDigest))throw new ForbiddenException();
  const parsed=update.safeParse(raw);
  if(!parsed.success)return {};
  const u=parsed.data;
  if(u.message&&u.callback_query)return {};
  // Accept authenticated valid update even when it contains an unsupported event.
  this.delivered=true;
  const q=u.callback_query;
  if(q){
   const msg=q.message;
   if(q.from.is_bot||!msg||msg.chat.type!=='private'||msg.chat.id!==q.from.id||typeof q.data!=='string'||Buffer.byteLength(q.data,'utf8')>64)return {method:'answerCallbackQuery',callback_query_id:q.id,text:'Откройте личный чат с ботом.'};
   if(!await this.claim(u.update_id))return {};
   const r=await this.engine.action(actor(q.from),q.data);
   // Telegram allows exactly one Bot API method via webhook response. Editing the
   // message is required for voting; the callback spinner may linger briefly.
   return {method:'editMessageText',chat_id:msg.chat.id,message_id:msg.message_id,...content(r)};
  }
  const msg=u.message;
  if(!msg?.from||msg.from.is_bot||msg.chat.type!=='private'||msg.chat.id!==msg.from.id||!msg.text?.startsWith('/'))return {};
  if(!await this.claim(u.update_id))return {};
  const [command,...args]=msg.text.trim().split(/\s+/);
  const r=await this.engine.command(actor(msg.from),command,args.join(' '));
  return {method:'sendMessage',chat_id:msg.chat.id,...content(r)};
 }
}
@Controller('integrations/telegram')
export class TelegramWebhookController{
 constructor(private readonly webhook:TelegramWebhookService){}
 @Post('webhook') @HttpCode(200)
 async receive(@Req() req:Request,@Body() raw:unknown){return this.webhook.process(req.headers['x-telegram-bot-api-secret-token'],raw)}
}

