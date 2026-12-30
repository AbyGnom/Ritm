import { Body, Controller, Get, Injectable, Module, Post, Req, Res, UnauthorizedException, ForbiddenException, ConflictException, HttpException, HttpStatus, HttpCode } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { PrismaService } from './prisma.service';
import { name, parse } from './validation';
import { consumeLoginCode, identityActor, createProviderAccount } from './verified-identity';
import { requireMini, validateMiniInitData } from './telegram-mini';
import { EmailAuthService } from './email-auth';

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const cookieName = 'ritm_session';
const sessionMs = 14 * 24 * 60 * 60 * 1000;
const derive=(password:string,salt:string)=>new Promise<Buffer>((resolve,reject)=>scrypt(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024},(err,key)=>err?reject(err):resolve(key)));
const credentials = z.object({
  email: z.string().trim().email('Введите действительный email.').max(254).transform(v=>v.toLowerCase()),
  password: z.string().min(10,'Пароль должен содержать минимум 10 символов.').max(128)
});
const signup = credentials.extend({name,betaCode:z.string().max(256).optional()});
const mailToken=z.string().regex(/^[A-Za-z0-9_-]{43}$/,'Ссылка недействительна или истекла.');
export const accountInclude={identities:{where:{verifiedAt:{not:null}},select:{provider:true}}} satisfies Prisma.UserInclude;
export const safeUser = (u: {id:string;email:string|null;name:string;bio:string;platforms:string[];avatarId?:string|null;emailVerifiedAt?:Date|null;identities?:{provider:string}[]}) => ({id:u.id,email:u.email,name:u.name,bio:u.bio,platforms:u.platforms,avatarId:u.avatarId||null,emailVerified:!!u.emailVerifiedAt,emailVerificationRequired:process.env.RITM_EMAIL_REQUIRED==='1'&&!!u.email&&!u.emailVerifiedAt&&!u.identities?.some(i=>i.provider==='telegram'||i.provider==='discord'),verifiedPlatforms:u.identities?.map(i=>i.provider)||[]});
export type Account = ReturnType<typeof safeUser>;

