import { Injectable, HttpException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PrismaService } from './prisma.service';
import { MeetingsService } from './meetings.module';
import { safeUser } from './auth.module';
import { Actor, identityActor, redeemLinkCode, createProviderAccount, issueLoginCode } from './verified-identity';

export type Button={label:string;data:string};
export type BotReply={text:string;rows?:Button[][]};
const button=(label:string,data:string):Button=>({label:label.slice(0,75),data});
const id=()=>randomBytes(9).toString('base64url');
const expiry=10*60_000;
const owner=(a:Actor)=>a.provider+':'+a.id;
const slotTitle=(s:{date:string;start:string;end:string})=>s.date.split('-').reverse().slice(0,2).join('.')+' '+s.start+'–'+s.end;
type Ticket={actor:string;code:string;people?:{id:string;name:string}[];expires:number};
type Draft={actor:string;userId:string;meetingId:string;slots:{id:string;date:string;start:string;end:string}[];title:string;zone:string;choices:Set<string>;remember:boolean;expires:number;saving:boolean;saved:boolean};
@Injectable()
export class BotEngine{
 private tickets=new Map<string,Ticket>();
 private drafts=new Map<string,Draft>();
 constructor(private db:PrismaService,private meetings:MeetingsService){}
 private prune(){
  const now=Date.now();
  for(const [k,v] of this.tickets)if(v.expires<now)this.tickets.delete(k);
  for(const [k,v] of this.drafts)if(v.expires<now&&!v.saving)this.drafts.delete(k);
  while(this.tickets.size>500)this.tickets.delete(this.tickets.keys().next().value!);
  while(this.drafts.size>500)this.drafts.delete(this.drafts.keys().next().value!);
 }
 private async linked(a:Actor){
  const found=await identityActor(this.db,a);
  return found?.verifiedAt?safeUser(found.user):null;
 }
 private menu(text='Ритм помогает выбрать общее время. Свяжите существующий аккаунт командой /link КОД из профиля или откройте приглашение. /meetings — встречи, /login — одноразовый вход на сайт.'):BotReply{
  return {text,rows:[[button('Мои встречи','list'),button('Помощь','help')]]};
 }
 private async list(a:Actor):Promise<BotReply>{
  const user=await this.linked(a);
  if(!user)return {text:'Аккаунт пока не подключён. Если у вас есть Ритм, получите код в профиле и отправьте /link КОД. Или откройте приглашение на встречу и продолжите без пароля.'};
  const meetings=await this.meetings.botMeetings(user);
  if(!meetings.length)return this.menu('У вас пока нет встреч. Откройте ссылку-приглашение или отправьте код командой /join. После одобрения встреча появится здесь.');
  const rows:Button[][]=[];
  for(let i=0;i<meetings.length;i+=2)rows.push(meetings.slice(i,i+2).map(m=>button((m.confirmed?'✓ ':'')+m.title,'m:'+m.id)));
  return {text:'Ваши встречи. Выберите голосование или посмотрите подтверждённый итог.',rows};
 }
 private async openJoin(a:Actor,code:string):Promise<BotReply>{
  if(!/^j_[a-f0-9]{32}_[A-Za-z0-9_-]{22}$/.test(code))return {text:'Нужен код приглашения Ритма, начинающийся с j_.'};
  await this.meetings.validateBotInvitation(code);
  const user=await this.linked(a),ticketId=id();
  this.tickets.set(ticketId,{actor:owner(a),code,expires:Date.now()+expiry});
  if(!user)return {text:'У вас ещё нет подключённого аккаунта. Если уже зарегистрированы в Ритме, используйте /link КОД из профиля. Иначе можно продолжить с проверенным аккаунтом сервиса, без email и пароля. Организатор будет видеть вашу подтверждённую личность и должен одобрить запрос.',rows:[[button('Продолжить без пароля','g:'+ticketId)]]};
  return this.choose(a,ticketId,0);
 }
 private ticket(a:Actor,k:string){const t=this.tickets.get(k);return t&&t.actor===owner(a)&&t.expires>Date.now()?t:null}
 private async choose(a:Actor,ticketId:string,page:number):Promise<BotReply>{
  const t=this.ticket(a,ticketId),user=await this.linked(a);
  if(!t||!user)return {text:'Приглашение больше не открыто. Откройте исходную ссылку ещё раз.'};
  const result=await this.meetings.botInvitation(user,t.code);
  if(result.kind==='account')return this.ballot(a,result.meetingId);
  if(result.kind==='pending')return {text:'Запрос отправлен. Организатор должен подтвердить ваш аккаунт. После подтверждения встреча появится в списке.',rows:[[button('Проверить статус','j:'+ticketId+':0'),button('Мои встречи','list')]]};
  t.people=result.people;
  const max=Math.max(0,Math.ceil(t.people.length/8)-1),index=Math.max(0,Math.min(max,page|0)),visible=t.people.slice(index*8,index*8+8),rows:Button[][]=[];
  for(let i=0;i<visible.length;i+=2)rows.push(visible.slice(i,i+2).map((p,n)=>button(p.name,'r:'+ticketId+':'+(index*8+i+n))));
  if(max){const nav:Button[]=[];if(index>0)nav.push(button('←','j:'+ticketId+':'+(index-1)));if(index<max)nav.push(button('→','j:'+ticketId+':'+(index+1)));rows.push(nav)}
  return {text:result.title+(result.company?' · '+result.company:'')+'\nВыберите своё имя. Это не голосование: организатор сначала проверит, что аккаунт принадлежит вам.',rows};
 }
 private async ballot(a:Actor,meetingId:string):Promise<BotReply>{
  const user=await this.linked(a);if(!user)return this.menu('Подключите аккаунт Ритма.');
  const m=await this.meetings.botBallot(user,meetingId);
  if(m.confirmed){const s=m.slots.find(s=>s.id===m.confirmed!.slotId);return this.menu(m.title+'\nВстреча подтверждена: '+(s?slotTitle(s):'')+' ('+m.zone+')');}
  const slots=m.slots.filter(s=>Date.parse(s.startAt)>Date.now());
  if(!slots.length)return this.menu(m.title+'\nВсе варианты времени прошли. Голосование закрыто.');
  const draftId=id(),draft:Draft={actor:owner(a),userId:user.id,meetingId,slots,title:m.title,zone:m.zone,choices:new Set(slots.filter(s=>m.choices.includes(s.id)).map(s=>s.id)),remember:m.remember,expires:Date.now()+expiry,saving:false,saved:false};
  this.drafts.set(draftId,draft);return this.paint(draftId,draft);
 }
 private paint(k:string,d:Draft):BotReply{
  const rows:Button[][]=[];
  for(let i=0;i<d.slots.length;i+=3)rows.push(d.slots.slice(i,i+3).map((s,j)=>button((d.choices.has(s.id)?'✓ ':'○ ')+slotTitle(s),'v:'+k+':'+(i+j)+':'+(d.choices.has(s.id)?0:1))));
  rows.push([button('Сохранить ответ','s:'+k),button('Очистить','c:'+k)]);
  return {text:d.title+'\nЧасовой пояс: '+d.zone+'\nОтметьте все удобные варианты и нажмите «Сохранить ответ». Можно выбрать ни одного.',rows};
 }
 private async runCommand(a:Actor,command:string,arg=''):Promise<BotReply>{
  this.prune();const c=command.toLowerCase().replace(/^\//,'').split('@')[0];
  if(c==='start'&&arg.startsWith('j_')||c==='join')return this.openJoin(a,arg.trim());
  if(c==='start'&&arg.startsWith('l_')||c==='link'){
   await redeemLinkCode(this.db,a,arg.trim());return this.menu('Подключено! Ваш аккаунт подтверждён через '+(a.provider==='telegram'?'Telegram':'Discord')+'. Голосуйте из бота или на сайте.');
  }
  if(c==='login'){
   const result=await issueLoginCode(this.db,a);return {text:'Одноразовый код входа на сайт Ритма:\n'+result.code+'\nДействует 5 минут. Введите его в форме «Вход через бота». Не пересылайте код другим.'};
  }
  if(c==='meetings')return this.list(a);
  if(c==='guest'&&process.env.RITM_PUBLIC_BETA==='1')return this.menu('Ритм сейчас в закрытом тесте. Откройте приглашение на встречу или зарегистрируйтесь на сайте с кодом теста.');
  if(c==='guest')return {text:'Создать аккаунт без электронной почты и пароля, используя проверенный аккаунт сервиса? Если у вас уже есть аккаунт Ритма, лучше связать его через /link КОД.',rows:[[button('Создать аккаунт без пароля','guest')]]};
  return this.menu();
 }
 private async runAction(a:Actor,data:string):Promise<BotReply>{
  this.prune(); if(data==='list')return this.list(a);if(data==='help')return this.menu();
  if(data==='guest'&&process.env.RITM_PUBLIC_BETA==='1')return this.menu('Откройте действующее приглашение на встречу или зарегистрируйтесь на сайте с кодом теста.');
  if(data==='guest'){await createProviderAccount(this.db,a);return this.menu('Аккаунт создан. Откройте приглашение или получите код входа на сайт командой /login.')}
  const [action,k,i,value,...rest]=data.split(':');if(rest.length||!k)return {text:'Кнопка больше не действует.'};
  if(action==='g'){const t=this.ticket(a,k);if(!t)return {text:'Откройте приглашение заново.'};await this.meetings.validateBotInvitation(t.code);await createProviderAccount(this.db,a);return this.choose(a,k,0)}
  if(action==='j')return this.choose(a,k,Number(i)||0);
  if(action==='r'){
   const t=this.ticket(a,k),user=await this.linked(a),person=t?.people?.[Number(i)];
   if(!t||!user||!person)return {text:'Откройте приглашение заново.'};
   const result=await this.meetings.botRequest(user,t.code,person.id);
   return {text:result.decision==='declined'?'Запрос отклонён. Попросите организатора обновить приглашение.':result.decision==='approved'?'Приглашение принято. Откройте встречу.':'Запрос отправлен организатору. Голосовать сможете только после подтверждения.',rows:[[button('Проверить статус','j:'+k+':0'),button('Мои встречи','list')]]};
  }
  if(action==='m')return this.ballot(a,k);
  const draft=this.drafts.get(k),user=await this.linked(a);
  if(!draft||draft.actor!==owner(a)||!user||user.id!==draft.userId||draft.expires<Date.now())return this.menu('Это голосование больше не открыто. Выберите встречу заново.');
  if(draft.saving)return {text:'Сохраняем ответ, подождите.'};
  if(draft.saved)return this.menu('Ответ уже сохранён. Чтобы изменить его, откройте встречу заново.');
  if(action==='v'){
   const p=draft.slots[Number(i)];if(!p||!['0','1'].includes(value))return this.paint(k,draft);
   if(value==='1')draft.choices.add(p.id);else draft.choices.delete(p.id);return this.paint(k,draft);
  }
  if(action==='c'){draft.choices.clear();return this.paint(k,draft)}
  if(action==='s'){
   draft.saving=true;try{const m=await this.meetings.botVote(user,draft.meetingId,[...draft.choices],draft.remember);draft.saved=true;
    const count=m.slots.filter(s=>Date.parse(s.startAt)>Date.now()&&m.choices.includes(s.id)).length;
    return this.menu('Ответ сохранён: '+m.title+'\n'+(count?'Выбрано вариантов: '+count:'Ни один вариант не подходит')+'. Организатор видит его на сайте.');
   }finally{draft.saving=false}
  }
  return this.menu();
 }
 private error(e:unknown):BotReply{
  if(e instanceof HttpException){const raw=e.getResponse(),msg=typeof raw==='string'?raw:(raw as {message?:string|string[]}).message;return {text:Array.isArray(msg)?msg.join(' '):msg||'Не удалось выполнить действие.'}}
  return {text:'Не удалось выполнить действие. Повторите позже.'};
 }
 async command(a:Actor,command:string,arg=''):Promise<BotReply>{try{return await this.runCommand(a,command,arg)}catch(e){return this.error(e)}}
 async action(a:Actor,data:string):Promise<BotReply>{try{return await this.runAction(a,data)}catch(e){return this.error(e)}}
}
