import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from './prisma.service';
export type Provider='telegram'|'discord';
export type Actor={provider:Provider,id:string,name:string,username?:string};
export type Tx=Prisma.TransactionClient;
export const verifiedProviders=['telegram','discord'] as const;
const TTL=5*60_000;
const codeHash=(code:string)=>createHash('sha256').update('ritm-provider-code-v1:'+code).digest('hex');
const newCode=(prefix:string)=>prefix+randomBytes(24).toString('base64url');
const invalid=()=>new NotFoundException('Код недействителен, уже использован или истёк.');
const info=(a:Actor)=>({displayName:a.name.trim().slice(0,100)||'Участник',username:(a.username||'').trim().slice(0,100),verifiedAt:new Date()});
const lockUser=(tx:Tx,id:string)=>tx.$queryRaw`SELECT id FROM "User" WHERE id=${id}::uuid FOR UPDATE`;
export async function identityActor(db:PrismaService,a:Actor){
 if(!verifiedProviders.includes(a.provider)||!/^\d{1,20}$/.test(a.id))throw new BadRequestException('Некорректная личность сервиса.');
 return db.externalIdentity.findUnique({where:{provider_externalUserId:{provider:a.provider,externalUserId:a.id}},include:{user:{include:{identities:{where:{verifiedAt:{not:null}},select:{provider:true}}}}}});
}
export async function issueLinkCode(db:PrismaService,userId:string,provider:Provider,allowExisting=false){
 return db.$transaction(async tx=>{
  await lockUser(tx,userId);
  if(!allowExisting&&await tx.externalIdentity.findUnique({where:{userId_provider:{userId,provider}}}))throw new ConflictException('Этот сервис уже подключён.');
  const code=newCode('l_'),expiresAt=new Date(Date.now()+TTL);
  await tx.identityCode.deleteMany({where:{userId,provider,purpose:'link'}});
  await tx.identityCode.create({data:{userId,provider,purpose:'link',tokenHash:codeHash(code),expiresAt}});
  return {code,expiresAt:expiresAt.toISOString()};
 });
}
export async function redeemLinkCode(db:PrismaService,a:Actor,code:string){
 if(!/^l_[A-Za-z0-9_-]{32}$/.test(code)||!verifiedProviders.includes(a.provider)||!/^\d{1,20}$/.test(a.id))throw invalid();
 try{return await db.$transaction(async tx=>{
  const hash=codeHash(code),initial=await tx.identityCode.findUnique({where:{tokenHash:hash}});if(!initial)throw invalid();
  // Same lock order as issuing/revoking codes.
  await lockUser(tx,initial.userId);
  const c=await tx.identityCode.findUnique({where:{tokenHash:hash}});
  if(!c||c.provider!==a.provider||c.purpose!=='link'||c.consumedAt||c.expiresAt<=new Date())throw invalid();
  const existing=await tx.externalIdentity.findUnique({where:{provider_externalUserId:{provider:a.provider,externalUserId:a.id}}});
  if(existing&&existing.userId!==c.userId)throw new ConflictException('Этот аккаунт уже связан с другим аккаунтом Ритма.');
  const own=await tx.externalIdentity.findUnique({where:{userId_provider:{userId:c.userId,provider:a.provider}}});
  if(own&&own.externalUserId!==a.id)throw new ConflictException('К Ритму уже подключён другой аккаунт этого сервиса.');
  const linked=existing?await tx.externalIdentity.update({where:{id:existing.id},data:info(a)}):await tx.externalIdentity.create({data:{userId:c.userId,provider:a.provider,externalUserId:a.id,...info(a)}});
  await tx.identityCode.update({where:{id:c.id},data:{consumedAt:new Date()}});
  return linked;
 })}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002')throw new ConflictException('Аккаунт уже подключён.');throw e}
}
export async function createProviderAccount(db:PrismaService,a:Actor){
 const existing=await identityActor(db,a);if(existing?.verifiedAt)return existing;
 if(existing)throw new ConflictException('Эта привязка требует подтверждения.');
 // Only called after an explicit button press by a verified provider actor.
 try{await db.$transaction(async tx=>{
  await tx.user.create({data:{name:info(a).displayName.slice(0,40),email:null,passwordHash:null,identities:{create:{provider:a.provider,externalUserId:a.id,...info(a)}}}});
 })}catch(e){if(!(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002'))throw e}
 const identity=await identityActor(db,a);if(!identity?.verifiedAt)throw new ConflictException('Не удалось подключить аккаунт.');
 return identity;
}
export async function issueLoginCode(db:PrismaService,a:Actor){
 const identity=await identityActor(db,a);if(!identity?.verifiedAt)throw new ForbiddenException('Сначала подключите аккаунт Ритма.');
 return db.$transaction(async tx=>{
  await lockUser(tx,identity.userId);
  const current=await tx.externalIdentity.findUnique({where:{id:identity.id}});if(!current?.verifiedAt)throw invalid();
  const code=newCode('w_'),expiresAt=new Date(Date.now()+TTL);
  await tx.identityCode.deleteMany({where:{userId:identity.userId,provider:a.provider,purpose:'login'}});
  await tx.identityCode.create({data:{userId:identity.userId,provider:a.provider,purpose:'login',externalIdentityId:identity.id,tokenHash:codeHash(code),expiresAt}});
  return {code,expiresAt};
 });
}
export async function consumeLoginCode(db:PrismaService,code:string){
 return db.$transaction(async tx=>{
  const tokenHash=codeHash(code),initial=await tx.identityCode.findUnique({where:{tokenHash}});if(!initial)throw invalid();
  await lockUser(tx,initial.userId);
  const c=await tx.identityCode.findUnique({where:{tokenHash}});
  if(!c||c.purpose!=='login'||c.consumedAt||c.expiresAt<=new Date()||!c.externalIdentityId)throw invalid();
  const identity=await tx.externalIdentity.findFirst({where:{id:c.externalIdentityId,userId:c.userId,provider:c.provider,verifiedAt:{not:null}}});
  if(!identity)throw invalid();
  await tx.identityCode.update({where:{id:c.id},data:{consumedAt:new Date()}});
  return tx.user.findUniqueOrThrow({where:{id:c.userId},include:{identities:{where:{verifiedAt:{not:null}},select:{provider:true}}}});
 });
}
export async function unlinkIdentity(db:PrismaService,userId:string,provider:Provider){
 return db.$transaction(async tx=>{
  await lockUser(tx,userId);
  const u=await tx.user.findUniqueOrThrow({where:{id:userId},include:{identities:true}}),link=u.identities.find(i=>i.provider===provider);
  if(!link)throw invalid();
  if(!u.passwordHash&&!u.identities.some(i=>i.provider!==provider&&i.verifiedAt))throw new ConflictException('Нельзя отключить единственный способ входа.');
  await tx.identityCode.deleteMany({where:{userId,provider}});
  await tx.externalIdentity.delete({where:{id:link.id}});
  return {ok:true};
 });
}
export async function hasVerifiedIdentity(tx:Tx,userId:string){
 return !!await tx.externalIdentity.findFirst({where:{userId,provider:{in:[...verifiedProviders]},verifiedAt:{not:null}},select:{id:true}});
}
