import { BadRequestException, Body, ConflictException, Controller, Get, Injectable, Module, NotFoundException, Param, Post, Put, Query, Req } from '@nestjs/common';
import type {Request} from 'express';
import {Prisma, MemberRole, MessageKind} from '@prisma/client';
import {createHmac, timingSafeEqual, randomUUID} from 'node:crypto';
import {z} from 'zod';
import {AuthModule,AuthService,Account} from './auth.module';
import {PrismaService} from './prisma.service';
import {parse,uuid} from './validation';
import {publishNotices} from './notices';
type Tx=Prisma.TransactionClient;
const missing=()=>new NotFoundException('Компания не найдена или у вас нет доступа.');
const invalid=()=>new NotFoundException('Приглашение в компанию недействительно или уже использовано.');
const messageSchema=z.discriminatedUnion('kind',[
 z.object({clientId:uuid,kind:z.literal('text'),text:z.string().trim().min(1,'Напишите сообщение.').max(2000)}),
 z.object({clientId:uuid,kind:z.literal('announcement'),text:z.string().trim().min(1,'Напишите анонс.').max(2000)}),
 z.object({clientId:uuid,kind:z.literal('poll'),meetingId:uuid})
]);
const joinSchema=z.object({token:z.string().max(100)});
const profileSchema=z.object({bio:z.string().trim().max(160),platforms:z.array(z.enum(['steam','discord','telegram'])).max(3)});
const readSchema=z.object({ids:z.array(uuid).max(100).optional(),all:z.literal(true).optional()}).refine(v=>v.all||!!v.ids?.length);
function sig(id:string){return createHmac('sha256',process.env.INVITE_SECRET!).update('ritm-company-join-v1:'+id).digest('base64url')}
function tokenId(token:string){
 const [id,s,...rest]=token.split('.');
 if(rest.length||!uuid.safeParse(id).success||!s||!/^[A-Za-z0-9_-]{43}$/.test(s)||!timingSafeEqual(Buffer.from(s),Buffer.from(sig(id))))throw invalid();
 return id;
}
const msgInclude={author:{select:{id:true,name:true,userId:true}}} satisfies Prisma.CompanyMessageInclude;
type Message=Prisma.CompanyMessageGetPayload<{include:typeof msgInclude}>;
function messageView(m:Message,userId:string){return {id:m.id,authorKey:m.authorId,author:m.authorName,own:m.authorUserId===userId,currentAuthor:m.author.userId===m.authorUserId,kind:m.kind.toLowerCase(),text:m.text,meetingId:m.meetingId,title:m.title,at:m.createdAt.toISOString()}}
@Injectable()
class CompaniesService{
 constructor(private db:PrismaService){}
 private async member(tx:Tx,user:Account,id:string){
  const m=await tx.companyMember.findUnique({where:{companyId_userId:{companyId:id,userId:user.id}},include:{company:true}});
  if(!m)throw missing();return m;
 }
 private async lockCompany(tx:Tx,id:string){await tx.$queryRaw`SELECT id FROM "Company" WHERE id = ${id}::uuid FOR UPDATE`;}
 private async owner(tx:Tx,user:Account,id:string){const m=await this.member(tx,user,id);if(m.role!==MemberRole.OWNER||m.company.ownerId!==user.id)throw missing();return m}
 async history(user:Account,id:string,before?:string){
  await this.member(this.db,user,id);
  const cursor=before?await this.db.companyMessage.findFirst({where:{id:parse(uuid,before),companyId:id}}):null;
  if(before&&!cursor)throw new BadRequestException('Сообщение не найдено.');
  const rows=await this.db.companyMessage.findMany({where:{companyId:id,...(cursor?{OR:[{createdAt:{lt:cursor.createdAt}},{createdAt:cursor.createdAt,id:{lt:cursor.id}}]}:{})},include:msgInclude,orderBy:[{createdAt:'desc'},{id:'desc'}],take:61});
  return {messages:rows.slice(0,60).reverse().map(m=>messageView(m,user.id)),hasMore:rows.length>60};
 }
 async send(user:Account,id:string,raw:unknown){
  const input=parse(messageSchema,raw);
  return this.db.$transaction(async tx=>{
   await this.lockCompany(tx,id);const member=await this.member(tx,user,id);
   const existing=await tx.companyMessage.findUnique({where:{authorId_clientId:{authorId:member.id,clientId:input.clientId}},include:msgInclude});
   if(existing)return messageView(existing,user.id);
   // All members may share a poll; an announcement is an organizer action.
   if(input.kind==='announcement'&&member.role!==MemberRole.OWNER)throw new BadRequestException('Анонсы публикует организатор.');
   const recent=await tx.companyMessage.count({where:{authorId:member.id,createdAt:{gte:new Date(Date.now()-10_000)}}});
   if(recent>=10)throw new BadRequestException('Слишком много сообщений. Попробуйте через несколько секунд.');
   const meeting=input.kind==='poll'?await tx.meeting.findFirst({where:{id:input.meetingId,companyId:id,deletedAt:null},select:{id:true,title:true}}):null;
   if(input.kind==='poll'&&!meeting)throw new NotFoundException('Встреча не найдена в этой компании.');
   const m=await tx.companyMessage.create({data:{companyId:id,authorId:member.id,authorUserId:user.id,authorName:member.name,clientId:input.clientId,kind:input.kind.toUpperCase() as MessageKind,text:input.kind==='poll'?'':input.text,meetingId:meeting?.id,title:meeting?.title||''},include:msgInclude});
   const people=await tx.companyMember.findMany({where:{companyId:id,userId:{not:null}},select:{userId:true}});
   await publishNotices(tx,people.map(p=>p.userId),input.kind==='announcement'?'chat.announcement':input.kind==='poll'?'chat.poll':'chat.message',{company:member.company.name,person:member.name,body:input.kind==='poll'?meeting!.title:input.text.slice(0,120),href:'#group/'+id},user.id);
   return messageView(m,user.id);
  });
 }
 async issue(user:Account,id:string,memberId:string){
  return this.db.$transaction(async tx=>{
   await this.lockCompany(tx,id);await this.owner(tx,user,id);
   const member=await tx.companyMember.findFirst({where:{id:memberId,companyId:id,role:MemberRole.MEMBER}});
   if(!member)throw missing();if(member.userId)throw new ConflictException('Участник уже подключён к компании.');
   const joinId=randomUUID(),joinExpiresAt=new Date(Date.now()+7*86400000);
   await tx.companyMember.update({where:{id:member.id},data:{joinId,joinExpiresAt}});
   return {token:joinId+'.'+sig(joinId),expiresAt:joinExpiresAt.toISOString(),name:member.name};
  })
 }
 async preview(raw:unknown){
  const id=tokenId(parse(joinSchema,raw).token);
  const member=await this.db.companyMember.findUnique({where:{joinId:id},include:{company:true}});
  if(!member||member.userId||!member.joinExpiresAt||member.joinExpiresAt<=new Date())throw invalid();
  return {company:member.company.name,name:member.name};
 }
 async join(user:Account,raw:unknown){
  const id=tokenId(parse(joinSchema,raw).token);
  return this.db.$transaction(async tx=>{
   const initial=await tx.companyMember.findUnique({where:{joinId:id}});if(!initial)throw invalid();
   await this.lockCompany(tx,initial.companyId);
   const m=await tx.companyMember.findUnique({where:{joinId:id},include:{company:true}});
   if(!m||m.userId||m.role!==MemberRole.MEMBER||!m.joinExpiresAt||m.joinExpiresAt<=new Date())throw invalid();
   if(await tx.companyMember.findUnique({where:{companyId_userId:{companyId:m.companyId,userId:user.id}}}))throw new ConflictException('Ваш аккаунт уже состоит в этой компании.');
   // Lock the affected meetings before revoking anonymous credentials. Existing votes remain.
   await tx.$queryRaw`SELECT id FROM "Meeting" WHERE "companyId"=${m.companyId}::uuid ORDER BY id FOR UPDATE`;
   await tx.companyMember.update({where:{id:m.id},data:{userId:user.id,joinId:null,joinExpiresAt:null}});
   await tx.meetingParticipant.updateMany({where:{companyMemberId:m.id,meeting:{deletedAt:null,confirmedSlotId:null}},data:{userId:user.id,claimHash:null}});
   await tx.guestInvite.updateMany({where:{participant:{companyMemberId:m.id}},data:{revokedAt:new Date()}});
   await tx.meetingAccessRequest.updateMany({where:{participant:{companyMemberId:m.id},decision:"pending"},data:{decision:"declined"}});
   await publishNotices(tx,[m.company.ownerId],'company.joined',{company:m.company.name,person:m.name,href:'#group/'+m.companyId},user.id);
   return {companyId:m.companyId};
  },{timeout:15000})
 }
 async disconnect(user:Account,id:string,memberId:string){
  return this.db.$transaction(async tx=>{
   await this.lockCompany(tx,id);await this.owner(tx,user,id);
   const m=await tx.companyMember.findFirst({where:{id:memberId,companyId:id,role:MemberRole.MEMBER}});if(!m)throw missing();if(!m.userId)throw new ConflictException('Участник ещё не подключён к чату.');
   await tx.$queryRaw`SELECT id FROM "Meeting" WHERE "companyId"=${id}::uuid ORDER BY id FOR UPDATE`;
   await tx.companyMember.update({where:{id:m.id},data:{userId:null,joinId:null,joinExpiresAt:null}});
   await tx.meetingAccessRequest.updateMany({where:{participant:{companyMemberId:m.id},decision:"pending"},data:{decision:"declined"}});
   await tx.meetingParticipant.updateMany({where:{companyMemberId:m.id,meeting:{deletedAt:null,confirmedSlotId:null}},data:{userId:null,claimHash:null}});
   // The next account must not inherit the previous person's opt-in preferences.
   await tx.vote.updateMany({where:{participant:{companyMemberId:m.id},remember:true},data:{remember:false}});
   const participants=await tx.meetingParticipant.findMany({where:{companyMemberId:m.id,meeting:{deletedAt:null,confirmedSlotId:null}},include:{meeting:{include:{slots:true}}}});
   for(const p of participants){
    const expiresAt=new Date(Math.max(Date.now()+7*86400000,...p.meeting.slots.map(s=>s.endAt.getTime()+7*86400000)));
    await tx.guestInvite.upsert({where:{participantId:p.id},create:{participantId:p.id,expiresAt},update:{id:randomUUID(),expiresAt,revokedAt:null}});
   }
   return {ok:true};
  },{timeout:15000})
 }
 async profile(user:Account,raw:unknown){const input=parse(profileSchema,raw);return this.db.user.update({where:{id:user.id},data:{bio:input.bio,platforms:[...new Set(input.platforms)]},select:{id:true,name:true,email:true,bio:true,platforms:true}})}
 async notifications(user:Account){
  const [rows,unread]=await this.db.$transaction([this.db.notification.findMany({where:{recipientId:user.id},orderBy:[{createdAt:'desc'},{id:'desc'}],take:60}),this.db.notification.count({where:{recipientId:user.id,readAt:null}})]);
  return {unread,items:rows.map(n=>({id:n.id,kind:n.kind,payload:n.payload,at:n.createdAt.toISOString(),read:!!n.readAt}))};
 }
 async read(user:Account,raw:unknown){const input=parse(readSchema,raw);await this.db.notification.updateMany({where:{recipientId:user.id,readAt:null,...(input.all?{}:{id:{in:input.ids}})},data:{readAt:new Date()}});return this.notifications(user)}
}
@Controller()
class CompaniesController{
 constructor(private service:CompaniesService,private auth:AuthService){}
 @Get('companies/:id/chat') async history(@Req() req:Request,@Param('id') id:string,@Query('before') before?:string){return this.service.history(await this.auth.require(req),parse(uuid,id),before)}
 @Post('companies/:id/chat') async send(@Req() req:Request,@Param('id') id:string,@Body() raw:unknown){return this.service.send(await this.auth.require(req),parse(uuid,id),raw)}
 @Post('companies/:id/members/:memberId/invite') async invite(@Req() req:Request,@Param('id') id:string,@Param('memberId') mid:string){return this.service.issue(await this.auth.require(req),parse(uuid,id),parse(uuid,mid))}
 @Post('companies/:id/members/:memberId/disconnect') async disconnect(@Req() req:Request,@Param('id') id:string,@Param('memberId') mid:string){return this.service.disconnect(await this.auth.require(req),parse(uuid,id),parse(uuid,mid))}
 @Post('companies/join/preview') async preview(@Body() raw:unknown){return this.service.preview(raw)}
 @Post('companies/join') async join(@Req() req:Request,@Body() raw:unknown){return this.service.join(await this.auth.require(req),raw)}
 @Put('profile') async profile(@Req() req:Request,@Body() raw:unknown){return {user:await this.service.profile(await this.auth.require(req),raw)}}
 @Get('notifications') async notices(@Req() req:Request){return this.service.notifications(await this.auth.require(req))}
 @Post('notifications/read') async read(@Req() req:Request,@Body() raw:unknown){return this.service.read(await this.auth.require(req),raw)}
}
@Module({imports:[AuthModule],providers:[CompaniesService],controllers:[CompaniesController]})
export class CompaniesModule{}
