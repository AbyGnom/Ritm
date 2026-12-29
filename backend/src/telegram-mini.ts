import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Actor } from './verified-identity';

export const MINI_PROOF_MS=5*60_000;
const invalid=()=>new UnauthorizedException('Данные Telegram недействительны или устарели. Закройте и заново откройте приложение.');
export function validateMiniInitData(raw:string,botToken:string,now=Date.now()){
 // Official Telegram algorithm: all decoded fields except hash, sorted by ASCII key.
 // Never accept the client-side initDataUnsafe object or unverified start parameters.
 if(!raw||raw.length>16000||!botToken)throw invalid();
 const fields=new URLSearchParams(raw),seen=new Set<string>();
 for(const [k,v] of fields){if(seen.has(k)||!/^\w{1,40}$/.test(k)||/[\r\n]/.test(v))throw invalid();seen.add(k)}
 const received=fields.get('hash')||'';
 if(!/^[a-f0-9]{64}$/.test(received))throw invalid();
 const data=[...fields].filter(([k])=>k!=='hash').sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+'='+v).join('\n');
 const key=createHmac('sha256','WebAppData').update(botToken).digest();
 const expected=createHmac('sha256',key).update(data).digest();
 if(!timingSafeEqual(expected,Buffer.from(received,'hex')))throw invalid();
 const rawDate=fields.get('auth_date')||'';
 if(!/^\d{10}$/.test(rawDate))throw invalid();
 const issued=Number(rawDate)*1000;
 if(issued>now+30000||now-issued>MINI_PROOF_MS)throw invalid();
 let u:{id?:unknown;is_bot?:unknown;first_name?:unknown;last_name?:unknown;username?:unknown};
 try{u=JSON.parse(fields.get('user')||'null')}catch{throw invalid()}
 if(!u||typeof u!=='object'||!Number.isSafeInteger(u.id)||Number(u.id)<=0||u.is_bot===true||typeof u.first_name!=='string')throw invalid();
 const name=[u.first_name,typeof u.last_name==='string'?u.last_name:''].filter(Boolean).join(' ').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,40)||'Участник';
 const actor:Actor={provider:'telegram',id:String(u.id),name,username:typeof u.username==='string'?u.username.slice(0,100):undefined};
 const start=fields.get('start_param')||'';
 return {actor,proof:received,expiresAt:new Date(issued+MINI_PROOF_MS+30000),startParam:/^j_[a-f0-9]{32}_[A-Za-z0-9_-]{22}$/.test(start)?start:null};
}
export function miniEnabled(){return process.env.TELEGRAM_MINI_APP_ENABLED==='1'&&!!process.env.TELEGRAM_BOT_TOKEN}
export function requireMini(){if(!miniEnabled())throw new BadRequestException('Telegram Mini App пока не включено.')}
