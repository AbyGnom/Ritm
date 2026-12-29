import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Actor } from './verified-identity';

const issuer='https://discord.com', callback='/api/v1/integrations/discord/callback';
const ttl=5*60_000, limit=2000;
const invalid=()=>new BadRequestException('Запрос подключения Discord истёк или недействителен. Попробуйте снова.');
const unavailable=()=>new ServiceUnavailableException('Discord не подтвердил подключение. Попробуйте снова.');
export type DiscordOAuthConfig={clientId:string,redirectUri:string};
export function discordOAuthConfig():DiscordOAuthConfig|null {
 const clientId=process.env.DISCORD_OAUTH_CLIENT_ID||'',redirectUri=process.env.DISCORD_OAUTH_REDIRECT_URI||'';
 try{
  const u=new URL(redirectUri);
  if(!/^\d{16,20}$/.test(clientId)||u.pathname!==callback||u.search||u.hash||u.username||u.password)return null;
  if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(u.hostname)))return null;
  if(process.env.PUBLIC_ORIGIN&&u.origin!==process.env.PUBLIC_ORIGIN)return null;
  return {clientId,redirectUri};
 }catch{return null}
}
type Pending={userId:string,binding:string,linkCode:string,config:DiscordOAuthConfig,verifier:string,expires:number};
type Reply={state:string,code:string,iss:string};
export class DiscordOAuth {
 private pending=new Map<string,Pending>();
 constructor(private request:typeof fetch=fetch,private now:()=>number=Date.now){}
 start(userId:string,binding:string,linkCode:string,config:DiscordOAuthConfig){
  const now=this.now();
  for(const [key,p] of this.pending)if(p.expires<=now||p.binding===binding)this.pending.delete(key);
  if(this.pending.size>=limit)throw unavailable();
  const state=randomBytes(32).toString('base64url'),verifier=randomBytes(32).toString('base64url');
  this.pending.set(state,{userId,binding,linkCode,config,verifier,expires:now+ttl});
  const u=new URL(issuer+'/oauth2/authorize');
  u.search=new URLSearchParams({client_id:config.clientId,response_type:'code',redirect_uri:config.redirectUri,scope:'identify',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',prompt:'consent'}).toString();
  return {url:u.href};
 }
 async finish(userId:string,binding:string,reply:Reply):Promise<{actor:Actor,linkCode:string}>{
  const p=this.pending.get(reply.state);
  if(!p||p.expires<=this.now()||p.userId!==userId||p.binding!==binding||reply.iss!==issuer||!reply.code||reply.code.length>1024)throw invalid();
  // Delete before the first await: callback replay/races cannot exchange twice.
  this.pending.delete(reply.state);
  try{
   const tokenResponse=await this.request(issuer+'/api/v10/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:p.config.clientId,redirect_uri:p.config.redirectUri,code:reply.code,code_verifier:p.verifier}),redirect:'error',signal:AbortSignal.timeout(12000)});
   if(!tokenResponse.ok)throw unavailable();
   const token=await tokenResponse.json() as {access_token?:string,token_type?:string,scope?:string};
   if(typeof token.access_token!=='string'||token.token_type?.toLowerCase()!=='bearer'||!token.scope?.split(' ').includes('identify'))throw unavailable();
   const userResponse=await this.request(issuer+'/api/v10/users/@me',{headers:{Authorization:'Bearer '+token.access_token},redirect:'error',signal:AbortSignal.timeout(12000)});
   if(!userResponse.ok)throw unavailable();
   const u=await userResponse.json() as {id?:string,username?:string,global_name?:string,bot?:boolean};
   if(typeof u.id!=='string'||!/^\d{16,20}$/.test(u.id)||typeof u.username!=='string'||!u.username||u.bot)throw unavailable();
   // Only the verified identity is retained. Never persist provider access/refresh tokens.
   return {actor:{provider:'discord',id:u.id,name:typeof u.global_name==='string'&&u.global_name?u.global_name:u.username,username:u.username},linkCode:p.linkCode};
  }catch{throw unavailable()}
 }
}