import { Body, Controller, Get, Injectable, Module, Post, Req, Res, UnauthorizedException, ConflictException, HttpException, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { PrismaService } from './prisma.service';
import { name, parse } from './validation';
import { consumeLoginCode } from './verified-identity';

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const cookieName = 'ritm_session';
const sessionMs = 14 * 24 * 60 * 60 * 1000;
const derive=(password:string,salt:string)=>new Promise<Buffer>((resolve,reject)=>scrypt(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024},(err,key)=>err?reject(err):resolve(key)));
const credentials = z.object({
  email: z.string().trim().email('Введите действительный email.').max(254).transform(v=>v.toLowerCase()),
  password: z.string().min(10,'Пароль должен содержать минимум 10 символов.').max(128)
});
const signup = credentials.extend({name});
export const accountInclude={identities:{where:{verifiedAt:{not:null}},select:{provider:true}}} satisfies Prisma.UserInclude;
export const safeUser = (u: {id:string;email:string|null;name:string;bio:string;platforms:string[];identities?:{provider:string}[]}) => ({id:u.id,email:u.email,name:u.name,bio:u.bio,platforms:u.platforms,verifiedPlatforms:u.identities?.map(i=>i.provider)||[]});
export type Account = ReturnType<typeof safeUser>;

function sessionCookie(req: Request) {
  const values = (req.headers.cookie || '').split(';');
  const raw = values.find(v=>v.trim().startsWith(cookieName+'='))?.trim().slice(cookieName.length+1);
  return raw && /^[A-Za-z0-9_-]{43}$/.test(raw) ? raw : null;
}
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
  constructor(private readonly db: PrismaService) {}
  private limit(req: Request) {
    const now=Date.now(),key=req.ip||'unknown';if(this.attempts.size>5000)for(const [k,v] of this.attempts)if(v.until<=now)this.attempts.delete(k);
    let entry=this.attempts.get(key);if(!entry||entry.until<=now){entry={count:0,until:now+60_000};this.attempts.set(key,entry);}
    if(++entry.count>20)throw new HttpException('Слишком много попыток. Попробуйте через минуту.',HttpStatus.TOO_MANY_REQUESTS);
  }
  async current(req: Request): Promise<Account|null> {
    const token=sessionCookie(req);
    const session=token?await this.db.session.findUnique({where:{tokenHash:hash(token)},include:{user:{include:accountInclude}}}):null;
    const user=session&&session.expiresAt>new Date()?safeUser(session.user):null;
    // A tab may still show account A after another tab signs into B. Never
    // authorize a stale action using B's cookie merely because it's valid.
    const expected=req.headers['x-ritm-account'];
    if(expected!==undefined&&expected!==(user?.id||'guest'))throw new ConflictException({message:'Аккаунт изменился в другой вкладке. Обновите страницу.',code:'SESSION_CHANGED'});
    return user;
  }
  async require(req: Request): Promise<Account> {
    const user=await this.current(req);if(!user)throw new UnauthorizedException('Войдите в аккаунт.');return user;
  }
  private async issue(user: Account, res: Response) {
    const token=randomBytes(32).toString('base64url');
    await this.db.session.create({data:{tokenHash:hash(token),userId:user.id,expiresAt:new Date(Date.now()+sessionMs)}});
    res.cookie(cookieName,token,{httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production',path:'/',maxAge:sessionMs});
    return user;
  }
  async register(req: Request, res: Response, raw: unknown) {
    this.limit(req);const input=parse(signup,raw);
    try {const u=await this.db.user.create({data:{email:input.email,name:input.name,passwordHash:await passwordHash(input.password)}});const old=sessionCookie(req);if(old)await this.db.session.deleteMany({where:{tokenHash:hash(old)}});return this.issue(safeUser(u),res)}
    catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002')throw new ConflictException('Этот email уже используется. Войдите в аккаунт.');throw e}
  }
  async login(req: Request,res: Response,raw: unknown) {
    this.limit(req);const input=parse(credentials,raw);
    const user=await this.db.user.findUnique({where:{email:input.email},include:accountInclude});
    // Run the same expensive operation for nonexistent accounts to limit timing enumeration.
    const expected=user?.passwordHash||'scrypt-v1:'+'0'.repeat(32)+':'+'0'.repeat(128);
    if(!await checkPassword(input.password,expected)||!user?.passwordHash)throw new UnauthorizedException('Неверный email или пароль.');
    const old=sessionCookie(req);if(old)await this.db.session.deleteMany({where:{tokenHash:hash(old)}});
    return this.issue(safeUser(user),res);
  }
  async loginExternal(req:Request,res:Response,raw:unknown){
    this.limit(req);const input=parse(z.object({code:z.string().trim().regex(/^w_[A-Za-z0-9_-]{32}$/,'Введите одноразовый код из бота.')}),raw);
    const user=await consumeLoginCode(this.db,input.code);
    const old=sessionCookie(req);if(old)await this.db.session.deleteMany({where:{tokenHash:hash(old)}});
    return this.issue(safeUser(user),res);
  }
  async logout(req: Request,res: Response) {
    await this.current(req);const token=sessionCookie(req);if(token)await this.db.session.deleteMany({where:{tokenHash:hash(token)}});
    res.clearCookie(cookieName,{httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production',path:'/'});return {ok:true};
  }
}
@Controller('auth')
export class AuthController {
  constructor(private readonly auth:AuthService){}
  @Get('me') async me(@Req() req:Request){return {user:await this.auth.current(req)}}
  @Post('register') async register(@Req() req:Request,@Res({passthrough:true}) res:Response,@Body() raw:unknown){return {user:await this.auth.register(req,res,raw)}}
  @Post('login') async login(@Req() req:Request,@Res({passthrough:true}) res:Response,@Body() raw:unknown){return {user:await this.auth.login(req,res,raw)}}
  @Post('external') async external(@Req() req:Request,@Res({passthrough:true}) res:Response,@Body() raw:unknown){return {user:await this.auth.loginExternal(req,res,raw)}}
  @Post('logout') async logout(@Req() req:Request,@Res({passthrough:true}) res:Response){return this.auth.logout(req,res)}
}
@Module({controllers:[AuthController],providers:[AuthService],exports:[AuthService]})
export class AuthModule {}