function sessionCookie(req: Request) {
  const values = (req.headers.cookie || '').split(';');
  const raw = values.find(v=>v.trim().startsWith(cookieName+'='))?.trim().slice(cookieName.length+1);
  return raw && /^[A-Za-z0-9_-]{43}$/.test(raw) ? raw : null;
}
export function oauthSessionBinding(req:Request){const token=sessionCookie(req);if(!token)throw new UnauthorizedException('Войдите в аккаунт.');return hash(token)}
async function passwordHash(password: string, salt=randomBytes(16).toString('hex')) {
  const key = await derive(password, salt);
  return 'scrypt-v1:'+salt+':'+key.toString('hex');
}
async function checkPassword(password: string, encoded: string) {
  const [algo,salt,expected] = encoded.split(':');
  if (algo!=='scrypt-v1'||!/^[a-f0-9]{32}$/.test(salt)||!/^[a-f0-9]{128}$/.test(expected)) return false;
  const actual = (await passwordHash(password,salt)).split(':')[2];
  return timingSafeEqual(Buffer.from(actual,'hex'),Buffer.from(expected,'hex'));
}
@Injectable()
export class AuthService {
  private attempts = new Map<string,{count:number;until:number}>();
  constructor(private readonly db: PrismaService,private readonly emailAuth:EmailAuthService) {}
  private limit(req: Request) {
    const now=Date.now(),key=req.ip||'unknown';if(this.attempts.size>5000)for(const [k,v] of this.attempts)if(v.until<=now)this.attempts.delete(k);
    let entry=this.attempts.get(key);if(!entry||entry.until<=now){entry={count:0,until:now+60_000};this.attempts.set(key,entry);}
    if(++entry.count>20)throw new HttpException('Слишком много попыток. Попробуйте через минуту.',HttpStatus.TOO_MANY_REQUESTS);
  }
  async current(req: Request,allowPending=false): Promise<Account|null> {
    const token=sessionCookie(req);
    const session=token?await this.db.session.findUnique({where:{tokenHash:hash(token)},include:{user:{include:accountInclude}}}):null;
    const user=session&&session.expiresAt>new Date()?safeUser(session.user):null;
    // A tab may still show account A after another tab signs into B. Never
    // authorize a stale action using B's cookie merely because it's valid.
    const expected=req.headers['x-ritm-account'];
    if(expected!==undefined&&expected!==(user?.id||'guest'))throw new ConflictException({message:'Аккаунт изменился в другой вкладке. Обновите страницу.',code:'SESSION_CHANGED'});
    if(user?.emailVerificationRequired&&!allowPending)throw new ForbiddenException({message:'Подтвердите адрес электронной почты.',code:'EMAIL_CONFIRMATION_REQUIRED'});
    return user;
  }
  async require(req: Request): Promise<Account> {
    const user=await this.current(req);if(!user)throw new UnauthorizedException('Войдите в аккаунт.');return user;
  }
  private async issue(user: Account, res: Response, expectedPasswordHash?:string) {
    const token=randomBytes(32).toString('base64url');
    await this.db.$transaction(async tx=>{
      // Serialize password login with password reset: a checked but stale password
      // can never issue a live session after credentials have been replaced.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${user.id}::uuid FOR UPDATE`;
      if(expectedPasswordHash!==undefined){
        const fresh=await tx.user.findUnique({where:{id:user.id},select:{passwordHash:true}});
        if(fresh?.passwordHash!==expectedPasswordHash)throw new UnauthorizedException('Неверный email или пароль.');
      }
      await tx.session.create({data:{tokenHash:hash(token),userId:user.id,expiresAt:new Date(Date.now()+sessionMs)}});
    });
    res.cookie(cookieName,token,{httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production',path:'/',maxAge:sessionMs});
    return user;
  }
  async register(req: Request, res: Response, raw: unknown) {
    this.limit(req);const input=parse(signup,raw);
    if(process.env.RITM_PUBLIC_BETA==='1'){
      const secret=process.env.BETA_SIGNUP_CODE;
      if(!secret||!input.betaCode||!timingSafeEqual(Buffer.from(hash(secret)),Buffer.from(hash(input.betaCode))))throw new ForbiddenException('Для регистрации в закрытом тесте нужен код приглашения.');
    }
    try {const u=await this.db.user.create({data:{email:input.email,name:input.name,passwordHash:await passwordHash(input.password)}});const old=sessionCookie(req);if(old)await this.db.session.deleteMany({where:{tokenHash:hash(old)}});const result=await this.issue(safeUser(u),res);this.emailAuth.sendVerification(u.id);return result}
    catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002')throw new ConflictException('Этот email уже используется. Войдите в аккаунт.');throw e}
  }
  async login(req: Request,res: Response,raw: unknown) {
    this.limit(req);const input=parse(credentials,raw);
    const user=await this.db.user.findUnique({where:{email:input.email},include:accountInclude});
    // Run the same expensive operation for nonexistent accounts to limit timing enumeration.
    const expected=user?.passwordHash||'scrypt-v1:'+'0'.repeat(32)+':'+'0'.repeat(128);
    if(!await checkPassword(input.password,expected)||!user?.passwordHash)throw new UnauthorizedException('Неверный email или пароль.');
    const old=sessionCookie(req);if(old)await this.db.session.deleteMany({where:{tokenHash:hash(old)}});
    return this.issue(safeUser(user),res,expected);
  }
  async loginExternal(req:Request,res:Response,raw:unknown){
    this.limit(req);const input=parse(z.object({code:z.string().trim().regex(/^w_[A-Za-z0-9_-]{32}$/,'Введите одноразовый код из бота.')}),raw);
    const user=await consumeLoginCode(this.db,input.code);
    const old=sessionCookie(req);if(old)await this.db.session.deleteMany({where:{tokenHash:hash(old)}});
    return this.issue(safeUser(user),res);
  }
  async loginMini(req:Request,res:Response,raw:unknown){
    requireMini();this.limit(req);
    const input=parse(z.object({initData:z.string().min(1).max(16000),createAccount:z.boolean().default(false)}),raw);
    const launch=validateMiniInitData(input.initData,process.env.TELEGRAM_BOT_TOKEN!);
    const allow=process.env.TELEGRAM_MINI_APP_ALLOW_IDS?.split(',').map(x=>x.trim()).filter(Boolean);
    if(allow?.length&&!allow.includes(launch.actor.id))throw new UnauthorizedException('Этот закрытый тест Mini App доступен только приглашённым участникам.');
    const proofHash=hash('ritm-mini-proof:'+launch.proof);
    let linked=await identityActor(this.db,launch.actor);
    if(!linked?.verifiedAt){
      if(await this.db.telegramMiniProof.findUnique({where:{proofHash}}))throw new UnauthorizedException('Запуск уже использован. Откройте приложение заново.');
      if(!input.createAccount)return {kind:'needs-account' as const,name:launch.actor.name,startParam:launch.startParam};
      linked=await createProviderAccount(this.db,launch.actor);
    }
    const user=safeUser(linked.user),old=sessionCookie(req),oldHash=old?hash(old):null;
    const token=randomBytes(32).toString('base64url'),nextHash=hash(token);
    // A replay from the same authenticated WebView is harmless. Another client
    // cannot exchange a previously used Telegram launch for a fresh session.
    const reuse=async()=>{
      const proof=await this.db.telegramMiniProof.findUnique({where:{proofHash}});
      const session=oldHash?await this.db.session.findUnique({where:{tokenHash:oldHash}}):null;
      if(!proof||proof.sessionHash!==oldHash||proof.userId!==user.id||!session||session.userId!==user.id||session.expiresAt<=new Date())throw new UnauthorizedException('Этот запуск Telegram уже использован. Закройте и заново откройте приложение.');
      return {kind:'account' as const,user,startParam:launch.startParam};
    };
    if(await this.db.telegramMiniProof.findUnique({where:{proofHash}}))return reuse();
    try{
      await this.db.$transaction(async tx=>{
        // Prevent a concurrent unlink from issuing a session for a revoked actor.
        await tx.$queryRaw`SELECT id FROM "User" WHERE id=${user.id}::uuid FOR UPDATE`;
        const current=await tx.externalIdentity.findFirst({where:{id:linked!.id,userId:user.id,provider:'telegram',verifiedAt:{not:null}}});
        if(!current)throw new UnauthorizedException('Подключение Telegram отозвано.');
        await tx.telegramMiniProof.deleteMany({where:{expiresAt:{lt:new Date()}}});
        await tx.telegramMiniProof.create({data:{proofHash,userId:user.id,sessionHash:nextHash,expiresAt:launch.expiresAt}});
        await tx.session.create({data:{tokenHash:nextHash,userId:user.id,expiresAt:new Date(Date.now()+sessionMs)}});
        if(oldHash)await tx.session.deleteMany({where:{tokenHash:oldHash}});
      });
    }catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002')return reuse();throw e}
    res.cookie(cookieName,token,{httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production',path:'/',maxAge:sessionMs});
    return {kind:'account' as const,user,startParam:launch.startParam};
  }
  async resendEmail(req:Request){
    this.emailAuth.requireEnabled();
    this.emailAuth.limit(req,'email-resend',8,15*60_000);
    const user=await this.current(req,true);
    if(!user)throw new UnauthorizedException('Войдите в аккаунт.');
    this.emailAuth.sendVerification(user.id);
    return {ok:true};
  }
  async verifyEmail(req:Request,raw:unknown){
    this.emailAuth.limit(req,'email-verify',15,60_000);
    const user=await this.current(req,true);
    if(!user)throw new UnauthorizedException('Войдите в аккаунт, для которого получена ссылка.');
    const input=parse(z.object({token:mailToken}),raw);
    return this.emailAuth.verify(user.id,input.token);
  }
  requestPasswordReset(req:Request,raw:unknown){
    this.emailAuth.limit(req,'password-request',8,15*60_000);
    const input=parse(credentials.pick({email:true}),raw);
    return this.emailAuth.requestReset(input.email);
  }
  async resetPassword(req:Request,raw:unknown){
    this.emailAuth.limit(req,'password-reset',15,60_000);
    const input=parse(credentials.pick({password:true}).extend({token:mailToken}),raw);
    return this.emailAuth.reset(input.token,input.password,passwordHash);
  }
  async logout(req: Request,res: Response) {
    await this.current(req,true);const token=sessionCookie(req);if(token)await this.db.session.deleteMany({where:{tokenHash:hash(token)}});
    res.clearCookie(cookieName,{httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production',path:'/'});return {ok:true};
  }
}
@Controller('auth')
export class AuthController {
  constructor(private readonly auth:AuthService){}
  @Get('me') async me(@Req() req:Request){return {user:await this.auth.current(req,true)}}
  @Post('register') async register(@Req() req:Request,@Res({passthrough:true}) res:Response,@Body() raw:unknown){return {user:await this.auth.register(req,res,raw)}}
  @Post('login') async login(@Req() req:Request,@Res({passthrough:true}) res:Response,@Body() raw:unknown){return {user:await this.auth.login(req,res,raw)}}
  @Post('external') async external(@Req() req:Request,@Res({passthrough:true}) res:Response,@Body() raw:unknown){return {user:await this.auth.loginExternal(req,res,raw)}}
  @Post('telegram-mini') async mini(@Req() req:Request,@Res({passthrough:true}) res:Response,@Body() raw:unknown){return this.auth.loginMini(req,res,raw)}
  @Post('email/resend') @HttpCode(202) async resend(@Req() req:Request){return this.auth.resendEmail(req)}
  @Post('email/verify') @HttpCode(200) async verify(@Req() req:Request,@Body() raw:unknown){return this.auth.verifyEmail(req,raw)}
  @Post('password/request') @HttpCode(202) async requestPassword(@Req() req:Request,@Body() raw:unknown){return this.auth.requestPasswordReset(req,raw)}
  @Post('password/reset') @HttpCode(200) async resetPassword(@Req() req:Request,@Body() raw:unknown){return this.auth.resetPassword(req,raw)}
  @Post('logout') async logout(@Req() req:Request,@Res({passthrough:true}) res:Response){return this.auth.logout(req,res)}
}
@Module({controllers:[AuthController],providers:[AuthService,EmailAuthService],exports:[AuthService]})
export class AuthModule {}
