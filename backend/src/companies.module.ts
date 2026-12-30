import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Injectable, Module, NotFoundException, Param, Post, Put, Query, Req } from '@nestjs/common';
import type {Request} from 'express';
import {Prisma, MemberRole, MessageKind, ParticipantRole} from '@prisma/client';
import {createHmac, timingSafeEqual, randomUUID} from 'node:crypto';
import {z} from 'zod';
import {AuthModule,AuthService,Account,safeUser,accountInclude} from './auth.module';
import {PrismaService} from './prisma.service';
import {parse,uuid,name,nameKey} from './validation';
import {publishNotices} from './notices';
import {companyIdentityTag} from './identity-tag';
type Tx=Prisma.TransactionClient;
const missing=()=>new NotFoundException('Компания не найдена или у вас нет доступа.');
const invalid=()=>new NotFoundException('Приглашение в компанию недействительно или уже использовано.');
const messageSchema=z.discriminatedUnion('kind',[
 z.object({clientId:uuid,kind:z.literal('text'),text:z.string().trim().min(1,'Напишите сообщение.').max(2000)}),
 z.object({clientId:uuid,kind:z.literal('announcement'),text:z.string().trim().min(1,'Напишите анонс.').max(2000)}),
 z.object({clientId:uuid,kind:z.literal('poll'),meetingId:uuid})
]);
const joinSchema=z.object({token:z.string().max(100)});
const shareSchema=z.object({rotate:z.boolean().optional().default(false)}).strict();
const addMemberSchema=z.object({name,meetingId:uuid.nullish()}).strict();
const avatarSchema=z.object({avatarId:z.enum(['01','02','03','04']).nullable()}).strict();
const profileSchema=z.object({bio:z.string().trim().max(160),platforms:z.array(z.enum(['steam','discord','telegram'])).max(3)});
const readSchema=z.object({ids:z.array(uuid).max(100).optional(),all:z.literal(true).optional()}).refine(v=>v.all||!!v.ids?.length);
function sig(id:string,shared=false){return createHmac('sha256',process.env.INVITE_SECRET!).update((shared?'ritm-company-shared-join-v1:':'ritm-company-join-v1:')+id).digest('base64url')}
function tokenId(token:string,shared=false){
 const [id,s,...rest]=(shared?token.slice(2):token).split('.');
 if(rest.length||!uuid.safeParse(id).success||!s||!/^[A-Za-z0-9_-]{43}$/.test(s)||!timingSafeEqual(Buffer.from(s),Buffer.from(sig(id,shared))))throw invalid();
 return id;
}
const msgInclude={author:{select:{id:true,name:true,userId:true}}} satisfies Prisma.CompanyMessageInclude;
type Message=Prisma.CompanyMessageGetPayload<{include:typeof msgInclude}>;
function messageView(m:Message,userId:string){return {id:m.id,authorKey:m.authorId,author:m.authorName,authorIdentity:companyIdentityTag(m.companyId,m.authorUserId),own:m.authorUserId===userId,currentAuthor:m.author.userId===m.authorUserId,kind:m.kind.toLowerCase(),text:m.text,meetingId:m.meetingId,title:m.title,at:m.createdAt.toISOString()}}
@Injectable()
class CompaniesService{
 constructor(private db:PrismaService){}
 private async member(tx:Tx,user:Account,id:string){
  const m=await tx.companyMember.findUnique({where:{companyId_userId:{companyId:id,userId:user.id}},include:{company:true}});
  if(!m)throw missing();return m;
 }
 private async lockCompany(tx:Tx,id:string){await tx.$queryRaw`SELECT id FROM "Company" WHERE id = ${id}::uuid FOR UPDATE`;}
 private async owner(tx:Tx,user:Account,id:string){const m=await this.member(tx,user,id);if(m.role!==MemberRole.OWNER||m.company.ownerId!==user.id)throw missing();return m}
 async history(user:Account,id:string,before?:string,after?:string){
  if(before&&after)throw new BadRequestException('Укажите только одно направление истории.');
  return this.db.$transaction(async tx=>{
   // Keep the membership check and message read in the same authorization snapshot.
   // Shared row lock prevents a disconnect from racing the history read.
   await tx.$queryRaw`SELECT id FROM "Company" WHERE id=${id}::uuid FOR SHARE`;
   await this.member(tx,user,id);
   const ref=before||after,cursor=ref?await tx.companyMessage.findFirst({where:{id:parse(uuid,ref),companyId:id}}):null;
   if(ref&&!cursor)throw new BadRequestException('Сообщение не найдено.');
   const op=after?'gt':'lt',order=after?'asc':'desc';
   const rows=await tx.companyMessage.findMany({where:{companyId:id,...(cursor?{OR:[{createdAt:{[op]:cursor.createdAt}},{createdAt:cursor.createdAt,id:{[op]:cursor.id}}]}:{})},include:msgInclude,orderBy:[{createdAt:order},{id:order}],take:61});
   const page=rows.slice(0,60);if(!after)page.reverse();
   return {messages:page.map(m=>messageView(m,user.id)),hasMore:rows.length>60};
  });
 }
 async send(user:Account,id:string,raw:unknown){
  const input=parse(messageSchema,raw);
  return this.db.$transaction(async tx=>{
   await this.lockCompany(tx,id);const member=await this.member(tx,user,id);
   const existing=await tx.companyMessage.findUnique({where:{authorId_clientId:{authorId:member.id,clientId:input.clientId}},include:msgInclude});
   if(existing){if(existing.authorUserId!==user.id||existing.kind.toLowerCase()!==input.kind||(input.kind==='poll'?existing.meetingId!==input.meetingId:existing.text!==input.text))throw new ConflictException('Идентификатор сообщения уже использован.');return messageView(existing,user.id);}
   // All members may share a poll; an announcement is an organizer action.
   if(input.kind==='announcement'&&(member.role!==MemberRole.OWNER||member.company.ownerId!==user.id))throw new BadRequestException('Анонсы публикует организатор.');
   const recent=await tx.companyMessage.count({where:{authorId:member.id,createdAt:{gte:new Date(Date.now()-10_000)}}});
   if(recent>=10)throw new BadRequestException('Слишком много сообщений. Попробуйте через несколько секунд.');
   const meeting=input.kind==='poll'?await tx.meeting.findFirst({where:{id:input.meetingId,companyId:id,deletedAt:null},select:{id:true,title:true}}):null;
   if(input.kind==='poll'&&!meeting)throw new NotFoundException('Встреча не найдена в этой компании.');
   const last=await tx.companyMessage.findFirst({where:{companyId:id},orderBy:{createdAt:'desc'},select:{createdAt:true}});
   const createdAt=new Date(Math.max(Date.now(),(last?.createdAt.getTime()||0)+1));
   const m=await tx.companyMessage.create({data:{createdAt,companyId:id,authorId:member.id,authorUserId:user.id,authorName:member.name,clientId:input.clientId,kind:input.kind.toUpperCase() as MessageKind,text:input.kind==='poll'?'':input.text,meetingId:meeting?.id,title:meeting?.title||''},include:msgInclude});
   const people=await tx.companyMember.findMany({where:{companyId:id,userId:{not:null}},select:{userId:true}});
   await publishNotices(tx,people.map(p=>p.userId),input.kind==='announcement'?'chat.announcement':input.kind==='poll'?'chat.poll':'chat.message',{company:member.company.name,person:member.name,body:input.kind==='poll'?meeting!.title:input.text.slice(0,120),href:'#group/'+id},user.id);
   return messageView(m,user.id);
  });
 }
 async addMember(user:Account,id:string,raw:unknown){
  const input=parse(addMemberSchema,raw),key=nameKey(input.name);
  return this.db.$transaction(async tx=>{
   await this.lockCompany(tx,id);await this.owner(tx,user,id);
   if(await tx.companyMember.findUnique({where:{companyId_nameKey:{companyId:id,nameKey:key}}}))throw new ConflictException('Участник с таким именем уже есть в компании.');
   if(await tx.companyMember.count({where:{companyId:id}})>=51)throw new BadRequestException('В компании уже 50 гостей.');
   let meeting:null|{id:string;slots:{endAt:Date;startAt:Date}[]}=null;
   if(input.meetingId){
    await tx.$queryRaw`SELECT id FROM "Meeting" WHERE id=${input.meetingId}::uuid AND "companyId"=${id}::uuid FOR UPDATE`;
    const current=await tx.meeting.findFirst({where:{id:input.meetingId,companyId:id,ownerId:user.id,deletedAt:null},include:{slots:true,_count:{select:{participants:true}}}});
    if(!current)throw missing();
    if(current.confirmedSlotId||!current.slots.some(s=>s.startAt>new Date()))throw new ConflictException('Голосование уже закрыто. Обновите страницу.');
    if(current._count.participants>=51)throw new BadRequestException('В этой встрече уже 50 гостей.');
    if(await tx.meetingParticipant.findUnique({where:{meetingId_nameKey:{meetingId:current.id,nameKey:key}}}))throw new ConflictException('Участник с таким именем уже есть во встрече.');
    meeting=current;
   }
   const joinId=randomUUID(),joinExpiresAt=new Date(Date.now()+7*86400000);
   const member=await tx.companyMember.create({data:{companyId:id,name:input.name,nameKey:key,role:MemberRole.MEMBER,joinId,joinExpiresAt}});
   if(meeting){
    const expiresAt=new Date(Math.max(Date.now()+7*86400000,...meeting.slots.map(s=>s.endAt.getTime()+7*86400000)));
    await tx.meetingParticipant.create({data:{meetingId:meeting.id,companyMemberId:member.id,name:member.name,nameKey:key,role:ParticipantRole.GUEST,invite:{create:{expiresAt}}}});
    await tx.meeting.update({where:{id:meeting.id},data:{updatedAt:new Date()}});
   }
   return {memberId:member.id,name:member.name,token:joinId+'.'+sig(joinId),expiresAt:joinExpiresAt.toISOString(),meetingId:meeting?.id||null};
  },{timeout:15000});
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
 async issueShared(user:Account,id:string,raw:unknown){
  const {rotate}=parse(shareSchema,raw);
  return this.db.$transaction(async tx=>{
   await this.lockCompany(tx,id);const {company}=await this.owner(tx,user,id);
   const reuse=!rotate&&company.sharedJoinId&&company.sharedJoinExpiresAt&&company.sharedJoinExpiresAt>new Date();
   const joinId=reuse?company.sharedJoinId!:randomUUID(),expiresAt=reuse?company.sharedJoinExpiresAt!:new Date(Date.now()+7*86400000);
   if(!reuse)await tx.company.update({where:{id},data:{sharedJoinId:joinId,sharedJoinExpiresAt:expiresAt}});
   return {token:'c_'+joinId+'.'+sig(joinId,true),expiresAt:expiresAt.toISOString()};
  });
 }
 private async joinShared(user:Account,token:string){
  const id=tokenId(token,true);
  return this.db.$transaction(async tx=>{
   const initial=await tx.company.findUnique({where:{sharedJoinId:id}});if(!initial)throw invalid();
   await this.lockCompany(tx,initial.id);
   const company=await tx.company.findUnique({where:{sharedJoinId:id}});
   if(!company||!company.sharedJoinExpiresAt||company.sharedJoinExpiresAt<=new Date())throw invalid();
   if(await tx.companyMember.findUnique({where:{companyId_userId:{companyId:company.id,userId:user.id}}}))return {companyId:company.id};
   if(await tx.companyMember.count({where:{companyId:company.id}})>=51)throw new BadRequestException('В компании уже 50 гостей.');
   await tx.$queryRaw`SELECT id FROM "Meeting" WHERE "companyId"=${company.id}::uuid ORDER BY id FOR UPDATE`;
   const meetings=await tx.meeting.findMany({where:{companyId:company.id,deletedAt:null,confirmedSlotId:null,slots:{some:{startAt:{gt:new Date()}}}},include:{participants:true}});
   // Never claim an existing named seat. Make a unique display name for a new account.
   const used=new Set((await tx.companyMember.findMany({where:{companyId:company.id},select:{nameKey:true}})).map(p=>p.nameKey));
   for(const meeting of meetings)for(const person of meeting.participants)used.add(person.nameKey);
   let display=user.name,number=2;while(used.has(nameKey(display))){const suffix=' ('+(number++)+')';display=user.name.slice(0,40-suffix.length)+suffix;}
   const member=await tx.companyMember.create({data:{companyId:company.id,userId:user.id,name:display,nameKey:nameKey(display),role:MemberRole.MEMBER}});
   for(const meeting of meetings){
    if(meeting.participants.length>=51)continue;
    await tx.meetingParticipant.create({data:{meetingId:meeting.id,companyMemberId:member.id,userId:user.id,name:display,nameKey:member.nameKey,role:ParticipantRole.GUEST}});
    await tx.meeting.update({where:{id:meeting.id},data:{updatedAt:new Date()}});
   }
   await publishNotices(tx,[company.ownerId],'company.joined',{company:company.name,person:display,href:'#group/'+company.id},user.id);
   return {companyId:company.id};
  },{timeout:15000});
 }
 async preview(raw:unknown){
  const token=parse(joinSchema,raw).token;
  if(token.startsWith('c_')){const id=tokenId(token,true),company=await this.db.company.findUnique({where:{sharedJoinId:id}});if(!company||!company.sharedJoinExpiresAt||company.sharedJoinExpiresAt<=new Date())throw invalid();return {company:company.name,shared:true};}
  const id=tokenId(token);
  const member=await this.db.companyMember.findUnique({where:{joinId:id},include:{company:true}});
  if(!member||member.userId||!member.joinExpiresAt||member.joinExpiresAt<=new Date())throw invalid();
  return {company:member.company.name,name:member.name};
 }
 async join(user:Account,raw:unknown){
  const token=parse(joinSchema,raw).token;if(token.startsWith('c_'))return this.joinShared(user,token);
  const id=tokenId(token);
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
   await this.lockCompany(tx,id);const owner=await this.owner(tx,user,id);
   const m=await tx.companyMember.findFirst({where:{id:memberId,companyId:id,role:MemberRole.MEMBER}});if(!m)throw missing();if(!m.userId)throw new ConflictException('Участник ещё не подключён к чату.');
   await tx.$queryRaw`SELECT id FROM "Meeting" WHERE "companyId"=${id}::uuid ORDER BY id FOR UPDATE`;
   await tx.companyMember.update({where:{id:m.id},data:{userId:null,joinId:null,joinExpiresAt:null}});
   // A removed member must not be able to rejoin using the old shared link.
   await tx.company.update({where:{id},data:{sharedJoinId:null,sharedJoinExpiresAt:null}});
   await tx.meetingAccessRequest.updateMany({where:{participant:{companyMemberId:m.id},decision:{in:["pending","approved"]}},data:{decision:"declined"}});
   await tx.meetingParticipant.updateMany({where:{companyMemberId:m.id,meeting:{deletedAt:null,confirmedSlotId:null}},data:{userId:null,claimHash:null}});
   // The next account must not inherit the previous person's opt-in preferences.
   await tx.vote.updateMany({where:{participant:{companyMemberId:m.id},remember:true},data:{remember:false}});
   const participants=await tx.meetingParticipant.findMany({where:{companyMemberId:m.id,meeting:{deletedAt:null,confirmedSlotId:null}},include:{meeting:{include:{slots:true}}}});
   for(const p of participants){
    const expiresAt=new Date(Math.max(Date.now()+7*86400000,...p.meeting.slots.map(s=>s.endAt.getTime()+7*86400000)));
    await tx.guestInvite.upsert({where:{participantId:p.id},create:{participantId:p.id,expiresAt},update:{id:randomUUID(),expiresAt,revokedAt:null}});
   }
   await publishNotices(tx,[m.userId],'company.disconnected',{company:owner.company.name,href:'#groups'});
   return {ok:true};
  },{timeout:15000})
 }
 async remove(user:Account,id:string){
  return this.db.$transaction(async tx=>{
   await this.lockCompany(tx,id);await this.owner(tx,user,id);
   // Match the lock order of member disconnect/join and meeting mutations.
   await tx.$queryRaw`SELECT id FROM "Meeting" WHERE "companyId"=${id}::uuid ORDER BY id FOR UPDATE`;
   // Never turn a previously disconnected account into a standalone participant.
   // Preserve the vote history, but detach stale personal identities.
   await tx.$executeRaw`UPDATE "MeetingParticipant" p SET "userId"=NULL,"claimHash"=NULL FROM "CompanyMember" cm WHERE p."companyMemberId"=cm.id AND cm."companyId"=${id}::uuid AND p."userId" IS NOT NULL AND p."userId" IS DISTINCT FROM cm."userId"`;
   // Detach all meetings and member references before deleting the company.
   await tx.vote.updateMany({where:{participant:{companyMember:{companyId:id}},remember:true},data:{remember:false}});
   await tx.meetingParticipant.updateMany({where:{companyMember:{companyId:id}},data:{companyMemberId:null}});
   await tx.meeting.updateMany({where:{companyId:id},data:{companyId:null}});
   // The author FK intentionally restricts deletion, so remove chat first.
   await tx.companyMessage.deleteMany({where:{companyId:id}});
   await tx.company.delete({where:{id}});
   return {ok:true};
  },{timeout:15000});
 }
 async avatar(user:Account,raw:unknown){const input=parse(avatarSchema,raw);return safeUser(await this.db.user.update({where:{id:user.id},data:{avatarId:input.avatarId},include:accountInclude}))}
 async profile(user:Account,raw:unknown){const input=parse(profileSchema,raw);return safeUser(await this.db.user.update({where:{id:user.id},data:{bio:input.bio,platforms:[...new Set(input.platforms)]},include:accountInclude}))}
 async notifications(user:Account,before?:string){
  return this.db.$transaction(async tx=>{
   const cursor=before?await tx.notification.findFirst({where:{id:parse(uuid,before),recipientId:user.id}}):null;
   if(before&&!cursor)throw new BadRequestException('Уведомление не найдено.');
   const rows=await tx.notification.findMany({where:{recipientId:user.id,...(cursor?{OR:[{createdAt:{lt:cursor.createdAt}},{createdAt:cursor.createdAt,id:{lt:cursor.id}}]}:{})},orderBy:[{createdAt:'desc'},{id:'desc'}],take:61});
   const unread=await tx.notification.count({where:{recipientId:user.id,readAt:null}});
   // Unread announcements are surfaced even when ordinary chat traffic pushed
   // them outside the newest 60 cards. History itself retains chronological order.
   const important=before?[]:await tx.notification.findMany({where:{recipientId:user.id,readAt:null,kind:'chat.announcement'},orderBy:[{createdAt:'desc'},{id:'desc'}],take:20});
   const view=(n:typeof rows[number])=>({id:n.id,kind:n.kind,payload:n.payload,at:n.createdAt.toISOString(),read:!!n.readAt});
   return {unread,hasMore:rows.length>60,items:rows.slice(0,60).map(view),important:important.map(view)};
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 }
 async read(user:Account,raw:unknown){const input=parse(readSchema,raw);await this.db.notification.updateMany({where:{recipientId:user.id,readAt:null,...(input.all?{}:{id:{in:input.ids}})},data:{readAt:new Date()}});return this.notifications(user)}
}
@Controller()
class CompaniesController{
 constructor(private service:CompaniesService,private auth:AuthService){}
 @Delete('companies/:id') async remove(@Req() req:Request,@Param('id') id:string){return this.service.remove(await this.auth.require(req),parse(uuid,id))}
 @Get('companies/:id/chat') async history(@Req() req:Request,@Param('id') id:string,@Query('before') before?:string,@Query('after') after?:string){return this.service.history(await this.auth.require(req),parse(uuid,id),before,after)}
 @Post('companies/:id/chat') async send(@Req() req:Request,@Param('id') id:string,@Body() raw:unknown){return this.service.send(await this.auth.require(req),parse(uuid,id),raw)}
 @Post('companies/:id/share') async share(@Req() req:Request,@Param('id') id:string,@Body() raw:unknown){return this.service.issueShared(await this.auth.require(req),parse(uuid,id),raw)}
 @Post('companies/:id/members') async addMember(@Req() req:Request,@Param('id') id:string,@Body() raw:unknown){return this.service.addMember(await this.auth.require(req),parse(uuid,id),raw)}
 @Post('companies/:id/members/:memberId/invite') async invite(@Req() req:Request,@Param('id') id:string,@Param('memberId') mid:string){return this.service.issue(await this.auth.require(req),parse(uuid,id),parse(uuid,mid))}
 @Post('companies/:id/members/:memberId/disconnect') async disconnect(@Req() req:Request,@Param('id') id:string,@Param('memberId') mid:string){return this.service.disconnect(await this.auth.require(req),parse(uuid,id),parse(uuid,mid))}
 @Post('companies/join/preview') async preview(@Body() raw:unknown){return this.service.preview(raw)}
 @Post('companies/join') async join(@Req() req:Request,@Body() raw:unknown){return this.service.join(await this.auth.require(req),raw)}
 @Put('profile/avatar') async avatar(@Req() req:Request,@Body() raw:unknown){return {user:await this.service.avatar(await this.auth.require(req),raw)}}
 @Put('profile') async profile(@Req() req:Request,@Body() raw:unknown){return {user:await this.service.profile(await this.auth.require(req),raw)}}
 @Get('notifications') async notices(@Req() req:Request,@Query('before') before?:string){return this.service.notifications(await this.auth.require(req),before)}
 @Post('notifications/read') async read(@Req() req:Request,@Body() raw:unknown){return this.service.read(await this.auth.require(req),raw)}
}
@Module({imports:[AuthModule],providers:[CompaniesService],controllers:[CompaniesController]})
export class CompaniesModule{}
