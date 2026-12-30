import { BadRequestException, Body, ConflictException, ForbiddenException, Controller, Delete, Get, Injectable, Module, NotFoundException, Param, Post, Put, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { Prisma, ParticipantRole, MemberRole } from '@prisma/client';
import { DateTime } from 'luxon';
import { createHmac, createHash, timingSafeEqual, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AuthModule, AuthService, Account } from './auth.module';
import { PrismaService } from './prisma.service';
import { name, nameKey, parse, uuid } from './validation';
import {publishNotices} from './notices';
import {companyIdentityTag} from './identity-tag';
import {hasVerifiedIdentity} from './verified-identity';
import {requireMini} from './telegram-mini';

const listInclude = { company:true, slots:{orderBy:{startAt:'asc' as const}}, participants:{include:{vote:{include:{choices:true}},invite:true,accessRequests:{where:{decision:"pending"},include:{user:{select:{name:true,email:true,identities:{where:{verifiedAt:{not:null}},select:{provider:true,displayName:true,username:true}}}}},orderBy:{createdAt:"asc" as const}}},orderBy:{role:'desc' as const}} } satisfies Prisma.MeetingInclude;
type Meeting = Prisma.MeetingGetPayload<{include:typeof listInclude}>;
type Tx=Prisma.TransactionClient;
const createSchema=z.object({
  title:z.string().trim().min(1,'Введите название встречи.').max(100),
  group:z.string().trim().max(60).optional().default(''),
  groupId:uuid.nullish(),note:z.string().trim().max(300).optional().default(''),
  guests:z.array(name).max(50).default([]),
  zone:z.string().min(1).max(70),
  identityRequired:z.boolean().optional().default(false),
  openJoin:z.boolean().optional().default(false),
  slots:z.array(z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),start:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),end:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)})).min(1).max(12)
});
const voteSchema=z.object({choices:z.array(uuid).max(12),remember:z.boolean().optional().default(false)});
const confirmSchema=z.object({slotId:uuid,allowPartial:z.boolean().optional().default(false)});
const noMeeting=()=>new NotFoundException('Встреча не найдена.');
const noInvite=()=>new NotFoundException('Приглашение недействительно или истекло.');
function expired(m:Meeting,now=Date.now()){
  return !m.confirmedSlotId&&!m.slots.some(s=>s.startAt.getTime()>now);
}
function requireUpcoming(m:Meeting,now=Date.now()){
  if(expired(m,now))throw new ConflictException('Все варианты времени прошли. Голосование закрыто.');
}

function validateSlots(input:z.infer<typeof createSchema>){
  const check=DateTime.now().setZone(input.zone);
  if(!check.isValid)throw new BadRequestException('Некорректный часовой пояс.');
  const seen=new Set<string>();
  const slots=input.slots.map(s=>{
    const start=DateTime.fromISO(s.date+'T'+s.start,{zone:input.zone});
    const end=DateTime.fromISO(s.date+'T'+s.end,{zone:input.zone});
    if(!start.isValid||!end.isValid||start.toFormat('yyyy-MM-dd HH:mm')!==s.date+' '+s.start||end.toFormat('yyyy-MM-dd HH:mm')!==s.date+' '+s.end||start.getPossibleOffsets().length!==1||end.getPossibleOffsets().length!==1||end<=start||start<=check)
      throw new BadRequestException('Укажите корректные будущие часы без неоднозначного перехода времени.');
    const key=start.toMillis()+'|'+end.toMillis();
    if(seen.has(key))throw new BadRequestException('Одинаковые варианты времени не нужны.');seen.add(key);
    return {localDate:s.date,localStart:s.start,localEnd:s.end,startAt:start.toUTC().toJSDate(),endAt:end.toUTC().toJSDate()};
  });
  return slots.sort((a,b)=>a.startAt.getTime()-b.startAt.getTime());
}
function slotView(s:{id:string;localDate:string;localStart:string;localEnd:string;startAt:Date;endAt:Date}){
  return {id:s.id,date:s.localDate,start:s.localStart,end:s.localEnd,startAt:s.startAt.toISOString(),endAt:s.endAt.toISOString()};
}
function rank(m:Meeting){
  const answered=m.participants.filter(p=>p.vote).length,total=m.participants.length;
  const slots=m.slots.map(s=>({id:s.id,count:m.participants.filter(p=>p.vote?.choices.some(c=>c.slotId===s.id)).length}));
  return {answered,total,complete:answered===total,slots};
}
function signature(id:string,domain='ritm-guest-v1:'){
 const key=process.env.INVITE_SECRET;
 if(!key||key.length<32)throw Error('INVITE_SECRET must contain at least 32 characters');
 return createHmac('sha256',key).update(domain+id).digest('base64url');
}
const tokenFor=(id:string)=>id+'.'+signature(id);
function inviteId(token:string|undefined,domain='ritm-guest-v1:'){
 if(!token)throw noInvite();const [id,sig,...rest]=token.split('.');
 if(rest.length||!uuid.safeParse(id).success||!sig||!/^[A-Za-z0-9_-]{43}$/.test(sig))throw noInvite();
 const expected=signature(id,domain);if(!timingSafeEqual(Buffer.from(sig),Buffer.from(expected)))throw noInvite();return id;
}
const SHARE_DOMAIN='ritm-share-v1:';
const shareTokenFor=(id:string)=>id+'.'+signature(id,SHARE_DOMAIN);
// Telegram start parameters and Discord commands can carry this same compact,
// domain-separated, 132-bit signed shared invitation. Rotation revokes it.
function botInviteFor(id:string){return 'j_'+id.replace(/-/g,'')+'_'+signature(id,'ritm-bot-share-v1:').slice(0,22);}
function botInviteId(code:string){
 const match=/^j_([a-f0-9]{32})_([A-Za-z0-9_-]{22})$/.exec(code);if(!match)throw noInvite();
 const raw=match[1],id=raw.slice(0,8)+'-'+raw.slice(8,12)+'-'+raw.slice(12,16)+'-'+raw.slice(16,20)+'-'+raw.slice(20);
 if(!timingSafeEqual(Buffer.from(botInviteFor(id)),Buffer.from(code)))throw noInvite();return id;
}
const requiresIdentity=()=>new ForbiddenException('Для этой встречи подключите подтверждённый Telegram или Discord.');

