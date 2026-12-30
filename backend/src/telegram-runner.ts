import { BotEngine, BotReply } from './bot-engine';
import type { Actor } from './verified-identity';
type TelegramUser={id:number;is_bot:boolean;first_name:string;last_name?:string;username?:string};
type TelegramMessage={message_id:number;from?:TelegramUser;chat:{id:number;type:string};text?:string};
type Update={update_id:number;message?:TelegramMessage;callback_query?:{id:string;from:TelegramUser;message?:TelegramMessage;data?:string}};
class TelegramError extends Error{constructor(public status:number,public unchanged=false,public retryAfter=0){super('Telegram API request failed')}}
export class TelegramRunner{
 private abort=new AbortController();private ready=false;private username:string|null=null;private error:string|null=null;
 constructor(private token:string,private engine:BotEngine){}
 status(){return {configured:true,ready:this.ready,username:this.username,error:this.error}}
 private started=false;
 start(){if(this.started)return;this.started=true;void this.loop()}
 stop(){this.abort.abort();this.ready=false}
 private async call<T>(method:string,body:Record<string,unknown>,timeout=15000,retry=true):Promise<T>{
  try{
   const r=await fetch('https://api.telegram.org/bot'+this.token+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.any([this.abort.signal,AbortSignal.timeout(timeout)])});
   const data=await r.json() as {ok:boolean;result:T;error_code?:number;description?:string;parameters?:{retry_after?:number}};
   if(!r.ok||!data.ok){
    const status=data.error_code||r.status;
    const wait=status===429?Math.min(2147483647,Math.max(1,Number(data.parameters?.retry_after)||5)*1000):0;
    // Retry only an explicit rate-limit rejection, never replay the command.
    if(wait&&retry&&method!=='getUpdates'){
     await this.pause(wait);
     if(!this.abort.signal.aborted)return this.call<T>(method,body,timeout,false);
    }
    throw new TelegramError(status,!!data.description?.includes('message is not modified'),wait);
   }
   return data.result;
  }catch(e){if(e instanceof TelegramError)throw e;throw new TelegramError(0)}
 }
 private async pause(ms:number){await new Promise<void>(resolve=>{const done=()=>{clearTimeout(timer);this.abort.signal.removeEventListener('abort',done);resolve()};const timer=setTimeout(done,ms);this.abort.signal.addEventListener('abort',done,{once:true});if(this.abort.signal.aborted)done()})}
 private async loop(){
  let offset:number|undefined;
  while(!this.abort.signal.aborted){
   try{
    if(!this.username){const bot=await this.call<TelegramUser>('getMe',{});if(!bot.is_bot||!bot.username)throw new TelegramError(401);this.username=bot.username}
    const updates=await this.call<Update[]>('getUpdates',{offset,timeout:this.ready?25:0,limit:30,allowed_updates:['message','callback_query']},35000);
    this.ready=true;this.error=null;
    for(const u of updates){if(this.abort.signal.aborted)break;offset=Math.max(offset||0,u.update_id+1);try{await this.handle(u)}catch{/* No raw API errors or credentials in logs. */}}
   }catch(e){
    if(this.abort.signal.aborted)break;this.ready=false;
    const status=e instanceof TelegramError?e.status:0;
    this.error=status===401||status===404?'Токен Telegram недействителен.':status===409?'Бот уже подключён к другому процессу или webhook.':'Telegram временно недоступен. Повторяем подключение.';
    if(status===401||status===404)break;
    await this.pause(e instanceof TelegramError&&e.retryAfter?e.retryAfter:status===409?15000:5000);
   }
  }
 }
 private actor(u:TelegramUser):Actor{return {provider:'telegram',id:String(u.id),name:[u.first_name,u.last_name].filter(Boolean).join(' '),username:u.username}}
 private keyboard(reply:BotReply){return {inline_keyboard:(reply.rows||[]).map(row=>row.map(b=>({text:b.label,callback_data:b.data})))}}
 private async send(chat:number,reply:BotReply){await this.call('sendMessage',{chat_id:chat,text:reply.text.slice(0,3900),reply_markup:this.keyboard(reply)})}
 async handle(u:Update){
  const q=u.callback_query;
  if(q){
   const msg=q.message;
   if(!msg||msg.chat.type!=='private'||msg.chat.id!==q.from.id||q.from.is_bot||typeof q.data!=='string'){await this.call('answerCallbackQuery',{callback_query_id:q.id,text:'Откройте личный чат с ботом.'}).catch(()=>{});return;}
   await this.call('answerCallbackQuery',{callback_query_id:q.id}).catch(()=>{});
   const reply=await this.engine.action(this.actor(q.from),q.data);
   try{await this.call('editMessageText',{chat_id:msg.chat.id,message_id:msg.message_id,text:reply.text.slice(0,3900),reply_markup:this.keyboard(reply)})}
   catch(e){if(!(e instanceof TelegramError&&e.unchanged))await this.send(msg.chat.id,reply)}
   return;
  }
  const msg=u.message;
  if(!msg?.from||msg.from.is_bot||msg.chat.type!=='private'||msg.chat.id!==msg.from.id||!msg.text?.startsWith('/'))return;
  const [command,...args]=msg.text.trim().split(/\s+/);
  const reply=await this.engine.command(this.actor(msg.from),command,args.join(' '));
  await this.send(msg.chat.id,reply);
 }
}
