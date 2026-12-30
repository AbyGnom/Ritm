import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { EmailActionPurpose, Prisma } from '@prisma/client';
import type { Request } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { appendFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { PrismaService } from './prisma.service';

type MailConfig =
  | {driver:'off';required:false}
  | {driver:'resend';required:boolean;origin:string;from:string;apiKey:string}
  | {driver:'test';required:boolean;origin:string;mailbox:string};
type ConfigEnv=Record<string,string|undefined>;
export function validateMailConfig(env:ConfigEnv):MailConfig{
  const required=env.RITM_EMAIL_REQUIRED==='1';
  if(env.RITM_EMAIL_REQUIRED!==undefined&&!['','0','1'].includes(env.RITM_EMAIL_REQUIRED))throw Error('RITM_EMAIL_REQUIRED must be 0 or 1');
  const driver=env.RITM_MAIL_DRIVER||'off';
  if(driver==='off'){
    if(required)throw Error('Email verification requires a configured mail provider');
    return {driver,required:false};
  }
  const origin=env.PUBLIC_ORIGIN||env.RENDER_EXTERNAL_URL||'';
  let url:URL|undefined;
  try{url=new URL(origin)}catch{}
  if(!url||url.origin!==origin||url.username||url.password)throw Error('Email links require an exact PUBLIC_ORIGIN');
  if(driver==='test'){
    const db=env.DATABASE_URL||'';
    const local=['127.0.0.1','localhost','[::1]'].includes(url.hostname);
    let dbUrl:URL|undefined;try{dbUrl=new URL(db)}catch{}
    if(env.NODE_ENV!=='test'||env.RITM_ALLOW_E2E!=='1'||!local||url.protocol!=='http:'||
       !dbUrl||!['127.0.0.1','localhost','[::1]'].includes(dbUrl.hostname)||!/^\/ritm_qa_[a-f0-9]{8}$/.test(dbUrl.pathname)||
       !env.RITM_TEST_MAILBOX_PATH||!isAbsolute(env.RITM_TEST_MAILBOX_PATH)||!!env.RESEND_API_KEY)
      throw Error('Fake mail is restricted to isolated local QA');
    return {driver,required,origin,mailbox:env.RITM_TEST_MAILBOX_PATH};
  }
  if(driver!=='resend')throw Error('Unknown RITM_MAIL_DRIVER');
  if(url.protocol!=='https:')throw Error('Email links require HTTPS');
  const from=env.RITM_MAIL_FROM||'',apiKey=env.RESEND_API_KEY||'';
  if(!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(from)||!/^re_[A-Za-z0-9_-]{10,}$/.test(apiKey))
    throw Error('Configure RITM_MAIL_FROM and a send-only RESEND_API_KEY before enabling email');
  if(env.RITM_ALLOW_E2E==='1'||env.NODE_ENV==='test')throw Error('Real mail must not run in QA');
  return {driver,required,origin,from,apiKey};
}
const tokenHash=(token:string)=>createHash('sha256').update('ritm-email-action-v1:'+token).digest('hex');
const validToken=(token:string)=>/^[A-Za-z0-9_-]{43}$/.test(token);
const hour=60*60*1000;
const cooldown=60*1000;
const invalid=()=>new BadRequestException('Ссылка недействительна, уже использована или истекла.');
const lockUser=(tx:Prisma.TransactionClient,userId:string)=>tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId}::uuid FOR UPDATE`;
type MailMessage={to:string;subject:string;text:string;url:string;purpose:EmailActionPurpose;idempotencyKey:string};
@Injectable()
export class EmailAuthService {
  private readonly config=validateMailConfig(process.env);
  private readonly logger=new Logger(EmailAuthService.name);
  private attempts=new Map<string,{n:number;until:number}>();
  private queue:MailMessage[]=[];
  private sending=false;
  private lastPrune=0;
  constructor(private readonly db:PrismaService){}
  get enabled(){return this.config.driver!=='off'}
  requireEnabled(){if(!this.enabled)throw new ServiceUnavailableException('Почтовый сервис пока не настроен.');}
  // Per-IP limits are deliberately tighter for mail than ordinary sign-in.
  limit(req:Request,bucket:string,max:number,period:number){
    const now=Date.now(),key=(req.ip||'unknown')+':'+bucket;
    if(this.attempts.size>=5000){
      for(const [k,v] of this.attempts)if(v.until<=now)this.attempts.delete(k);
      if(this.attempts.size>=5000&&!this.attempts.has(key))throw new HttpException('Повторите попытку позже.',HttpStatus.TOO_MANY_REQUESTS);
    }
    let entry=this.attempts.get(key);
    if(!entry||entry.until<=now){entry={n:0,until:now+period};this.attempts.set(key,entry)}
    if(++entry.n>max)throw new HttpException('Слишком много попыток. Попробуйте позже.',HttpStatus.TOO_MANY_REQUESTS);
  }
  private queueMail(message:MailMessage){
    if(this.queue.length>=100){this.logger.warn('Email queue is full; recipient can request again later');return}
    this.queue.push(message);
    if(!this.sending)void this.drain();
  }
  private async drain(){
    if(this.sending)return;
    this.sending=true;
    try{
      while(this.queue.length){
        const message=this.queue.shift()!;
        const cfg=this.config;
        try{
          if(cfg.driver==='test'){
            await appendFile(cfg.mailbox,JSON.stringify(message)+'\n',{encoding:'utf8',mode:0o600});
          }else if(cfg.driver==='resend'){
            const reply=await fetch('https://api.resend.com/emails',{
              method:'POST',redirect:'error',signal:AbortSignal.timeout(10_000),
              headers:{Authorization:'Bearer '+cfg.apiKey,'Content-Type':'application/json','Idempotency-Key':message.idempotencyKey},
              body:JSON.stringify({from:cfg.from,to:[message.to],subject:message.subject,text:message.text})
            });
            if(!reply.ok)throw Error('Mail service refused the request');
            await reply.body?.cancel();
          }
        }catch{
          // Never log recipient, raw token, API key, or any provider response.
          this.logger.warn('Mail delivery failed; recipient can request again later');
        }
        if(this.config.driver==='resend')await new Promise(r=>setTimeout(r,600));
      }
    }finally{this.sending=false}
  }
  private async issue(userId:string,purpose:EmailActionPurpose){
    const cfg=this.config;if(cfg.driver==='off')return;
    const token=randomBytes(32).toString('base64url'),digest=tokenHash(token),now=new Date();
    const expiresAt=new Date(now.getTime()+(purpose==='VERIFY'?24*hour:30*60*1000));
    // Keep at most expiry plus one hour of action history; prune old rows even
    // for inactive recipients. A recent consumed token still counts for throttling.
    if(now.getTime()-this.lastPrune>hour){
      this.lastPrune=now.getTime();
      this.safely(this.db.emailAction.deleteMany({where:{expiresAt:{lt:new Date(now.getTime()-hour)}}}));
    }
    const email=await this.db.$transaction(async tx=>{
      await lockUser(tx,userId);
      const u=await tx.user.findUnique({where:{id:userId},select:{email:true,emailVerifiedAt:true,passwordHash:true}});
      if(!u?.email||!u.passwordHash||(purpose==='VERIFY'?!!u.emailVerifiedAt:!u.emailVerifiedAt))return null;
      const recent=await tx.emailAction.findMany({where:{userId,purpose,createdAt:{gte:new Date(now.getTime()-hour)}},select:{createdAt:true},orderBy:{createdAt:'desc'},take:5});
      // Count all tokens, even consumed ones, and keep earlier valid links until one is redeemed.
      if(recent.length>=5||recent[0]&&recent[0].createdAt.getTime()>now.getTime()-cooldown)return null;
      await tx.emailAction.deleteMany({where:{userId,expiresAt:{lt:new Date(now.getTime()-hour)}}});
      await tx.emailAction.create({data:{tokenHash:digest,userId,purpose,email:u.email,expiresAt}});
      return u.email;
    });
    if(!email)return;
    const verify=purpose==='VERIFY',url=cfg.origin+'/#'+(verify?'verify-email':'reset-password')+'/'+token;
    this.queueMail({
      to:email,subject:verify?'Ритм: подтвердите адрес почты':'Ритм: восстановление пароля',purpose,url,idempotencyKey:digest,
      text:(verify?'Подтвердите email только если вы сами зарегистрировались в Ритме. Войдите в свой аккаунт и подтвердите адрес по ссылке (24 часа).':'Чтобы установить новый пароль, откройте ссылку (30 минут). Все прежние веб-сессии вашего аккаунта будут завершены.')+
        '\n\n'+url+'\n\nЕсли вы не запрашивали это письмо, просто проигнорируйте его.'
    });
  }
  private safely(work:PromiseLike<unknown>){void Promise.resolve(work).catch(()=>this.logger.warn('Unable to queue an account email; recipient can request again later'))}
  // Email is opt-in. Nonexistence, already verified/unverified state and delivery outcome
  // are intentionally indistinguishable to public password-reset clients.
  sendVerification(userId:string){if(this.enabled)this.safely(this.issue(userId,'VERIFY'))}
  requestReset(email:string){
    this.requireEnabled();
    this.safely(this.db.user.findUnique({where:{email},select:{id:true}}).then(u=>u?this.issue(u.id,'RESET'):undefined));
    return {ok:true};
  }
  async verify(userId:string,token:string){
    this.requireEnabled();
    if(!validToken(token))throw invalid();
    const digest=tokenHash(token),initial=await this.db.emailAction.findUnique({where:{tokenHash:digest}});
    if(!initial||initial.userId!==userId||initial.purpose!=='VERIFY')throw invalid();
    return this.db.$transaction(async tx=>{
      await lockUser(tx,userId);
      const now=new Date(),u=await tx.user.findUnique({where:{id:userId}}),action=await tx.emailAction.findUnique({where:{tokenHash:digest}});
      if(!u?.email||u.emailVerifiedAt||!action||action.userId!==userId||action.email!==u.email||
          action.purpose!=='VERIFY'||action.expiresAt<=now||action.consumedAt)throw invalid();
      await tx.user.update({where:{id:userId},data:{emailVerifiedAt:now}});
      await tx.emailAction.updateMany({where:{userId,purpose:'VERIFY',consumedAt:null},data:{consumedAt:now}});
      return {ok:true};
    });
  }
  async reset(token:string,newPassword:string,derive:(password:string)=>Promise<string>){
    this.requireEnabled();
    if(!validToken(token))throw invalid();
    const digest=tokenHash(token),initial=await this.db.emailAction.findUnique({where:{tokenHash:digest}});
    if(!initial||initial.purpose!=='RESET'||initial.expiresAt<=new Date()||initial.consumedAt)throw invalid();
    const passwordHash=await derive(newPassword);
    return this.db.$transaction(async tx=>{
      await lockUser(tx,initial.userId);
      const now=new Date(),u=await tx.user.findUnique({where:{id:initial.userId}}),action=await tx.emailAction.findUnique({where:{tokenHash:digest}});
      if(!u?.email||!u.emailVerifiedAt||!u.passwordHash||!action||action.userId!==u.id||action.email!==u.email||
          action.purpose!=='RESET'||action.expiresAt<=now||action.consumedAt)throw invalid();
      await tx.user.update({where:{id:u.id},data:{passwordHash}});
      await tx.emailAction.updateMany({where:{userId:u.id,purpose:'RESET',consumedAt:null},data:{consumedAt:now}});
      await tx.session.deleteMany({where:{userId:u.id}});
      await tx.identityCode.deleteMany({where:{userId:u.id,purpose:'login'}});
      // Preserve used Telegram proofs as replay protection, even though sessions are revoked.
      return {ok:true};
    });
  }
}