const claimSchema=z.object({participantId:uuid});
const resetSchema=z.object({clearResponse:z.literal(true)});
function shareToken(req:Request){const value=req.headers.authorization;return typeof value==='string'&&value.startsWith('Share ')?value.slice(6):undefined}
function browserKey(req:Request){const key=req.headers['x-ritm-claim'];if(typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key))throw new BadRequestException('Не удалось сохранить личность гостя в браузере.');return key}
function hashClaim(meetingId:string,key:string){return createHash('sha256').update('ritm-claim-v1:'+meetingId+':'+key).digest('hex')}
const activeInvite=(p:Meeting['participants'][number])=>!!(!p.userId&&p.invite&&!p.invite.revokedAt&&p.invite.expiresAt>new Date());
function guestToken(req:Request){const value=req.headers.authorization;return typeof value==='string'&&value.startsWith('Guest ')?value.slice(6):undefined}
@Injectable()
export class MeetingsService {
 constructor(private readonly db:PrismaService){}
 private ownerView(m:Meeting){
   const host=m.participants.find(p=>p.role===ParticipantRole.HOST)!;
   const participants=[host,...m.participants.filter(p=>p.id!==host.id)];
   const votes:Record<string,string[]>={},recurring:Record<string,boolean>={};
   for(const p of participants)if(p.vote){votes[p.id]=p.vote.choices.map(c=>c.slotId);if(p.role===ParticipantRole.GUEST)recurring[p.id]=p.vote.remember}
   return {
    id:m.id,title:m.title,expired:expired(m),host:host.name,hostId:host.id,group:m.company?.name||'',groupId:m.companyId,note:m.note,zone:m.zone,identityRequired:m.identityRequired,openJoin:m.openJoin,
    participants:participants.map(p=>({id:p.id,name:p.name,companyMemberId:p.companyMemberId,claimed:!!p.claimHash,registered:!!p.userId})),slots:m.slots.map(slotView),createdAt:m.createdAt.toISOString(),votes,recurring,suggestions:{},
    confirmed:m.confirmedSlotId&&m.confirmedAt?{slotId:m.confirmedSlotId,at:m.confirmedAt.toISOString()}:null,
    shareToken:m.openJoin||participants.some(p=>p.role===ParticipantRole.GUEST&&(activeInvite(p)||p.userId))?shareTokenFor(m.sharedInviteId):null,
    botInvite:botInviteFor(m.sharedInviteId),
    accessRequests:participants.filter(p=>!p.userId).flatMap(p=>p.accessRequests.map(q=>({id:q.id,participantName:p.name,accountName:q.user.name,email:q.user.email,identities:q.user.identities}))),
    invites:m.identityRequired?[]:participants.filter(activeInvite).map(p=>({participantId:p.id,name:p.name,claimed:!!p.claimHash,token:tokenFor(p.invite!.id),expiresAt:p.invite!.expiresAt.toISOString()}))
   };
 }
 private async ownerMeeting(tx:Tx,ownerId:string,id:string){
   const m=await tx.meeting.findFirst({where:{id,ownerId,deletedAt:null},include:listInclude});
   if(!m)throw noMeeting();return m;
 }
 private async lock(tx:Tx,id:string,ownerId?:string){
   // Serializes voting, confirmation, and deletion of the same meeting.
   await tx.$queryRaw(ownerId?Prisma.sql`SELECT id FROM "Meeting" WHERE id = ${id}::uuid AND "ownerId" = ${ownerId}::uuid FOR UPDATE`:Prisma.sql`SELECT id FROM "Meeting" WHERE id = ${id}::uuid FOR UPDATE`);
 }
 private async memberView(m:Meeting,user:Account,tx:Tx=this.db){
   const p=m.participants.find(p=>p.userId===user.id),host=m.participants.find(p=>p.role===ParticipantRole.HOST)!;
   const own=p?await this.guestView(m,p,tx):null;
   return {id:m.id,memberOnly:true,expired:expired(m),title:m.title,host:host.name,group:m.company?.name||'',groupId:m.companyId,note:m.note,zone:m.zone,identityRequired:m.identityRequired,canVote:!!p&&!m.confirmedSlotId&&!expired(m)&&(!m.identityRequired||user.verifiedPlatforms.length>0),
     participantName:p?.name||null,slots:m.slots.map(slotView),createdAt:m.createdAt.toISOString(),aggregate:rank(m),myParticipantId:p?.id||null,answered:!!p?.vote,
     choices:own?.choices||[],remember:own?.remember||false,suggested:own?.suggested||false,
     confirmed:m.confirmedSlotId&&m.confirmedAt?{slotId:m.confirmedSlotId,at:m.confirmedAt.toISOString()}:null};
 }
 async workspace(user:Account){
  return this.db.$transaction(async tx=>{
   const companies=await tx.company.findMany({where:{OR:[{ownerId:user.id},{members:{some:{userId:user.id}}}]},include:{members:{include:{user:{select:{bio:true,platforms:true,avatarId:true,identities:{where:{verifiedAt:{not:null}},select:{provider:true}}}}},orderBy:[{createdAt:'asc'},{id:'asc'}]}},orderBy:{createdAt:'desc'}});
   const records=await tx.meeting.findMany({where:{deletedAt:null,OR:[{ownerId:user.id},{companyId:{in:companies.map(g=>g.id)}},{companyId:null,participants:{some:{userId:user.id}}}]},include:listInclude,orderBy:{createdAt:'desc'}});
   const own=records.filter(m=>m.ownerId===user.id).map(m=>this.ownerView(m));
   const counts=await tx.$queryRaw<{meetingId:string,count:number}[]>`
     SELECT p."meetingId", COUNT(*)::int AS count
     FROM "MeetingParticipant" p JOIN "MeetingMessage" msg ON msg."meetingId"=p."meetingId"
     WHERE p."userId"=${user.id}::uuid AND msg.id>p."chatReadThrough" AND msg."participantId"<>p.id
     GROUP BY p."meetingId"`;
   const unread=new Map(counts.map(row=>[row.meetingId,row.count]));
   const meetings=await Promise.all(records.map(async m=>{
     const owner=m.ownerId===user.id;
     const view=owner?this.ownerView(m):await this.memberView(m,user,tx);
     const allowed=owner||(!m.identityRequired||user.verifiedPlatforms.length>0);
     return {...view,chatUnread:allowed?unread.get(m.id)||0:0};
   }));
   const groups=companies.map(g=>{
    const groupMeetings=meetings.filter(m=>m.groupId===g.id),latest=groupMeetings.find(m=>m.confirmed)||groupMeetings[0],isOwner=g.ownerId===user.id;
    const preferences:Record<string,string[]>={};
    if(isOwner)for(const m of [...own.filter(m=>m.groupId===g.id)].reverse())for(const p of m.participants)if(m.recurring[p.id]!==undefined){
      const key='name:'+p.name.toLowerCase();
      if(m.recurring[p.id])preferences[key]=m.slots.filter(s=>m.votes[p.id]?.includes(s.id)).map(s=>new Date(s.date+'T12:00:00Z').getUTCDay()+'|'+s.start+'|'+s.end);
      else delete preferences[key];
    }
    return {id:g.id,name:g.name,host:g.members.find(p=>p.role===MemberRole.OWNER)?.name||user.name,guests:g.members.filter(p=>p.role!==MemberRole.OWNER).map(p=>p.name),
      role:isOwner?'owner':'member',memberId:g.members.find(p=>p.userId===user.id)?.id,members:g.members.map(p=>({id:p.id,name:p.name,role:p.role.toLowerCase(),joined:!!p.userId,identity:companyIdentityTag(g.id,p.userId),invitePending:isOwner&&!!p.joinId&&!!p.joinExpiresAt&&p.joinExpiresAt>new Date(),platforms:p.user?.platforms||[],verifiedPlatforms:p.user?.identities.map(i=>i.provider)||[],bio:p.user?.bio||'',avatarId:p.user?.avatarId||null})),
      meetingIds:[...groupMeetings].reverse().map(m=>m.id),template:latest?.slots.map(s=>({date:s.date,start:s.start,end:s.end,preferred:s.id===latest.confirmed?.slotId}))||[],lastTitle:latest?.title,preferences};
   });
   return {accountId:user.id,meetings,groups,guestVotes:{},readOnly:false};
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:15000});
 }
 async create(user:Account,raw:unknown){
  const input=parse(createSchema,raw),slots=validateSlots(input);
  if(!input.groupId&&!input.group&&!input.guests.length&&!input.openJoin)throw new BadRequestException('Добавьте хотя бы одного гостя.');
  const people=[user.name,...input.guests],keys=people.map(nameKey);
  if(new Set(keys).size!==keys.length)throw new BadRequestException('Имена участников должны отличаться.');
  return this.db.$transaction(async tx=>{
    let companyId:string|null=null,memberIds=new Map<string,{id:string;userId:string|null}>();
    if(input.groupId){
      const company=await tx.company.findFirst({where:{id:input.groupId,ownerId:user.id}});
      if(!company)throw new NotFoundException('Компания не найдена.');companyId=company.id;
    }else if(input.group){
      // Prisma can emulate a compound-key upsert with SELECT + INSERT when the
      // update is empty. Concurrent first creation of a company then races
      // and the loser gets P2002. Native PostgreSQL upsert is one atomic
      // statement; its conflicting-row lock follows the existing order
      // (Company before members/meetings), without locking unrelated groups.
      const groupKey=nameKey(input.group);
      const [company]=await tx.$queryRaw<{id:string}[]>`
        INSERT INTO "Company" ("id","ownerId","name","nameKey")
        VALUES (${randomUUID()}::uuid,${user.id}::uuid,${input.group},${groupKey})
        ON CONFLICT ("ownerId","nameKey") DO UPDATE SET "nameKey"=EXCLUDED."nameKey"
        RETURNING "id"`;
      companyId=company.id;
    }
    if(companyId){const locked=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "Company" WHERE id=${companyId}::uuid FOR UPDATE`;if(!locked.length)throw new NotFoundException('Компания больше не существует.');}
    if(companyId){
      // Another meeting may have added people while we waited for the company lock.
      const members=await tx.companyMember.findMany({where:{companyId,role:MemberRole.MEMBER},select:{nameKey:true,name:true}});
      // An empty roster from the company flow means use the current company members.
      if(!input.guests.length)for(const member of members){if(!keys.includes(member.nameKey)){people.push(member.name);keys.push(member.nameKey);}}
      const existing=new Set(members.map(member=>member.nameKey));
      const added=keys.slice(1).filter(key=>!existing.has(key));
      if(added.length&&members.length+added.length>50)throw new BadRequestException('В компании может быть не больше 50 гостей. Уберите новые имена или создайте другую компанию.');
    }
    if(companyId)for(let i=0;i<people.length;i++){
      const member=await tx.companyMember.upsert({where:{companyId_nameKey:{companyId,nameKey:keys[i]}},create:{companyId,name:people[i],nameKey:keys[i],role:i===0?MemberRole.OWNER:MemberRole.MEMBER,userId:i===0?user.id:null},update:i===0?{role:MemberRole.OWNER,userId:user.id}:{}});
      memberIds.set(keys[i],{id:member.id,userId:member.userId});
    }
    const meeting=await tx.meeting.create({data:{ownerId:user.id,companyId,title:input.title,note:input.note,zone:input.zone,identityRequired:input.identityRequired,openJoin:input.openJoin&&!companyId&&!input.guests.length,
      slots:{create:slots},participants:{create:people.map((p,i)=>({name:p,nameKey:keys[i],role:i===0?ParticipantRole.HOST:ParticipantRole.GUEST,userId:i===0?user.id:memberIds.get(keys[i])?.userId||null,companyMemberId:memberIds.get(keys[i])?.id}))}},include:listInclude});
    const host=meeting.participants.find(p=>p.role===ParticipantRole.HOST)!;
    await tx.vote.create({data:{participantId:host.id,choices:{create:meeting.slots.map(s=>({slotId:s.id}))}}});
    const expiresAt=new Date(Math.max(Date.now()+7*86400000,...slots.map(s=>s.endAt.getTime()+7*86400000)));
    const anonymous=meeting.participants.filter(p=>p.role===ParticipantRole.GUEST&&!p.userId);
    if(anonymous.length)await tx.guestInvite.createMany({data:anonymous.map(p=>({participantId:p.id,expiresAt}))});
    await publishNotices(tx,meeting.participants.map(p=>p.userId),'meeting.created',{meeting:meeting.title,total:meeting.participants.length,href:'#results/'+meeting.id},user.id);
    return this.ownerView(await this.ownerMeeting(tx,user.id,meeting.id));
  },{timeout:15000});
 }
 private async replaceVote(tx:Tx,m:Meeting,participantId:string,raw:unknown){
   const input=parse(voteSchema,raw);
   if(m.confirmedSlotId)throw new ConflictException('Встреча уже подтверждена.');
   const person=m.participants.find(p=>p.id===participantId);
   if(!person)throw noMeeting();
   const now=Date.now();
   requireUpcoming(m,now);
   const selected=new Set(input.choices);
   if(input.choices.some(id=>!m.slots.some(s=>s.id===id)))throw new BadRequestException('Ответ не соответствует вариантам этой встречи.');
   // A client sending only editable slots must not erase the historical vote.
   for(const slot of m.slots){
     if(slot.startAt.getTime()>now)continue;
     if(person.vote?.choices.some(c=>c.slotId===slot.id))selected.add(slot.id);
     else if(selected.has(slot.id))throw new ConflictException('Время начала уже прошло. Обновите варианты и повторите голосование.');
   }
   const choices=[...selected];
   const oldChoices=person.vote?.choices.map(c=>c.slotId).sort().join('|');
   const changed=!person.vote||oldChoices!==[...choices].sort().join('|');
   const v=await tx.vote.upsert({where:{participantId},create:{participantId,remember:input.remember},update:{remember:input.remember}});
   await tx.voteChoice.deleteMany({where:{voteId:v.id}});
   if(choices.length)await tx.voteChoice.createMany({data:choices.map(slotId=>({voteId:v.id,slotId}))});
   await tx.meeting.update({where:{id:m.id},data:{updatedAt:new Date()}});
   if(person.role===ParticipantRole.GUEST&&changed){
    const answered=m.participants.filter(p=>p.vote||p.id===participantId).length;
    await publishNotices(tx,[m.ownerId],'vote.received',{meeting:m.title,person:person.name,answered,total:m.participants.length,updated:!!person.vote,href:'#results/'+m.id});
   }
 }
 async ownerVote(user:Account,id:string,raw:unknown){
   return this.db.$transaction(async tx=>{await this.lock(tx,id,user.id);const m=await this.ownerMeeting(tx,user.id,id),host=m.participants.find(p=>p.role===ParticipantRole.HOST)!;await this.replaceVote(tx,m,host.id,raw);return this.ownerView(await this.ownerMeeting(tx,user.id,id))});
 }
 async memberVote(user:Account,id:string,raw:unknown){
  return this.db.$transaction(async tx=>{
   await this.lock(tx,id);
   const m=await tx.meeting.findFirst({where:{id,deletedAt:null,OR:[{company:{members:{some:{userId:user.id}}}},{companyId:null,participants:{some:{userId:user.id}}}]},include:listInclude});
   const p=m?.participants.find(p=>p.userId===user.id&&p.role===ParticipantRole.GUEST);
   if(!m||!p)throw noMeeting();if(m.identityRequired&&!await hasVerifiedIdentity(tx,user.id))throw requiresIdentity();await this.replaceVote(tx,m,p.id,raw);
   return this.memberView((await tx.meeting.findUnique({where:{id},include:listInclude}))!,user,tx);
  })
 }
 async confirm(user:Account,id:string,raw:unknown){
   const input=parse(confirmSchema,raw);
   return this.db.$transaction(async tx=>{
    await this.lock(tx,id,user.id);const m=await this.ownerMeeting(tx,user.id,id);
    if(m.confirmedSlotId)throw new ConflictException('Встреча уже подтверждена.');
    const r=rank(m),slot=r.slots.find(s=>s.id===input.slotId);
    const scheduled=m.slots.find(s=>s.id===input.slotId);if(scheduled&&scheduled.startAt.getTime()<=Date.now())throw new ConflictException('Это время уже прошло. Выберите будущее окно или создайте новую встречу.');
    if(r.total<2)throw new ConflictException('Сначала пригласите хотя бы одного участника.');
    if(!r.complete)throw new ConflictException('Сначала дождитесь всех ответов.');
    if(!slot||!slot.count)throw new BadRequestException('Этот вариант никому не подходит.');
    if(slot.count!==r.total&&!input.allowPartial)throw new ConflictException('Не все участники свободны. Подтвердите частичный вариант явно.');
    await tx.meeting.update({where:{id},data:{confirmedSlotId:slot.id,confirmedAt:new Date()}});
    await publishNotices(tx,m.participants.map(p=>p.userId),'meeting.confirmed',{meeting:m.title,when:DateTime.fromISO(scheduled!.localDate).setLocale('ru').toFormat('ccc, d MMMM')+' · '+scheduled!.localStart+'–'+scheduled!.localEnd,href:'#results/'+id},user.id);
    return this.ownerView(await this.ownerMeeting(tx,user.id,id));
   });
 }
 async remove(user:Account,id:string){
   await this.db.$transaction(async tx=>{await this.lock(tx,id,user.id);const m=await this.ownerMeeting(tx,user.id,id);await tx.meeting.update({where:{id},data:{deletedAt:new Date()}});await publishNotices(tx,m.participants.map(p=>p.userId),'meeting.cancelled',{meeting:m.title,href:'#meetings'},user.id)});return {ok:true};
 }
 async rotateInvite(user:Account,meetingId:string,participantId:string){
   return this.db.$transaction(async tx=>{
    await this.lock(tx,meetingId,user.id);const m=await this.ownerMeeting(tx,user.id,meetingId);
    if(m.confirmedSlotId)throw new ConflictException('Встреча уже подтверждена.');
    const p=m.participants.find(p=>p.id===participantId&&p.role===ParticipantRole.GUEST);
    if(!p||p.userId)throw noMeeting();
    const expiresAt=new Date(Math.max(Date.now()+7*86400000,...m.slots.map(s=>s.endAt.getTime()+7*86400000)));
    await tx.guestInvite.upsert({where:{participantId},create:{participantId,expiresAt},update:{id:randomUUID(),expiresAt,revokedAt:null}});
    // Explicitly reissuing a personal invitation reopens declined requests.
    await tx.meetingAccessRequest.deleteMany({where:{participantId,decision:"declined"}});
    return this.ownerView(await this.ownerMeeting(tx,user.id,meetingId));
   });
 }
 async rotateShare(user:Account,id:string){
   return this.db.$transaction(async tx=>{
     await this.lock(tx,id,user.id);const m=await this.ownerMeeting(tx,user.id,id);
     if(m.confirmedSlotId)throw new ConflictException('Встреча уже подтверждена.');
     await tx.meeting.update({where:{id},data:{sharedInviteId:randomUUID()}});
     return this.ownerView(await this.ownerMeeting(tx,user.id,id));
   });
 }
 async resetParticipant(user:Account,id:string,participantId:string,raw:unknown){
   parse(resetSchema,raw);
   return this.db.$transaction(async tx=>{
     await this.lock(tx,id,user.id);const m=await this.ownerMeeting(tx,user.id,id);
     if(m.confirmedSlotId)throw new ConflictException('Встреча уже подтверждена.');
     const p=m.participants.find(p=>p.id===participantId&&p.role===ParticipantRole.GUEST);
     if(!p||p.userId)throw noMeeting();
     await tx.vote.deleteMany({where:{participantId}});
     await tx.meetingAccessRequest.updateMany({where:{participantId,decision:"pending"},data:{decision:"declined"}});
     await tx.meetingParticipant.update({where:{id:participantId},data:{claimHash:null}});
     const expiresAt=new Date(Math.max(Date.now()+7*86400000,...m.slots.map(s=>s.endAt.getTime()+7*86400000)));
     await tx.guestInvite.upsert({where:{participantId},create:{participantId,expiresAt},update:{id:randomUUID(),expiresAt,revokedAt:null}});
     return this.ownerView(await this.ownerMeeting(tx,user.id,id));
   });
 }
 private async sharedMeeting(tx:Tx,shareId:string){
   const m=await tx.meeting.findFirst({where:{sharedInviteId:shareId,deletedAt:null},include:listInclude});
   if(!m)throw noInvite();return m;
 }
 private shareView(m:Meeting,key:string){
   const claimed=m.participants.find(p=>p.role===ParticipantRole.GUEST&&p.claimHash===hashClaim(m.id,key));
   if(claimed&&activeInvite(claimed))return {kind:'claimed' as const,guestToken:tokenFor(claimed.invite!.id)};
   const host=m.participants.find(p=>p.role===ParticipantRole.HOST)!;
   const confirmed=m.confirmedSlotId?m.slots.find(s=>s.id===m.confirmedSlotId):null;
   // A group link intentionally reveals names and claim status, never individual availability or guest credentials.
   return {kind:'choose' as const,title:m.title,host:host.name,group:m.company?.name||'',zone:m.zone,
     participants:m.participants.filter(p=>p.role===ParticipantRole.GUEST).map(p=>({id:p.id,name:p.name,available:!m.confirmedSlotId&&!p.claimHash&&!p.vote&&activeInvite(p),answered:!!p.vote,registered:!!p.userId})),
     answered:rank(m).answered,total:m.participants.length,confirmed:confirmed?slotView(confirmed):null};
 }
 private async signedShareView(m:Meeting,user:Account,personalId?:string){
   if(m.ownerId===user.id)return {kind:'account',meetingId:m.id};
   const p=m.participants.find(p=>p.role===ParticipantRole.GUEST&&p.userId===user.id);
   const membership=m.companyId?await this.db.companyMember.findUnique({where:{companyId_userId:{companyId:m.companyId,userId:user.id}}}):null;
   if((p&&(!m.companyId||membership))||(membership&&m.participants.some(person=>person.companyMemberId===membership.id)))return {kind:'account',meetingId:m.id};
   if(membership)return {kind:'not-invited',accountName:user.name};
   if(expired(m))return {kind:'expired' as const,expired:true};
   if(m.identityRequired&&!await hasVerifiedIdentity(this.db,user.id))return {kind:'verification-required',title:m.title,botInvite:personalId?null:botInviteFor(m.sharedInviteId),accountName:user.name};
   if(m.openJoin&&!personalId&&!m.confirmedSlotId)return {kind:'open-account' as const,title:m.title,host:m.participants.find(p=>p.role===ParticipantRole.HOST)!.name,accountName:user.name};
   const match=m.participants.find(p=>p.role===ParticipantRole.GUEST&&p.nameKey===nameKey(user.name)&&activeInvite(p)&&(!personalId||p.invite?.id===personalId));
   if(!match)return {kind:'not-invited',accountName:user.name};
   const q=await this.db.meetingAccessRequest.findUnique({where:{participantId_userId:{participantId:match.id,userId:user.id}}});
   return {kind:'account-match',accountName:user.name,participantName:match.name,title:m.title,company:m.company?.name||'',decision:q?.decision||null};
 }
 async share(token:string|undefined,key:string|null,user:Account|null){
   const id=inviteId(token,SHARE_DOMAIN),m=await this.sharedMeeting(this.db,id);
   if(user)return this.signedShareView(m,user);
   if(m.openJoin){
    const hash=hashClaim(m.id,key!);if(m.participants.some(p=>p.claimHash===hash&&activeInvite(p)))return this.shareView(m,key!);
    if(expired(m))return {kind:'expired' as const,expired:true};
    const host=m.participants.find(p=>p.role===ParticipantRole.HOST)!;
    const confirmed=m.confirmedSlotId?m.slots.find(s=>s.id===m.confirmedSlotId):null;
    if(confirmed)return {kind:'open' as const,title:m.title,host:host.name,zone:m.zone,confirmed:slotView(confirmed)};
    if(m.identityRequired)return {kind:'protected',title:m.title,botInvite:botInviteFor(m.sharedInviteId)};
    return {kind:'open' as const,title:m.title,host:host.name,zone:m.zone,confirmed:null};
   }
   if(!m.participants.some(activeInvite))throw noInvite();
   if(expired(m)&&!m.participants.some(p=>p.claimHash===hashClaim(m.id,key!)&&activeInvite(p)))return {kind:'expired' as const,expired:true,participants:[]};
   if(m.identityRequired)return {kind:'protected',title:m.title,botInvite:botInviteFor(m.sharedInviteId)};
   return this.shareView(m,key!);
 }
 async enroll(token:string|undefined,key:string|null,user:Account|null,raw:unknown){
   const shareId=inviteId(token,SHARE_DOMAIN),input=parse(z.object({name:name.optional()}).strict(),raw);
   return this.db.$transaction(async tx=>{
    const before=await this.sharedMeeting(tx,shareId);await this.lock(tx,before.id);const m=await this.sharedMeeting(tx,shareId);
    if(!m.openJoin||m.companyId)throw noInvite();
    if(user&&m.participants.some(p=>p.userId===user.id))return {kind:'account' as const,meetingId:m.id};
    const hash=user?null:hashClaim(m.id,key!);
    if(hash&&m.participants.some(p=>p.claimHash===hash&&activeInvite(p)))return this.shareView(m,key!);
    requireUpcoming(m);if(m.confirmedSlotId)throw new ConflictException('Встреча уже подтверждена.');
    if(m.identityRequired&&(!user||!await hasVerifiedIdentity(tx,user.id)))throw requiresIdentity();
    if(m.participants.length>=51)throw new BadRequestException('Во встрече уже 50 гостей.');
    let display=user?.name||input.name;if(!display)throw new BadRequestException('Введите своё имя.');
    const used=new Set(m.participants.map(p=>p.nameKey));
    if(!user&&used.has(nameKey(display)))throw new ConflictException('Имя уже занято. Введите другое имя или войдите под своим аккаунтом.');
    let suffix=2;const original=display;while(used.has(nameKey(display))){const extra=' ('+(suffix++)+')';display=original.slice(0,40-extra.length)+extra;}
    const expiresAt=new Date(Math.max(Date.now()+7*86400000,...m.slots.map(s=>s.endAt.getTime()+7*86400000)));
    const participant=await tx.meetingParticipant.create({data:{meetingId:m.id,role:ParticipantRole.GUEST,name:display,nameKey:nameKey(display),userId:user?.id||null,claimHash:hash,...(user?{}:{invite:{create:{expiresAt}}})},include:{invite:true}});
    await tx.meeting.update({where:{id:m.id},data:{updatedAt:new Date()}});
    await publishNotices(tx,[m.ownerId],'meeting.participant-joined',{meeting:m.title,person:display,href:'#results/'+m.id},user?.id);
    return user?{kind:'account' as const,meetingId:m.id}:{kind:'claimed' as const,guestToken:tokenFor(participant.invite!.id)};
   },{timeout:15000});
 }
 // Both web and bot flows hold the meeting lock before choosing a seat.
 private async addRequest(tx:Tx,m:Meeting,p:Meeting['participants'][number],user:Account){
    const existing=await tx.meetingAccessRequest.findUnique({where:{participantId_userId:{participantId:p.id,userId:user.id}}});
    if(existing)return {decision:existing.decision};
    const pending=await tx.meetingAccessRequest.findFirst({where:{userId:user.id,participant:{meetingId:m.id},decision:'pending'}});
    if(pending)throw new ConflictException('Вы уже запросили другое место на этой встрече. Дождитесь решения организатора.');
    if(await tx.meetingAccessRequest.count({where:{participantId:p.id}})>=20)throw new ConflictException('Попросите организатора обновить приглашение.');
    await tx.meetingAccessRequest.create({data:{participantId:p.id,userId:user.id}});
    await publishNotices(tx,[m.ownerId],'meeting.access-request',{meeting:m.title,person:p.name,href:'#results/'+m.id});
    return {decision:'pending'};
 }
 async requestAccess(token:string|undefined,user:Account,personal=false){
   const shareId=inviteId(token,personal?'ritm-guest-v1:':SHARE_DOMAIN);
   return this.db.$transaction(async tx=>{
     const initial=personal?(await this.guestMeeting(tx,shareId)).meeting:await this.sharedMeeting(tx,shareId);await this.lock(tx,initial.id);
     const m=personal?(await this.guestMeeting(tx,shareId)).meeting:await this.sharedMeeting(tx,shareId);
     requireUpcoming(m);
     if(m.identityRequired&&!await hasVerifiedIdentity(tx,user.id))throw requiresIdentity();
     if(m.participants.some(p=>p.userId===user.id)||(m.companyId&&await tx.companyMember.findUnique({where:{companyId_userId:{companyId:m.companyId,userId:user.id}}})))throw new ConflictException('Ваш аккаунт уже связан с компанией или встречей. Откройте её из своих встреч.');
     const p=m.participants.find(p=>p.role===ParticipantRole.GUEST&&p.nameKey===nameKey(user.name)&&activeInvite(p)&&(!personal||p.invite?.id===shareId));
     if(!p)throw new ForbiddenException('Ваш аккаунт не указан в приглашении.');
     return this.addRequest(tx,m,p,user);
   });
 }
 async validateBotInvitation(code:string){requireUpcoming(await this.sharedMeeting(this.db,botInviteId(code)));}
 async botInvitation(user:Account,code:string){
   if(!await hasVerifiedIdentity(this.db,user.id))throw requiresIdentity();
   const m=await this.sharedMeeting(this.db,botInviteId(code));
   if(m.ownerId===user.id)return {kind:'account' as const,meetingId:m.id};
   const membership=m.companyId?await this.db.companyMember.findUnique({where:{companyId_userId:{companyId:m.companyId,userId:user.id}}}):null;
   const own=m.participants.find(p=>p.userId===user.id);
   if(own&&(!m.companyId||membership))return {kind:'account' as const,meetingId:m.id};
   if(m.openJoin){await this.enroll(shareTokenFor(m.sharedInviteId),null,user,{});return {kind:'account' as const,meetingId:m.id};}
   requireUpcoming(m);
   if(membership)throw new ForbiddenException('В этой встрече у вас нет приглашения.');
   const pending=await this.db.meetingAccessRequest.findFirst({where:{userId:user.id,participant:{meetingId:m.id},decision:'pending'}});
   if(pending)return {kind:'pending' as const,title:m.title};
   const available=m.participants.filter(p=>p.role===ParticipantRole.GUEST&&activeInvite(p));
   if(!available.length)throw noInvite();
   return {kind:'choose' as const,title:m.title,company:m.company?.name||'',people:available.map(p=>({id:p.id,name:p.name}))};
 }
 async botRequest(user:Account,code:string,participantId:string){
   const shareId=botInviteId(code);parse(uuid,participantId);
   return this.db.$transaction(async tx=>{
    const initial=await this.sharedMeeting(tx,shareId);await this.lock(tx,initial.id);
    const m=await this.sharedMeeting(tx,shareId);
    requireUpcoming(m);
    if(!await hasVerifiedIdentity(tx,user.id))throw requiresIdentity();
    if(m.participants.some(p=>p.userId===user.id)||(m.companyId&&await tx.companyMember.findUnique({where:{companyId_userId:{companyId:m.companyId,userId:user.id}}})))throw new ConflictException('Ваш аккаунт уже связан с компанией или встречей.');
    const p=m.participants.find(p=>p.id===participantId&&p.role===ParticipantRole.GUEST&&activeInvite(p));if(!p)throw noInvite();
    return this.addRequest(tx,m,p,user);
   });
 }
 async botBallot(user:Account,id:string){
   parse(uuid,id);
   const m=await this.db.meeting.findFirst({where:{id,deletedAt:null,OR:[{ownerId:user.id},{company:{members:{some:{userId:user.id}}}},{companyId:null,participants:{some:{userId:user.id}}}]},include:listInclude});
   const p=m?.participants.find(person=>person.userId===user.id);if(!m||!p)throw noMeeting();
   return {...await this.guestView(m,p),hostAccount:m.ownerId===user.id};
 }
 async botMeetings(user:Account){
   const records=await this.db.meeting.findMany({where:{deletedAt:null,participants:{some:{userId:user.id}},OR:[{ownerId:user.id},{company:{members:{some:{userId:user.id}}}},{companyId:null}]},select:{id:true,title:true,confirmedAt:true,createdAt:true},orderBy:{createdAt:'desc'},take:10});
   return records.map(m=>({id:m.id,title:m.title,confirmed:!!m.confirmedAt}));
 }
 async botVote(user:Account,id:string,choices:string[],remember:boolean){
   const m=await this.botBallot(user,id);
   const raw={choices,remember};
   if(m.hostAccount)await this.ownerVote(user,id,raw);else await this.memberVote(user,id,raw);
   return this.botBallot(user,id);
 }
 async decideAccess(user:Account,meetingId:string,requestId:string,raw:unknown){
   const {approve}=parse(z.object({approve:z.boolean()}),raw);
   return this.db.$transaction(async tx=>{
     const initial=await this.ownerMeeting(tx,user.id,meetingId);
     // Company operations always lock the company before its meetings.
     if(initial.companyId){
       await tx.$queryRaw`SELECT id FROM "Company" WHERE id=${initial.companyId}::uuid FOR UPDATE`;
       await tx.$queryRaw`SELECT id FROM "Meeting" WHERE "companyId"=${initial.companyId}::uuid ORDER BY id FOR UPDATE`;
     }else await this.lock(tx,meetingId,user.id);
     const m=await this.ownerMeeting(tx,user.id,meetingId);
     const q=await tx.meetingAccessRequest.findFirst({where:{id:requestId,participant:{meetingId},decision:'pending'}});
     const p=m.participants.find(p=>p.id===q?.participantId&&p.role===ParticipantRole.GUEST&&!p.userId);
     if(!q||!p)throw noMeeting();
     if(!approve){await tx.meetingAccessRequest.update({where:{id:q.id},data:{decision:'declined'}});await publishNotices(tx,[q.userId],'meeting.access-declined',{meeting:m.title,href:'#meetings'});return {ok:true}}
     if(m.identityRequired&&!await hasVerifiedIdentity(tx,q.userId))throw requiresIdentity();
     if(m.participants.some(p=>p.userId===q.userId))throw new ConflictException('Этот аккаунт уже участвует во встрече.');
     if(m.companyId&&p.companyMemberId){
       const member=await tx.companyMember.findFirst({where:{id:p.companyMemberId,companyId:m.companyId,role:MemberRole.MEMBER,userId:null}});
       if(!member||await tx.companyMember.findUnique({where:{companyId_userId:{companyId:m.companyId,userId:q.userId}}}))throw new ConflictException('Этот аккаунт или имя уже связано с компанией.');
       await tx.companyMember.update({where:{id:member.id},data:{userId:q.userId,joinId:null,joinExpiresAt:null}});
       await tx.meetingParticipant.updateMany({where:{companyMemberId:member.id,meeting:{deletedAt:null,confirmedSlotId:null}},data:{userId:q.userId,claimHash:null}});
       await tx.guestInvite.updateMany({where:{participant:{companyMemberId:member.id}},data:{revokedAt:new Date()}});
       await tx.meetingAccessRequest.updateMany({where:{participant:{companyMemberId:member.id},decision:'pending'},data:{decision:'declined'}});
     }else if(m.companyId)throw new ConflictException('Участник компании не найден.');
     // Include the specific confirmed meeting if the request was made after its vote.
     await tx.meetingParticipant.update({where:{id:p.id},data:{userId:q.userId,claimHash:null}});
     await tx.guestInvite.updateMany({where:{participantId:p.id},data:{revokedAt:new Date()}});
     await tx.meetingAccessRequest.updateMany({where:{participantId:p.id,decision:'pending'},data:{decision:'declined'}});
     await tx.meetingAccessRequest.update({where:{id:q.id},data:{decision:'approved'}});
     await publishNotices(tx,[q.userId],'meeting.access-approved',{meeting:m.title,href:'#results/'+m.id});
     return {ok:true};
   },{timeout:15000});
 }
 async claim(token:string|undefined,key:string,raw:unknown){
   const shareId=inviteId(token,SHARE_DOMAIN),input=parse(claimSchema,raw);
   return this.db.$transaction(async tx=>{
     const before=await this.sharedMeeting(tx,shareId);await this.lock(tx,before.id);
     const m=await this.sharedMeeting(tx,shareId),hash=hashClaim(m.id,key);
     requireUpcoming(m);
     if(m.identityRequired)throw requiresIdentity();
     if(m.openJoin)throw new ForbiddenException('Добавьте собственное имя по ссылке встречи.');
     if(!m.participants.some(activeInvite))throw noInvite();
     const existing=m.participants.find(p=>p.claimHash===hash);
     if(existing){if(existing.id!==input.participantId)throw new ConflictException('Этот браузер уже привязан к другому имени.');return this.shareView(m,key);}
     if(m.confirmedSlotId)throw new ConflictException('Встреча уже подтверждена.');
     const p=m.participants.find(p=>p.id===input.participantId&&p.role===ParticipantRole.GUEST);
     if(!p||!activeInvite(p))throw noInvite();
     if(p.claimHash||p.vote)throw new ConflictException('Это имя уже занято. Если это ваше имя, попросите организатора прислать персональную ссылку.');
     await tx.meetingParticipant.update({where:{id:p.id},data:{claimHash:hash}});
     return this.shareView(await this.sharedMeeting(tx,shareId),key);
   });
 }
 private async guestInvite(tx:Tx,id:string){
   const inv=await tx.guestInvite.findUnique({where:{id},include:{participant:true}});
   if(!inv||inv.revokedAt||inv.expiresAt<=new Date()||inv.participant.role!==ParticipantRole.GUEST||inv.participant.userId)throw noInvite();
   return inv;
 }
 private async guestMeeting(tx:Tx,id:string){
   const inv=await this.guestInvite(tx,id);
   const meeting=await tx.meeting.findFirst({where:{id:inv.participant.meetingId,deletedAt:null},include:listInclude});
   if(!meeting)throw noInvite();
   return {meeting,participant:meeting.participants.find(p=>p.id===inv.participantId)!};
 }
 private async guestView(m:Meeting,p:Meeting['participants'][number],tx:Tx=this.db){
  let suggested:string[]|null=null;
  if(!p.vote&&p.companyMemberId&&m.companyId){
   const prior=await tx.vote.findFirst({where:{participant:{companyMemberId:p.companyMemberId,role:ParticipantRole.GUEST,meeting:{companyId:m.companyId,zone:m.zone,deletedAt:null,createdAt:{lt:m.createdAt}}}},include:{choices:{include:{slot:true}}},orderBy:{updatedAt:'desc'}});
   if(prior?.remember){
    const pattern=(s:{localDate:string;localStart:string;localEnd:string})=>DateTime.fromISO(s.localDate).weekday+'|'+s.localStart+'|'+s.localEnd;
    const patterns=new Set(prior.choices.map(c=>pattern(c.slot)));suggested=m.slots.filter(s=>s.startAt.getTime()>Date.now()&&patterns.has(pattern(s))).map(s=>s.id);
   }
  }
  const host=m.participants.find(person=>person.role===ParticipantRole.HOST)!;
  return {id:m.id,title:m.title,expired:expired(m),host:host.name,group:m.company?.name||'',groupId:m.companyId,note:m.note,zone:m.zone,
   participant:{id:p.id,name:p.name},slots:m.slots.map(slotView),choices:p.vote?.choices.map(c=>c.slotId)||suggested||[],answered:!!p.vote,remember:p.vote?.remember??(suggested!==null),suggested:suggested!==null,
   results:(p.vote||m.confirmedSlotId)?rank(m):null,
   confirmed:m.confirmedSlotId&&m.confirmedAt?{slotId:m.confirmedSlotId,at:m.confirmedAt.toISOString()}:null};
 }
 async guest(token:string|undefined,user:Account|null=null){
   const id=inviteId(token);
   if(user){
     const inv=await this.db.guestInvite.findUnique({where:{id},include:{participant:true}});
     if(!inv)throw noInvite();
     const m=await this.db.meeting.findFirst({where:{id:inv.participant.meetingId,deletedAt:null},include:listInclude});
     if(!m)throw noInvite();
     if(!activeInvite(m.participants.find(p=>p.id===inv.participantId)!)&&inv.participant.userId!==user.id&&m.ownerId!==user.id)throw noInvite();
     return this.signedShareView(m,user,id);
   }
   const {meeting,participant}=await this.guestMeeting(this.db,id);if(meeting.identityRequired)return {kind:'protected',title:meeting.title,botInvite:null};return this.guestView(meeting,participant);
 }
 async meetingChat(user:Account|null,token:string|undefined,id:string,before?:unknown,input?:unknown,send=false,read=false,summary=false){
   const ack=read?parse(z.object({through:z.number().int().positive().max(2147483647)}),input):null;
   const cursor=before===undefined?undefined:parse(z.coerce.number().int().positive().max(2147483647),before);
   const message=send?parse(z.object({body:z.string().trim().min(1).max(2000)}),input):null;
   return this.db.$transaction(async tx=>{
     if(message||ack)await this.lock(tx,id);
     const meeting=await tx.meeting.findFirst({where:{id,deletedAt:null},select:{ownerId:true,companyId:true,identityRequired:true,title:true}});
     if(!meeting)throw noMeeting();
     let participantId:string;
     if(user){
       const owner=meeting.ownerId===user.id;
       const person=await tx.meetingParticipant.findFirst({where:{meetingId:id,userId:user.id,
         ...(!owner&&meeting.companyId?{companyMember:{userId:user.id,companyId:meeting.companyId}}:{})}});
       if(!person)throw noMeeting();
       if(!owner&&meeting.identityRequired&&!await hasVerifiedIdentity(tx,user.id))throw requiresIdentity();
       participantId=person.id;
     }else{
       const invite=await this.guestInvite(tx,inviteId(token));
       if(invite.participant.meetingId!==id||meeting.identityRequired)throw noInvite();
       participantId=invite.participantId;
     }
     if(summary){
       const reader=await tx.meetingParticipant.findUniqueOrThrow({where:{id:participantId},select:{chatReadThrough:true}});
       const where={meetingId:id,participantId:{not:participantId},id:{gt:reader.chatReadThrough}};
       const last=await tx.meetingMessage.findFirst({where,orderBy:{id:'desc'},select:{id:true,body:true,participant:{select:{name:true}}}});
       return {count:last?await tx.meetingMessage.count({where}):0,last:last&&{id:last.id,person:last.participant.name,body:last.body.slice(0,110)}};
     }
     if(message){
       const saved=await tx.meetingMessage.create({data:{meetingId:id,participantId,body:message.body},include:{participant:{select:{name:true}}}});
       const recipients=await tx.meetingParticipant.findMany({where:{meetingId:id,userId:{not:null},
         ...(meeting.companyId?{OR:[{role:ParticipantRole.HOST},{companyMember:{userId:{not:null}}}]}:{})},select:{userId:true}});
       const targets=recipients.map(p=>p.userId).filter((uid):uid is string=>!!uid&&uid!==user?.id);
       const allowed=meeting.identityRequired?await Promise.all(targets.map(async uid=>
         uid===meeting.ownerId||await hasVerifiedIdentity(tx,uid)?uid:null)):targets;
       await publishNotices(tx,allowed,'meeting.message',{meeting:meeting.title,person:saved.participant.name,
         body:message.body.slice(0,110),meetingId:id,messageId:saved.id,href:'#results/'+id+'/chat'});
     }
     if(ack){
       if(!await tx.meetingMessage.findFirst({where:{meetingId:id,id:ack.through}}))throw noMeeting();
       await tx.meetingParticipant.updateMany({where:{id:participantId,chatReadThrough:{lt:ack.through}},data:{chatReadThrough:ack.through}});
       if(user)await tx.notification.updateMany({where:{recipientId:user.id,kind:'meeting.message',readAt:null,
         AND:[{payload:{path:['meetingId'],equals:id}},{payload:{path:['messageId'],lte:ack.through}}]},data:{readAt:new Date()}});
       return {ok:true};
     }
     const rows=await tx.meetingMessage.findMany({
       where:{meetingId:id,...(cursor?{id:{lt:cursor}}:{})},orderBy:{id:'desc'},take:51,
       select:{id:true,body:true,createdAt:true,participantId:true,participant:{select:{name:true,role:true}}}
     });
     return {more:rows.length>50,messages:rows.slice(0,50).reverse().map(row=>({
       id:row.id,body:row.body,createdAt:row.createdAt,name:row.participant.name,
       host:row.participant.role===ParticipantRole.HOST,mine:participantId===row.participantId
     }))};
   });
 }
 async guestVote(token:string|undefined,raw:unknown){
   const id=inviteId(token);
   return this.db.$transaction(async tx=>{
    const inv=await this.guestInvite(tx,id);await this.lock(tx,inv.participant.meetingId);
    const {meeting,participant}=await this.guestMeeting(tx,id);if(meeting.identityRequired)throw requiresIdentity();await this.replaceVote(tx,meeting,participant.id,raw);
    const next=await this.guestMeeting(tx,id);return this.guestView(next.meeting,next.participant,tx);
   });
 }
}
@Controller()
export class MeetingsController{
 constructor(private readonly service:MeetingsService,private readonly auth:AuthService){}
 @Post('mini/invite') async miniInvite(@Req() req:Request,@Body() raw:unknown){requireMini();const input=parse(z.object({code:z.string().max(64)}),raw);return this.service.botInvitation(await this.auth.require(req),input.code)}
 @Post('mini/request') async miniRequest(@Req() req:Request,@Body() raw:unknown){requireMini();const input=parse(z.object({code:z.string().max(64),participantId:uuid}),raw);return this.service.botRequest(await this.auth.require(req),input.code,input.participantId)}
 @Put('meetings/:id/chat/read') async readChat(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
   return this.service.meetingChat(await this.auth.current(req),guestToken(req),parse(uuid,id),undefined,body,false,true);
 }
 @Get('meetings/:id/chat') async chat(@Req() req:Request,@Param('id') id:string){
   return this.service.meetingChat(await this.auth.current(req),guestToken(req),parse(uuid,id),req.query.before,undefined,false,false,req.query.summary==='1');
 }
 @Post('meetings/:id/chat') async sendChat(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){
   return this.service.meetingChat(await this.auth.current(req),guestToken(req),parse(uuid,id),undefined,body,true);
 }
 @Get('workspace') async workspace(@Req() req:Request){return this.service.workspace(await this.auth.require(req))}
 @Post('meetings') async create(@Req() req:Request,@Body() raw:unknown){return this.service.create(await this.auth.require(req),raw)}
 @Put('meetings/:id/vote') async ownerVote(@Req() req:Request,@Param('id') rawId:string,@Body() raw:unknown){return this.service.ownerVote(await this.auth.require(req),parse(uuid,rawId),raw)}
 @Put('member-meetings/:id/vote') async memberVote(@Req() req:Request,@Param('id') rawId:string,@Body() raw:unknown){return this.service.memberVote(await this.auth.require(req),parse(uuid,rawId),raw)}
 @Post('meetings/:id/confirm') async confirm(@Req() req:Request,@Param('id') rawId:string,@Body() raw:unknown){return this.service.confirm(await this.auth.require(req),parse(uuid,rawId),raw)}
 @Post('meetings/:id/invites/:participantId/rotate') async rotate(@Req() req:Request,@Param('id') rawId:string,@Param('participantId') rawParticipant:string){return this.service.rotateInvite(await this.auth.require(req),parse(uuid,rawId),parse(uuid,rawParticipant))}
 @Post('meetings/:id/share/rotate') async rotateShare(@Req() req:Request,@Param('id') rawId:string){return this.service.rotateShare(await this.auth.require(req),parse(uuid,rawId))}
 @Post('meetings/:id/invites/:participantId/reset') async reset(@Req() req:Request,@Param('id') rawId:string,@Param('participantId') rawParticipant:string,@Body() raw:unknown){return this.service.resetParticipant(await this.auth.require(req),parse(uuid,rawId),parse(uuid,rawParticipant),raw)}
 @Get('share') async share(@Req() req:Request){const user=await this.auth.current(req);return this.service.share(shareToken(req),user?null:browserKey(req),user)}
 @Post('share/enroll') async enroll(@Req() req:Request,@Body() raw:unknown){const user=await this.auth.current(req);return this.service.enroll(shareToken(req),user?null:browserKey(req),user,raw)}
 @Post('share/account-request') async requestAccess(@Req() req:Request){return this.service.requestAccess(shareToken(req),await this.auth.require(req))}
 @Post('meetings/:id/access/:requestId') async decideAccess(@Req() req:Request,@Param('id') id:string,@Param('requestId') rid:string,@Body() raw:unknown){return this.service.decideAccess(await this.auth.require(req),parse(uuid,id),parse(uuid,rid),raw)}
 @Post('share/claim') async claim(@Req() req:Request,@Body() raw:unknown){if(await this.auth.current(req))throw new ForbiddenException('Для аккаунта нужно подтвердить приглашение.');return this.service.claim(shareToken(req),browserKey(req),raw)}
 @Delete('meetings/:id') async remove(@Req() req:Request,@Param('id') rawId:string){return this.service.remove(await this.auth.require(req),parse(uuid,rawId))}
 @Get('guest') async guest(@Req() req:Request){return this.service.guest(guestToken(req),await this.auth.current(req))}
 @Post('guest/account-request') async requestPersonalAccess(@Req() req:Request){return this.service.requestAccess(guestToken(req),await this.auth.require(req),true)}
 @Put('guest/vote') async guestVote(@Req() req:Request,@Body() raw:unknown){if(await this.auth.current(req))throw new ForbiddenException('Вы вошли в аккаунт. Голосуйте через свою встречу.');return this.service.guestVote(guestToken(req),raw)}
}
@Module({imports:[AuthModule],providers:[MeetingsService],controllers:[MeetingsController],exports:[MeetingsService]})
export class MeetingsModule{}
